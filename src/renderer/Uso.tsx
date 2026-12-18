import { useEffect, useState } from 'react';
import { falta, nivel, quando, type Limite, type Uso } from '../uso.ts';

function Medidor({ rotulo, l, agora }: { rotulo: string; l: Limite; agora: number }) {
  const renovado = l.reseta <= agora;
  const pct = renovado ? 0 : Math.min(100, l.pct);
  return (
    <div className="medidor" data-nivel={renovado ? 'baixo' : nivel(l.pct)}
      title={renovado ? `${rotulo}: renovado` : `${rotulo}: ${l.pct}% usado. Reseta ${quando(l.reseta, agora)}.`}>
      <span className="rotulo">{rotulo}</span>
      <span className="trilho" role="meter" aria-label={rotulo} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <span style={{ width: `${pct}%` }} />
      </span>
      <b>{renovado ? '—' : `${l.pct}%`}</b>
      <span className="reseta">{renovado ? 'renovado' : `reseta ${falta(l.reseta, agora)}`}</span>
    </div>
  );
}

/** Barra flutuante com o uso da conta do Claude, atualizada pela linha de status dos agentes. */
export function BarraDeUso() {
  const [uso, setUso] = useState<Uso | null>(null);
  const [agora, setAgora] = useState(Date.now());
  useEffect(() => {
    void window.trama.uso().then(u => setUso(atual => atual ?? u));
    const parar = window.trama.aoMudarUso(setUso);
    const relogio = setInterval(() => setAgora(Date.now()), 30000);
    return () => { parar(); clearInterval(relogio); };
  }, []);
  if (!uso || (!uso.cinco && !uso.sete)) return null;
  return (
    <aside className="uso" aria-label="Uso da conta do Claude">
      {uso.cinco && <Medidor rotulo="Sessão 5h" l={uso.cinco} agora={agora} />}
      {uso.cinco && uso.sete && <span className="separador" />}
      {uso.sete && <Medidor rotulo="Semana" l={uso.sete} agora={agora} />}
    </aside>
  );
}
