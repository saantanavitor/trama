// Confere, com Claude real e janela oculta, que a seta para a esquerda com o campo vazio não manda a
// conversa para segundo plano (a tela de agentes do Claude Code), o que deixava o terminal vazio.
// Uso: node testes/seta.mjs <pasta raiz dos workspaces> <pasta para dados e imagens>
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
const tela = () => pag.locator('.no[aria-label="Orquestrador"] .xterm-rows').innerText();
const estado = (e, timeout) => pag.waitForFunction(x => document.querySelector('.no[aria-label="Orquestrador"]')?.dataset.estado === x, e, { timeout });
try {
  await pag.click('.vazio button');
  // Pasta de teste nova: aceita a pergunta de confiança, se vier.
  const inicio = Date.now();
  while (Date.now() - inicio < 60000) {
    const t = await tela().catch(() => '');
    if (/trust this folder/i.test(t)) { await pag.locator('.no[aria-label="Orquestrador"] .xterm').click(); await pag.keyboard.press('Enter'); }
    if (await pag.locator('.no[aria-label="Orquestrador"][data-estado="livre"]').count()) break;
    await pag.waitForTimeout(1000);
  }
  await estado('livre', 30000);
  for (const arq of ['claude-settings.json', 'claude-settings-orquestrador.json'])
    assert.equal(JSON.parse(readFileSync(join(saida, 'casa', arq), 'utf8')).disableAgentView, true, arq);
  passo('orquestrador aberto, tela de agentes desligada nos ajustes');

  await pag.locator('.no[aria-label="Orquestrador"] .xterm').click();
  await pag.keyboard.type('Responda apenas com a palavra abacaxi-roxo, sem usar ferramentas.');
  await pag.waitForTimeout(500);
  await pag.keyboard.press('Enter');
  await pag.waitForFunction(() => /abacaxi-roxo[\s\S]*abacaxi-roxo/.test(document.querySelector('.no[aria-label="Orquestrador"] .xterm-rows').innerText), null, { timeout: 120000 });
  await estado('livre', 60000);
  passo('conversa com uma resposta');

  for (let i = 0; i < 3; i++) { await pag.keyboard.press('ArrowLeft'); await pag.waitForTimeout(700); }
  await pag.waitForTimeout(3000);
  await foto('depois-da-seta');
  const t = await tela();
  assert.doesNotMatch(t, /Backgrounding|Cannot open agents|describe a task for a new session|Needs input|awaiting input/i, 'a seta abriu a tela de agentes');
  assert.match(t, /abacaxi-roxo[\s\S]*abacaxi-roxo/, 'a conversa sumiu do terminal');
  passo('seta para a esquerda não mexeu na conversa');
  passo('OK');
} catch (e) {
  console.log('FALHOU', e.message);
  console.log(await tela().catch(() => ''));
  await foto('falha').catch(() => {});
  process.exitCode = 1;
} finally {
  await app.close().catch(() => {});
}
