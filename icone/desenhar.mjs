// Desenha o ícone: terminais ligados entre si formando um T, em fundo azul-escuro.
// Gera icone/icone.svg (tamanhos grandes) e icone/icone-pequeno.svg (48 px ou menos, sem detalhes
// que virariam borrão). Uso: node icone/desenhar.mjs && npx electron icone/gerar.cjs
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
const AZUL = '#5b8def'; // o azul dos agentes no Trama
const LUZ = '#8fc2ff';

const fundo = `
    <linearGradient id="fundo" x1="0" y1="0" x2="0.6" y2="1">
      <stop offset="0" stop-color="#182a52"/><stop offset="1" stop-color="#0a1024"/>
    </linearGradient>
    <radialGradient id="halo" cx="0.5" cy="0.36" r="0.55">
      <stop offset="0" stop-color="${AZUL}" stop-opacity="0.28"/><stop offset="1" stop-color="${AZUL}" stop-opacity="0"/>
    </radialGradient>`;
const placa = '<rect width="512" height="512" rx="112" fill="url(#fundo)"/><rect width="512" height="512" rx="112" fill="url(#halo)"/>';

/** Uma janela de terminal: barra de título com três pontos e um prompt ">_". */
function terminal(x, y, w, h, destaque) {
  const barra = 24;
  return `
    <g>
      <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="${destaque ? '#16295a' : '#0e1730'}" stroke="${destaque ? LUZ : AZUL}" stroke-width="6"/>
      <path d="M${x + 2.5} ${y + barra}H${x + w - 2.5}" stroke="${destaque ? LUZ : AZUL}" stroke-width="4" opacity="0.7"/>
      ${[0, 1, 2].map(i => `<circle cx="${x + 18 + i * 15}" cy="${y + barra / 2 + 1}" r="4.2" fill="${destaque ? LUZ : AZUL}" opacity="${0.95 - i * 0.25}"/>`).join('')}
      <path d="M${x + 20} ${y + barra + 22}l16 13-16 13" fill="none" stroke="#e8f1ff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M${x + 46} ${y + barra + 50}h${destaque ? 34 : 24}" stroke="#e8f1ff" stroke-width="7" stroke-linecap="round"/>
    </g>`;
}

/** Ligação entre dois terminais: fio com brilho e um ponto de dado no meio. */
const ligacao = (x1, y1, x2, y2) => `
    <path d="M${x1} ${y1}L${x2} ${y2}" stroke="${LUZ}" stroke-width="5" stroke-linecap="round" filter="url(#brilho)"/>
    <circle cx="${(x1 + x2) / 2}" cy="${(y1 + y2) / 2}" r="7" fill="#fff" filter="url(#brilho)"/>`;

function grande() {
  const w = 128, h = 100, g = 24;
  const x0 = (512 - (3 * w + 2 * g)) / 2, y0 = (512 - (3 * h + 2 * g)) / 2;
  const xm = x0 + w + g, y1 = y0 + h + g, y2 = y1 + h + g;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>${fundo}
    <filter id="brilho" x="-100%" y="-100%" width="300%" height="300%">
      <feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  ${placa}
  ${ligacao(x0 + w, y0 + h / 2, xm, y0 + h / 2)}
  ${ligacao(xm + w, y0 + h / 2, xm + w + g, y0 + h / 2)}
  ${ligacao(xm + w / 2, y0 + h, xm + w / 2, y1)}
  ${ligacao(xm + w / 2, y1 + h, xm + w / 2, y2)}
  ${terminal(x0, y0, w, h)}
  ${terminal(xm, y0, w, h, true)}
  ${terminal(xm + w + g, y0, w, h)}
  ${terminal(xm, y1, w, h)}
  ${terminal(xm, y2, w, h)}
</svg>
`;
}

// Pequeno: o T em cinco blocos sólidos com vãos largos; o do meio, mais claro, é o orquestrador.
function pequeno() {
  const s = 120, g = 36;
  const x0 = (512 - (3 * s + 2 * g)) / 2, y0 = 60;
  const bloco = (x, y, cor) => `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="26" fill="${cor}"/>`;
  const xm = x0 + s + g;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>${fundo}</defs>
  ${placa}
  <path d="M${x0 + s / 2} ${y0 + s / 2}H${x0 + 2 * s + 2 * g + s / 2}M${xm + s / 2} ${y0 + s / 2}V${y0 + 2 * (s + g) + s / 2}" stroke="${LUZ}" stroke-width="22"/>
  ${bloco(x0, y0, AZUL)}${bloco(xm, y0, '#cfe3ff')}${bloco(xm + s + g, y0, AZUL)}
  ${bloco(xm, y0 + s + g, AZUL)}${bloco(xm, y0 + 2 * (s + g), AZUL)}
</svg>
`;
}

writeFileSync(join(aqui, 'icone.svg'), grande());
writeFileSync(join(aqui, 'icone-pequeno.svg'), pequeno());
