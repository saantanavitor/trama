// Confere, com Claude real e janela oculta, que o orquestrador carrega a skill trama:orquestrar
// e delega até um pedido pequeno, em vez de fazer sozinho.
// Uso: node testes/orquestrar.mjs <pasta raiz dos workspaces, já confiável no Claude Code> <pasta para dados e imagens>
import { _electron } from 'playwright-core';
import electron from 'electron';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const [pasta, saida] = process.argv.slice(2, 4).map(p => resolve(p));
mkdirSync(saida, { recursive: true });
const passo = t => console.log(new Date().toISOString().slice(11, 19), t);
const app = await _electron.launch({ executablePath: electron, args: ['.'], colorScheme: 'dark', env: {
  ...process.env, TRAMA_OCULTO: '1', TRAMA_ARGS_CLAUDE: '--no-chrome', TRAMA_HOME: join(saida, 'casa'), TRAMA_RAIZ: pasta,
} });
const pag = await app.firstWindow();
pag.on('pageerror', e => console.log('[erro]', e.message));
await app.evaluate(({ BrowserWindow }) => {
  const j = BrowserWindow.getAllWindows()[0];
  j.setSize(1600, 950);
  j.webContents.on('paint', (_, __, imagem) => { globalThis.ultimaImagem = imagem; });
});
const foto = async nome => {
  const png = await app.evaluate(async ({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].webContents.invalidate();
    await new Promise(ok => setTimeout(ok, 250));
    return globalThis.ultimaImagem.toPNG().toString('base64');
  });
  writeFileSync(join(saida, `${nome}.png`), Buffer.from(png, 'base64'));
};
const ORQ = '.no[aria-label="Orquestrador"]';
const estado = (e, timeout) => pag.waitForFunction(([s, x]) => document.querySelector(s)?.dataset.estado === x, [ORQ, e], { timeout });
const ws = join(pasta, 'Meu workspace');
let maxAgentes = 1;
const contar = setInterval(async () => {
  maxAgentes = Math.max(maxAgentes, await pag.locator('.react-flow__node-agente').count().catch(() => 0));
}, 500);

try {
  await pag.click('.vazio button');
  await estado('livre', 60000);
  await pag.locator(`${ORQ} .xterm`).click();
  await pag.keyboard.type('Cria um arquivo contador.html com uma página simples escrita "Olá, Trama" e um botão que conta os cliques.');
  await pag.waitForTimeout(400);
  await pag.keyboard.press('Enter');
  await estado('ocupado', 20000);
  await pag.waitForFunction(() => document.querySelectorAll('.react-flow__node-agente').length >= 2, null, { timeout: 180000 });
  passo('orquestrador criou agente');
  await pag.waitForTimeout(6000);
  await foto('1-trabalhando');
  await estado('livre', 400000);
  await pag.waitForTimeout(1500);
  await foto('2-pronto');
  assert(existsSync(join(ws, 'contador.html')), 'contador.html não foi criado');
  passo(`contador.html criado; até ${maxAgentes} agentes ao mesmo tempo`);

  // O que o orquestrador fez, pela conversa dele.
  const orq = JSON.parse(readFileSync(join(ws, '.trama', 'quadro.json'), 'utf8')).nos.find(n => n.nome === 'Orquestrador');
  const sessao = JSON.parse(readFileSync(join(ws, '.trama', 'sessoes.json'), 'utf8'))[orq.id];
  // O Claude abrevia nomes de pasta longos; acha a conversa pelo nome da sessão.
  const projetos = join(homedir(), '.claude', 'projects');
  const pastaDaConversa = readdirSync(projetos).find(d => existsSync(join(projetos, d, `${sessao}.jsonl`)));
  const usos = readFileSync(join(projetos, pastaDaConversa, `${sessao}.jsonl`), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))
    .filter(o => o.type === 'assistant').flatMap(o => o.message.content.filter(c => c.type === 'tool_use'));
  for (const u of usos) console.log('   ', u.name, JSON.stringify(u.input).slice(0, 150));
  assert(usos.some(u => u.name === 'Skill' && /orquestrar/.test(JSON.stringify(u.input))), 'não carregou a skill trama:orquestrar');
  passo('carregou a skill trama:orquestrar');
  assert(!usos.some(u => ['Edit', 'Write', 'NotebookEdit'].includes(u.name)), 'o orquestrador tentou editar arquivos');
  assert(!usos.some(u => /contador\.html/.test(u.input?.command ?? '') && /(>|Set-Content|Out-File|New-Item|sed -i|cat <<)/.test(u.input.command)), 'o orquestrador escreveu o arquivo pelo terminal');
  passo('orquestrador não executou o trabalho; delegou');
  passo('OK');
} catch (e) {
  console.log('FALHOU', e.message);
  await foto('falha').catch(() => {});
  process.exitCode = 1;
} finally {
  clearInterval(contar);
  await app.close().catch(() => {});
}
