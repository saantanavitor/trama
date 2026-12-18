import { Component, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { ReactFlowProvider } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import '@xterm/xterm/css/xterm.css';
import './estilo.css';
import type { Panorama, Quadro, Troca } from '../tipos.ts';
import { Canvas } from './Canvas.tsx';
import { Lateral } from './Lateral.tsx';
import { BarraDeUso } from './Uso.tsx';

/** Os agentes rodam fora da interface, então recarregar a tela não interrompe nada. */
class Protecao extends Component<{ children: ReactNode }, { erro?: Error }> {
  override state: { erro?: Error } = {};
  static getDerivedStateFromError(erro: Error) { return { erro }; }
  override render() {
    if (!this.state.erro) return this.props.children;
    return (
      <main className="inicio">
        <h1>A tela parou de funcionar</h1>
        <p>Seus agentes continuam rodando. Recarregue para voltar a vê-los.<br />Detalhe: {this.state.erro.message}</p>
        <button className="principal" onClick={() => location.reload()}>Recarregar</button>
      </main>
    );
  }
}

type Aberto = { nome: string; quadro: Quadro; trocas: Troca[] };

function App({ inicial }: { inicial: Panorama }) {
  const [panorama, setPanorama] = useState(inicial);
  const [aberto, setAberto] = useState<Aberto | null>(null);
  const [alvo, setAlvo] = useState<{ workspace: string; id: string } | null>(null);
  useEffect(() => window.trama.aoMudarPanorama(setPanorama), []);
  const irPara = (workspace: string, id: string) => { setPanorama(p => ({ ...p, atual: workspace })); setAlvo({ workspace, id }); };
  useEffect(() => window.trama.aoIrPara(irPara), []);

  const { atual } = panorama;
  useEffect(() => {
    if (!atual) return setAberto(null);
    let vale = true;
    void window.trama.abrirWorkspace(atual).then(r => { if (vale) setAberto({ nome: atual, ...r }); });
    return () => { vale = false; };
  }, [atual]);

  if (!atual) {
    return (
      <main className="vazio">
        <button className="principal" autoFocus onClick={() => void window.trama.criarWorkspace('Meu workspace', true)}>Criar orquestrador</button>
      </main>
    );
  }
  const escolher = (nome: string) => setPanorama(p => ({ ...p, atual: nome }));
  const resumo = panorama.workspaces.find(w => w.nome === atual);
  const agentes = resumo?.agentes ?? [];
  return (
    <div className="app">
      <Lateral panorama={panorama} aoEscolher={escolher} aoIrPara={irPara} />
      <BarraDeUso />
      {aberto?.nome === atual
        ? <ReactFlowProvider key={atual}><Canvas workspace={atual} titulo={resumo?.titulo ?? atual} inicial={aberto.quadro} trocasIniciais={aberto.trocas} alvo={alvo?.workspace === atual ? alvo : null} agentes={agentes} /></ReactFlowProvider>
        : <main />}
    </div>
  );
}

void window.trama.panorama().then(p => createRoot(document.getElementById('raiz')!).render(<Protecao><App inicial={p} /></Protecao>));
