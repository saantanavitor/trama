// Usa o app de verdade, com a janela oculta, e confere o fluxo principal.
// Uso: node testes/ponta-a-ponta.mjs <pasta raiz dos workspaces, já confiável no Claude Code> <pasta para dados e imagens> [--falso] [--claro]
// Com --falso, usa agentes simulados e não precisa de conta. Sem ele, usa Claudes reais.
import { _electron } from 'playwright-core';
import electron from 'electron';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';

const [pasta, saida] = process.argv.slice(2, 4).map(p => resolve(p));
const falso = process.argv.includes('--falso'), claro = process.argv.includes('--claro');
const PATH = (falso ? resolve('testes/falso') + delimiter : '') + process.env.PATH;
mkdirSync(saida, { recursive: true });

const passo = t => console.log(new Date().toISOString().slice(11, 19), t);
async function abrirApp() {
  const app = await _electron.launch({ executablePath: electron, args: ['.'], colorScheme: claro ? 'light' : 'dark', env: {
    ...process.env, PATH, TRAMA_OCULTO: '1', TRAMA_ARGS_CLAUDE: falso ? '' : '--no-chrome', TRAMA_HOME: join(saida, 'casa'), TRAMA_RAIZ: pasta,
  } });
  const pag = await app.firstWindow();
  if (await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some(w => w.isVisible()))) {
    await app.close();
    throw new Error('A janela de teste ficou visível.');
  }
  await app.evaluate(({ BrowserWindow, nativeTheme }, tema) => {
    nativeTheme.themeSource = tema;
    BrowserWindow.getAllWindows()[0].setSize(1500, 900);
    BrowserWindow.getAllWindows()[0].webContents.on('paint', (_, __, imagem) => { globalThis.ultimaImagem = imagem; });
  }, claro ? 'light' : 'dark');
  pag.on('console', m => { if (m.type() === 'error') console.log('[console]', m.text()); });
  pag.on('pageerror', e => console.log('[erro]', e.message));
  return { app, pag };
}
let { app, pag } = await abrirApp();
async function foto(nome) {
  const png = await app.evaluate(async ({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].webContents.invalidate();
    await new Promise(ok => setTimeout(ok, 250));
    return globalThis.ultimaImagem.toPNG().toString('base64');
  });
  writeFileSync(join(saida, `${nome}.png`), Buffer.from(png, 'base64'));
}
/** Move as conversas do Claude para onde estariam se a pasta sempre tivesse o nome antigo. */
/** Move as conversas do Claude junto com a pasta. Devolve false se o caminho for longo demais: o Claude abrevia o nome dessas pastas. */
function levar(de, para) {
  const dir = p => join(homedir(), '.claude', 'projects', p.replace(/[^a-zA-Z0-9]/g, '-'));
  if (!existsSync(dir(de))) return false;
  mkdirSync(dir(para), { recursive: true });
  for (const f of readdirSync(dir(de)).filter(f => f.endsWith('.jsonl'))) renameSync(join(dir(de), f), join(dir(para), f));
  return true;
}
const no = nome => pag.locator(`.no[aria-label="${nome}"]`);
const livre = (nome, timeout = 60000) => pag.waitForFunction(n => document.querySelector(`.no[aria-label="${n}"]`)?.dataset.estado === 'livre', nome, { timeout });
const caixa = l => l.boundingBox();
const meio = b => [b.x + b.width / 2, b.y + b.height / 2];
async function arrastar(de, para) {
  await pag.mouse.move(...de);
  await pag.mouse.down();
  await pag.mouse.move((de[0] + para[0]) / 2, (de[1] + para[1]) / 2, { steps: 6 });
  await pag.mouse.move(...para, { steps: 6 });
  await pag.mouse.up();
}

try {
  // ---- criar workspace
  const adicionar = async o => { await pag.click('.ferramentas button'); await pag.click(`.menu button:has-text("${o}")`); };
  const rebatizar = async (de, para) => {
    await no(de).locator('.nome').click();
    await pag.keyboard.type(para);
    await pag.keyboard.press('Enter');
    await no(para).waitFor();
  };
  await pag.waitForSelector('.vazio button');
  await pag.waitForTimeout(500);
  await foto('01-inicio');
  assert.equal(await pag.locator('button').count(), 1);
  await pag.click('.vazio button');
  await livre('Orquestrador');
  await pag.waitForTimeout(500);
  await foto('02-orquestrador');
  assert(existsSync(join(pasta, 'Meu workspace')));
  await pag.click('[aria-label="Opções de Meu workspace"]', { force: true });
  await pag.click('.menu button:has-text("Renomear")');
  await pag.fill('dialog input', '   ');
  assert(await pag.locator('dialog button[type="submit"]').isDisabled(), 'nome em branco deve ser recusado');
  await pag.fill('dialog input', 'Padoca');
  await pag.keyboard.press('Enter');
  await pag.locator('.topo h1', { hasText: 'Padoca' }).waitFor();
  await livre('Orquestrador');
  assert(existsSync(join(pasta, 'Meu workspace')) && !existsSync(join(pasta, 'Padoca')), 'a pasta não deve mudar');
  await rebatizar('Orquestrador', 'Ana');
  await adicionar('Orquestrador');
  await rebatizar('Orquestrador', 'Beto');
  await pag.waitForTimeout(400);
  const [ha, hb] = [await caixa(no('Ana').locator('.react-flow__handle-right')), await caixa(no('Beto'))];
  await no('Ana').hover();
  await arrastar(meio(ha), [hb.x + 200, hb.y + 300]);
  await livre('Ana'); await livre('Beto');
  await pag.waitForTimeout(800);
  const [a1, b1] = [await caixa(no('Ana')), await caixa(no('Beto'))];
  assert(a1.width > 500 && b1.width > 500 && a1.x + a1.width < b1.x, 'agentes lado a lado');
  await foto('03-dois-agentes');
  passo('dois agentes livres, ocupando a tela');

  // ---- nota nova já ligada ao agente em foco
  await no('Ana').locator('.xterm').click();
  await adicionar('Nota');
  await no('Nota').waitFor();
  await pag.waitForTimeout(400);
  assert.equal(await pag.locator('.react-flow__edge').count(), 2);
  passo('nota criada e ligada');

  // ---- conversa
  await no('Ana').locator('.xterm').click();
  await pag.keyboard.type('Pergunte ao Beto quanto é 17 vezes 23 e peça para ele incluir a palavra girassol na resposta. Depois grave a resposta dele na nota conectada a você.');
  await pag.waitForTimeout(500);
  await pag.keyboard.press('Enter');
  await pag.waitForSelector('.ver-conversa.ativa', { state: 'attached', timeout: 90000 });
  await pag.click('.ver-conversa');
  await pag.waitForSelector('.esperando');
  await pag.waitForTimeout(500);
  await foto('04-conversando');
  await pag.waitForFunction(() => /391/.test(document.querySelector('.no-nota textarea').value), null, { timeout: 180000 });
  await livre('Ana'); await livre('Beto');
  assert.match(await pag.locator('.conversa .fala').nth(1).innerText(), /391/);
  await pag.waitForTimeout(500);
  await foto('05-conversa');
  await pag.click('.conversa [aria-label="Fechar conversa"]');
  passo('conversa e nota: ' + await pag.locator('.no-nota textarea').inputValue());

  // ---- ampliar, trocar pela lateral e voltar
  await no('Ana').locator('.cabecalho').dblclick({ position: { x: 300, y: 16 } });
  await pag.waitForTimeout(400);
  const grande = await caixa(no('Ana'));
  assert(grande.width > 1150, `ampliado: ${grande.width}`);
  await pag.click('.agente:has-text("Beto")');
  await pag.waitForTimeout(400);
  assert((await caixa(no('Beto'))).width > 1150);
  await foto('06-ampliado');
  await pag.click('.topo button:has-text("Voltar")');
  await pag.waitForTimeout(300);
  assert(Math.abs((await caixa(no('Beto'))).width - (await caixa(no('Ana'))).width) < 2);
  passo('ampliar e voltar');

  // ---- ligar: puxar do Beto e soltar em qualquer parte da nota
  await no('Beto').hover();
  const borda = await caixa(no('Beto').locator('.react-flow__handle-left'));
  const nota = await caixa(no('Nota'));
  await arrastar(meio(borda), [nota.x + nota.width * .6, nota.y + nota.height * .7]);
  await pag.waitForFunction(() => document.querySelectorAll('.react-flow__edge').length === 3);
  passo('ligação feita soltando sobre o item');

  // ---- mover com a mão desliga a arrumação; Organizar religa
  const cab = await caixa(no('Nota').locator('.cabecalho'));
  await arrastar([cab.x + 250, cab.y + 16], [cab.x + 330, cab.y - 160]);
  const org = pag.locator('.topo button:has-text("Organizar")');
  await org.waitFor();
  await pag.waitForTimeout(300);
  await foto('07-movido');
  await org.click();
  await org.waitFor({ state: 'detached' });
  await pag.waitForTimeout(300);
  assert(Math.abs((await caixa(no('Nota'))).y - nota.y) < 2);
  passo('mover e organizar');

  // ---- mais um agente, depois encerrar
  await adicionar('Orquestrador');
  await livre('Orquestrador');
  await pag.waitForTimeout(600);
  await foto('08-tres-agentes');
  await no('Orquestrador').locator('[aria-label="Fechar"]').click();
  await no('Orquestrador').locator('.confirmar').waitFor();
  await foto('09-confirmar');
  await no('Orquestrador').locator('.confirmar .perigo').click();
  await no('Orquestrador').waitFor({ state: 'detached' });

  // ---- segundo workspace
  await pag.click('[aria-label="Novo workspace"]');
  await pag.waitForTimeout(300);
  await foto('10-novo-workspace');
  await pag.fill('dialog input', 'Ação & café');
  await pag.keyboard.press('Enter');
  await pag.locator('.topo h1', { hasText: 'Ação & café' }).waitFor();
  await pag.waitForTimeout(300);
  await foto('10b-workspace-vazio');
  await pag.click('.agente:has-text("Ana")');
  await livre('Ana');
  passo('troca de workspace pela lateral');

  // ---- fechar e reabrir
  await pag.waitForTimeout(700);
  await app.close();
  ({ app, pag } = await abrirApp());
  await livre('Ana'); await livre('Beto');
  await pag.waitForTimeout(1500);
  assert.match(await pag.locator('.no-nota textarea').inputValue(), /391/);
  assert.equal(await pag.locator('.ver-conversa').innerText(), '1');
  await foto('11-reaberto');
  passo('reaberto com nota e conversa');

  // ---- renomear com agentes abertos e excluir o outro
  await pag.click('[aria-label="Opções de Padoca"]', { force: true });
  await pag.click('.menu button:has-text("Renomear")');
  // Renomear só troca o nome mostrado: nenhum agente reinicia e a pasta continua a mesma.
  await pag.evaluate(() => {
    globalThis.estados = [];
    new MutationObserver(() => document.querySelectorAll('.no').forEach(n => globalThis.estados.push(n.dataset.estado)))
      .observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-estado'] });
  });
  await pag.fill('dialog input', 'Nova');
  await pag.keyboard.press('Enter');
  await pag.locator('.topo h1', { hasText: 'Nova' }).waitFor({ timeout: 10000 });
  await pag.locator('.workspace', { hasText: 'Nova' }).waitFor();
  await pag.waitForTimeout(2500);
  await livre('Ana'); await livre('Beto');
  assert.deepEqual([...new Set(await pag.evaluate(() => globalThis.estados))].filter(e => e !== 'livre'), [], 'algum agente reiniciou');
  assert(existsSync(join(pasta, 'Meu workspace')) && !existsSync(join(pasta, 'Nova')) && !existsSync(join(pasta, 'Padoca')));
  if (!falso) {
    await no('Ana').locator('.xterm').click();
    await pag.waitForFunction(() => /391/.test(document.querySelector('.no[aria-label="Ana"] .xterm-rows').innerText), null, { timeout: 15000 });
  }
  passo('renomeado sem reiniciar agentes nem mudar a pasta');

  // ---- dados de quando o app se chamava Palco
  await pag.waitForTimeout(700);
  await app.close();
  renameSync(join(pasta, 'Meu workspace', '.trama'), join(pasta, 'Meu workspace', '.palco'));
  const antigas = [[pasta, join(dirname(pasta), 'Palco')], [join(saida, 'casa'), join(saida, '.palco')]];
  for (const [nova, antiga] of antigas) renameSync(nova, antiga);
  const conversasLevadas = !falso && levar(join(pasta, 'Meu workspace'), join(dirname(pasta), 'Palco', 'Meu workspace'));
  ({ app, pag } = await abrirApp());
  await livre('Ana'); await livre('Beto');
  assert(antigas.every(([nova, antiga]) => existsSync(nova) && !existsSync(antiga)));
  assert(existsSync(join(pasta, 'Meu workspace', '.trama')) && !existsSync(join(pasta, 'Meu workspace', '.palco')));
  await pag.locator('.workspace', { hasText: 'Nova' }).waitFor(); // o nome mostrado vem junto na migração
  assert.match(await pag.locator('.no-nota textarea').inputValue(), /391/);
  if (conversasLevadas) await pag.waitForFunction(() => /391/.test(document.querySelector('.no[aria-label="Ana"] .xterm-rows').innerText), null, { timeout: 15000 });
  await foto('13-migrado');
  passo('migração do nome antigo');
  await pag.click('[aria-label="Opções de Ação & café"]', { force: true });
  await pag.click('.menu button:has-text("Excluir")');
  await pag.waitForTimeout(200);
  await foto('12-excluir');
  await pag.click('dialog button:has-text("Lixeira")');
  await pag.locator('.workspace:has-text("Ação")').waitFor({ state: 'detached', timeout: 10000 });
  assert(!existsSync(join(pasta, 'Ação & café')));
  passo('OK');
} catch (e) {
  console.log('FALHOU', e.message);
  await foto('falha').catch(() => {});
  process.exitCode = 1;
} finally {
  await app.close().catch(() => {});
}
