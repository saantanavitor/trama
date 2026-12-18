import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { instalar, trocarQuandoLiberar } from './recursos/atualizar.mjs';

const projetoDir = process.cwd();
const temAcento = !/^[\x00-\x7F]*$/.test(projetoDir);

function rodar(comando, opcoes = {}) {
  const resultado = spawnSync(comando, { stdio: 'inherit', shell: true, ...opcoes });
  if (resultado.status !== 0) {
    throw new Error(`Comando falhou: ${comando} (status ${resultado.status})`);
  }
}

function escolherLetraLivre() {
  const candidatas = 'ZYXWVUTSRQPONMLKJIHG'.split('');
  for (const letra of candidatas) {
    if (!existsSync(`${letra}:\\`)) return letra;
  }
  throw new Error('Nenhuma letra de drive livre encontrada para o subst.');
}

/** Leva o .exe novo para onde o atalho aponta. Com o Trama aberto, ele entra no lugar quando o app fechar. */
function instalarNoComputador() {
  const pasta = join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Trama');
  if (!process.env.LOCALAPPDATA || !existsSync(pasta)) return;
  const { version } = JSON.parse(readFileSync(join(projetoDir, 'package.json'), 'utf8'));
  const exe = join(pasta, 'Trama.exe');
  copyFileSync(join(projetoDir, 'icone', 'icone.ico'), join(pasta, 'Trama.ico')); // atalhos antigos apontam para ele
  if (instalar(join(projetoDir, 'release', `Trama ${version}.exe`), exe) === 'instalado') {
    console.log(`Instalado em ${exe}.`);
    spawnSync('ie4uinit.exe', ['-show']); // o Windows larga o ícone antigo em cache
  } else {
    // Versões antigas do app não sabem se trocar ao fechar; este processo espera por elas.
    trocarQuandoLiberar(exe, 24 * 3600);
    console.log('O Trama está aberto: a versão nova entra no lugar assim que você fechar o app.');
  }
}

if (!temAcento) {
  rodar('npm run build');
  rodar('npx electron-builder');
  instalarNoComputador();
  process.exit(0);
}

// electron-builder usa makensis.exe (NSIS) pra gerar o .exe portable, e o makensis
// quebra quando o caminho do projeto tem caracteres não-ASCII (ex.: "Usuário").
// Contorna mapeando a pasta do projeto pra uma letra de drive sem acento com
// `subst`, rodando o build a partir dela, e desfazendo o subst no final.
const letra = escolherLetraLivre();
const drive = `${letra}:`;

console.log(`Caminho do projeto tem caracteres não-ASCII; mapeando ${drive} -> ${projetoDir}`);
rodar(`subst ${drive} "${projetoDir}"`);

try {
  rodar('npm run build', { cwd: `${drive}\\` });
  rodar('npx electron-builder', { cwd: `${drive}\\` });
} finally {
  console.log(`Desfazendo subst ${drive}`);
  spawnSync('subst', [drive, '/d'], { stdio: 'inherit' });
}
instalarNoComputador();
