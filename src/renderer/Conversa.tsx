import { useEffect, useRef, type CSSProperties } from 'react';
import type { Troca } from '../tipos.ts';
import { corDe, Icone, type NoTrama } from './comum.tsx';

const hora = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const dia = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const quando = (t: number) => (new Date(t).toDateString() === new Date().toDateString() ? hora : dia).format(t);

/** Mostra o que dois itens ligados disseram um ao outro, ou o que a ligação permite. */
export function Conversa({ a, b, trocas, aoDesligar, aoFechar }: { a: NoTrama; b: NoTrama; trocas: Troca[]; aoDesligar(): void; aoFechar(): void }) {
  const fim = useRef<HTMLDivElement>(null);
  const ultima = trocas[trocas.length - 1];
  useEffect(() => { void fim.current?.scrollIntoView({ block: 'end' }); }, [trocas.length, ultima?.resposta]);
  const agentes = a.type === 'agente' && b.type === 'agente';
  const nota = [a, b].find(n => n.type === 'nota'), agente = [a, b].find(n => n.type === 'agente');
  const quem = (id: string) => (id === a.id ? a : b);
  const Fala = ({ id, texto, classe }: { id: string; texto: string; classe?: string }) => (
    <div className={`fala ${classe ?? ''}`} style={{ '--cor': corDe(quem(id).data.cor) } as CSSProperties}>
      <b>{quem(id).data.nome}</b><p>{texto}</p>
    </div>
  );
  return (
    <aside className="conversa" aria-label={`Conversa entre ${a.data.nome} e ${b.data.nome}`}>
      <header><h2>{a.data.nome} e {b.data.nome}</h2>
        <button aria-label="Fechar conversa" title="Fechar" onClick={aoFechar}><Icone nome="fechar" /></button></header>
      <div className="trocas">
        {agentes && !trocas.length && (
          <p className="sem-trocas">Eles ainda não se falaram. No terminal de {a.data.nome}, escreva por exemplo:
            <q>Peça ao {b.data.nome} para revisar o que você acabou de fazer.</q></p>
        )}
        {!agentes && <p className="sem-trocas">{nota && agente ? `${agente.data.nome} pode ler e editar "${nota.data.nome}".`
          : agente ? `O terminal pode falar com ${agente.data.nome} usando o comando trama ask.` : 'Só ligações com agentes têm efeito.'}</p>}
        {trocas.map(t => (
          <article key={t.id}>
            <time>{quando(t.quando)}</time>
            <Fala id={t.de} texto={t.texto} />
            {t.resposta === undefined
              ? <p className="esperando">{quem(t.para).data.nome} está respondendo…</p>
              : <Fala id={t.para} texto={t.resposta || '(sem texto)'} classe={t.falhou ? 'falhou' : ''} />}
          </article>
        ))}
        <div ref={fim} />
      </div>
      <footer><button onClick={aoDesligar}>Desfazer ligação</button></footer>
    </aside>
  );
}
