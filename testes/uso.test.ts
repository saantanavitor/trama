import { test } from 'node:test';
import assert from 'node:assert/strict';
import { falta, lerLimites, linhaDoTerminal, quando } from '../src/uso.ts';

const agora = new Date(2026, 11, 18, 10, 0).getTime();
test('lê os limites da linha de status', () => {
  const u = lerLimites({ five_hour: { used_percentage: 20.4, resets_at: agora / 1000 + 3600 }, seven_day: { used_percentage: 43, resets_at: agora / 1000 + 86400 * 3 } }, agora);
  assert.deepEqual(u, { cinco: { pct: 20, reseta: agora + 3600000 }, sete: { pct: 43, reseta: agora + 86400000 * 3 }, em: agora });
  assert.equal(lerLimites(undefined), undefined);
});
test('formata quanto falta e quando reseta', () => {
  assert.equal(falta(agora + 134 * 60000, agora), 'em 2h 14min');
  assert.equal(falta(agora + 45 * 60000, agora), 'em 45min');
  assert.equal(falta(agora + (3 * 24 + 5) * 3600000, agora), 'em 3 dias e 5h');
  assert.equal(quando(agora + 4 * 3600000, agora), '14:00');
  assert.equal(quando(agora + 23 * 3600000, agora), 'amanhã 09:00');
});
test('linha do terminal mostra os dois limites', () => {
  const linha = linhaDoTerminal({ cinco: { pct: 85, reseta: agora + 3600000 }, sete: { pct: 10, reseta: agora - 1 }, em: agora }, agora).replace(/\x1b\[[\d;]*m/g, '');
  assert.equal(linha, 'Sessão 5h ━━━━━━━━━━ 85% · reseta 11:00    Semana renovado');
});
