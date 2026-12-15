import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';

export type Tratador = (idDoAgente: string, rota: string, corpo: any) => Promise<unknown>;
export class ErroDeUso extends Error {}

async function lerCorpo(req: IncomingMessage) {
  const partes: Buffer[] = [];
  let total = 0;
  for await (const b of req) {
    total += b.length;
    if (total > 20_000_000) throw new ErroDeUso('Mensagem grande demais.');
    partes.push(b);
  }
  return partes.length ? JSON.parse(Buffer.concat(partes).toString('utf8')) : {};
}

/** Servidor só em 127.0.0.1; cada terminal tem uma chave própria, que também diz quem está falando. */
export function iniciarServidor(quemE: (chave: string) => string | undefined, tratar: Tratador): Promise<string> {
  const srv = createServer(async (req, res) => {
    const responder = (codigo: number, dados: unknown) => {
      res.writeHead(codigo, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(dados));
    };
    const id = quemE((req.headers.authorization ?? '').replace(/^Bearer /, ''));
    // Páginas web mandam Origin; a linha de comando não.
    if (!id || req.headers.origin || req.method !== 'POST') return responder(403, { erro: 'Acesso negado.' });
    try {
      responder(200, await tratar(id, req.url ?? '', await lerCorpo(req)));
    } catch (e) {
      responder(e instanceof ErroDeUso ? 400 : 500, { erro: (e as Error).message });
    }
  });
  srv.requestTimeout = 0;
  return new Promise((ok, falha) => {
    srv.once('error', falha);
    srv.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${(srv.address() as AddressInfo).port}`));
  });
}
