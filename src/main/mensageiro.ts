import type { Estado } from '../tipos.ts';

/**
 * Cuida dos pedidos entre agentes: fila por destinatário, entrega só quando ele
 * está livre, e captura da resposta quando o turno dele termina.
 * Não conhece terminal nem HTTP, para poder ser testado sozinho.
 */
export interface Pedido {
  id: string;
  de: string;
  para: string;
  texto: string;
  situacao: 'fila' | 'entregue' | 'lido' | 'pronto' | 'falhou';
  resposta?: string;
}
interface Agente { estado: Estado; fila: Pedido[]; atual?: Pedido; abrindo?: boolean }

export interface Saidas {
  /** Escreve o pedido no terminal. Devolve false se ainda não é um bom momento. */
  entregar(p: Pedido): boolean;
  mudouEstado(id: string, e: Estado): void;
  conversa(p: Pedido, ativa: boolean): void;
}

export const marca = (id: string) => `[Trama #${id}`;
const LIMITE_GUARDADOS = 200;

export class Mensageiro {
  private agentes = new Map<string, Agente>();
  private pedidos = new Map<string, Pedido>();
  private ouvintes = new Map<string, Set<() => void>>();
  private proximo = 1;
  private saidas: Saidas;
  constructor(saidas: Saidas) { this.saidas = saidas; }

  private agente(id: string): Agente {
    let a = this.agentes.get(id);
    if (!a) this.agentes.set(id, (a = { estado: 'encerrado', fila: [] }));
    return a;
  }
  estado(id: string): Estado { return this.agentes.get(id)?.estado ?? 'encerrado'; }

  private mudar(id: string, estado: Estado) {
    const a = this.agente(id);
    if (a.estado === estado) return;
    a.estado = estado;
    this.saidas.mudouEstado(id, estado);
  }

  pedir(de: string, para: string, texto: string): Pedido {
    if (de === para) throw new Error('Um agente não pode pedir algo a si mesmo.');
    if (this.estado(para) === 'encerrado') throw new Error('Esse agente não está rodando.');
    if (this.espera(para, de)) {
      throw new Error('Esse agente já está esperando uma resposta sua. Termine seu turno com a resposta em vez de perguntar de volta.');
    }
    const p: Pedido = { id: String(this.proximo++), de, para, texto, situacao: 'fila' };
    this.pedidos.set(p.id, p);
    for (const [id, antigo] of this.pedidos) {
      if (this.pedidos.size <= LIMITE_GUARDADOS) break;
      if (antigo.situacao === 'pronto' || antigo.situacao === 'falhou') this.pedidos.delete(id);
    }
    this.agente(para).fila.push(p);
    this.saidas.conversa(p, true);
    this.escoar(para);
    return p;
  }

  /** `quem` depende, direta ou indiretamente, de uma resposta de `alvo`? Evita travamento circular. */
  private espera(quem: string, alvo: string, vistos = new Set<string>()): boolean {
    if (quem === alvo) return true;
    if (vistos.has(quem)) return false;
    vistos.add(quem);
    return [...this.pedidos.values()].some(p =>
      p.de === quem && p.situacao !== 'pronto' && p.situacao !== 'falhou' && this.espera(p.para, alvo, vistos));
  }

  pedido(id: string, de: string): Pedido | undefined {
    const p = this.pedidos.get(id);
    return p?.de === de ? p : undefined;
  }

  /** Resolve quando o pedido termina ou quando o prazo acaba. */
  aguardar(p: Pedido, prazoMs: number): Promise<Pedido> {
    if (p.situacao === 'pronto' || p.situacao === 'falhou') return Promise.resolve(p);
    return new Promise(ok => {
      const ouvintes = this.ouvintes.get(p.id) ?? new Set();
      this.ouvintes.set(p.id, ouvintes);
      const fim = () => { clearTimeout(t); ouvintes.delete(fim); ok(p); };
      const t = setTimeout(fim, prazoMs);
      ouvintes.add(fim);
    });
  }

  /** Tenta entregar o próximo da fila. Chamado também por um relógio. */
  escoar(id: string) {
    const a = this.agente(id);
    if (a.estado !== 'livre' || a.atual || !a.fila.length) return;
    const p = a.fila[0]!;
    if (!this.saidas.entregar(p)) return;
    a.fila.shift();
    a.atual = p;
    p.situacao = 'entregue';
  }
  escoarTodos() { for (const id of this.agentes.keys()) this.escoar(id); }

  private concluir(p: Pedido, situacao: 'pronto' | 'falhou', resposta: string) {
    if (p.situacao === 'pronto' || p.situacao === 'falhou') return;
    p.situacao = situacao;
    p.resposta = resposta;
    const a = this.agente(p.para);
    if (a.atual === p) a.atual = undefined;
    a.fila = a.fila.filter(x => x !== p);
    for (const f of [...(this.ouvintes.get(p.id) ?? [])]) f();
    this.ouvintes.delete(p.id);
    this.saidas.conversa(p, false);
  }
  /** A entrega no terminal não foi confirmada pelo agente. */
  naoEntregue(p: Pedido) {
    this.concluir(p, 'falhou', 'A mensagem foi escrita no terminal, mas o agente não a leu.');
  }

  // ---- eventos vindos do terminal e dos hooks ----
  iniciou(id: string) { this.agente(id).abrindo = true; this.mudar(id, 'iniciando'); }
  /** Ainda não começou: parou em uma pergunta (confiar na pasta, usar o Chrome), que não avisa por hook. */
  demorouParaAbrir(id: string) { if (this.agente(id).abrindo) this.mudar(id, 'atencao'); }
  abrindo(id: string) { return !!this.agente(id).abrindo; }
  pronto(id: string) {
    // SessionStart também dispara no meio de um turno (compactação).
    const a = this.agente(id);
    if (a.abrindo) { a.abrindo = false; this.mudar(id, 'livre'); }
    this.escoar(id);
  }
  recebeuPrompt(id: string, prompt: string) {
    const a = this.agente(id);
    this.mudar(id, 'ocupado');
    if (!a.atual) return;
    if (prompt.includes(marca(a.atual.id))) a.atual.situacao = 'lido';
    else if (a.atual.situacao === 'lido') this.concluir(a.atual, 'falhou', 'O usuário interrompeu esse agente e deu outra instrução.');
  }
  terminouTurno(id: string, resposta: string) {
    const a = this.agente(id);
    if (a.atual?.situacao === 'lido') this.concluir(a.atual, 'pronto', resposta);
    this.mudar(id, 'livre');
    this.escoar(id);
  }
  falhouTurno(id: string, motivo: string) {
    const a = this.agente(id);
    if (a.atual?.situacao === 'lido') this.concluir(a.atual, 'falhou', motivo);
    this.mudar(id, 'livre');
    this.escoar(id);
  }
  /** Parado no prompt há um tempo: se havia pedido em curso, foi interrompido com Esc. */
  ocioso(id: string) {
    if (this.estado(id) === 'ocupado' || this.estado(id) === 'atencao') {
      this.falhouTurno(id, 'O agente foi interrompido antes de responder.');
    }
  }
  precisaDeAtencao(id: string) { if (this.estado(id) === 'ocupado') this.mudar(id, 'atencao'); }
  retomou(id: string) { if (this.estado(id) === 'atencao') this.mudar(id, this.abrindo(id) ? 'iniciando' : 'ocupado'); }
  encerrou(id: string) {
    const a = this.agente(id);
    a.abrindo = false;
    this.mudar(id, 'encerrado');
    for (const p of [...(a.atual ? [a.atual] : []), ...a.fila]) this.concluir(p, 'falhou', 'O agente foi encerrado.');
  }
}
