import { createContext, useEffect, useRef, type ReactNode } from 'react';
import type { Node } from '@xyflow/react';
import type { ApiTrama, Estado, NoSalvo } from '../tipos.ts';

declare global { interface Window { trama: ApiTrama } }

export type NoTrama = Node<{ nome: string; cor: number; papel?: string; criadoPor?: string }, NoSalvo['tipo']>;

/** Cada agente tem uma cor, usada no título, na lateral e nas conversas para saber quem é quem. */
export const CORES = ['#5b8def', '#d9705a', '#3fa585', '#a77bd8', '#c9973a', '#cf6a97', '#4ba3b5', '#8c9a4b'];
export const corDe = (i: number) => CORES[i % CORES.length]!;

export const ROTULOS: Record<Estado, string> = {
  iniciando: 'abrindo', livre: '', ocupado: 'trabalhando', atencao: 'precisa de você', encerrado: 'encerrado',
};

/** Ícones nativos do Windows (Segoe Fluent Icons). */
const GLIFOS = {
  mais: '', fechar: '', reiniciar: '', opcoes: '', terminal: '', nota: '', agente: '',
  ampliar: '', reduzir: '', organizar: '', menos: '', conversa: '', ajuda: '',
};
export const Icone = ({ nome }: { nome: keyof typeof GLIFOS }) => <span className="icone" aria-hidden="true">{GLIFOS[nome]}</span>;

export interface AcoesDoCanvas {
  renomear(id: string, nome: string): void;
  remover(id: string): void;
  ampliar(id: string): void;
  ampliado: string | null;
}
export const Acoes = createContext<AcoesDoCanvas>(null!);

export function focarNo(id: string) {
  document.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(id)}"] textarea`)?.focus({ preventScroll: true });
}

export function Dialogo({ titulo, aoFechar, children }: { titulo: string; aoFechar(): void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} aria-label={titulo} onClose={aoFechar} onClick={e => { if (e.target === ref.current) aoFechar(); }}>
      <div><h2>{titulo}</h2>{children}</div>
    </dialog>
  );
}
