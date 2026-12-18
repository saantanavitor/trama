// Confere, com Claude real e janela oculta, os limites de uso na barra do topo e embaixo da digitação.
// Uso: node testes/uso.mjs <pasta raiz dos workspaces, já confiável no Claude Code> <pasta para dados e imagens>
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
try {
  await pag.click('.vazio button');
  await estado('livre', 60000);
  await pag.locator(`${ORQ} .xterm`).click();
  await pag.keyboard.type('Responda só: oi');
  await pag.waitForTimeout(500);
  await pag.keyboard.press('Enter');
  await estado('ocupado', 20000);
  await estado('livre', 120000);
  await pag.waitForTimeout(3000);
  await pag.locator('.uso').waitFor({ timeout: 20000 });
  await pag.waitForFunction(s => /Sessão 5h/.test(document.querySelector(`${s} .xterm-rows`).innerText), ORQ, { timeout: 30000 });
  await foto('1-uso');
  const barra = await pag.locator('.uso').innerText();
  const terminal = (await pag.locator(`${ORQ} .xterm-rows`).innerText()).split('\n').filter(l => /Sessão 5h/.test(l)).join('\n');
  console.log('barra:', barra.replace(/\s+/g, ' '));
  console.log('terminal:', terminal);
  assert.match(barra, /Sessão 5h[\s\S]*\d+%[\s\S]*reseta em[\s\S]*Semana[\s\S]*\d+%/);
  assert.match(terminal, /Sessão 5h .*\d+% · reseta .*Semana .*\d+% · reseta/);
  const guardado = JSON.parse(readFileSync(join(saida, 'casa', 'uso.json'), 'utf8'));
  assert(guardado.cinco && guardado.sete, 'uso não foi guardado');
  passo('OK');
} catch (e) {
  console.log('FALHOU', e.message);
  await foto('falha').catch(() => {});
  process.exitCode = 1;
} finally {
  await app.close().catch(() => {});
}
