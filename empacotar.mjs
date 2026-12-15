import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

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

if (!temAcento) {
  rodar('npm run build');
  rodar('npx electron-builder');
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
