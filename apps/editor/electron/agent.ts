// La conexión con agentes mientras el editor está abierto: a qué proyectos se les permitió, la clave, y el camino de cada pedido
// hasta la interfaz, que es donde está el proyecto con lo que no se ha guardado.
import type { Reply } from '@tenfold-studio/agent';
import fs from 'node:fs';
import path from 'node:path';
import type { AgentAsk, AgentStatus } from './api';
import { liveFile, type Live } from './agent-files';
import { newKey, openDoor, type Door } from './agent-http';
import { readJson, writeAtomic } from './project-fs';

/** Lo permitido se guarda en los datos de la app y no en el proyecto: uno descargado no puede encender la conexión. */
interface Stored { key: string; port: number; projects: Record<string, { on: boolean; plugins: boolean }> }
const PORT = 4710, ANSWER_MS = 150_000, PRIVATE = 0o600;
const failed = (text: string): Reply => ({ text, error: true });

export class AgentLink {
  private root: string | null = null;
  private door: Door | null = null;
  private last: AgentStatus['last'] = null;
  private error = '';
  private asks = 0;
  private readonly waiting = new Map<number, (r: Reply) => void>();
  /** De a uno: dos cambios pedidos a la vez no se pisan, y encender y apagar tampoco. */
  private queue: Promise<unknown> = Promise.resolve();
  private turning: Promise<unknown> = Promise.resolve();

  constructor(private readonly o: { data: string; version: string; script: string; send: (a: AgentAsk) => boolean; changed: (s: AgentStatus) => void; stopped: () => void }) {}

  private get file() { return path.join(this.o.data, 'agents.json'); }
  private stored(): Stored {
    const s = readJson<Partial<Stored>>(this.file, {}), projects: Stored['projects'] = Object.create(null) as Stored['projects'];
    for (const [root, v] of Object.entries(s.projects ?? {})) projects[root] = { on: (v as unknown) !== null && v.on === true, plugins: (v as unknown) !== null && v.plugins === true };
    return { key: typeof s.key === 'string' && s.key.length >= 43 ? s.key : newKey(), port: Number.isInteger(s.port) && s.port! > 1023 && s.port! < 65536 ? s.port! : PORT, projects };
  }
  private store(s: Stored) { writeAtomic(this.file, JSON.stringify(s, null, 2), PRIVATE); }

  status(): AgentStatus {
    const s = this.stored(), mine = this.root ? s.projects[this.root] as { on: boolean; plugins: boolean } | undefined : undefined, plugins = !!mine?.plugins;
    return {
      on: !!this.door, plugins, last: this.last, error: this.error,
      command: this.root ? ['node', this.o.script, this.root, ...(plugins ? ['--plugins'] : [])] : null, url: this.door ? `http://127.0.0.1:${this.door.port}/mcp` : '',
    };
  }
  /** Lo que se pega en la configuración de un agente (`mcpServers`, el formato que usan casi todos). Solo la dirección directa lleva la clave. */
  config(how: 'command' | 'http'): string {
    const { command, url } = this.status(), [program, ...args] = command ?? [];
    return JSON.stringify({ mcpServers: { 'tenfold-studio': how === 'http' ? { type: 'http', url, headers: { Authorization: `Bearer ${this.stored().key}` } } : { command: program, args } } }, null, 2);
  }
  private tell() { this.o.changed(this.status()); }

  /** Se abrió una carpeta: si a ese proyecto ya se le permitió, se enciende sola. */
  opened(root: string) { if (this.root === root) return; this.closed(); this.root = root; if (this.stored().projects[root]?.on) void this.turn(true); }
  closed() { this.root = null; this.last = null; this.error = ''; void this.turn(false); }

  async set(v: { on?: boolean; plugins?: boolean }): Promise<AgentStatus> {
    const { root } = this;
    if (!root) return this.status();
    const s = this.stored(), was = s.projects[root] as { on: boolean; plugins: boolean } | undefined, next = { on: v.on ?? !!was?.on, plugins: v.plugins ?? !!was?.plugins };
    s.projects[root] = next;
    this.store(s);
    if (next.on !== !!this.door) await this.turn(next.on); else this.tell();
    return this.status();
  }
  /** Una clave nueva: quien tenía la anterior queda afuera. */
  async renew(): Promise<AgentStatus> {
    this.store({ ...this.stored(), key: newKey() });
    if (this.door) { await this.turn(false); await this.turn(true); }
    return this.status();
  }

  private turn(on: boolean): Promise<void> {
    const run = async () => {
      const { root } = this;
      if (this.door) { const { door } = this; this.door = null; fs.rmSync(liveFile(this.o.data), { force: true }); this.drop('The connection was turned off in Tenfold Studio'); this.o.stopped(); await door.close(); }
      if (on && root) {
        const s = this.stored();
        this.error = '';
        try {
          const door = await openDoor({ key: s.key, version: this.o.version, port: s.port, run: (tool, args, client) => this.run(tool, args, client) });
          // Mientras se abría se pudo cerrar el proyecto.
          if (this.root !== root) { await door.close(); return; }
          this.door = door;
          // El puerto se recuerda: la configuración que se copió para HTTP sigue sirviendo.
          this.store({ ...s, port: door.port });
          writeAtomic(liveFile(this.o.data), JSON.stringify({ port: door.port, key: s.key, root, pid: process.pid } satisfies Live), PRIVATE);
        } catch (e) { this.error = e instanceof Error ? e.message : String(e); }
      }
      this.tell();
    };
    const r = this.turning.then(run);
    this.turning = r.catch(() => undefined);
    return r;
  }

  private run(tool: string, args: Record<string, unknown>, client: string): Promise<Reply> {
    const { root } = this, r = this.queue.then(() => (this.door && this.root === root ? this.send(tool, args, client) : failed('The project was closed in Tenfold Studio')));
    this.queue = r.catch(() => undefined);
    return r;
  }
  private send(tool: string, args: Record<string, unknown>, client: string): Promise<Reply> {
    const id = ++this.asks;
    return new Promise(done => {
      const timer = setTimeout(() => { end(failed('Tenfold Studio took too long to answer. Check the state with overview before repeating a change')); }, ANSWER_MS);
      const end = (r: Reply) => { clearTimeout(timer); this.waiting.delete(id); this.last = { tool, at: Date.now() }; this.tell(); done(r); };
      this.waiting.set(id, end);
      if (!this.o.send({ id, tool, args, client })) end(failed('The editor window is closed'));
    });
  }
  answer(id: number, r: Reply) { this.waiting.get(id)?.(r); }
  /** La interfaz se cayó o se apagó la conexión: nadie va a contestar lo pendiente. */
  drop(why: string) { for (const end of [...this.waiting.values()]) end(failed(why)); }
  /** Al salir de la app no hay tiempo de esperar: solo se borra el aviso de que está abierta. */
  leave() { fs.rmSync(liveFile(this.o.data), { force: true }); }
}
