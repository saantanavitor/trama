// Atualização do executável instalado sem pedir para fechar o app.
// O build novo espera em "proxima", ao lado do Trama.exe. Enquanto o app está aberto o Windows trava o
// Trama.exe, então a troca é feita por um processo invisível que tenta até o arquivo ser liberado.
// Usado pelo app ao fechar (src/main/main.ts) e pelo empacotamento (empacotar.mjs).
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

export const versaoEmEspera = exe => join(dirname(exe), 'proxima', basename(exe));

const aspas = t => `'${t.replaceAll("'", "''")}'`;

/** Script do PowerShell que copia o novo por cima do instalado assim que der, e apaga a espera. */
export function scriptDeTroca(exe, novo, segundos) {
  return [
    `$exe = ${aspas(exe)}; $novo = ${aspas(novo)}; $fim = (Get-Date).AddSeconds(${segundos})`,
    'while ((Get-Date) -lt $fim) {',
    '  if (-not (Test-Path -LiteralPath $novo)) { exit }',
    '  try {',
    '    Copy-Item -LiteralPath $novo -Destination $exe -Force -ErrorAction Stop',
    '    Remove-Item -LiteralPath $novo -Force -ErrorAction SilentlyContinue',
    '    Remove-Item -LiteralPath (Split-Path $novo) -ErrorAction SilentlyContinue',
    '    Start-Process ie4uinit.exe -ArgumentList "-show" -WindowStyle Hidden -ErrorAction SilentlyContinue',
    '    exit',
    '  } catch { Start-Sleep -Milliseconds 500 }',
    '}',
  ].join('\n');
}

const codificar = script => Buffer.from(script, 'utf16le').toString('base64');
const POWERSHELL = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand'];

/**
 * Agenda a troca num processo que sobrevive ao app. Devolve false se não há versão em espera.
 * O PowerShell não roda sem console, e um processo destacado nasce sem nenhum. Por isso um PowerShell
 * comum e invisível lança outro, oculto, e sai: esse segundo não pertence ao app e continua depois dele.
 */
export function trocarQuandoLiberar(exe, segundos = 600) {
  const novo = versaoEmEspera(exe);
  if (!existsSync(novo)) return false;
  const lancar = `Start-Process powershell.exe -WindowStyle Hidden -ArgumentList ${[...POWERSHELL, codificar(scriptDeTroca(exe, novo, segundos))].map(a => `'${a}'`).join(',')}`;
  spawnSync('powershell.exe', [...POWERSHELL, codificar(lancar)], { windowsHide: true, stdio: 'ignore', timeout: 15000 });
  return true;
}

/** Instala já, se o app estiver fechado; senão deixa em espera para a troca ao fechar. */
export function instalar(origem, exe) {
  try {
    copyFileSync(origem, exe);
    rmSync(dirname(versaoEmEspera(exe)), { recursive: true, force: true });
    return 'instalado';
  } catch (e) {
    if (!['EBUSY', 'EPERM', 'EACCES'].includes(e.code)) throw e;
    mkdirSync(dirname(versaoEmEspera(exe)), { recursive: true });
    copyFileSync(origem, versaoEmEspera(exe));
    return 'em espera';
  }
}
