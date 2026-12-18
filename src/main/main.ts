import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeTheme, Notification, screen, shell, type Rectangle } from 'electron';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Mudanca, NoSalvo, Panorama, Quadro, Troca } from '../tipos.ts';
import { marca, Mensageiro, type Pedido } from './mensageiro.ts';
import { lerLimites, linhaDoTerminal, type Uso } from '../uso.ts';
import { INICIO_PAPEL_ORQUESTRADOR, NOME_ORQUESTRADOR, PAPEL_ORQUESTRADOR } from '../papeis.ts';
import { ErroDeUso, iniciarServidor } from './servidor.ts';
import { Terminais } from './terminais.ts';
// @ts-ignore: módulo em JavaScript, compartilhado com o empacotamento
import { trocarQuandoLiberar } from '../../recursos/atualizar.mjs';
import { gravar, lerJson, levarConversas, migrarPasta, Workspaces } from './workspaces.ts';

const CASA = process.env.TRAMA_HOME ?? join(homedir(), '.trama');
const RAIZ = process.env.TRAMA_RAIZ ?? join(app.getPath('documents'), 'Trama');
// O app se chamava Palco: traz os dados de quem já usava.
const raizAntiga = join(dirname(RAIZ), 'Palco');
let migrouRaiz = false;
try {
  migrarPasta(join(dirname(CASA), '.palco'), CASA);
  migrouRaiz = migrarPasta(raizAntiga, RAIZ);
} catch {
  // Seguir daqui criaria uma pasta nova e vazia, e os workspaces pareceriam ter sumido.
  dialog.showErrorBox('O Trama não pôde abrir', `A pasta "${raizAntiga}" precisa mudar de nome, mas algum programa está usando ela. Feche a versão antiga do app e as janelas abertas nessa pasta e tente de novo. Nada foi alterado.`);
  process.exit(1);
}
const RECURSOS = join(__dirname, '..', 'recursos');
const BIN = join(CASA, 'bin'), PAPEIS = join(CASA, 'papeis');
for (const d of [BIN, PAPEIS]) mkdirSync(d, { recursive: true });
/** Freio para um agente que saia criando outros sem parar. */
const MAXIMO_AGENTES = 12;
app.setPath('userData', join(CASA, 'electron'));
// O Windows agrupa a barra de tarefas e as notificações por este ID e guarda o ícone de cada um. O app
// de desenvolvimento (testes) roda no electron.exe, com o átomo: se usasse o mesmo ID, o átomo vazava
// para a barra de tarefas do app instalado.
const ID_DO_APP = app.isPackaged ? 'com.trama.app' : 'com.trama.dev';
app.setAppUserModelId(ID_DO_APP);

/** Atalhos com o ID e o ícone do exe instalado: é deles que a barra de tarefas tira o ícone do grupo. */
function registrarAtalhos() {
  const exe = process.env.PORTABLE_EXECUTABLE_FILE;
  if (process.platform !== 'win32' || !app.isPackaged || !exe) return;
  try {
    // O Windows guarda o ícone pelo caminho do arquivo e não percebe quando o desenho muda. Cada desenho
    // ganha um arquivo com nome próprio (o hash), e os atalhos passam a apontar para ele.
    const ico = readFileSync(join(RECURSOS, 'icone.ico'));
    const pasta = join(dirname(exe), 'icones');
    const icone = join(pasta, `trama-${createHash('sha1').update(ico).digest('hex').slice(0, 10)}.ico`);
    if (!existsSync(icone)) {
      rmSync(pasta, { recursive: true, force: true });
      mkdirSync(pasta, { recursive: true });
      writeFileSync(icone, ico);
    }
    const opcoes = { target: exe, icon: icone, iconIndex: 0, appUserModelId: ID_DO_APP, description: 'Trama' };
    const menu = join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Trama.lnk');
    shell.writeShortcutLink(menu, existsSync(menu) ? 'replace' : 'create', opcoes);
    const mesa = join(app.getPath('desktop'), 'Trama.lnk');
    if (existsSync(mesa)) shell.writeShortcutLink(mesa, 'replace', opcoes);
  } catch (e) { console.error('Não foi possível registrar os atalhos:', e); }
}

/** A ferramenta Bash do Claude aceita até 2 min por padrão; voltamos antes disso. */
const ESPERA_MAXIMA = 100_000;

// ---------- arquivos ----------
const ARQ_APP = join(CASA, 'app.json');
const ARQ_AJUSTES = join(CASA, 'claude-settings.json');
const ARQ_AJUSTES_ORQUESTRADOR = join(CASA, 'claude-settings-orquestrador.json');
const ARQ_INSTRUCOES = join(CASA, 'instrucoes.md');

const CLI = join(RECURSOS, 'trama.mjs').replaceAll('\\', '/');
// chcp: o cmd lê o .cmd na página de código do console, e o caminho pode ter acento.
writeFileSync(join(BIN, 'trama.cmd'), `@chcp 65001 >nul\r\n@node "${CLI}" %*\r\n`);
for (const velho of ['palco', 'palco.cmd']) rmSync(join(BIN, velho), { force: true });
writeFileSync(join(BIN, 'trama'), `#!/bin/sh\nexec node "${CLI}" "$@"\n`, { mode: 0o755 });
writeFileSync(ARQ_INSTRUCOES, readFileSync(join(RECURSOS, 'instrucoes.md')));
const gancho = [{ hooks: [{ type: 'command', command: `node "${CLI}" hook`, timeout: 10 }] }];
const permissoes = {
  // O orquestrador manda e a equipe executa: o modo automático aprova o que é rotina
  // e só barra o que parece arriscado, em vez de parar a cada comando esperando o usuário.
  defaultMode: 'auto',
  allow: ['Bash(trama:*)', 'PowerShell(trama:*)', 'Skill(trama:orquestrar)'],
  // As skills do Maestri descrevem um canvas parecido e o agente as confunde com o Trama, onde não funcionam.
  // Subagentes internos não aparecem no canvas; ajudantes são criados com trama create agent.
  deny: ['Agent', 'Task', ...['', '-chat', '-computer', '-manager', '-portal', '-portal-devices', '-routines', '-workspace'].map(s => `Skill(maestri${s})`)],
};
const hooks = Object.fromEntries(['SessionStart', 'UserPromptSubmit', 'Stop', 'StopFailure', 'Notification'].map(e => [e, gancho]));
const statusLine = { type: 'command', command: `node "${CLI}" status`, padding: 0 };
// No Claude Code, a seta para a esquerda com o campo vazio abre a tela de agentes e manda a conversa para
// segundo plano: o terminal fica com uma sessão nova e vazia, e o Trama perde o agente. Aqui isso não tem uso.
const extras = { disableAgentView: true };
writeFileSync(ARQ_AJUSTES, JSON.stringify({ permissions: permissoes, hooks, statusLine, ...extras }, null, 2));
// O orquestrador só coordena: sem ferramentas de editar, o trabalho vai obrigatoriamente para os agentes.
writeFileSync(ARQ_AJUSTES_ORQUESTRADOR, JSON.stringify({
  permissions: { ...permissoes, deny: [...permissoes.deny, 'Edit', 'Write', 'NotebookEdit'] }, hooks, statusLine, ...extras,
}, null, 2));
/** Plugin com a skill trama:orquestrar, carregado nos orquestradores. */
const PLUGIN = join(RECURSOS, 'plugin');

// ---------- estado ----------
let janela: BrowserWindow | undefined;
let url = '';
/** Pasta do app, onde cada workspace é uma subpasta. */
const ws = new Workspaces(RAIZ);
if (migrouRaiz) for (const nome of ws.listar()) levarConversas(join(raizAntiga, nome), join(RAIZ, nome));
const preferencias = lerJson<{ atual?: string | null; janela?: Rectangle; maximizada?: boolean }>(ARQ_APP, {});
let atual: string | null = preferencias.atual ?? null;
const gravarPreferencias = () => gravar(ARQ_APP, JSON.stringify({ ...preferencias, atual }, null, 2));

const enviar = (canal: string, ...a: unknown[]) => {
  if (janela && !janela.isDestroyed()) janela.webContents.send(canal, ...a);
};
const no = (id: string) => ws.no(id);

function panorama(): Panorama {
  const nomes = ws.listar();
  if (!atual || !nomes.includes(atual)) atual = nomes[0] ?? null;
  const abertos = new Map(ws.todosAbertos().map(w => [w.nome, w]));
  return {
    raiz: ws.raiz, atual,
    workspaces: nomes.map(nome => ({
      nome, titulo: ws.titulo(nome),
      agentes: (abertos.get(nome)?.quadro.nos ?? []).filter(n => n.tipo === 'agente')
        .map(n => ({ id: n.id, nome: n.nome, cor: n.cor ?? 0, estado: mensageiro.estado(n.id) })),
    })),
  };
}
const avisarPanorama = () => enviar('panorama', panorama());
const trocas = new Map<string, Troca>(); // por número do pedido

const terminais = new Terminais(BIN, () => url,
  (id, d) => enviar('dados', id, d),
  aoFechar);

/** Avisa fora do app quando um agente trava esperando aprovação, mesmo com a janela em segundo plano. */
function notificarAtencao(id: string) {
  const n = no(id), w = ws.dono(id);
  if (!n || !w || !Notification.isSupported()) return;
  const notificacao = new Notification({
    title: `${n.nome} precisa de você`,
    body: `Esperando sua aprovação no workspace "${ws.titulo(w.nome)}".`,
  });
  notificacao.on('click', () => {
    if (janela && !janela.isDestroyed()) {
      if (janela.isMinimized()) janela.restore();
      janela.show();
      janela.focus();
    }
    enviar('irPara', w.nome, id);
  });
  notificacao.show();
}
const mensageiro: Mensageiro = new Mensageiro({
  mudouEstado: (id, e) => {
    enviar('estado', id, e);
    avisarPanorama();
    if (e === 'atencao') notificarAtencao(id);
  },
  conversa(p, ativa) {
    let t = trocas.get(p.id);
    if (ativa) trocas.set(p.id, (t = { id: randomUUID(), de: p.de, para: p.para, texto: p.texto, quando: Date.now() }));
    else if (t) {
      t.resposta = p.resposta ?? '';
      if (p.situacao === 'falhou') t.falhou = true;
      trocas.delete(p.id);
    }
    if (!t) return;
    ws.registrarTroca(t);
    enviar('troca', t);
  },
  entregar(p) {
    if (terminais.digitandoAgora(p.para)) return false; // não misturar com o que o usuário escreve
    const nome = (no(p.de)?.nome ?? 'agente').replace(/[\[\]\r\n]/g, ' ');
    terminais.colar(p.para, `${marca(p.id)} de ${nome}]\n${p.texto}`);
    setTimeout(() => confirmar(p, 0), 400);
    return true;
  },
});
function confirmar(p: Pedido, tentativa: number) {
  if (p.situacao !== 'entregue') return;
  if (tentativa === 4) return mensageiro.naoEntregue(p);
  if (mensageiro.estado(p.para) === 'livre') terminais.enter(p.para);
  setTimeout(() => confirmar(p, tentativa + 1), 5000);
}
setInterval(() => mensageiro.escoarTodos(), 1000);

function abrir(n: NoSalvo, colunas: number, linhas: number) {
  const w = ws.dono(n.id)!;
  let comando: string | undefined;
  if (n.tipo === 'agente') {
    const sessao = w.sessoes[n.id];
    const extras = process.env.TRAMA_ARGS_CLAUDE ?? ''; // usado pelos testes
    const instrucoes = join(PAPEIS, `${n.id}.md`);
    // O papel do orquestrador fica salvo no quadro; versões antigas dele são trocadas pela atual.
    const orquestrador = !n.criadoPor && !!n.papel?.startsWith(INICIO_PAPEL_ORQUESTRADOR);
    const papel = orquestrador ? PAPEL_ORQUESTRADOR : n.papel;
    writeFileSync(instrucoes, readFileSync(ARQ_INSTRUCOES, 'utf8') + (papel ? `\n## Seu papel: ${n.nome}\n\n${papel}\n` : ''));
    const ajustes = orquestrador ? `--settings "${ARQ_AJUSTES_ORQUESTRADOR}" --plugin-dir "${PLUGIN}"` : `--settings "${ARQ_AJUSTES}"`;
    comando = `claude ${extras} ${ajustes} --append-system-prompt-file "${instrucoes}" `
      + (sessao && /^[\w-]+$/.test(sessao) ? `--resume ${sessao}` : `--session-id ${randomUUID()}`);
    mensageiro.encerrou(n.id);
    mensageiro.iniciou(n.id);
    setTimeout(() => mensageiro.demorouParaAbrir(n.id), 12000);
  }
  terminais.abrir(n.id, { comando, pasta: w.pasta, colunas, linhas });
}
function aoFechar(id: string, colunas: number, linhas: number) {
  const n = no(id), w = ws.dono(id);
  // Fechou sem nem começar ao retomar uma conversa: ela não existe mais (ex.: a pasta foi renomeada). Começa outra.
  if (n && w?.sessoes[id] && mensageiro.abrindo(id)) {
    delete w.sessoes[id];
    ws.gravarSessoes(w);
    return abrir(n, colunas, linhas);
  }
  mensageiro.encerrou(id);
  enviar('estado', id, 'encerrado');
}

// ---------- pedidos dos agentes ----------
function vizinhos(id: string) {
  const quadro = ws.dono(id)?.quadro;
  if (!quadro) return [];
  const ids = new Set(quadro.conexoes.flatMap(c => (c.de === id ? [c.para] : c.para === id ? [c.de] : [])));
  return quadro.nos.filter(n => ids.has(n.id));
}
const NOME_TIPO: Record<NoSalvo['tipo'], string> = { agente: 'agente', nota: 'nota', terminal: 'terminal' };
function achar(id: string, tipo: NoSalvo['tipo'], nome: unknown) {
  const todos = vizinhos(id);
  const achados = todos.filter(n => n.nome.toLowerCase() === String(nome).trim().toLowerCase());
  const doTipo = achados.filter(n => n.tipo === tipo);
  if (doTipo.length === 1) return doTipo[0]!;
  if (doTipo.length > 1) throw new ErroDeUso(`Há mais de um nó chamado "${nome}".`);
  if (achados.length) {
    const tipos = [...new Set(achados.map(n => NOME_TIPO[n.tipo]))].join(' e ');
    throw new ErroDeUso(`"${nome}" está conectado a você, mas como ${tipos}, não ${NOME_TIPO[tipo]}.`);
  }
  const lista = todos.map(n => `"${n.nome}"`).join(', ') || 'nenhum';
  throw new ErroDeUso(`"${nome}" não está conectado a você. Conectados: ${lista}.`);
}
async function aguardar(p: Pedido) {
  await mensageiro.aguardar(p, ESPERA_MAXIMA);
  if (p.situacao === 'pronto') return { texto: p.resposta || '(o agente terminou sem escrever uma resposta)' };
  if (p.situacao === 'falhou') throw new ErroDeUso(p.resposta ?? 'O pedido falhou.');
  const onde = p.situacao === 'fila' ? 'ainda está na fila, porque o agente está ocupado'
    : mensageiro.estado(p.para) === 'atencao' ? 'está parado até o usuário aprovar algo no terminal desse agente' : 'ainda está sendo respondido';
  return { texto: `O pedido #${p.id} ${onde}. Rode: trama wait ${p.id}` };
}
/** Aplica no quadro, abre o que for novo e avisa a tela. Funciona com outro workspace em exibição. */
function mudarQuadro(idDoAgente: string, parcial: Partial<Mudanca>) {
  const w = ws.dono(idDoAgente);
  if (!w) throw new ErroDeUso('Seu workspace não está aberto.');
  const m: Mudanca = { nos: [], conexoes: [], removidos: [], ...parcial };
  for (const id of m.removidos) { encerrarNos([id]); ws.descartarNota(id); }
  ws.mudar(w, m);
  for (const n of m.nos) if (n.tipo === 'agente') abrir(n, 100, 30);
  enviar('quadro', w.nome, m);
  avisarPanorama();
}
function tratarEquipe(id: string, rota: string, c: any): { texto: string } {
  const w = ws.dono(id);
  const eu = no(id);
  if (!w || !eu) throw new ErroDeUso('Seu workspace não está aberto.');
  if (rota === '/create') {
    const desejado = String(c.nome ?? ''), texto = String(c.texto ?? '');
    if (c.tipo === 'note') {
      const n = ws.novoNo(w, 'nota', desejado, { criadoPor: id });
      mudarQuadro(id, { nos: [n], conexoes: [ws.conexao(id, n.id)] });
      ws.escreverNota(n.id, texto);
      enviar('nota', n.id, texto);
      return { texto: `Nota "${n.nome}" criada e ligada a você.` };
    }
    if (w.quadro.nos.filter(n => n.tipo === 'agente').length >= MAXIMO_AGENTES) {
      throw new ErroDeUso(`Este workspace já tem ${MAXIMO_AGENTES} agentes, o máximo. Reaproveite algum ou encerre com trama remove.`);
    }
    const n = ws.novoNo(w, 'agente', desejado, { criadoPor: id, papel: texto.trim() || undefined });
    mudarQuadro(id, { nos: [n], conexoes: [ws.conexao(id, n.id)] });
    return { texto: `Agente "${n.nome}" criado e ligado a você. Já pode enviar pedidos; eles são entregues assim que ele terminar de abrir.` };
  }
  const achei = [...vizinhos(id), eu].filter(n => n.nome.toLowerCase() === String(c.nome).trim().toLowerCase());
  if (achei.length !== 1) throw new ErroDeUso(`"${c.nome}" não está conectado a você. Rode: trama list`);
  const alvo = achei[0]!;
  if (rota === '/connect') {
    const outro = [...vizinhos(id), eu].find(n => n.nome.toLowerCase() === String(c.outro).trim().toLowerCase());
    if (!outro) throw new ErroDeUso(`"${c.outro}" não está conectado a você. Rode: trama list`);
    if (outro.id === alvo.id) throw new ErroDeUso('Escolha dois itens diferentes.');
    if (w.quadro.conexoes.some(x => [x.de, x.para].includes(alvo.id) && [x.de, x.para].includes(outro.id))) return { texto: 'Eles já estavam ligados.' };
    mudarQuadro(id, { conexoes: [ws.conexao(alvo.id, outro.id)] });
    return { texto: `"${alvo.nome}" e "${outro.nome}" estão ligados.` };
  }
  if (alvo.criadoPor !== id) throw new ErroDeUso(`"${alvo.nome}" não foi criado por você. Só o usuário ou quem criou pode encerrar.`);
  mudarQuadro(id, { removidos: [alvo.id] });
  return { texto: `"${alvo.nome}" foi encerrado.` };
}
// ---------- limites de uso da conta ----------
const ARQ_USO = join(CASA, 'uso.json');
let uso: Uso | undefined = (() => { try { return JSON.parse(readFileSync(ARQ_USO, 'utf8')); } catch { return undefined; } })();
let gravarUso: NodeJS.Timeout | undefined;
ipcMain.handle('uso', () => uso ?? null);

const NOMES_ESTADO = { iniciando: 'iniciando', livre: 'livre', ocupado: 'ocupado', atencao: 'esperando o usuário', encerrado: 'encerrado' };

async function tratar(id: string, rota: string, c: any): Promise<unknown> {
  switch (rota) {
    case '/hook': hook(id, c); return {};
    case '/status': {
      const novo = lerLimites(c.rate_limits);
      if (novo) {
        uso = novo;
        enviar('uso', uso);
        clearTimeout(gravarUso);
        gravarUso = setTimeout(() => { try { writeFileSync(ARQ_USO, JSON.stringify(uso)); } catch {} }, 2000);
      }
      return { texto: uso ? linhaDoTerminal(uso) : '' };
    }
    case '/list': {
      const linhas = vizinhos(id).map(n =>
        n.tipo === 'agente' ? `- agente "${n.nome}" (${NOMES_ESTADO[mensageiro.estado(n.id)]})`
          : n.tipo === 'nota' ? `- nota "${n.nome}"` : `- terminal "${n.nome}" (sem comandos disponíveis)`);
      return { texto: `Você é "${no(id)?.nome}".\n${linhas.length ? 'Conectado a:\n' + linhas.join('\n') : 'Nenhuma conexão.'}` };
    }
    case '/create': case '/connect': case '/remove': return tratarEquipe(id, rota, c);
    case '/ask': case '/send': {
      const alvo = achar(id, 'agente', c.nome);
      let p: Pedido;
      try { p = mensageiro.pedir(id, alvo.id, String(c.texto)); } catch (e) { throw new ErroDeUso((e as Error).message); }
      if (rota === '/send') return { texto: `Pedido #${p.id} enviado a "${alvo.nome}". Para receber a resposta: trama wait ${p.id}` };
      return aguardar(p);
    }
    case '/wait': {
      const p = mensageiro.pedido(String(c.id), id);
      if (!p) throw new ErroDeUso('Não encontrei esse pedido entre os seus.');
      return aguardar(p);
    }
    case '/note': {
      const n = achar(id, 'nota', c.nome);
      const texto = ws.lerNota(n.id);
      if (c.acao === 'read') return { texto: texto || '(nota vazia)' };
      const novo = c.acao === 'append' && texto ? `${texto.replace(/\n$/, '')}\n${c.texto}` : String(c.texto);
      ws.escreverNota(n.id, novo);
      enviar('nota', n.id, novo);
      return { texto: 'Nota salva.' };
    }
  }
  throw new ErroDeUso('Comando desconhecido.');
}

function hook(id: string, e: any) {
  switch (e.hook_event_name) {
    case 'SessionStart': return mensageiro.pronto(id);
    case 'UserPromptSubmit': {
      const w = ws.dono(id);
      if (w && w.sessoes[id] !== e.session_id) {
        w.sessoes[id] = e.session_id;
        ws.gravarSessoes(w);
      }
      return mensageiro.recebeuPrompt(id, String(e.prompt ?? ''));
    }
    case 'Stop': return mensageiro.terminouTurno(id, String(e.last_assistant_message ?? ''));
    case 'StopFailure': return mensageiro.falhouTurno(id, e.error === 'authentication_failed'
      ? 'Esse agente está sem login. Peça ao usuário para rodar /login no terminal dele.'
      : `O agente parou por um erro: ${e.error_details ?? e.error ?? 'desconhecido'}`);
    case 'Notification':
      if (e.notification_type === 'idle_prompt') mensageiro.ocioso(id);
      else if (e.notification_type === 'permission_prompt' || e.notification_type === 'elicitation_dialog') mensageiro.precisaDeAtencao(id);
  }
}

// ---------- janela ----------
ipcMain.handle('panorama', panorama);
ipcMain.handle('criarWorkspace', (_, nome: string, comOrquestrador?: boolean) => {
  try {
    const criado = ws.criar(nome);
    const w = ws.abrir(criado);
    if (comOrquestrador) ws.salvar(criado, { ...w.quadro, nos: [ws.novoNo(w, 'agente', NOME_ORQUESTRADOR, { papel: PAPEL_ORQUESTRADOR })] });
    atual = criado;
  } catch (e) { return (e as Error).message; }
  gravarPreferencias();
  avisarPanorama();
  return null;
});
ipcMain.handle('abrirWorkspace', (_, nome: string) => {
  const w = ws.abrir(nome);
  if (atual !== nome) {
    atual = nome;
    avisarPanorama();
  }
  gravarPreferencias();
  return { quadro: w.quadro, trocas: w.trocas };
});
function encerrarNos(ids: string[]) {
  for (const id of ids) { terminais.fechar(id); mensageiro.encerrou(id); }
}
/** O Windows só libera a pasta um pouco depois de os processos dentro dela terminarem. */
async function insistir(acao: () => void | Promise<void>) {
  for (let i = 0; ; i++) {
    try { return await acao(); } catch (e) {
      if (i === 12) throw e;
      await new Promise(ok => setTimeout(ok, 300));
    }
  }
}
ipcMain.handle('renomearWorkspace', (_, nome: string, desejado: string) => {
  try { ws.renomear(nome, desejado); } catch (e) { return (e as Error).message; }
  avisarPanorama();
  return null;
});
ipcMain.handle('excluirWorkspace', async (_, nome: string) => {
  if (!ws.listar().includes(nome)) return null;
  encerrarNos(ws.fechar(nome));
  try { await insistir(() => shell.trashItem(join(ws.raiz, nome))); } catch {
    if (ws.listar().includes(nome)) ws.abrir(nome);
    return 'O Windows não deixou excluir: algum programa está usando essa pasta.';
  }
  avisarPanorama();
  return null;
});
ipcMain.on('mostrarPasta', (_, nome: string | null) => {
  if (nome === null) void shell.openPath(ws.raiz);
  else if (ws.listar().includes(nome)) void shell.openPath(join(ws.raiz, nome));
});
ipcMain.on('salvar', (_, nome: string, q: Quadro) => {
  const resumo = (x?: Quadro) => JSON.stringify(x?.nos.map(n => [n.id, n.nome, n.cor]));
  const antes = resumo(ws.todosAbertos().find(w => w.nome === nome)?.quadro);
  const falta = ws.salvar(nome, q);
  if (falta) enviar('quadro', nome, falta);
  if (antes !== resumo(q)) avisarPanorama();
});
ipcMain.handle('abrir', (_, id: string, colunas: number, linhas: number) => {
  const n = no(id);
  if (!n) throw new Error('Nó desconhecido.');
  const novo = terminais.historico(id) === undefined;
  if (novo) abrir(n, colunas, linhas);
  else terminais.redimensionar(id, colunas, linhas);
  return { novo, historico: terminais.historico(id) ?? '', estado: n.tipo === 'agente' ? mensageiro.estado(id) : 'livre' };
});
ipcMain.handle('reiniciar', (_, id: string) => { mensageiro.encerrou(id); terminais.fechar(id); });
ipcMain.on('remover', (_, id: string) => {
  ws.fechadoPeloUsuario(id);
  mensageiro.encerrou(id);
  terminais.fechar(id);
  ws.descartarNota(id);
});
ipcMain.on('digitar', (_, id: string, d: string) => {
  terminais.digitar(id, d);
  if (d === '\r' || /^[1-9]$/.test(d)) mensageiro.retomou(id);
});
ipcMain.on('redimensionar', (_, id: string, c: number, l: number) => terminais.redimensionar(id, c, l));
ipcMain.handle('lerNota', (_, id: string) => ws.lerNota(id));
ipcMain.on('escreverNota', (_, id: string, t: string) => ws.escreverNota(id, t));
ipcMain.on('copiar', (_, t: string) => clipboard.writeText(t));
ipcMain.handle('areaDeTransferencia', async () => ({ texto: await clipboard.readText(), imagem: await clipboard.has('image/png') }));

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (janela?.isMinimized()) janela.restore(); janela?.focus(); });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => {
    ws.gravarPendentes();
    terminais.fecharTodos();
    // Executável instalado (portable): se há versão nova esperando, ela entra no lugar assim que o app sair.
    const exe = process.env.PORTABLE_EXECUTABLE_FILE;
    if (exe) try { trocarQuandoLiberar(exe); } catch (e) { console.error('Não foi possível agendar a atualização:', e); }
  });
  void app.whenReady().then(async () => {
    registrarAtalhos();
    url = await iniciarServidor(chave => terminais.dono(chave), tratar);
    const oculto = !!process.env.TRAMA_OCULTO; // os testes rodam sem aparecer na tela nem roubar o foco
    const barra = () => (nativeTheme.shouldUseDarkColors
      ? { color: '#232428', symbolColor: '#d6d7db', height: 43 } : { color: '#f6f6f7', symbolColor: '#3a3b40', height: 43 });
    // Volta para o mesmo lugar, se aquele monitor ainda existir.
    const r = preferencias.janela;
    const cabe = r && screen.getAllDisplays().some(({ workArea: a }) =>
      r.x + r.width / 2 > a.x && r.x + r.width / 2 < a.x + a.width && r.y >= a.y - 10 && r.y < a.y + a.height - 60);
    janela = new BrowserWindow({
      show: false, width: 1500, height: 940, ...(cabe ? r : {}), minWidth: 820, minHeight: 520, title: 'Trama', icon: join(RECURSOS, process.platform === 'win32' ? 'icone.ico' : 'icone.png'),
      backgroundColor: nativeTheme.shouldUseDarkColors ? '#1b1c1f' : '#e4e5e8',
      titleBarStyle: 'hidden', titleBarOverlay: barra(),
      webPreferences: { preload: join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, backgroundThrottling: false, offscreen: oculto },
    });
    if (!oculto) {
      nativeTheme.on('updated', () => janela?.setTitleBarOverlay(barra()));
      janela.once('ready-to-show', () => { if (preferencias.maximizada) janela?.maximize(); janela?.show(); });
      janela.on('close', () => {
        preferencias.janela = janela!.getNormalBounds();
        preferencias.maximizada = janela!.isMaximized();
        gravarPreferencias();
      });
    }
    janela.removeMenu();
    // Pastas criadas, renomeadas ou apagadas no Explorador aparecem ao voltar para o app.
    janela.on('focus', () => {
      encerrarNos(ws.esquecerSumidos());
      avisarPanorama();
    });
    janela.webContents.setWindowOpenHandler(({ url: u }) => {
      if (/^https?:/.test(u)) void shell.openExternal(u);
      return { action: 'deny' };
    });
    janela.webContents.on('will-navigate', e => { if (e.url !== janela!.webContents.getURL()) e.preventDefault(); });
    await janela.loadFile(join(__dirname, 'index.html'));
  });
}
