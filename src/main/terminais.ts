import * as pty from 'node-pty';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter } from 'node:path';

const LIMITE_HISTORICO = 400_000;

interface Terminal {
  proc: pty.IPty;
  historico: string;
  chave: string;
  ultimaTecla: number;
}

/** Ambiente herdado, sem as variáveis de uma sessão do Claude Code que tenha aberto o Trama. */
function ambienteBase(): Record<string, string> {
  const env: Record<string, string> = {};
  const aninhado = !!process.env.CLAUDECODE;
  for (const [k, v] of Object.entries(process.env)) {
    if (v === undefined) continue;
    if (aninhado && /^(CLAUDE|ANTHROPIC_)/.test(k) && k !== 'CLAUDE_CODE_GIT_BASH_PATH' && k !== 'CLAUDE_CONFIG_DIR') continue;
    env[k] = v;
  }
  return env;
}

export class Terminais {
  private vivos = new Map<string, Terminal>();
  private chaves = new Map<string, string>();
  constructor(
    private bin: string,
    private url: () => string,
    private aoReceber: (id: string, dados: string) => void,
    private aoEncerrar: (id: string, colunas: number, linhas: number) => void,
  ) {}

  dono(chave: string) { return this.chaves.get(chave); }
  historico(id: string) { return this.vivos.get(id)?.historico; }

  abrir(id: string, opcoes: { comando?: string; pasta?: string; colunas: number; linhas: number }) {
    this.fechar(id);
    const chave = randomBytes(24).toString('hex');
    const env = ambienteBase();
    const nomePath = Object.keys(env).find(k => k.toUpperCase() === 'PATH') ?? 'PATH';
    env[nomePath] = this.bin + delimiter + (env[nomePath] ?? '');
    Object.assign(env, { TRAMA_URL: this.url(), TRAMA_CHAVE: chave, TERM: 'xterm-256color', COLORTERM: 'truecolor',
      CLAUDE_CODE_DISABLE_AGENT_VIEW: '1' }); // ver disableAgentView em main.ts

    const win = process.platform === 'win32';
    const [arquivo, args]: [string, string | string[]] = opcoes.comando
      // Sem shell por baixo: se o agente fechar, nada que chegue depois vira comando.
      ? win ? ['cmd.exe', `/d /s /c "${opcoes.comando}"`] : ['/bin/sh', ['-c', `exec ${opcoes.comando}`]]
      : win ? ['powershell.exe', ['-NoLogo']] : [process.env.SHELL ?? '/bin/bash', []];

    const proc = pty.spawn(arquivo, args, {
      name: 'xterm-256color', cols: Math.max(opcoes.colunas, 20), rows: Math.max(opcoes.linhas, 5),
      cwd: opcoes.pasta && existsSync(opcoes.pasta) ? opcoes.pasta : homedir(), env,
    });
    const t: Terminal = { proc, historico: '', chave, ultimaTecla: 0 };
    this.vivos.set(id, t);
    this.chaves.set(chave, id);
    proc.onData(d => {
      if (this.vivos.get(id) !== t) return;
      t.historico = (t.historico + d).slice(-LIMITE_HISTORICO);
      this.aoReceber(id, d);
    });
    proc.onExit(() => {
      this.chaves.delete(chave);
      if (this.vivos.get(id) !== t) return; // já foi substituído
      this.vivos.delete(id);
      this.aoEncerrar(id, proc.cols, proc.rows);
    });
  }

  digitar(id: string, dados: string) {
    const t = this.vivos.get(id);
    if (!t) return;
    // Respostas automáticas do emulador (foco, posição do cursor, cores) não contam como digitação.
    if (!/^\x1b(\[[IO?\d<>]|\]|P)/.test(dados)) t.ultimaTecla = Date.now();
    t.proc.write(dados);
  }
  digitandoAgora(id: string) { return Date.now() - (this.vivos.get(id)?.ultimaTecla ?? 0) < 5000; }

  colar(id: string, texto: string) {
    // Sem caracteres de controle, o texto não consegue sair da colagem e virar tecla.
    const limpo = texto.replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '');
    this.vivos.get(id)?.proc.write(`\x1b[200~${limpo}\x1b[201~`);
  }
  enter(id: string) { this.vivos.get(id)?.proc.write('\r'); }

  redimensionar(id: string, colunas: number, linhas: number) {
    if (colunas > 1 && linhas > 1) try { this.vivos.get(id)?.proc.resize(colunas, linhas); } catch { /* acabou de fechar */ }
  }
  fechar(id: string) {
    const t = this.vivos.get(id);
    if (!t) return;
    this.vivos.delete(id);
    this.chaves.delete(t.chave);
    try { t.proc.kill(); } catch { /* já fechou */ }
  }
  fecharTodos() { for (const id of [...this.vivos.keys()]) this.fechar(id); }
}
