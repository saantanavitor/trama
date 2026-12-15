// Confere com o Claude Code real, mesmo deslogado, que um pedido feito em um terminal comum
// é entregue e enviado no Claude. Também confere a seleção de texto com o canvas em zoom.
// Uso: node testes/entrega-real.mjs <pasta raiz, já confiável no Claude Code> <pasta para dados e imagens>
import { _electron } from 'playwright-core';
import electron from 'electron';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [pasta, saida] = process.argv.slice(2);
const casa = join(saida, 'casa');
const dados = join(pasta, 'Entrega', '.trama');
mkdirSync(dados, { recursive: true });
writeFileSync(join(dados, 'quadro.json'), JSON.stringify({
  nos: [
    { id: 't1', tipo: 'terminal', nome: 'Shell', x: 0, y: 0, largura: 860, altura: 560 },
    { id: 'a1', tipo: 'agente', nome: 'Beto', x: 960, y: 0, largura: 860, altura: 560 },
  ],
  conexoes: [{ id: 'c1', de: 't1', para: 'a1' }],
  auto: false,
  visao: { x: 40, y: 60, zoom: 0.75 },
}));
const app = await _electron.launch({ executablePath: electron, args: ['.'], env: { ...process.env, TRAMA_OCULTO: '1', TRAMA_HOME: casa, TRAMA_RAIZ: pasta, TRAMA_ARGS_CLAUDE: '--no-chrome' } });
const pag = await app.firstWindow();
try {
  const shell = pag.locator('.react-flow__node-terminal');
  const beto = pag.locator('.react-flow__node-agente');
  await beto.locator('.no[data-estado="livre"]').waitFor({ timeout: 60000 });
  await pag.waitForTimeout(2000);
  await shell.locator('.xterm').click();
  await pag.keyboard.type('trama list; trama ask "Beto" ("responda só ok. linha com acentuação. " * 60)');
  await pag.keyboard.press('Enter');
  await pag.waitForTimeout(12000);
  console.log('SHELL:\n' + (await shell.locator('.xterm-rows').innerText()).trim());
  console.log('BETO:\n' + (await beto.locator('.xterm-rows').innerText()).trim().slice(-900));

  // Clique duplo em uma palavra conhecida, com zoom 0.75, e cópia.
  await pag.keyboard.type("function prompt { '> ' }; cls"); // a linha não pode quebrar no meio do texto procurado
  await pag.keyboard.press('Enter');
  await pag.waitForTimeout(800);
  await pag.keyboard.type('echo alfa beta gama');
  await pag.waitForTimeout(800);
  const alvo = await shell.locator('.xterm-rows').evaluate(el => {
    const linha = [...el.children].reverse().find(l => l.textContent.includes('echo alfa beta'));
    const c = linha.getBoundingClientRect(), tela = el.getBoundingClientRect();
    const celula = document.querySelector('.react-flow__node-terminal .xterm-screen').getBoundingClientRect().width;
    return { y: c.top + c.height / 2, x0: tela.left, celula, col: linha.textContent.indexOf('beta') + 2 };
  });
  const colunas = await app.evaluate(() => 0).then(() => shell.locator('.xterm-rows > div').first().evaluate(() => {
    const m = document.querySelector('.react-flow__node-terminal .xterm-char-measure-element');
    return m.getBoundingClientRect().width / m.textContent.length;
  }));
  await pag.mouse.dblclick(alvo.x0 + alvo.col * colunas, alvo.y);
  await pag.keyboard.press('Control+c');
  await pag.waitForTimeout(300);
  console.log('SELEÇÃO:', JSON.stringify(await app.evaluate(({ clipboard }) => clipboard.readText())));
} finally {
  await app.close();
}
