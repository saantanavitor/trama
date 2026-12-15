// Workspaces antigos tinham agentes com nomes de pessoas; confere a troca ao abrir, com janela oculta e agentes simulados.
// Uso: node testes/nomes-antigos.mjs <pasta raiz dos workspaces> <pasta para dados>
import { _electron } from 'playwright-core';
import electron from 'electron';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { delimiter, join, resolve } from 'node:path';
const [pasta, saida] = process.argv.slice(2, 4).map(p => resolve(p));
const dados = join(pasta, 'Antigo', '.trama');
mkdirSync(dados, { recursive: true });
mkdirSync(saida, { recursive: true });
const no = (id, nome) => ({ id, tipo: 'agente', nome, x: 0, y: 0, largura: 640, altura: 440 });
writeFileSync(join(dados, 'quadro.json'), JSON.stringify({ nos: [no('a', 'Ana'), no('b', 'Beto'), no('c', 'Meu agente')], conexoes: [] }));
const app = await _electron.launch({ executablePath: electron, args: ['.'], env: {
  ...process.env, PATH: resolve('testes/falso') + delimiter + process.env.PATH, TRAMA_OCULTO: '1', TRAMA_HOME: join(saida, 'casa'), TRAMA_RAIZ: pasta } });
try {
  const pag = await app.firstWindow();
  await pag.waitForFunction(() => document.querySelectorAll('.no[data-estado="livre"]').length === 3, null, { timeout: 30000 });
  assert.deepEqual(await pag.locator('.no .nome').allInnerTexts(), ['Orquestrador', 'Agente', 'Meu agente']);
  console.log('OK');
} finally { await app.close(); }
