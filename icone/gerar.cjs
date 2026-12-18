// Gera icone/icone.png (512), recursos/icone.png (256), recursos/icone.ico e icone/icone.ico a partir de
// icone/icone.svg e, nos tamanhos de 48 px ou menos, de icone/icone-pequeno.svg (ver icone/desenhar.mjs).
// Uso: npx electron icone/gerar.cjs   (renderiza fora da tela, sem abrir janela)
const { app, BrowserWindow } = require('electron');
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const svgGrande = readFileSync(join(__dirname, 'icone.svg'), 'utf8');
  const svgPequeno = readFileSync(join(__dirname, 'icone-pequeno.svg'), 'utf8');
  const j = new BrowserWindow({ show: false, width: 512, height: 512, transparent: true, frame: false, webPreferences: { offscreen: true } });
  const png = {};
  for (const t of [512, 256, 128, 64, 48, 32, 24, 16]) {
    j.setContentSize(t, t);
    const svg = t <= 48 ? svgPequeno : svgGrande;
    await j.loadURL('data:text/html,' + encodeURIComponent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${t}" height="${t}" `)}</body></html>`));
    await new Promise(ok => setTimeout(ok, 300));
    png[t] = (await j.webContents.capturePage({ x: 0, y: 0, width: t, height: t })).resize({ width: t, height: t, quality: 'best' }).toPNG();
  }
  writeFileSync(join(__dirname, 'icone.png'), png[512]);
  writeFileSync(join(__dirname, '..', 'recursos', 'icone.png'), png[256]);
  // ICO com imagens PNG dentro (aceito desde o Windows Vista).
  const tamanhos = [256, 128, 64, 48, 32, 24, 16];
  const cab = Buffer.alloc(6 + 16 * tamanhos.length);
  cab.writeUInt16LE(1, 2); cab.writeUInt16LE(tamanhos.length, 4);
  let pos = cab.length;
  tamanhos.forEach((t, i) => {
    const o = 6 + 16 * i;
    cab[o] = t % 256; cab[o + 1] = t % 256; cab.writeUInt16LE(1, o + 4); cab.writeUInt16LE(32, o + 6);
    cab.writeUInt32LE(png[t].length, o + 8); cab.writeUInt32LE(pos, o + 12);
    pos += png[t].length;
  });
  const ico = Buffer.concat([cab, ...tamanhos.map(t => png[t])]);
  writeFileSync(join(__dirname, 'icone.ico'), ico);
  writeFileSync(join(__dirname, '..', 'recursos', 'icone.ico'), ico); // janela e atalho no Windows
  // Prévia em vários tamanhos, para conferir.
  const p = new BrowserWindow({ show: false, width: 980, height: 300, webPreferences: { offscreen: true } });
  const img = t => `<img src="data:image/png;base64,${png[t].toString('base64')}" width="${t}" height="${t}">`;
  await p.loadURL('data:text/html,' + encodeURIComponent(`<body style="margin:0;display:flex;gap:24px;align-items:center;padding:20px;background:#202020">${[256, 64, 48, 32, 24, 16].map(img).join('') + [32, 16].map(t => `<img src="data:image/png;base64,${png[t].toString('base64')}" width="96" height="96" style="image-rendering:pixelated">`).join('')}</body><div style="position:absolute;top:0;left:0;width:100%;height:50%"></div>`));
  await new Promise(ok => setTimeout(ok, 300));
  writeFileSync(process.argv.at(-1).endsWith('.png') ? process.argv.at(-1) : join(__dirname, '..', '..', 'previa-icone.png'), (await p.webContents.capturePage()).toPNG());
  app.quit();
});
