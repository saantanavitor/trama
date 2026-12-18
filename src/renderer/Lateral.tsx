import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import type { Panorama } from '../tipos.ts';
import { corDe, Dialogo, Icone, ROTULOS } from './comum.tsx';

export function NomeWorkspace({ inicial = '', rotulo, botao, aviso, enviar, aoTerminar }: {
  inicial?: string; rotulo: string; botao: string; aviso?: string; enviar(nome: string): Promise<string | null>; aoTerminar?(): void;
}) {
  const [nome, setNome] = useState(inicial);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  async function confirmar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    const falha = await enviar(nome);
    setEnviando(false);
    if (falha) setErro(falha); else aoTerminar?.();
  }
  return (
    <form className="formulario" onSubmit={e => void confirmar(e)}>
      <label>{rotulo}
        <input autoFocus value={nome} maxLength={60} spellCheck={false} aria-invalid={!!erro} onFocus={e => e.target.select()}
          onChange={e => { setNome(e.target.value); setErro(null); }} />
      </label>
      {erro ? <p className="erro" role="alert">{erro}</p> : aviso && <p>{aviso}</p>}
      <div className="botoes">
        {aoTerminar && <button type="button" onClick={aoTerminar}>Cancelar</button>}
        <button type="submit" className="principal" disabled={enviando || !nome.trim()}>{botao}</button>
      </div>
    </form>
  );
}

type Tarefa = { tipo: 'criar' } | { tipo: 'renomear' | 'excluir'; nome: string };

export function Lateral({ panorama, aoEscolher, aoIrPara }: { panorama: Panorama; aoEscolher(nome: string): void; aoIrPara(workspace: string, id: string): void }) {
  const [tarefa, setTarefa] = useState<Tarefa | null>(null);
  const [menu, setMenu] = useState<{ nome: string; x: number; y: number } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const terminar = () => { setTarefa(null); setErro(null); };
  useEffect(() => {
    if (!menu) return;
    const fechar = (e: Event) => { if (!(e instanceof KeyboardEvent) || e.key === 'Escape') setMenu(null); };
    addEventListener('click', fechar); addEventListener('keydown', fechar); addEventListener('blur', fechar);
    return () => { removeEventListener('click', fechar); removeEventListener('keydown', fechar); removeEventListener('blur', fechar); };
  }, [menu]);
  const tituloDe = (nome: string) => panorama.workspaces.find(w => w.nome === nome)?.titulo ?? nome;
  const emUso = (nome: string) => (panorama.workspaces.find(w => w.nome === nome)?.agentes.length ?? 0) > 0;

  return (
    <nav className="lateral" aria-label="Workspaces">
      <header><h2>Workspaces</h2>
        <button aria-label="Novo workspace" title="Novo workspace" onClick={() => setTarefa({ tipo: 'criar' })}><Icone nome="mais" /></button></header>
      <ul>
        {panorama.workspaces.map(w => (
          <li key={w.nome} className={w.nome === panorama.atual ? 'atual' : ''}>
            <div className="linha" onContextMenu={e => { e.preventDefault(); setMenu({ nome: w.nome, x: e.clientX, y: e.clientY }); }}>
              <button className="workspace" aria-current={w.nome === panorama.atual ? 'page' : undefined} title={w.titulo} onClick={() => aoEscolher(w.nome)}>{w.titulo}</button>
              <button className="mais" aria-label={`Opções de ${w.titulo}`} title="Opções" onClick={e => {
                e.stopPropagation();
                const r = e.currentTarget.getBoundingClientRect();
                setMenu({ nome: w.nome, x: r.left, y: r.bottom + 2 });
              }}><Icone nome="opcoes" /></button>
            </div>
            {w.agentes.length > 0 && (
              <ul>{w.agentes.map(a => (
                <li key={a.id}><button className="agente" data-estado={a.estado} style={{ '--cor': corDe(a.cor) } as CSSProperties} onClick={() => aoIrPara(w.nome, a.id)}>
                  <i className="marca" /><span>{a.nome}</span><small>{ROTULOS[a.estado]}</small></button></li>
              ))}</ul>
            )}
          </li>
        ))}
      </ul>

      {menu && (
        <div className="menu" role="menu" style={{ left: menu.x, top: menu.y }}>
          <button role="menuitem" onClick={() => setTarefa({ tipo: 'renomear', nome: menu.nome })}>Renomear</button>
          <button role="menuitem" onClick={() => window.trama.mostrarPasta(menu.nome)}>Abrir pasta</button>
          <button role="menuitem" className="perigo" onClick={() => setTarefa({ tipo: 'excluir', nome: menu.nome })}>Excluir</button>
        </div>
      )}
      {tarefa?.tipo === 'criar' && (
        <Dialogo titulo="Novo workspace" aoFechar={terminar}>
          <NomeWorkspace rotulo="Nome" botao="Criar" enviar={n => window.trama.criarWorkspace(n)} aoTerminar={terminar} />
        </Dialogo>
      )}
      {tarefa?.tipo === 'renomear' && (
        <Dialogo titulo="Renomear workspace" aoFechar={terminar}>
          <NomeWorkspace rotulo="Nome" botao="Renomear" inicial={tituloDe(tarefa.nome)} enviar={n => window.trama.renomearWorkspace(tarefa.nome, n)} aoTerminar={terminar}
            />
        </Dialogo>
      )}
      {tarefa?.tipo === 'excluir' && (
        <Dialogo titulo={`Excluir "${tituloDe(tarefa.nome)}"?`} aoFechar={terminar}>
          <p>A pasta e todos os arquivos dela vão para a Lixeira do Windows.{emUso(tarefa.nome) && ' Os agentes serão encerrados.'}</p>
          {erro && <p className="erro" role="alert">{erro}</p>}
          <div className="botoes">
            <button onClick={terminar}>Cancelar</button>
            <button className="perigo" onClick={async () => {
              const falha = await window.trama.excluirWorkspace(tarefa.nome);
              if (falha) setErro(falha); else terminar();
            }}>Mover para a Lixeira</button>
          </div>
        </Dialogo>
      )}
    </nav>
  );
}
