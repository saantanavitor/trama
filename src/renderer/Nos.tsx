import { memo, useContext, useEffect, useState, type CSSProperties } from 'react';
import {
  BaseEdge, EdgeLabelRenderer, getBezierPath, Handle, NodeResizer, Position, type Edge, type EdgeProps, type NodeProps,
} from '@xyflow/react';
import type { Estado } from '../tipos.ts';
import { Acoes, corDe, Icone, ROTULOS, type NoTrama } from './comum.tsx';
import { Terminal } from './Terminal.tsx';

function Nome({ id, nome }: { id: string; nome: string }) {
  const { renomear } = useContext(Acoes);
  const [texto, setTexto] = useState<string | null>(null);
  if (texto === null) {
    return <button className="nome" title="Clique para renomear" onClick={e => { if (e.detail < 2) setTexto(nome); }}>{nome}</button>;
  }
  return (
    <input className="nome nodrag" aria-label="Nome" autoFocus value={texto} spellCheck={false} maxLength={40}
      onFocus={e => e.target.select()} onChange={e => setTexto(e.target.value)}
      onBlur={() => { renomear(id, texto); setTexto(null); }}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setTexto(null); }} />
  );
}
const LADOS = [['t', Position.Top], ['r', Position.Right], ['b', Position.Bottom], ['l', Position.Left]] as const;
const Pontos = () => <>{LADOS.map(([id, p]) =>
  <Handle key={id} id={id} type="source" position={p} title="Arraste até outro item para ligar" />)}</>;

export const NoTerminal = memo(({ id, data, type, selected }: NodeProps<NoTrama>) => {
  const { remover, ampliar, ampliado } = useContext(Acoes);
  const [estado, setEstado] = useState<Estado>('iniciando');
  const [vez, setVez] = useState(0);
  const [confirmando, setConfirmando] = useState(false);
  useEffect(() => window.trama.aoMudarEstado((quem, e) => { if (quem === id) setEstado(e); }), [id]);

  const agente = type === 'agente';
  const reiniciar = async () => { await window.trama.reiniciar(id); setVez(v => v + 1); };
  const maior = ampliado === id;
  return (
    <section className={`no ${selected ? 'selecionado' : ''}`} data-estado={estado} aria-label={data.nome}
      style={agente ? { '--cor': corDe(data.cor) } as CSSProperties : undefined}>
      <NodeResizer isVisible={!!selected && !maior} minWidth={380} minHeight={220} />
      <header className="cabecalho" onDoubleClick={() => ampliar(id)}>
        {agente ? <i className="marca" /> : <Icone nome="terminal" />}
        <Nome id={id} nome={data.nome} />
        {(agente || estado === 'encerrado') && <span className="estado" role="status">{ROTULOS[estado]}</span>}
        {data.criadoPor && data.papel && !confirmando && <span className="papel" title={data.papel}>{data.papel.split('\n')[0]}</span>}
        {confirmando ? (
          <span className="confirmar nodrag">
            Encerrar {data.nome}?
            <button className="perigo" autoFocus onClick={() => remover(id)}>Encerrar</button>
            <button onClick={() => setConfirmando(false)}>Cancelar</button>
          </span>
        ) : (
          <span className="acoes nodrag" onDoubleClick={e => e.stopPropagation()}>
            <button aria-label="Reiniciar" title="Reiniciar" onClick={() => void reiniciar()}><Icone nome="reiniciar" /></button>
            <button aria-label={maior ? 'Voltar ao canvas' : 'Ampliar'} title={maior ? 'Voltar ao canvas' : 'Ampliar (duplo clique no título)'} onClick={() => ampliar(id)}>
              <Icone nome={maior ? 'reduzir' : 'ampliar'} />
            </button>
            <button aria-label="Fechar" title="Fechar" onClick={() => (estado === 'encerrado' ? remover(id) : setConfirmando(true))}><Icone nome="fechar" /></button>
          </span>
        )}
      </header>
      <Terminal key={vez} id={id} aoAbrir={setEstado} />
      {estado === 'encerrado' && (
        <div className="encerrado nodrag"><p>{agente ? 'Este agente foi encerrado.' : 'Este terminal foi encerrado.'}</p>
          <button className="principal" onClick={() => void reiniciar()}>Abrir de novo</button></div>
      )}
      <Pontos />
    </section>
  );
});

export const NoNota = memo(({ id, data, selected }: NodeProps<NoTrama>) => {
  const { remover, ampliar, ampliado } = useContext(Acoes);
  const [texto, setTexto] = useState('');
  const maior = ampliado === id;
  useEffect(() => {
    void window.trama.lerNota(id).then(setTexto);
    return window.trama.aoMudarNota((quem, t) => { if (quem === id) setTexto(t); });
  }, [id]);
  return (
    <section className={`no no-nota ${selected ? 'selecionado' : ''}`} aria-label={data.nome}>
      <NodeResizer isVisible={!!selected && !maior} minWidth={200} minHeight={130} />
      <header className="cabecalho" onDoubleClick={() => ampliar(id)}>
        <Icone nome="nota" />
        <Nome id={id} nome={data.nome} />
        <span className="acoes nodrag" onDoubleClick={e => e.stopPropagation()}>
          <button aria-label={maior ? 'Voltar ao canvas' : 'Ampliar'} title={maior ? 'Voltar ao canvas' : 'Ampliar'} onClick={() => ampliar(id)}><Icone nome={maior ? 'reduzir' : 'ampliar'} /></button>
          <button aria-label="Fechar" title="Fechar" onClick={() => remover(id)}><Icone nome="fechar" /></button>
        </span>
      </header>
      <textarea className="nodrag nopan nowheel" aria-label={`Texto de ${data.nome}`} value={texto} spellCheck={false}
        placeholder="Escreva aqui. Os agentes ligados a esta nota podem ler e editar."
        onChange={e => { setTexto(e.target.value); window.trama.escreverNota(id, e.target.value); }} />
      <Pontos />
    </section>
  );
});

export type LinhaTrama = Edge<{ entreAgentes: boolean; trocas: number; ativa: boolean; cor: string; rotulo: string; abrir(): void }, 'ligacao'>;

export function Ligacao({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, selected }: EdgeProps<LinhaTrama>) {
  const [caminho, x, y] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition });
  const d = data!;
  return (
    <>
      <BaseEdge id={id} path={caminho} interactionWidth={24} className={`${d.ativa ? 'ativa' : ''} ${selected ? 'marcada' : ''}`} style={{ '--cor': d.cor } as CSSProperties} />
      {d.entreAgentes && (
        <EdgeLabelRenderer>
          <button className={`ver-conversa nodrag nopan ${d.ativa ? 'ativa' : ''}`} title={d.rotulo} aria-label={d.rotulo} onClick={d.abrir}
            style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)`, '--cor': d.cor } as CSSProperties}>
            {d.trocas || <Icone nome="conversa" />}
          </button>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
