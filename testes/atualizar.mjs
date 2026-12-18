// Confere a atualização sozinha do executável, com arquivos de mentira e a janela oculta:
// a troca espera o arquivo ser liberado, o app agenda a troca ao fechar e o build instala direto se nada estiver aberto.
// Uso: node testes/atualizar.mjs <pasta para dados>
import { _electron } from 'playwright-core';
import electron from 'electron';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { delimiter, join, resolve } from 'node:path';
import { instalar, trocarQuandoLiberar, versaoEmEspera } from '../recursos/atualizar.mjs';

const saida = resolve(process.argv[2]);
rmSync(saida, { recursive: true, force: true });
const passo = t => console.log(new Date().toISOString().slice(11, 19), t);
const esperar = ms => new Promise(ok => setTimeout(ok, ms));
const ler = f => readFileSync(f, 'utf8');
/** Monta um "Trama.exe" instalado e uma versão nova em espera. */
function montar(nome) {
  const exe = join(saida, nome, 'Trama.exe');
  mkdirSync(join(saida, nome, 'proxima'), { recursive: true });
  writeFileSync(exe, 'velho');
  writeFileSync(versaoEmEspera(exe), 'novo');
  return exe;
}
/** Trava o arquivo como o Windows faz com um executável em uso, por alguns segundos. */
function travar(arquivo, segundos) {
  const p = spawn('powershell.exe', ['-NoProfile', '-Command',
    `$f = [IO.File]::Open('${arquivo.replaceAll("'", "''")}', 'Open', 'Read', 'Read'); 'travado'; Start-Sleep ${segundos}; $f.Close()`], { windowsHide: true });
  return new Promise(ok => p.stdout.on('data', ok));
}

try {
  // 1. Com o arquivo em uso, espera; quando libera, troca e apaga a espera.
  const exe = montar('travado');
  await travar(exe, 4);
  trocarQuandoLiberar(exe, 60);
  await esperar(2000);
  assert.equal(ler(exe), 'velho', 'trocou com o arquivo em uso');
  await esperar(5000);
  assert.equal(ler(exe), 'novo', 'não trocou depois de liberado');
  assert(!existsSync(join(saida, 'travado', 'proxima')), 'a espera ficou para trás');
  passo('troca espera o arquivo ser liberado');

  // 2. O app agenda a troca quando fecha.
  const exe2 = montar('app');
  const app = await _electron.launch({ executablePath: electron, args: ['.'], env: {
    ...process.env, PATH: resolve('testes/falso') + delimiter + process.env.PATH, TRAMA_OCULTO: '1',
    TRAMA_HOME: join(saida, 'casa'), TRAMA_RAIZ: join(saida, 'raiz'), PORTABLE_EXECUTABLE_FILE: exe2,
  } });
  await (await app.firstWindow()).waitForSelector('.vazio button');
  await app.close();
  for (let i = 0; i < 20 && ler(exe2) !== 'novo'; i++) await esperar(500);
  assert.equal(ler(exe2), 'novo', 'o app não trocou ao fechar');
  passo('app troca o executável ao fechar');

  // 3. O build instala direto se o app estiver fechado, e deixa em espera se estiver aberto.
  const origem = join(saida, 'build.exe');
  writeFileSync(origem, 'build');
  const exe3 = join(saida, 'instalar', 'Trama.exe');
  mkdirSync(join(saida, 'instalar'), { recursive: true });
  writeFileSync(exe3, 'velho');
  assert.equal(instalar(origem, exe3), 'instalado');
  assert.equal(ler(exe3), 'build');
  await travar(exe3, 3);
  assert.equal(instalar(origem, exe3), 'em espera');
  assert.equal(ler(versaoEmEspera(exe3)), 'build');
  passo('build instala direto ou deixa em espera');
  passo('OK');
} catch (e) {
  console.log('FALHOU', e.message);
  process.exitCode = 1;
}
