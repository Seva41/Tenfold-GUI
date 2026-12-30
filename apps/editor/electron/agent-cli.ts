// `node agent.cjs <carpeta> [--plugins]`: la conexión de un agente por la terminal (MCP por stdio). Si el editor tiene esa
// carpeta abierta y la conexión encendida, le pasa cada pedido; si no, trabaja sobre la carpeta con las mismas herramientas.
import { GUIDES } from './agent-path';
import { Toolbox, type Reply, type Run } from '@tenfold-studio/agent';
import { agentServer } from '@tenfold-studio/agent/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import crypto from 'node:crypto';
import { readGuides, readLive, userData } from './agent-files';
import { FolderHost } from './agent-folder';
import { words } from './plugins';
import { ProjectFolder } from './project-fs';

declare const __VERSION__: string;
const args = process.argv.slice(2), dir = args.find(a => !a.startsWith('--')) ?? process.cwd(), plugins = args.includes('--plugins');
// Por stdout solo va el protocolo.
const fail = (why: string): never => { process.stderr.write(`${why}\n`); process.exit(1); };
words.t = (_, en) => en;

const folder = ((): ProjectFolder => { try { return new ProjectFolder(dir); } catch { return fail(`There is no folder at ${dir}`); } })();
/** Se abre al primer pedido que lo necesite: un proyecto roto se puede arreglar y volver a intentar sin reconectar. */
let box: { host: FolderHost; tools: Toolbox } | null = null;
const client = crypto.randomUUID();

/** Le pasa el pedido al editor. `null`: no está, o tiene abierta otra carpeta. */
async function ask(tool: string, input: Record<string, unknown>): Promise<Reply | null> {
  const live = readLive(userData());
  if (live?.root !== folder.root) return null;
  let r: Response;
  try {
    r = await fetch(`http://127.0.0.1:${live.port}/call`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${live.key}` }, body: JSON.stringify({ tool, args: input, client }) });
  } catch (e) {
    // Nadie escucha: el editor se cerró de golpe y dejó el archivo.
    if ((e as { cause?: { code?: string } }).cause?.code === 'ECONNREFUSED') return null;
    return { text: 'Tenfold Studio closed the connection before answering. Check the state with overview before repeating a change', error: true };
  }
  return r.ok ? await r.json() as Reply : { text: `Tenfold Studio refused the request (${r.status})`, error: true };
}

const run: Run = async (tool, input, who) => {
  // Con cambios sin guardar se sigue en la carpeta: en el editor no están.
  if (!box?.host.dirty()) { const r = await ask(tool, input); if (r) return r; }
  try {
    if (box) box.host.sync();
    else { const host = new FolderHost(folder, { plugins, guides: () => readGuides(GUIDES) }); box = { host, tools: new Toolbox(host) }; }
  } catch (e) { return { text: `The project can’t be opened: ${e instanceof Error ? e.message : String(e)}`, error: true }; }
  return box.tools.reply(tool, input, who);
};
/** De a uno: dos cambios pedidos a la vez no se pisan. */
let last: Promise<unknown> = Promise.resolve();
const inOrder: Run = (...a) => { const r = last.then(() => run(...a)); last = r.catch(() => undefined); return r; };

serveStdio(() => agentServer(inOrder, __VERSION__, client));
