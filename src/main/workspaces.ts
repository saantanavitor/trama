import { randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { NOME_ORQUESTRADOR, PAPEL_ORQUESTRADOR } from '../papeis.ts';
import type { Conexao, Mudanca, NoSalvo, Quadro, Troca } from '../tipos.ts';

export function gravar(caminho: string, texto: string) {
  writeFileSync(caminho + '.tmp', texto);
  renameSync(caminho + '.tmp', caminho);
}
export function lerJson<T>(caminho: string, padrao: T): T {
  if (!existsSync(caminho)) return padrao;
  try { return JSON.parse(readFileSync(caminho, 'utf8')); } catch {
    renameSync(caminho, `${caminho}.corrompido-${Date.now()}`);
    return padrao;
  }
}

/** Só move se o destino ainda não existe, para nunca misturar nem sobrescrever dados. */
export function migrarPasta(antiga: string, nova: string): boolean {
  if (!existsSync(antiga) || existsSync(nova)) return false;
  renameSync(antiga, nova);
  return true;
}

/**
 * O Claude Code guarda as conversas em uma pasta com o nome do diretório de trabalho. Quando ele muda de nome,
 * copiamos as dos nossos agentes. Se esse formato mudar um dia, o agente só começa uma conversa nova.
 */
export function levarConversas(antiga: string, nova: string) {
  const projetos = join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'projects');
  const pastaDe = (p: string) => join(projetos, p.replace(/[^a-zA-Z0-9]/g, '-'));
  const dados = ['.trama', '.palco'].map(d => join(nova, d, 'sessoes.json')).find(existsSync);
  if (!dados || pastaDe(nova).length - projetos.length > 200) return; // o Claude abrevia nomes mais longos que isso
  try {
    for (const sessao of Object.values(lerJson<Record<string, string>>(dados, {}))) {
      const origem = join(pastaDe(antiga), `${sessao}.jsonl`), destino = join(pastaDe(nova), `${sessao}.jsonl`);
      if (!/^[\w-]+$/.test(sessao) || !existsSync(origem) || existsSync(destino)) continue;
      mkdirSync(pastaDe(nova), { recursive: true });
      copyFileSync(origem, destino);
    }
  } catch (e) { console.error('Não foi possível levar as conversas:', e); }
}

export interface Workspace {
  nome: string;
  pasta: string;
  quadro: Quadro;
  /** Conversa do Claude de cada agente, para retomar ao reabrir. Só entra aqui depois do primeiro prompt. */
  sessoes: Record<string, string>;
  trocas: Troca[];
  /** Mudanças feitas por agentes que a tela ainda não incorporou. */
  pendente: Mudanca;
  relogio?: NodeJS.Timeout;
}
const LIMITE_TROCAS = 200;

/**
 * Cada workspace é uma pasta dentro da raiz. O canvas e as notas ficam em `.trama`, dentro dela,
 * então renomear, copiar ou apagar a pasta pelo Explorador simplesmente funciona.
 */
export class Workspaces {
  private abertos = new Map<string, Workspace>();
  constructor(readonly raiz: string) { mkdirSync(raiz, { recursive: true }); }

  listar(): string[] {
    mkdirSync(this.raiz, { recursive: true });
    return readdirSync(this.raiz, { withFileTypes: true })
      .filter(d => d.isDirectory() && !d.name.startsWith('.')).map(d => d.name)
      .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
  }

  /**
   * O nome mostrado fica em .trama/nome.txt; a pasta nunca muda depois de criada.
   * Renomear a pasta faria o Claude tratar o workspace como outro projeto: reiniciaria
   * os agentes e voltaria a perguntar se pode confiar na pasta.
   */
  titulo(nome: string): string {
    try { return readFileSync(join(this.raiz, nome, '.trama', 'nome.txt'), 'utf8').trim() || nome; } catch { return nome; }
  }
  private limpar(desejado: string, menos?: string): string {
    const titulo = desejado.trim().replace(/\s+/g, ' ');
    if (!titulo) throw new Error('Dê um nome ao workspace.');
    if (titulo.length > 60) throw new Error('Use um nome com até 60 caracteres.');
    if (/[\x00-\x1f]/.test(titulo)) throw new Error('O nome não pode ter caracteres de controle.');
    if (this.listar().some(n => n !== menos && this.titulo(n).toLowerCase() === titulo.toLowerCase())) throw new Error('Já existe um workspace com esse nome.');
    return titulo;
  }
  /** Cria a pasta com um nome aceito pelo Windows, perto do título, e devolve o nome da pasta. */
  criar(desejado: string): string {
    const titulo = this.limpar(desejado);
    let base = titulo.replace(/[<>:"/\\|?*%]/g, ' ').replace(/\s+/g, ' ').replace(/^[\s.]+|[\s.]+$/g, '');
    if (!base || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(base)) base = 'Workspace';
    const usados = new Set(this.listar().map(n => n.toLowerCase()));
    let nome = base;
    for (let i = 2; usados.has(nome.toLowerCase()); i++) nome = `${base} ${i}`;
    mkdirSync(join(this.raiz, nome, '.trama'), { recursive: true });
    if (nome !== titulo) writeFileSync(join(this.raiz, nome, '.trama', 'nome.txt'), titulo);
    return nome;
  }
  /** Só troca o nome mostrado: a pasta, os agentes e as conversas continuam como estão. */
  renomear(nome: string, desejado: string) {
    if (!this.listar().includes(nome)) throw new Error('Esse workspace não existe mais.');
    const titulo = this.limpar(desejado, nome);
    mkdirSync(join(this.raiz, nome, '.trama'), { recursive: true });
    if (titulo === nome) rmSync(join(this.raiz, nome, '.trama', 'nome.txt'), { force: true });
    else writeFileSync(join(this.raiz, nome, '.trama', 'nome.txt'), titulo);
  }

  /** Grava e esquece um workspace; devolve os ids dos nós dele. */
  fechar(nome: string): string[] {
    const w = this.abertos.get(nome);
    if (!w) return [];
    if (w.relogio) this.gravarQuadro(w);
    this.abertos.delete(nome);
    return w.quadro.nos.map(n => n.id);
  }

  abrir(nome: string): Workspace {
    if (!this.listar().includes(nome)) throw new Error('Esse workspace não existe mais.');
    const aberto = this.abertos.get(nome);
    if (aberto) return aberto;
    const pasta = join(this.raiz, nome);
    migrarPasta(join(pasta, '.palco'), join(pasta, '.trama'));
    mkdirSync(join(pasta, '.trama', 'notas'), { recursive: true });
    const w: Workspace = {
      nome, pasta,
      quadro: lerJson<Quadro>(join(pasta, '.trama', 'quadro.json'), { nos: [], conexoes: [] }),
      sessoes: lerJson(join(pasta, '.trama', 'sessoes.json'), {}),
      pendente: { nos: [], conexoes: [], removidos: [] },
      // O que ficou sem resposta foi interrompido quando o app fechou.
      trocas: lerJson<Troca[]>(join(pasta, '.trama', 'conversas.json'), [])
        .map(t => (t.resposta === undefined ? { ...t, falhou: true, resposta: 'Interrompido ao fechar o app.' } : t)),
    };
    this.trocarNomesAntigos(w);
    this.separarCopias(w);
    this.abertos.set(nome, w);
    return w;
  }

  /** Versões antigas batizavam os agentes com nomes de pessoas. */
  private trocarNomesAntigos(w: Workspace) {
    const antigos = /^(Ana|Beto|Caio|Dora|Enzo|Flora|Gil|Helena|Ivo|Júlia)$/;
    for (const n of w.quadro.nos) {
      if (n.tipo !== 'agente' || n.papel || n.criadoPor || !antigos.test(n.nome)) continue;
      const temOrquestrador = w.quadro.nos.some(x => x.nome === NOME_ORQUESTRADOR);
      n.nome = this.novoNo(w, 'agente', temOrquestrador ? 'Agente' : NOME_ORQUESTRADOR).nome;
      if (!temOrquestrador) n.papel = PAPEL_ORQUESTRADOR;
      this.agendar(w);
    }
  }

  /** Uma pasta copiada no Explorador traz os mesmos identificadores; damos novos para não dividir terminais. */
  private separarCopias(w: Workspace) {
    const trocas = new Map(w.quadro.nos.filter(n => this.dono(n.id)).map(n => [n.id, randomUUID() as string]));
    if (!trocas.size) return;
    for (const n of w.quadro.nos) {
      const novo = trocas.get(n.id);
      if (!novo) continue;
      const nota = this.arquivoNota(w, n.id);
      if (existsSync(nota)) renameSync(nota, this.arquivoNota(w, novo));
      delete w.sessoes[n.id];
      n.id = novo;
      if (n.criadoPor) n.criadoPor = trocas.get(n.criadoPor) ?? n.criadoPor;
    }
    for (const c of w.quadro.conexoes) {
      c.de = trocas.get(c.de) ?? c.de;
      c.para = trocas.get(c.para) ?? c.para;
    }
    this.gravarQuadro(w);
    this.gravarSessoes(w);
  }

  todosAbertos() { return [...this.abertos.values()]; }
  dono(id: string) { return this.todosAbertos().find(w => w.quadro.nos.some(n => n.id === id)); }
  no(id: string): NoSalvo | undefined { return this.dono(id)?.quadro.nos.find(n => n.id === id); }

  /** Recebe o quadro da tela. Se faltar algo que um agente acabou de mudar, devolve a mudança para reenviar. */
  salvar(nome: string, quadro: Quadro): Mudanca | undefined {
    const w = this.abertos.get(nome);
    if (!w) return;
    const p = w.pendente;
    const tem = (lista: { id: string }[], id: string) => lista.some(x => x.id === id);
    p.nos = p.nos.filter(n => !tem(quadro.nos, n.id));
    p.conexoes = p.conexoes.filter(c => !tem(quadro.conexoes, c.id));
    p.removidos = p.removidos.filter(id => tem(quadro.nos, id));
    w.quadro = this.somar(quadro, p);
    this.agendar(w);
    return p.nos.length || p.conexoes.length || p.removidos.length ? p : undefined;
  }
  private somar(q: Quadro, m: Mudanca): Quadro {
    const fora = new Set(m.removidos);
    return {
      ...q,
      nos: [...q.nos, ...m.nos].filter(n => !fora.has(n.id)),
      conexoes: [...q.conexoes, ...m.conexoes].filter(c => !fora.has(c.de) && !fora.has(c.para)),
    };
  }
  private agendar(w: Workspace) { w.relogio ??= setTimeout(() => this.gravarQuadro(w), 500); }

  /** Aplica uma mudança pedida por um agente, mesmo que o workspace não esteja na tela. */
  mudar(w: Workspace, m: Mudanca) {
    w.quadro = this.somar(w.quadro, m);
    w.pendente.nos.push(...m.nos);
    w.pendente.conexoes.push(...m.conexoes);
    this.esquecerNos(w, m.removidos);
    w.pendente.removidos.push(...m.removidos);
    this.agendar(w);
  }
  private esquecerNos(w: Workspace, ids: string[]) {
    w.pendente.nos = w.pendente.nos.filter(n => !ids.includes(n.id));
    w.pendente.conexoes = w.pendente.conexoes.filter(c => !ids.includes(c.de) && !ids.includes(c.para));
  }
  /** O usuário fechou o nó na tela antes de ela devolver o quadro salvo. */
  fechadoPeloUsuario(id: string) {
    const w = this.dono(id);
    if (w) this.esquecerNos(w, [id]);
  }

  novoNo(w: Workspace, tipo: NoSalvo['tipo'], desejado: string, extra: Partial<NoSalvo> = {}): NoSalvo {
    const base = desejado.replace(/["\[\]\x00-\x1f]/g, '').trim().slice(0, 40) || (tipo === 'nota' ? 'Nota' : 'Agente');
    const nomes = new Set(w.quadro.nos.map(n => n.nome.toLowerCase()));
    let nome = base;
    for (let i = 2; nomes.has(nome.toLowerCase()); i++) nome = `${base} ${i}`;
    const cores = new Set(w.quadro.nos.filter(n => n.tipo === 'agente').map(n => n.cor ?? 0));
    let cor = 0;
    while (cores.has(cor)) cor++;
    const x = Math.max(0, ...w.quadro.nos.map(n => n.x + n.largura + 52));
    const y = w.quadro.nos.length ? Math.min(...w.quadro.nos.map(n => n.y)) : 0;
    const [largura, altura] = tipo === 'nota' ? [280, 240] : [640, 440];
    return { id: randomUUID(), tipo, nome, x, y, largura, altura, cor, ...extra };
  }
  conexao(de: string, para: string): Conexao { return { id: randomUUID(), de, para }; }

  private gravarEm(w: Workspace, arquivo: string, dados: unknown) {
    // Se a pasta foi renomeada ou apagada com o app aberto, não a recriamos.
    if (existsSync(join(w.pasta, '.trama'))) gravar(join(w.pasta, '.trama', arquivo), JSON.stringify(dados, null, 2));
  }
  private gravarQuadro(w: Workspace) {
    clearTimeout(w.relogio);
    w.relogio = undefined;
    this.gravarEm(w, 'quadro.json', w.quadro);
  }
  gravarSessoes(w: Workspace) { this.gravarEm(w, 'sessoes.json', w.sessoes); }
  registrarTroca(t: Troca) {
    const w = this.dono(t.de);
    if (!w) return;
    if (!w.trocas.includes(t)) w.trocas = [...w.trocas, t].slice(-LIMITE_TROCAS);
    this.gravarEm(w, 'conversas.json', w.trocas);
  }
  gravarPendentes() { for (const w of this.todosAbertos()) if (w.relogio) this.gravarQuadro(w); }

  /** Esquece workspaces cuja pasta sumiu e devolve os ids dos nós que havia neles. */
  esquecerSumidos(): string[] {
    const existentes = new Set(this.listar());
    return this.todosAbertos().filter(w => !existentes.has(w.nome)).flatMap(w => {
      clearTimeout(w.relogio);
      this.abertos.delete(w.nome);
      return w.quadro.nos.map(n => n.id);
    });
  }

  private arquivoNota(w: Workspace, id: string) {
    if (!/^[\w-]+$/.test(id)) throw new Error('Identificador inválido.');
    return join(w.pasta, '.trama', 'notas', `${id}.md`);
  }
  lerNota(id: string) {
    const w = this.dono(id);
    return w && existsSync(this.arquivoNota(w, id)) ? readFileSync(this.arquivoNota(w, id), 'utf8') : '';
  }
  escreverNota(id: string, texto: string) {
    const w = this.dono(id);
    if (w && existsSync(w.pasta)) gravar(this.arquivoNota(w, id), texto);
  }
  descartarNota(id: string) {
    const w = this.dono(id);
    if (!w || !existsSync(this.arquivoNota(w, id))) return;
    const lixeira = join(w.pasta, '.trama', 'lixeira');
    mkdirSync(lixeira, { recursive: true });
    renameSync(this.arquivoNota(w, id), join(lixeira, `${id}.md`));
  }
}
