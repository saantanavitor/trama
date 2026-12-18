import { useEffect, useRef, useState } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import type { Estado } from '../tipos.ts';

const tema = {
  background: '#111215', foreground: '#dcdde1', cursor: '#dcdde1', cursorAccent: '#111215', selectionBackground: '#3a4152',
  black: '#26282d', red: '#e0766a', green: '#85b97a', yellow: '#d8b26a', blue: '#7aa2e3', magenta: '#bd93d8', cyan: '#70b8bd', white: '#dcdde1',
  brightBlack: '#757984', brightRed: '#ee9186', brightGreen: '#a0cf96', brightYellow: '#eac988', brightBlue: '#9abaf0', brightMagenta: '#d1aee8', brightCyan: '#8fced2', brightWhite: '#f5f5f7',
};

/** O canvas aplica zoom por CSS e o xterm não desconta isso ao localizar o mouse; corrigimos a posição antes. */
function corrigirMouseComZoom(term: XTerm) {
  const servico = (term as any)._core?._mouseService;
  if (!servico) return;
  for (const metodo of ['getCoords', 'getMouseReportCoords']) {
    const original = servico[metodo];
    if (typeof original !== 'function') continue;
    servico[metodo] = function (e: MouseEvent, el: HTMLElement, ...resto: unknown[]) {
      const r = el.getBoundingClientRect();
      const escala = el.offsetWidth ? r.width / el.offsetWidth : 1;
      const ajustado = { clientX: r.left + (e.clientX - r.left) / escala, clientY: r.top + (e.clientY - r.top) / escala };
      return original.call(this, ajustado, el, ...resto);
    };
  }
}

export function Terminal({ id, aoAbrir }: { id: string; aoAbrir(e: Estado): void }) {
  const caixa = useRef<HTMLDivElement>(null);
  const avisar = useRef(aoAbrir);
  avisar.current = aoAbrir;
  const [abrindo, setAbrindo] = useState(true);
  useEffect(() => {
    const el = caixa.current!;
    const term = new XTerm({
      theme: tema, fontFamily: '"Cascadia Mono", Consolas, monospace', fontSize: 13, lineHeight: 1.15,
      scrollback: 5000, cursorBlink: true, windowsPty: { backend: 'conpty', buildNumber: 22621 },
    });
    const ajuste = new FitAddon();
    term.loadAddon(ajuste);
    term.open(el);
    corrigirMouseComZoom(term);
    // OSC 52: o Claude seleciona com o próprio mouse e pede ao terminal para copiar ("copied N chars").
    // O texto vem em base64 de UTF-8; decodificar como bytes soltos estragaria os acentos.
    term.parser.registerOscHandler(52, dados => {
      const b64 = dados.slice(dados.indexOf(';') + 1);
      if (!b64 || b64 === '?') return true; // pedido de leitura: não entregamos a área de transferência
      try {
        const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
        window.trama.copiar(new TextDecoder().decode(bytes));
      } catch { /* sequência malformada: ignora */ }
      return true;
    });
    ajuste.fit();

    term.attachCustomKeyEventHandler(e => {
      const letra = e.key.toLowerCase();
      if (e.ctrlKey && !e.altKey && letra === 'c' && term.hasSelection()) {
        if (e.type === 'keydown') { window.trama.copiar(term.getSelection()); term.clearSelection(); }
        return false;
      }
      // Ctrl+V, Ctrl+Shift+V e Shift+Insert: todos pelo mesmo caminho, porque o colar do navegador não vê imagens.
      // term.paste marca o texto como colagem, e o Claude resume as grandes em [Pasted text #1 +N lines].
      if ((e.ctrlKey && !e.altKey && letra === 'v') || (e.shiftKey && !e.ctrlKey && e.key === 'Insert')) {
        e.preventDefault();
        if (e.type === 'keydown') colar();
        return false;
      }
      if (e.key === 'Enter' && e.shiftKey) { // nova linha no Claude Code
        e.preventDefault();
        if (e.type === 'keydown') window.trama.digitar(id, '\x1b\r');
        return false;
      }
      return true;
    });

    // No Windows, o Claude Code cola imagens com Alt+V (ESC + "v" no terminal).
    // Ctrl+V cola o texto da área de transferência e, se só houver imagem, vira Alt+V.
    const colar = () => void window.trama.areaDeTransferencia().then(({ texto, imagem }) => {
      if (texto) term.paste(texto);
      else if (imagem) window.trama.digitar(id, '\x1bv');
    });

    // O que chega antes da resposta de abrir() já está incluído no histórico.
    let vivo = true, pronto = false;
    const parar = window.trama.aoReceber((quem, d) => { if (quem === id && pronto) term.write(d); });
    const ligarEntrada = () => { if (vivo) term.onData(d => window.trama.digitar(id, d)); };
    window.trama.abrir(id, term.cols, term.rows).then(({ novo, historico, estado }) => {
      if (!vivo) return;
      pronto = true;
      avisar.current(estado);
      setAbrindo(false);
      // Ao reler um histórico, o emulador responderia de novo a consultas antigas; só ligamos a entrada depois.
      if (novo) ligarEntrada();
      term.write(historico, novo ? undefined : ligarEntrada);
    }, e => { if (vivo) { setAbrindo(false); term.write(`Não foi possível abrir: ${e.message}`); avisar.current('encerrado'); } });
    term.onResize(({ cols, rows }) => window.trama.redimensionar(id, cols, rows));

    let quadro = 0;
    const obs = new ResizeObserver(() => { cancelAnimationFrame(quadro); quadro = requestAnimationFrame(() => ajuste.fit()); });
    obs.observe(el);
    return () => {
      vivo = false; parar(); obs.disconnect(); cancelAnimationFrame(quadro);
        term.dispose();
    };
  }, [id]);
  return (
    <div className="terminal nodrag nopan nowheel">
      <div ref={caixa} />
      {abrindo && <div className="abrindo">abrindo…</div>}
    </div>
  );
}
