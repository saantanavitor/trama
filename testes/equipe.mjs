// Confere, com Claude real e janela oculta, se o orquestrador monta e encerra a equipe sozinho.
// Uso: node testes/equipe.mjs <pasta raiz dos workspaces, já confiável no Claude Code> <pasta para dados e imagens>
import { _electron } from 'playwright-core';
import electron from 'electron';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const [pasta, saida] = process.argv.slice(2, 4).map(p => resolve(p));
mkdirSync(saida, { recursive: true });
const passo = t => console.log(new Date().toISOString().slice(11, 19), t);
const app = await _electron.launch({ executablePath: electron, args: ['.'], colorScheme: 'dark', env: {
  ...process.env, TRAMA_OCULTO: '1', TRAMA_ARGS_CLAUDE: '--no-chrome', TRAMA_HOME: join(saida, 'casa'), TRAMA_RAIZ: pasta,
} });
const pag = await app.firstWindow();
pag.on('pageerror', e => console.log('[erro]', e.message));
await app.evaluate(({ BrowserWindow, nativeTheme }) => {
  nativeTheme.themeSource = 'dark';
  const j = BrowserWindow.getAllWindows()[0];
  j.setSize(1600, 950);
  j.webContents.on('paint', (_, __, imagem) => { globalThis.ultimaImagem = imagem; });
});
async function foto(nome) {
  const png = await app.evaluate(async ({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].webContents.invalidate();
    await new Promise(ok => setTimeout(ok, 250));
    return globalThis.ultimaImagem.toPNG().toString('base64');
  });
  writeFileSync(join(saida, `${nome}.png`), Buffer.from(png, 'base64'));
}
const quadro = () => JSON.parse(readFileSync(join(pasta, 'Meu workspace', '.trama', 'quadro.json'), 'utf8'));
const estado = (e, timeout) => pag.waitForFunction(x => document.querySelector('.no[aria-label="Orquestrador"]')?.dataset.estado === x, e, { timeout });
async function pedir(texto) {
  await pag.locator('.no[aria-label="Orquestrador"] .xterm').click();
  await pag.keyboard.type(texto);
  await pag.waitForTimeout(500);
  await pag.keyboard.press('Enter');
  await estado('ocupado', 20000);
}
try {
  await pag.click('.vazio button');
  await estado('livre', 60000);
  passo('orquestrador criado com um clique');

  await pedir('Monte uma equipe com dois agentes, Sol e Lua. Ao mesmo tempo, peça a cada um um verso curto sobre o próprio nome. Eles não precisam usar arquivos. Junte os dois versos em uma nota chamada Poema, ligue o Sol a ela e me mostre o resultado. Não encerre ninguém ainda.');
  await pag.waitForFunction(() => document.querySelectorAll('.react-flow__node-agente').length === 3, null, { timeout: 120000 });
  passo('dois agentes criados pelo orquestrador');
  await pag.waitForSelector('.ver-conversa.ativa', { state: 'attached', timeout: 60000 });
  await pag.waitForTimeout(2500);
  await foto('1-trabalhando');
  await estado('livre', 240000);
  await pag.waitForTimeout(1200);
  await foto('2-pronto');
  let q = quadro();
  const id = n => q.nos.find(x => x.nome === n)?.id;
  const ligados = (a, b) => q.conexoes.some(c => [c.de, c.para].includes(id(a)) && [c.de, c.para].includes(id(b)));
  assert(ligados('Orquestrador', 'Sol') && ligados('Orquestrador', 'Lua') && ligados('Orquestrador', 'Poema') && ligados('Sol', 'Poema'), 'ligações');
  passo('nota: ' + JSON.stringify(await pag.locator('.no-nota textarea').inputValue()));
  passo('papel do Sol: ' + q.nos.find(x => x.nome === 'Sol').papel);

  // A equipe continua sendo montada com outro workspace na tela.
  await pedir('Crie mais um agente chamado Mar, peça um verso sobre o mar e, quando ele responder, encerre o Sol, a Lua e o Mar. Deixe a nota.');
  await pag.click('[aria-label="Novo workspace"]');
  await pag.fill('dialog input', 'B');
  await pag.keyboard.press('Enter');
  await pag.locator('.topo h1', { hasText: /^B$/ }).waitFor();
  await pag.waitForFunction(() => [...document.querySelectorAll('.agente')].some(a => a.textContent.startsWith('Mar')), null, { timeout: 120000 });
  passo('agente criado com outro workspace na tela');
  await pag.waitForFunction(() => !/Sol|Lua|Mar/.test(document.querySelector('.lateral').textContent), null, { timeout: 240000 });
  await pag.click('.workspace:has-text("Meu workspace")');
  await estado('livre', 120000);
  await pag.waitForTimeout(1200);
  q = quadro();
  assert.deepEqual(q.nos.map(n => n.nome).sort(), ['Orquestrador', 'Poema']);
  await foto('3-encerrados');
  passo('OK');
} catch (e) {
  console.log('FALHOU', e.message);
  await foto('falha').catch(() => {});
  process.exitCode = 1;
} finally {
  await app.close().catch(() => {});
}
