import { contextBridge, ipcRenderer } from 'electron';
import type { ApiTrama } from '../tipos.ts';

const ouvir = (canal: string) => (f: (...a: any[]) => void) => {
  const g = (_: unknown, ...a: any[]) => f(...a);
  ipcRenderer.on(canal, g);
  return () => { ipcRenderer.off(canal, g); };
};
const api: ApiTrama = {
  panorama: () => ipcRenderer.invoke('panorama'),
  criarWorkspace: (n, orq) => ipcRenderer.invoke('criarWorkspace', n, orq),
  abrirWorkspace: n => ipcRenderer.invoke('abrirWorkspace', n),
  renomearWorkspace: (n, novo) => ipcRenderer.invoke('renomearWorkspace', n, novo),
  excluirWorkspace: n => ipcRenderer.invoke('excluirWorkspace', n),
  mostrarPasta: n => ipcRenderer.send('mostrarPasta', n),
  salvar: (w, q) => ipcRenderer.send('salvar', w, q),
  aoMudarPanorama: ouvir('panorama'),
  abrir: (id, c, l) => ipcRenderer.invoke('abrir', id, c, l),
  reiniciar: id => ipcRenderer.invoke('reiniciar', id),
  remover: id => ipcRenderer.send('remover', id),
  digitar: (id, d) => ipcRenderer.send('digitar', id, d),
  redimensionar: (id, c, l) => ipcRenderer.send('redimensionar', id, c, l),
  lerNota: id => ipcRenderer.invoke('lerNota', id),
  escreverNota: (id, t) => ipcRenderer.send('escreverNota', id, t),
  copiar: t => ipcRenderer.send('copiar', t),
  areaDeTransferencia: () => ipcRenderer.invoke('areaDeTransferencia'),
  aoReceber: ouvir('dados'),
  aoMudarEstado: ouvir('estado'),
  uso: () => ipcRenderer.invoke('uso'),
  aoMudarUso: ouvir('uso'),
  aoMudarNota: ouvir('nota'),
  aoMudarQuadro: ouvir('quadro'),
  aoTrocar: ouvir('troca'),
  aoIrPara: ouvir('irPara'),
};
contextBridge.exposeInMainWorld('trama', api);
