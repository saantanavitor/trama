import { build } from 'esbuild';
import { cp, mkdir } from 'node:fs/promises';

await mkdir('dist', { recursive: true });
const base = { bundle: true, logLevel: 'warning', sourcemap: true };
await Promise.all([
  build({ ...base, entryPoints: { main: 'src/main/main.ts', preload: 'src/main/preload.ts' }, outdir: 'dist',
    outExtension: { '.js': '.cjs' }, platform: 'node', format: 'cjs', external: ['electron', 'node-pty'] }),
  build({ ...base, entryPoints: { app: 'src/renderer/app.tsx' }, outdir: 'dist', platform: 'browser',
    format: 'iife', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' } }),
  cp('src/renderer/index.html', 'dist/index.html'),
]);
