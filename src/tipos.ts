import type { Uso } from './uso.ts';
export type Estado = 'iniciando' | 'livre' | 'ocupado' | 'atencao' | 'encerrado';

export interface NoSalvo {
  id: string;
  tipo: 'agente' | 'terminal' | 'nota';
  nome: string;
  x: number; y: number; largura: number; altura: number;
  /** Posição na paleta de cores dos agentes. */
  cor?: number;
  /** Instruções próprias do agente, somadas às gerais. */
  papel?: string;
  /** Agente que criou este nó; só ele pode encerrá-lo. */
  criadoPor?: string;
}
/** Mudança no canvas feita por um agente. */
export interface Mudanca { nos: NoSalvo[]; conexoes: Conexao[]; removidos: string[] }
export interface Conexao { id: string; de: string; para: string }
export interface Quadro {
  nos: NoSalvo[];
  conexoes: Conexao[];
  /** Os nós se arrumam sozinhos para ocupar a tela, até o usuário mover algum. */
  auto?: boolean;
  visao?: { x: number; y: number; zoom: number };
}

export interface ResumoWorkspace { nome: string; titulo: string; agentes: { id: string; nome: string; cor: number; estado: Estado }[] }
/** Um pedido de um agente a outro, com a resposta quando chega. */
export interface Troca { id: string; de: string; para: string; texto: string; quando: number; resposta?: string; falhou?: boolean }
export interface Panorama { raiz: string; atual: string | null; workspaces: ResumoWorkspace[] }

export interface ApiTrama {
  panorama(): Promise<Panorama>;
  /** Devolve uma mensagem de erro ou null. */
  criarWorkspace(nome: string, comOrquestrador?: boolean): Promise<string | null>;
  abrirWorkspace(nome: string): Promise<{ quadro: Quadro; trocas: Troca[] }>;
  renomearWorkspace(nome: string, novo: string): Promise<string | null>;
  excluirWorkspace(nome: string): Promise<string | null>;
  mostrarPasta(nome: string | null): void;
  salvar(workspace: string, q: Quadro): void;
  aoMudarPanorama(f: (p: Panorama) => void): () => void;
  abrir(id: string, colunas: number, linhas: number): Promise<{ novo: boolean; historico: string; estado: Estado }>;
  reiniciar(id: string): Promise<void>;
  remover(id: string): void;
  digitar(id: string, dados: string): void;
  redimensionar(id: string, colunas: number, linhas: number): void;
  lerNota(id: string): Promise<string>;
  escreverNota(id: string, texto: string): void;
  copiar(texto: string): void;
  areaDeTransferencia(): Promise<{ texto: string; imagem: boolean }>;
  aoReceber(f: (id: string, dados: string) => void): () => void;
  aoMudarEstado(f: (id: string, estado: Estado) => void): () => void;
  aoMudarNota(f: (id: string, texto: string) => void): () => void;
  aoMudarQuadro(f: (workspace: string, m: Mudanca) => void): () => void;
  uso(): Promise<Uso | null>;
  aoMudarUso(f: (u: Uso) => void): () => void;
  aoTrocar(f: (t: Troca) => void): () => void;
  /** O usuário clicou numa notificação de que um agente pediu atenção. */
  aoIrPara(f: (workspace: string, id: string) => void): () => void;
}
