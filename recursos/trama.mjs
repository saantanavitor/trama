// Linha de comando que os agentes usam para falar com o Trama.
import http from 'node:http';

const { TRAMA_URL, TRAMA_CHAVE } = process.env;
const [comando, ...args] = process.argv.slice(2);

const AJUDA = `Uso:
  trama list                       mostra quem você é e com quem está conectado
  trama ask "Nome" "mensagem"      pede algo a um agente e espera a resposta
  trama send "Nome" "mensagem"     pede sem esperar; devolve o número do pedido
  trama wait <número> [número...]  espera a resposta de um ou mais pedidos
  trama create agent "Nome" "papel e instruções"   cria um agente já ligado a você
  trama create note "Nome" "texto"                 cria uma nota já ligada a você
  trama connect "Nome" "Nome"      liga dois itens conectados a você
  trama remove "Nome"              encerra um agente ou nota que você criou
  trama note read "Nome"           lê uma nota
  trama note write "Nome" "texto"  substitui a nota
  trama note append "Nome" "texto" acrescenta ao fim da nota
Use - no lugar da mensagem ou do texto para ler da entrada padrão (heredoc).`;

function chamar(rota, corpo) {
  return new Promise((ok, falha) => {
    const req = http.request(TRAMA_URL + rota, {
      method: 'POST', headers: { authorization: `Bearer ${TRAMA_CHAVE}`, 'content-type': 'application/json' },
    }, async res => {
      let t = '';
      res.setEncoding('utf8');
      for await (const p of res) t += p;
      const d = JSON.parse(t);
      res.statusCode === 200 ? ok(d) : falha(new Error(d.erro));
    });
    req.on('error', () => falha(new Error('O Trama não está respondendo. Ele ainda está aberto?')));
    req.end(JSON.stringify(corpo));
  });
}
async function entrada() {
  let t = '';
  process.stdin.setEncoding('utf8');
  for await (const p of process.stdin) t += p;
  return t;
}
const texto = async v => (v === '-' ? (await entrada()).trimEnd() : v);
const exigir = (...v) => { if (v.some(x => !x)) throw new Error(AJUDA); };

async function principal() {
  if (comando === 'hook') {
    // Um hook nunca pode atrapalhar o agente: erros são ignorados.
    try { await chamar('/hook', JSON.parse(await entrada())); } catch {}
    return;
  }
  if (comando === 'status') {
    // Linha de status do Claude Code: recebe os dados da sessão e devolve o texto a mostrar.
    try { console.log((await chamar('/status', JSON.parse(await entrada()))).texto ?? ''); } catch {}
    return;
  }
  if (!TRAMA_URL || !TRAMA_CHAVE) throw new Error('Este comando só funciona dentro de um terminal do Trama.');
  if (comando === 'list') return console.log((await chamar('/list', {})).texto);
  if (comando === 'ask' || comando === 'send') {
    const msg = await texto(args[1]);
    exigir(args[0], msg);
    return console.log((await chamar('/' + comando, { nome: args[0], texto: msg })).texto);
  }
  if (comando === 'wait') {
    exigir(args[0]);
    const partes = await Promise.all(args.map(async a => {
      const id = a.replace(/^#/, '');
      const t = await chamar('/wait', { id }).then(r => r.texto, e => `Falhou: ${e.message}`);
      return args.length > 1 ? `--- #${id} ---\n${t}` : t;
    }));
    return console.log(partes.join('\n\n'));
  }
  if (comando === 'create' && ['agent', 'note'].includes(args[0])) {
    exigir(args[1]);
    return console.log((await chamar('/create', { tipo: args[0], nome: args[1], texto: await texto(args[2]) })).texto);
  }
  if (comando === 'connect') { exigir(args[0], args[1]); return console.log((await chamar('/connect', { nome: args[0], outro: args[1] })).texto); }
  if (comando === 'remove') { exigir(args[0]); return console.log((await chamar('/remove', { nome: args[0] })).texto); }
  if (comando === 'note' && ['read', 'write', 'append'].includes(args[0])) {
    const t = args[0] === 'read' ? undefined : await texto(args[2]);
    exigir(args[1], args[0] === 'read' || t !== undefined);
    return console.log((await chamar('/note', { acao: args[0], nome: args[1], texto: t })).texto);
  }
  console.log(AJUDA);
}
principal().catch(e => { console.error(e.message); process.exitCode = 1; });
