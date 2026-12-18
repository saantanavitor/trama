// Confere, com Claude real e janela oculta, que dá para selecionar e copiar com Ctrl+C um caminho e um link
// mostrados pelo Claude. Usa a área de transferência e devolve o conteúdo anterior no fim.
// Uso: node testes/copiar.mjs <pasta raiz dos workspaces, já confiável no Claude Code> <pasta para dados e imagens>
import { _electron } from 'playwright-core';
import electron from 'electron';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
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
const lerArea = () => app.evaluate(({ clipboard }) => clipboard.readText());
const CAMINHO = 'C:\\Users\\Usuário\\Documents\\Trama\\Novo teste\\cadastro-de-clientes-completo.tsx';
const LINK = 'https://github.com/exemplo/repositorio-de-teste/blob/main/src/componentes/formularios/cadastro.tsx#L120';

/** Arrasta do começo ao fim do texto procurado, como o usuário faria. */
async function selecionar(texto) {
  const [ini, fim] = await pag.evaluate(([s, t]) => {
    const linhas = [...document.querySelectorAll(`${s} .xterm-rows > div`)];
    const tela = linhas.map(l => l.textContent).join('\n');
    const pos = tela.lastIndexOf(t.slice(0, 20)); // a resposta do Claude vem depois do pedido
    if (pos < 0) return [null, null];
    // Posição real de um caractere na tela, medida com um Range.
    const ponto = (k, fimDoCaractere) => {
      for (const l of linhas) {
        const n = l.textContent.length;
        if (k < n) {
          const andar = document.createTreeWalker(l, NodeFilter.SHOW_TEXT);
          for (let no; (no = andar.nextNode());) {
            if (k < no.length) {
              const r = document.createRange();
              r.setStart(no, k); r.setEnd(no, k + 1);
              const c = r.getBoundingClientRect();
              return [fimDoCaractere ? c.right - 1 : c.left + 1, c.top + c.height / 2];
            }
            k -= no.length;
          }
        }
        k -= n + 1;
      }
    };
    let k = pos, achados = 0;
    while (achados < t.length && k < tela.length) { if (tela[k] === t[achados]) achados++; k++; }
    return [ponto(pos, false), ponto(k - 1, true)];
  }, [ORQ, texto]);
  assert(ini, `não achei na tela: ${texto}`);
  await pag.mouse.move(...ini);
  await pag.mouse.down();
  await pag.mouse.move(...fim, { steps: 8 });
  await pag.mouse.up();
}

await app.evaluate(async ({ clipboard }) => {
  const itens = await clipboard.read();
  globalThis.guardado = await Promise.all(itens.map(async i => Object.fromEntries(await Promise.all(i.types.map(async t => [t, await i.getType(t)])))));
});
try {
  await pag.click('.vazio button');
  await estado('livre', 60000);
  await pag.locator(`${ORQ} .xterm`).click();
  await pag.keyboard.type(`Responda só com estas duas linhas, exatamente assim, sem formatação: ${CAMINHO} e, na linha de baixo, ${LINK}`);
  await pag.waitForTimeout(400);
  await pag.keyboard.press('Enter');
  await estado('ocupado', 20000);
  await estado('livre', 120000);
  await pag.waitForTimeout(800);
  console.log('modo do mouse ligado pelo Claude:', await pag.locator(`${ORQ} .xterm.enable-mouse-events`).count() > 0);
  await foto('1-resposta');

  for (const [nome, texto] of [['caminho', CAMINHO], ['link', LINK]]) {
    await app.evaluate(({ clipboard }) => clipboard.writeText('vazio'));
    await selecionar(texto);
    await foto(`2-selecionado-${nome}`);
    await pag.keyboard.press('Control+C');
    await pag.waitForTimeout(500);
    const copiado = await lerArea();
    console.log(`${nome} copiado:`, JSON.stringify(copiado));
    assert.equal(copiado.trim(), texto);
    passo(`${nome} copiado inteiro`);
  }
  // Ctrl+C sem seleção continua interrompendo o Claude, não copia.
  assert.equal(await pag.locator(`${ORQ}`).getAttribute('data-estado'), 'livre');
  passo('OK');
} catch (e) {
  console.log('FALHOU', e.message);
  await foto('falha').catch(() => {});
  process.exitCode = 1;
} finally {
  await app.evaluate(async ({ clipboard, ClipboardItem }) => {
    if (globalThis.guardado?.length) await clipboard.write(globalThis.guardado.map(d => new ClipboardItem(d))); else clipboard.clear();
  }).catch(e => console.log('não consegui devolver a área de transferência:', e.message));
  await app.close().catch(() => {});
}
