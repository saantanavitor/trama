// Imita o Claude Code o bastante para testar o Trama sem conta: lê o teclado do terminal,
// entende colagem, dispara os hooks configurados em --settings e usa o comando trama.
import { exec, execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const arg = n => process.argv[process.argv.indexOf(n) + 1];
const { hooks } = JSON.parse(readFileSync(arg('--settings'), 'utf8'));
const session_id = process.argv.includes('--resume') ? arg('--resume') : arg('--session-id');
const gancho = (hook_event_name, extra) =>
  execSync(hooks[hook_event_name][0].hooks[0].command, { input: JSON.stringify({ hook_event_name, session_id, ...extra }) });
const rodar = cmd => new Promise(ok => exec(cmd, { encoding: 'utf8' }, (e, out, err) => ok((out + err).trim())));
const espera = ms => new Promise(ok => setTimeout(ok, ms));

async function responder(prompt) {
  if (prompt.startsWith('[Trama #')) {
    await espera(4000);
    return 'São 391, com girassol.';
  }
  const lista = await rodar('trama list');
  const r = await rodar('trama ask "Beto" "quanto é 17 x 23?"');
  return `${lista}\n${r}\n${await rodar(`trama note write "Nota" "${r}"`)}`;
}

process.stdout.write(`\x1b[?2004h(agente simulado) ${process.argv.includes('--resume') ? 'retomado' : 'novo'}\r\n> `);
gancho('SessionStart', { source: 'startup' });
process.stdin.setRawMode(true).setEncoding('utf8');
let texto = '', colando = false;
process.stdin.on('data', async d => {
  for (const parte of d.split(/(\x1b\[20[01]~|\r)/)) {
    if (parte === '\x1b[200~') colando = true;
    else if (parte === '\x1b[201~') colando = false;
    else if (parte === '\r' && !colando) {
      if (!texto.trim()) continue;
      const prompt = texto;
      texto = '';
      process.stdout.write('\r\n');
      gancho('UserPromptSubmit', { prompt });
      const resposta = await responder(prompt);
      process.stdout.write(resposta.replaceAll('\n', '\r\n') + '\r\n> ');
      gancho('Stop', { last_assistant_message: resposta });
    } else {
      const visivel = parte.replace(/\x1b\[[^a-zA-Z]*[a-zA-Z]/g, '');
      texto += visivel;
      process.stdout.write(visivel.replace(/[\r\n]+/g, '\r\n'));
    }
  }
});
