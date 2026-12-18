// Desenha a teia do ícone: icone/icone.svg (tamanhos grandes) e icone/icone-pequeno.svg (32 px ou menos,
// com menos fios e mais grossos, para não virar borrão). Uso: node icone/teia.mjs
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
const C = { x: 262, y: 244 }; // centro um pouco fora do meio: dá movimento
const raio = 118; // canto do squircle, em 512

// Raios irregulares, ângulos desiguais: teia de verdade, não um alvo.
const ANGULOS = [-96, -50, -6, 36, 82, 124, 168, 212];
const ponto = (ang, r) => ({ x: C.x + r * Math.cos(ang * Math.PI / 180), y: C.y + r * Math.sin(ang * Math.PI / 180) });
const f = n => n.toFixed(1);

function teia({ aneis, raioFio, aneisFio, brilho, curva = 0.88, angulos = ANGULOS, miolo = 1.6 }) {
  const ANG = angulos;
  const raios = ANG.map(a => `M${f(C.x)} ${f(C.y)}L${f(ponto(a, 420).x)} ${f(ponto(a, 420).y)}`).join('');
  const espiral = aneis.map((r, k) => {
    // Cada fio entre dois raios cede para o centro, como fio com peso.
    const ps = ANG.map((a, i) => ponto(a, r * (1 + 0.06 * Math.sin(i * 2.3 + k))));
    let d = `M${f(ps[0].x)} ${f(ps[0].y)}`;
    ps.forEach((p, i) => {
      const q = ps[(i + 1) % ps.length];
      const meio = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
      const ceder = curva + 0.03 * k / aneis.length;
      d += `Q${f(C.x + (meio.x - C.x) * ceder)} ${f(C.y + (meio.y - C.y) * ceder)} ${f(q.x)} ${f(q.y)}`;
    });
    return d + 'Z';
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <clipPath id="forma"><rect width="512" height="512" rx="${raio}"/></clipPath>
    <radialGradient id="fundo" cx="${f(C.x / 512)}" cy="${f(C.y / 512)}" r="0.75">
      <stop offset="0" stop-color="#141414"/><stop offset="1" stop-color="#000"/>
    </radialGradient>
    ${brilho ? '<filter id="brilho" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' : ''}
  </defs>
  <g clip-path="url(#forma)">
    <rect width="512" height="512" fill="url(#fundo)"/>
    <g fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round"${brilho ? ' filter="url(#brilho)"' : ''}>
      <path d="${raios}" stroke-width="${raioFio}"/>
      <path d="${espiral}" stroke-width="${aneisFio}"/>
    </g>
    <circle cx="${C.x}" cy="${C.y}" r="${raioFio * miolo}" fill="#fff"/>
  </g>
</svg>
`;
}

writeFileSync(join(aqui, 'icone.svg'), teia({ aneis: [44, 88, 136, 188, 244], raioFio: 9, aneisFio: 6.5, brilho: true }));
// Pequeno: seis raios e dois anéis grossos; em 16 px cada pixel vale 32 unidades.
writeFileSync(join(aqui, 'icone-pequeno.svg'), teia({ aneis: [120, 232], raioFio: 30, aneisFio: 30, brilho: false, curva: 0.8, miolo: 0, angulos: [-90, -30, 30, 90, 150, 210] }));
