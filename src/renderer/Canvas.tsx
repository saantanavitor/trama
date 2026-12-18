import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ConnectionMode, ReactFlow, useNodesState, useReactFlow, useViewport, type Edge, type NodeChangeset,
} from '@xyflow/react';
import type { Estado, NoSalvo, Quadro, Troca } from '../tipos.ts';
import { Acoes, corDe, Dialogo, focarNo, Icone, ROTULOS, type NoTrama } from './comum.tsx';
import { NOME_ORQUESTRADOR, PAPEL_ORQUESTRADOR } from '../papeis.ts';
import { Conversa } from './Conversa.tsx';
import { Ligacao, NoNota, NoTerminal, type LinhaTrama } from './Nos.tsx';

const tiposDeNo = { agente: NoTerminal, terminal: NoTerminal, nota: NoNota };
const tiposDeLinha = { ligacao: Ligacao };
const TAMANHO = { agente: [640, 440], terminal: [600, 380], nota: [280, 240] } as const;
const BASE = { agente: NOME_ORQUESTRADOR, terminal: 'Terminal', nota: 'Nota' };

const paraFlow = (n: NoSalvo): NoTrama => ({
  id: n.id, type: n.tipo, position: { x: n.x, y: n.y }, width: n.largura, height: n.altura,
  data: { nome: n.nome, cor: n.cor ?? 0, papel: n.papel, criadoPor: n.criadoPor }, dragHandle: '.cabecalho', deletable: false,
});
const par = (a: string, b: string) => [a, b].sort().join();

/** Escolhe os lados mais próximos para a linha não atravessar os nós. */
function lados(a: NoTrama, b: NoTrama) {
  const folgaX = Math.max(b.position.x - a.position.x - a.width!, a.position.x - b.position.x - b.width!);
  const folgaY = Math.max(b.position.y - a.position.y - a.height!, a.position.y - b.position.y - b.height!);
  return folgaX >= folgaY
    ? a.position.x < b.position.x ? { sourceHandle: 'r', targetHandle: 'l' } : { sourceHandle: 'l', targetHandle: 'r' }
    : a.position.y < b.position.y ? { sourceHandle: 'b', targetHandle: 't' } : { sourceHandle: 't', targetHandle: 'b' };
}

/** Divide a área visível entre os terminais, em grade, com cada nota embaixo do terminal a que está ligada. */
const MARGEM = 16, VAO = 52, VAO_NOTA = 40;
function ladrilhar(nos: NoTrama[], linhasAtuais: Edge[], largura: number, altura: number) {
  const notas = nos.filter(n => n.type === 'nota'), telas = nos.filter(n => n.type !== 'nota');
  const rets = new Map<string, { x: number; y: number; w: number; h: number }>();
  const W = largura - 2 * MARGEM, H = altura - 2 * MARGEM;
  if (!telas.length) {
    const cols = Math.max(1, Math.floor((W + 16) / 316));
    notas.forEach((n, i) => rets.set(n.id, { x: MARGEM + (i % cols) * 316, y: MARGEM + Math.floor(i / cols) * 256, w: 300, h: 240 }));
  } else {
    const doTerminal = new Map(telas.map(t => [t.id, [] as NoTrama[]]));
    for (const n of notas) {
      const l = linhasAtuais.find(x => (x.source === n.id && doTerminal.has(x.target)) || (x.target === n.id && doTerminal.has(x.source)));
      const menosCheio = [...doTerminal].reduce((a, b) => (b[1].length < a[1].length ? b : a))[0];
      doTerminal.get(l ? (l.source === n.id ? l.target : l.source) : menosCheio)!.push(n);
    }
    let cols = 1, melhor = 0;
    for (let c = 1; c <= telas.length; c++) {
      const l = Math.ceil(telas.length / c);
      const valor = Math.min((W - (c - 1) * VAO) / c / 560, (H - (l - 1) * VAO) / l / 520);
      if (valor > melhor) { melhor = valor; cols = c; }
    }
    const linhas = Math.ceil(telas.length / cols);
    const total = Math.max(W, cols * 440 + (cols - 1) * VAO);
    const h = Math.max(300, (H - (linhas - 1) * VAO) / linhas);
    telas.forEach((t, i) => {
      const linha = Math.floor(i / cols);
      const naLinha = linha === linhas - 1 ? telas.length - linha * cols : cols; // a última linha se alarga
      const w = (total - (naLinha - 1) * VAO) / naLinha;
      const x = MARGEM + (i % cols) * (w + VAO), y = MARGEM + linha * (h + VAO);
      const minhas = doTerminal.get(t.id)!;
      const hNota = minhas.length ? Math.min(230, Math.max(110, h * 0.27)) : 0;
      const hTela = minhas.length ? h - hNota - VAO_NOTA : h;
      rets.set(t.id, { x, y, w, h: hTela });
      const wNota = (w - (minhas.length - 1) * 16) / Math.max(1, minhas.length);
      minhas.forEach((n, k) => rets.set(n.id, { x: x + k * (wNota + 16), y: y + hTela + VAO_NOTA, w: wNota, h: hNota }));
    });
  }

  const maxX = Math.max(0, ...[...rets.values()].map(r => r.x + r.w)) + MARGEM, maxY = Math.max(0, ...[...rets.values()].map(r => r.y + r.h)) + MARGEM;
  const zoom = Math.min(1, largura / maxX, altura / maxY);
  return { rets, visao: zoom > 0.995 ? { x: 0, y: 0, zoom: 1 } : { x: (largura - maxX * zoom) / 2, y: (altura - maxY * zoom) / 2, zoom } };
}

export function Canvas({ workspace, titulo, inicial, trocasIniciais, alvo, agentes }: {
  titulo: string;
  workspace: string; inicial: Quadro; trocasIniciais: Troca[]; alvo: { id: string } | null; agentes: { id: string; estado: Estado }[];
}) {
  const flow = useReactFlow<NoTrama>();
  const { zoom } = useViewport();
  const [nos, setNos, aplicarNos] = useNodesState<NoTrama>(inicial.nos.map(paraFlow));
  const [linhas, setLinhas] = useState<Edge[]>(inicial.conexoes.map(c => ({ id: c.id, source: c.de, target: c.para })));
  const [auto, setAuto] = useState(inicial.auto ?? true);
  const [ampliado, setAmpliado] = useState<string | null>(null);
  const [trocas, setTrocas] = useState(trocasIniciais);
  const [conversa, setConversa] = useState<string | null>(null);
  const [solto, setSolto] = useState<{ de: string; x: number; y: number } | null>(null);
  const [adicionando, setAdicionando] = useState<{ x: number; y: number } | null>(null);
  const [ajuda, setAjuda] = useState(false);
  useEffect(() => {
    if (!adicionando) return;
    const fechar = (e: Event) => { if (!(e instanceof KeyboardEvent) || e.key === 'Escape') setAdicionando(null); };
    addEventListener('click', fechar); addEventListener('keydown', fechar);
    return () => { removeEventListener('click', fechar); removeEventListener('keydown', fechar); };
  }, [adicionando]);
  const [tam, setTam] = useState({ w: 0, h: 0 });
  const area = useRef<HTMLDivElement>(null);
  const visao = useRef(inicial.visao);
  const atuais = useRef({ nos, linhas, auto });
  atuais.current = { nos, linhas, auto };
  const ampliadoRef = useRef(ampliado);
  ampliadoRef.current = ampliado;

  useEffect(() => {
    const obs = new ResizeObserver(([e]) => setTam({ w: e!.contentRect.width, h: e!.contentRect.height }));
    obs.observe(area.current!);
    return () => obs.disconnect();
  }, []);

  // ---- o que os agentes mudam no canvas (vem antes de salvar, para não perder avisos)
  useEffect(() => window.trama.aoMudarQuadro((nome, m) => {
    if (nome !== workspace) return;
    const fora = new Set(m.removidos);
    setNos(ns => [...ns.filter(n => !fora.has(n.id)), ...m.nos.filter(n => !fora.has(n.id) && !ns.some(x => x.id === n.id)).map(paraFlow)]);
    setLinhas(ls => [...ls, ...m.conexoes.filter(c => !ls.some(l => l.id === c.id)).map(c => ({ id: c.id, source: c.de, target: c.para }))]
      .filter(l => !fora.has(l.source) && !fora.has(l.target)));
    if (ampliadoRef.current && fora.has(ampliadoRef.current)) setAmpliado(null);
  }), [workspace, setNos]);

  // ---- salvar
  const salvar = useCallback((ns: NoTrama[], ls: Edge[], a: boolean) => window.trama.salvar(workspace, {
    nos: ns.map(n => ({
      id: n.id, tipo: n.type!, nome: n.data.nome, cor: n.data.cor, papel: n.data.papel, criadoPor: n.data.criadoPor, x: n.position.x, y: n.position.y, largura: n.width ?? 300, altura: n.height ?? 240,
    })),
    conexoes: ls.map(l => ({ id: l.id, de: l.source, para: l.target })), auto: a, visao: visao.current,
  }), [workspace]);
  useEffect(() => salvar(nos, linhas, auto), [nos, linhas, auto, salvar]);

  // ---- arrumação automática
  const chave = [...nos, ...linhas].map(n => n.id).join();
  useEffect(() => {
    if (!auto || ampliado || tam.w < 50 || !atuais.current.nos.length) return;
    const { rets, visao: v } = ladrilhar(atuais.current.nos, atuais.current.linhas, tam.w, tam.h);
    setNos(ns => ns.map(n => {
      const r = rets.get(n.id);
      return r ? { ...n, position: { x: r.x, y: r.y }, width: r.w, height: r.h } : n;
    }));
    visao.current = v;
    void flow.setViewport(v);
  }, [auto, ampliado, tam, chave, flow, setNos]);

  function aoMudarNos(mudancas: NodeChangeset<NoTrama>) {
    // Mexeu com a mão: a partir daqui o lugar é do usuário.
    const mexeu = atuais.current.nos.some(n => mudancas.getForNode(n.id).some(m =>
      (m.type === 'position' && m.dragging) || (m.type === 'dimensions' && m.resizing)));
    if (mexeu) setAuto(false);
    aplicarNos(mudancas);
  }

  // ---- ampliar e focar
  const voltarPara = useRef(visao.current);
  const ampliar = useCallback((id: string | null) => {
    setAmpliado(antes => {
      if (!antes && id) voltarPara.current = flow.getViewport();
      const novo = antes === id ? null : id;
      if (!novo && antes && voltarPara.current) void flow.setViewport(voltarPara.current);
      if (novo) void flow.setViewport({ x: 0, y: 0, zoom: 1 });
      return novo;
    });
    if (id) setTimeout(() => focarNo(id), 60);
  }, [flow]);
  useEffect(() => {
    if (!ampliado) return;
    const fechar = (e: KeyboardEvent) => { if (e.key === 'Escape') ampliar(ampliadoRef.current); };
    addEventListener('keydown', fechar);
    return () => removeEventListener('keydown', fechar);
  }, [ampliado, ampliar]);
  // ---- agentes esperando aprovação no terminal deles
  const emAtencao = useMemo(() => agentes.filter(a => a.estado === 'atencao').map(a => a.id), [agentes]);
  const ultimoFoco = useRef<string | null>(null);
  const focarAtencao = useCallback(() => {
    if (!emAtencao.length) return;
    const i = emAtencao.indexOf(ampliado ?? ultimoFoco.current ?? '');
    const alvo = emAtencao[(i + 1) % emAtencao.length]!;
    ultimoFoco.current = alvo;
    ampliar(alvo);
  }, [emAtencao, ampliado, ampliar]);
  useEffect(() => {
    if (!alvo) return;
    const { id } = alvo;
    if (ampliadoRef.current) { if (ampliadoRef.current !== id) setAmpliado(id); }
    else if (!atuais.current.auto) void flow.fitView({ nodes: [{ id }], maxZoom: 1, padding: 0.1, duration: 180 });
    setNos(ns => ns.map(n => (!!n.selected === (n.id === id) ? n : { ...n, selected: n.id === id })));
    const t = setTimeout(() => focarNo(id), 80);
    return () => clearTimeout(t);
  }, [alvo, flow, setNos]);

  // ---- conversas
  useEffect(() => window.trama.aoTrocar(t => setTrocas(ts => (ts.some(x => x.id === t.id) ? ts.map(x => (x.id === t.id ? t : x)) : [...ts, t]))), []);
  const porPar = useMemo(() => Map.groupBy(trocas, t => par(t.de, t.para)), [trocas]);

  // ---- criar, renomear, remover
  const nomeLivre = (desejado: string, menos?: string) => {
    const usados = new Set(atuais.current.nos.filter(n => n.id !== menos).map(n => n.data.nome.toLowerCase()));
    let nome = desejado;
    for (let i = 2; usados.has(nome.toLowerCase()); i++) nome = `${desejado} ${i}`;
    return nome;
  };
  const criar = (tipo: NoSalvo['tipo'], pos?: { x: number; y: number }): NoTrama => {
    const existentes = atuais.current.nos;
    const cores = existentes.filter(n => n.type === 'agente').map(n => n.data.cor);
    let cor = 0;
    while (cores.includes(cor)) cor++;
    const [largura, altura] = TAMANHO[tipo];
    // Fora da arrumação automática, entra à direita de tudo, sem cobrir nada.
    const direita = Math.max(0, ...existentes.map(n => n.position.x + (n.width ?? 0) + VAO));
    const topo = existentes.length ? Math.min(...existentes.map(n => n.position.y)) : 0;
    return paraFlow({
      id: crypto.randomUUID(), tipo, cor, largura, altura, x: pos?.x ?? direita, y: pos?.y ?? topo,
      nome: nomeLivre(BASE[tipo]), papel: tipo === 'agente' ? PAPEL_ORQUESTRADOR : undefined, // o usuário só cria orquestradores; os demais agentes são criados por eles
    });
  };
  // O processo principal precisa conhecer o nó antes de o terminal dele pedir para abrir.
  const inserir = (novos: NoTrama[], ligar: [string, string][] = []) => {
    const ultimo = novos[novos.length - 1]!.id;
    const ns = [...atuais.current.nos, ...novos].map(n => ({ ...n, selected: n.id === ultimo }));
    const ls = [...atuais.current.linhas, ...ligar.map(([source, target]) => ({ id: crypto.randomUUID(), source, target }))];
    salvar(ns, ls, auto);
    setNos(ns);
    setLinhas(ls);
    setAmpliado(null);
    if (!auto) setTimeout(() => void flow.fitView({ padding: 0.05, maxZoom: 1, duration: 180 }), 60);
    setTimeout(() => focarNo(ultimo), 250);
  };
  function adicionar(tipo: NoSalvo['tipo'], de?: string, pos?: { x: number; y: number }) {
    const agentesNoCanvas = atuais.current.nos.filter(n => n.type === 'agente');
    const origem = de ?? agentesNoCanvas.find(n => n.selected)?.id ?? (agentesNoCanvas.length === 1 ? agentesNoCanvas[0]!.id : undefined);
    const novo = criar(tipo, pos);
    inserir([novo], origem && (de || tipo === 'nota') ? [[origem, novo.id]] : []);
  }
  function ligar(source: string, target: string) {
    if (source === target || atuais.current.linhas.some(l => par(l.source, l.target) === par(source, target))) return;
    setLinhas(ls => [...ls, { id: crypto.randomUUID(), source, target }]);
  }
  const acoes = useMemo(() => ({
    ampliar, ampliado,
    renomear(id: string, nome: string) {
      const limpo = nome.replace(/["\[\]]/g, '').trim();
      if (limpo) setNos(ns => ns.map(n => (n.id === id ? { ...n, data: { ...n.data, nome: nomeLivre(limpo, id) } } : n)));
    },
    remover(id: string) {
      window.trama.remover(id);
      if (ampliado === id) ampliar(id);
      setLinhas(ls => ls.filter(l => l.source !== id && l.target !== id));
      setNos(ns => ns.filter(x => x.id !== id));
    },
  }), [ampliado, ampliar, setLinhas, setNos]);

  // ---- desenho
  const porId = new Map(nos.map(n => [n.id, n]));
  const desenhados = !ampliado ? nos : nos.map(n => (n.id === ampliado
    ? { ...n, position: { x: MARGEM, y: MARGEM }, width: tam.w - 2 * MARGEM, height: tam.h - 2 * MARGEM, draggable: false }
    : { ...n, className: 'fora', draggable: false }));
  const desenhadas: LinhaTrama[] = ampliado ? [] : linhas.flatMap(l => {
    const a = porId.get(l.source), b = porId.get(l.target);
    if (!a || !b) return [];
    const lista = porPar.get(par(a.id, b.id)) ?? [];
    const aberta = lista.find(t => t.resposta === undefined);
    return [{
      ...l, ...lados(a, b), type: 'ligacao' as const, selected: l.id === conversa,
      data: {
        entreAgentes: a.type === 'agente' && b.type === 'agente', trocas: lista.length, ativa: !!aberta,
        cor: aberta ? corDe(porId.get(aberta.de)?.data.cor ?? 0) : '', abrir: () => setConversa(l.id),
        rotulo: lista.length ? `Ver conversa entre ${a.data.nome} e ${b.data.nome} (${lista.length})` : `${a.data.nome} e ${b.data.nome} ainda não se falaram`,
      },
    }];
  });
  const aberta = linhas.find(l => l.id === conversa);
  const [ca, cb] = [aberta && porId.get(aberta.source), aberta && porId.get(aberta.target)];
  const fecharFlutuantes = () => { setConversa(null); setSolto(null); };

  return (
    <Acoes.Provider value={acoes}>
      <main>
        <header className="topo">
          <h1 title={titulo}>{titulo}</h1>
          {nos.length > 0 && <div className="ferramentas">
            <button aria-haspopup="menu" aria-expanded={!!adicionando} onClick={e => {
              e.stopPropagation();
              const r = e.currentTarget.getBoundingClientRect();
              setAdicionando(adicionando ? null : { x: r.left, y: r.bottom + 4 });
            }}><Icone nome="mais" />Adicionar</button>
            {!auto && !ampliado && (
              <button title="Ajusta todos os itens ao tamanho da janela" onClick={() => setAuto(true)}><Icone nome="organizar" />Organizar</button>
            )}
            {!ampliado && (
              <>
                <span className="separador" />
                <span className="grupo" role="group" aria-label="Zoom">
                  <button aria-label="Diminuir" title="Diminuir" onClick={() => void flow.zoomOut()}><Icone nome="menos" /></button>
                  <button title="Ver tudo" onClick={() => void flow.fitView({ padding: 0.03, maxZoom: 1, duration: 180 })}>{Math.round(zoom * 100)}%</button>
                  <button aria-label="Aumentar" title="Aumentar" onClick={() => void flow.zoomIn()}><Icone nome="mais" /></button>
                </span>
              </>
            )}
            {emAtencao.length > 0 && (
              <>
                <span className="separador" />
                <button className="atencao" title={`${emAtencao.length} agente(s) esperando você — clique para focar o próximo`} onClick={focarAtencao}>
                  {emAtencao.length} {emAtencao.length === 1 ? ROTULOS.atencao : 'precisam de você'}
                </button>
              </>
            )}
          </div>}
          {ampliado && <button onClick={() => ampliar(ampliado)}><Icone nome="reduzir" />Voltar ao canvas</button>}
          {nos.length > 0 && <button title="Atalhos do terminal" onClick={() => setAjuda(true)}><Icone nome="ajuda" />Ajuda</button>}
        </header>
        <div className="area" ref={area}>
          <ReactFlow nodes={desenhados} edges={desenhadas} nodeTypes={tiposDeNo} edgeTypes={tiposDeLinha} onNodesChange={aoMudarNos}
            connectionMode={ConnectionMode.Loose} connectionRadius={40} minZoom={0.2} maxZoom={1.6} deleteKeyCode={null}
            elevateEdgesOnSelect={false} zoomOnDoubleClick={false} panOnDrag={!ampliado} zoomOnScroll={!ampliado} zoomOnPinch={!ampliado} nodeDragThreshold={4}
            defaultViewport={inicial.visao ?? { x: 0, y: 0, zoom: 1 }} proOptions={{ hideAttribution: true }}
            onMoveEnd={(_, v) => { if (!ampliadoRef.current) { visao.current = v; salvar(atuais.current.nos, atuais.current.linhas, atuais.current.auto); } }}
            onEdgeClick={(_, l) => setConversa(l.id)} onPaneClick={fecharFlutuantes}
            onConnectEnd={(e, estado) => {
              // Basta soltar em qualquer parte do outro item; soltar no vazio oferece criar um.
              const ponto = 'changedTouches' in e ? e.changedTouches[0]! : e;
              const de = estado.fromNode?.id;
              if (!de) return;
              const embaixo = document.elementsFromPoint(ponto.clientX, ponto.clientY).map(x => x.closest<HTMLElement>('.react-flow__node')?.dataset.id).find(Boolean);
              const para = embaixo ?? estado.toNode?.id;
              if (para) return ligar(de, para);
              setTimeout(() => setSolto({ de, x: ponto.clientX, y: ponto.clientY }));
            }} />
          {!nos.length && (
            <div className="vazio"><button className="principal" autoFocus onClick={() => adicionar('agente')}>Criar orquestrador</button></div>
          )}
          {ca && cb && !ampliado && (
            <Conversa a={ca} b={cb} trocas={porPar.get(par(ca.id, cb.id)) ?? []} aoFechar={() => setConversa(null)}
              aoDesligar={() => { setLinhas(ls => ls.filter(l => l.id !== conversa)); setConversa(null); }} />
          )}
        </div>
        {adicionando && (
          <div className="menu" role="menu" style={{ left: adicionando.x, top: adicionando.y }}>
            <button role="menuitem" onClick={() => adicionar('agente')}>Orquestrador</button>
            <button role="menuitem" onClick={() => adicionar('nota')}>Nota</button>
            <button role="menuitem" onClick={() => adicionar('terminal')}>Terminal</button>
          </div>
        )}
        {solto && (
          <div className="menu" role="menu" style={{ left: solto.x, top: solto.y }}>
            <button role="menuitem" onClick={() => {
              setSolto(null);
              adicionar('nota', solto.de, flow.screenToFlowPosition({ x: solto.x, y: solto.y }));
            }}>Nova nota ligada</button>
          </div>
        )}
        {ajuda && (
          <Dialogo titulo="Atalhos do terminal" aoFechar={() => setAjuda(false)}>
            <dl className="atalhos">
              <dt><kbd>Shift</kbd> + <kbd>Enter</kbd></dt><dd>Nova linha sem enviar</dd>
              <dt><kbd>Ctrl</kbd> + <kbd>C</kbd></dt><dd>Copia o texto selecionado</dd>
              <dt><kbd>Ctrl</kbd> + <kbd>V</kbd></dt><dd>Cola no terminal</dd>
            </dl>
          </Dialogo>
        )}
      </main>
    </Acoes.Provider>
  );
}
