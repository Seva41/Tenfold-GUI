// La puerta por la que entra un agente mientras el editor está abierto: HTTP, solo desde este computador y solo con la clave.
// `/mcp` habla el protocolo de los agentes; `/call` es para `agent.cjs`, que ya lo habló por su lado. Sin Electron.
import type { Run } from '@tenfold-studio/agent';
import { agentServer } from '@tenfold-studio/agent/server';
import { createMcpHandler } from '@modelcontextprotocol/server';
import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

const MAX_BODY = 2 * 1024 * 1024, ADDRESS = '127.0.0.1';
const digest = (s: string) => crypto.createHash('sha256').update(s).digest();
export const newKey = () => crypto.randomBytes(32).toString('base64url');

export interface Door { port: number; close(): Promise<void> }
interface Options { key: string; version: string; run: Run; /** El de la vez anterior; si está ocupado, otro. */ port: number }

function body(req: http.IncomingMessage): Promise<string | null> {
  return new Promise((done, fail) => {
    const parts: Buffer[] = [];
    let size = 0;
    req.on('data', (b: Buffer) => { size += b.length; if (size > MAX_BODY) { done(null); req.pause(); } else parts.push(b); });
    req.on('end', () => { done(Buffer.concat(parts).toString('utf8')); });
    req.on('error', fail);
  });
}

export async function openDoor(o: Options): Promise<Door> {
  const want = digest(`Bearer ${o.key}`), mcp = createMcpHandler(() => agentServer(o.run, o.version, 'http'), { responseMode: 'json', maxRequestBodySize: MAX_BODY });
  let port = 0;
  const answer = async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const say = (status: number, text: string) => { res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', ...(status === 413 ? { connection: 'close' } : {}) }).end(text); };
    // Una página web manda su origen, o llega con el nombre de su dominio apuntado aquí: ninguna de las dos entra, ni con la clave.
    if (req.headers.origin !== undefined || ![`${ADDRESS}:${port}`, `localhost:${port}`].includes(req.headers.host ?? '')) { say(403, 'Forbidden'); return; }
    if (!crypto.timingSafeEqual(digest(req.headers.authorization ?? ''), want)) { say(401, 'Missing or wrong key'); return; }
    const url = (req.url ?? '').split('?')[0];
    if (url !== '/mcp' && url !== '/call') { say(404, 'Not found'); return; }
    if (req.method !== 'POST') { say(405, 'Method not allowed'); return; }
    if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) { say(415, 'Send JSON'); return; }
    const text = await body(req);
    if (text === null) { say(413, 'Too large'); return; }
    if (url === '/call') {
      let ask: { tool?: unknown; args?: unknown; client?: unknown };
      try { ask = JSON.parse(text) as typeof ask; } catch { say(400, 'Not JSON'); return; }
      if (typeof ask?.tool !== 'string' || !ask.args || typeof ask.args !== 'object' || Array.isArray(ask.args) || typeof ask.client !== 'string') { say(400, 'Expected tool, args and client'); return; }
      const r = await o.run(ask.tool, ask.args as Record<string, unknown>, ask.client.slice(0, 64));
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(r));
      return;
    }
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string' && k !== 'authorization' && k !== 'content-length') headers.set(k, v);
    const r = await mcp.fetch(new Request(`http://${ADDRESS}:${port}/mcp`, { method: 'POST', headers, body: text }));
    res.writeHead(r.status, Object.fromEntries(r.headers)).end(Buffer.from(await r.arrayBuffer()));
  };
  const server = http.createServer((req, res) => { answer(req, res).catch((e: unknown) => { console.error(e); if (!res.headersSent) res.writeHead(500); res.end(); }); });
  server.maxConnections = 32; server.headersTimeout = 10_000; server.requestTimeout = 30_000;
  const listen = (at: number) => new Promise<void>((done, fail) => { server.once('error', fail); server.listen(at, ADDRESS, () => { server.off('error', fail); done(); }); });
  try { await listen(o.port); } catch (e) { if (!['EADDRINUSE', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e; await listen(0); }
  ({ port } = server.address() as AddressInfo);
  return { port, close: () => new Promise(done => { server.close(() => { done(); }); server.closeAllConnections(); }) };
}
