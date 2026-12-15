import test from 'node:test';
import assert from 'node:assert/strict';
import { Mensageiro, marca, type Pedido } from '../src/main/mensageiro.ts';

function montar(...ids: string[]) {
  const entregues: Pedido[] = [];
  const ctl = { aceita: true };
  const m = new Mensageiro({ entregar: p => (ctl.aceita && entregues.push(p), ctl.aceita), mudouEstado() {}, conversa() {} });
  for (const id of ids) { m.iniciou(id); m.pronto(id); }
  return { m, entregues, ctl };
}

test('entrega, captura a resposta e resolve a espera', async () => {
  const { m } = montar('a', 'b');
  const p = m.pedir('a', 'b', 'oi');
  const espera = m.aguardar(p, 1000);
  m.recebeuPrompt('b', `${marca(p.id)} de A]\noi`);
  m.terminouTurno('b', 'olá');
  assert.equal((await espera).resposta, 'olá');
  assert.equal(m.estado('b'), 'livre');
});

test('agente ocupado só recebe depois de terminar, um por vez e em ordem', () => {
  const { m, entregues } = montar('a', 'b', 'c');
  m.recebeuPrompt('b', 'trabalho do usuário');
  const p1 = m.pedir('a', 'b', '1');
  m.pedir('c', 'b', '2');
  assert.equal(entregues.length, 0);
  m.terminouTurno('b', 'resposta ao usuário');
  assert.deepEqual(entregues.map(p => p.texto), ['1']);
  assert.equal(p1.resposta, undefined);
  m.recebeuPrompt('b', `${marca(p1.id)}]`);
  m.terminouTurno('b', 'r1');
  assert.equal(p1.resposta, 'r1');
  assert.deepEqual(entregues.map(p => p.texto), ['1', '2']);
});

test('não entrega enquanto o agente pede permissão', () => {
  const { m, entregues } = montar('a', 'b');
  m.recebeuPrompt('b', 'x');
  m.precisaDeAtencao('b');
  m.pedir('a', 'b', 'oi');
  m.escoarTodos();
  assert.equal(entregues.length, 0);
});

test('recusa espera circular, direta e indireta', () => {
  const { m } = montar('a', 'b', 'c');
  m.pedir('a', 'b', '1');
  assert.throws(() => m.pedir('b', 'a', 'de volta'));
  m.pedir('b', 'c', '2');
  assert.throws(() => m.pedir('c', 'a', 'de volta'));
});

test('encerrar e interromper falham os pedidos pendentes', () => {
  const { m } = montar('a', 'b');
  const p = m.pedir('a', 'b', '1');
  m.recebeuPrompt('b', marca(p.id));
  m.ocioso('b');
  assert.equal(p.situacao, 'falhou');
  const q = m.pedir('a', 'b', '2');
  m.encerrou('b');
  assert.equal(q.situacao, 'falhou');
  assert.throws(() => m.pedir('a', 'b', '3'));
});

test('prazo devolve o pedido ainda em andamento e só o dono o consulta', async () => {
  const { m } = montar('a', 'b');
  const p = m.pedir('a', 'b', '1');
  assert.equal((await m.aguardar(p, 5)).situacao, 'entregue');
  assert.equal(m.pedido(p.id, 'b'), undefined);
});

test('entrega adiada é tentada de novo', () => {
  const { m, entregues, ctl } = montar('a', 'b');
  ctl.aceita = false;
  m.pedir('a', 'b', '1');
  ctl.aceita = true;
  m.escoarTodos();
  assert.equal(entregues.length, 1);
});

test('pergunta antes de abrir pede atenção e não recebe pedidos até começar', () => {
  const { m, entregues } = montar('a');
  m.iniciou('b');
  m.demorouParaAbrir('b');
  assert.equal(m.estado('b'), 'atencao');
  m.pedir('a', 'b', '1');
  m.retomou('b');
  m.escoarTodos();
  assert.equal(entregues.length, 0);
  m.pronto('b');
  assert.equal(entregues.length, 1);
  m.demorouParaAbrir('b');
  assert.notEqual(m.estado('b'), 'atencao');
});
