// Limites de uso da conta do Claude (sessão de 5 horas e semana), como o Claude Code os entrega à linha de status.

export interface Limite { pct: number; reseta: number }
export interface Uso { cinco?: Limite; sete?: Limite; em: number }

const limite = (x: any): Limite | undefined =>
  typeof x?.used_percentage === 'number' && typeof x?.resets_at === 'number'
    ? { pct: Math.round(x.used_percentage), reseta: x.resets_at * 1000 }
    : undefined;

/** Lê o campo rate_limits da linha de status; não existe para quem usa chave de API. */
export function lerLimites(r: any, agora = Date.now()): Uso | undefined {
  const cinco = limite(r?.five_hour), sete = limite(r?.seven_day);
  return cinco || sete ? { cinco, sete, em: agora } : undefined;
}

export const nivel = (pct: number) => (pct >= 80 ? 'alto' : pct >= 50 ? 'medio' : 'baixo');

/** "em 2h 14min", "em 3 dias e 5h". */
export function falta(ms: number, agora = Date.now()) {
  const min = Math.max(0, Math.round((ms - agora) / 60000));
  if (min < 60) return `em ${min}min`;
  const h = Math.floor(min / 60), d = Math.floor(h / 24);
  if (d >= 1) return h % 24 ? `em ${d} ${d > 1 ? 'dias' : 'dia'} e ${h % 24}h` : `em ${d} ${d > 1 ? 'dias' : 'dia'}`;
  return min % 60 ? `em ${h}h ${min % 60}min` : `em ${h}h`;
}

/** "14:00", "amanhã 09:00", "sex 09:00". */
export function quando(ms: number, agora = Date.now()) {
  const alvo = new Date(ms), hoje = new Date(agora);
  const hora = alvo.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const dias = Math.round((new Date(alvo).setHours(0, 0, 0, 0) - new Date(hoje).setHours(0, 0, 0, 0)) / 86400000);
  if (dias <= 0) return hora;
  if (dias === 1) return `amanhã ${hora}`;
  return `${alvo.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')} ${hora}`;
}

/** Linha colorida mostrada embaixo da caixa de digitação de cada agente. */
export function linhaDoTerminal(u: Uso, agora = Date.now()) {
  const cores = { baixo: 114, medio: 179, alto: 203 };
  const fraco = (t: string) => `\x1b[38;5;245m${t}\x1b[39m`;
  const parte = (rotulo: string, l?: Limite) => {
    if (!l) return '';
    if (l.reseta <= agora) return `${fraco(rotulo)} ${fraco('renovado')}`;
    const cor = cores[nivel(l.pct)], cheio = Math.round(Math.min(100, l.pct) / 10);
    const barra = `\x1b[38;5;${cor}m${'━'.repeat(cheio)}\x1b[38;5;238m${'━'.repeat(10 - cheio)}\x1b[39m`;
    return `${fraco(rotulo)} ${barra} \x1b[1;38;5;${cor}m${l.pct}%\x1b[22;39m ${fraco(`· reseta ${quando(l.reseta, agora)}`)}`;
  };
  return [parte('Sessão 5h', u.cinco), parte('Semana', u.sete)].filter(Boolean).join('    ');
}
