// Confere, com Claude real e janela oculta, que a equipe trabalha sem pedir aprovação ao usuário
// e que Ctrl+V cola imagem. Usa a área de transferência e devolve o conteúdo anterior no fim.
// Uso: node testes/autonomia.mjs <pasta raiz dos workspaces, já confiável no Claude Code> <pasta para dados e imagens>
import { _electron } from 'playwright-core';
import electron from 'electron';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
const tela = nome => pag.locator(`.no[aria-label="${nome}"] .xterm-rows`).innerText();
const estado = (e, timeout) => pag.waitForFunction(x => document.querySelector('.no[aria-label="Orquestrador"]')?.dataset.estado === x, e, { timeout });
// Qualquer agente parado esperando o usuário reprova o teste.
const vigia = setInterval(async () => {
  const parados = await pag.locator('.no[data-estado="atencao"]').count().catch(() => 0);
  if (parados) { vigia.parou ??= true; await foto('pediu-aprovacao').catch(() => {}); }
}, 1000);

// Guarda a área de transferência do usuário.
await app.evaluate(async ({ clipboard }) => {
  const itens = await clipboard.read();
  globalThis.guardado = await Promise.all(itens.map(async i => Object.fromEntries(await Promise.all(i.types.map(async t => [t, await i.getType(t)])))));
});
try {
  await pag.click('.vazio button');
  await estado('livre', 60000);
  passo('orquestrador aberto');
  const ajustes = JSON.parse(readFileSync(join(saida, 'casa', 'claude-settings.json'), 'utf8'));
  assert.equal(ajustes.permissions.defaultMode, 'auto');

  // Ctrl+V com só uma imagem na área de transferência.
  await app.evaluate(async ({ clipboard, ClipboardItem }) => {
    const png = globalThis.ultimaImagem.resize({ width: 200 }).toPNG();
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);
  });
  await pag.locator('.no[aria-label="Orquestrador"] .xterm').click();
  await pag.keyboard.press('Control+V');
  await pag.waitForFunction(() => /\[Image #1\]/.test(document.querySelector('.no[aria-label="Orquestrador"] .xterm-rows').innerText), null, { timeout: 15000 })
    .catch(async e => { console.log(await tela('Orquestrador')); throw e; });
  passo('Ctrl+V colou a imagem');
  // Ctrl+V com texto continua colando texto.
  await app.evaluate(async ({ clipboard }) => { await clipboard.writeText('texto colado'); });
  await pag.keyboard.press('Control+V');
  await pag.waitForFunction(() => /texto colado/.test(document.querySelector('.no[aria-label="Orquestrador"] .xterm-rows').innerText), null, { timeout: 10000 });
  passo('Ctrl+V colou texto');
  await pag.keyboard.press('Control+C'); // limpa a entrada
  await pag.waitForTimeout(800);

  await pag.keyboard.type('Crie um agente chamado Arquivista. Peça a ele que crie o arquivo prova.txt nesta pasta com o texto ok, depois rode node -e "console.log(6*7)" e responda o resultado. Quando ele responder, encerre-o e me diga o número.');
  await pag.waitForTimeout(400);
  await pag.keyboard.press('Enter');
  await estado('ocupado', 20000);
  await pag.waitForFunction(() => document.querySelectorAll('.react-flow__node-agente').length === 2, null, { timeout: 120000 });
  passo('Arquivista criado');
  await pag.waitForTimeout(4000);
  await foto('1-trabalhando');
  await pag.waitForFunction(() => document.querySelectorAll('.react-flow__node-agente').length === 1, null, { timeout: 300000 });
  await estado('livre', 120000);
  await foto('2-pronto');
  assert.equal(readFileSync(join(pasta, 'Meu workspace', 'prova.txt'), 'utf8').trim(), 'ok');
  assert.match(await tela('Orquestrador'), /42/);
  assert(!vigia.parou, 'algum agente parou pedindo algo ao usuário');
  passo('equipe trabalhou sem pedir aprovação: arquivo criado, comando rodado, 42');
  passo('OK');
} catch (e) {
  console.log('FALHOU', e.message);
  await foto('falha').catch(() => {});
  process.exitCode = 1;
} finally {
  clearInterval(vigia);
  await app.evaluate(async ({ clipboard, ClipboardItem }) => {
    if (globalThis.guardado?.length) await clipboard.write(globalThis.guardado.map(d => new ClipboardItem(d))); else clipboard.clear();
  }).catch(e => console.log('não consegui devolver a área de transferência:', e.message));
  await app.close().catch(() => {});
}
