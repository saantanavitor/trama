// Confere, com Claude real e janela oculta, que colar um texto grande vira [Pasted text #1 +N lines] na
// entrada do Claude, como num terminal comum. Usa a área de transferência e devolve o conteúdo anterior.
// Uso: node testes/colar-grande.mjs <pasta raiz dos workspaces> <pasta para dados e imagens>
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
  // Guarda a área de transferência do usuário e põe nela um texto grande.
  await app.evaluate(async ({ clipboard }) => {
    const itens = await clipboard.read();
    globalThis.guardado = await Promise.all(itens.map(async i => Object.fromEntries(await Promise.all(i.types.map(async t => [t, await i.getType(t)])))));
    await clipboard.writeText(Array.from({ length: 15 }, (_, i) => `linha ${i + 1} do texto colado para conferir o resumo`).join('\n'));
  });
  await pag.keyboard.press('Control+V');
  await pag.waitForTimeout(2500);
  await foto('colado');
  const t = await tela();
  console.log(t.split('\n').slice(-12).join('\n'));
  assert.match(t, /\[Pasted text #1 \+1[45] lines\]/, 'o texto não virou [Pasted text]');
  assert.doesNotMatch(t, /linha 7 do texto/, 'o texto apareceu inteiro');
  passo('colagem grande virou [Pasted text #1 ...]');
  // Ctrl+Shift+V passa pelo colar do navegador: também tem de virar resumo.
  await pag.keyboard.press('Escape'); await pag.keyboard.press('Control+C'); await pag.waitForTimeout(800);
  await app.evaluate(async ({ clipboard }, k) => { await clipboard.writeText(Array.from({ length: 15 }, (_, i) => `outra ${k} ${i}`).join('\n')); }, 2);
  await pag.keyboard.press('Control+Shift+V');
  await pag.waitForFunction(() => /\[Pasted text #2 \+1[45] lines\]/.test(document.querySelector('.no[aria-label="Orquestrador"] .xterm-rows').innerText), null, { timeout: 10000 });
  passo('Ctrl+Shift+V também');
  await pag.keyboard.press('Escape'); await pag.keyboard.press('Control+C'); await pag.waitForTimeout(800);
  await app.evaluate(async ({ clipboard }, k) => { await clipboard.writeText(Array.from({ length: 15 }, (_, i) => `outra ${k} ${i}`).join('\n')); }, 3);
  await pag.keyboard.press('Shift+Insert');
  await pag.waitForFunction(() => /\[Pasted text #3 \+1[45] lines\]/.test(document.querySelector('.no[aria-label="Orquestrador"] .xterm-rows').innerText), null, { timeout: 10000 });
  passo('Shift+Insert também');
  // Texto curto continua aparecendo como texto.
  await pag.keyboard.press('Control+C'); await pag.waitForTimeout(800);
  await app.evaluate(async ({ clipboard }) => { await clipboard.writeText('curtinho'); });
  await pag.keyboard.press('Control+V');
  await pag.waitForFunction(() => /❯\s*curtinho/.test(document.querySelector('.no[aria-label="Orquestrador"] .xterm-rows').innerText), null, { timeout: 10000 });
  passo('colagem curta continua como texto');
  passo('OK');
} catch (e) {
  console.log('FALHOU', e.message);
  console.log(await tela().catch(() => ''));
  await foto('falha').catch(() => {});
  process.exitCode = 1;
} finally {
  await app.evaluate(async ({ clipboard, ClipboardItem }) => {
    if (globalThis.guardado?.length) await clipboard.write(globalThis.guardado.map(d => new ClipboardItem(d))); else clipboard.clear();
  }).catch(e => console.log('não consegui devolver a área de transferência:', e.message));
  await app.close().catch(() => {});
}
