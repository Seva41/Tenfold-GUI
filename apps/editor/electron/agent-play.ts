// La ventana donde juega un agente: aparte de la de quien usa el editor, muda y sin sus partidas. Solo se le piden al juego dos
// funciones fijas (`state` y `act`, en `packages/player/src/agent.ts`): lo que escribe el agente llega como datos, nunca como código.
import type { PlayAnswer, PlayAsk } from '@tenfold-studio/agent';
import { session, type BrowserWindow } from 'electron';
import { gameWindow } from './game-window';
import type { ProjectFolder } from './project-fs';
import { GAME } from './protocol';

const PARTITION = 'agent-game', MAX_TEXT = 8000, START_MS = 25_000;
interface Situation { kind: string; text: string }
export interface Loaded { bundle: string; plugins: Map<string, string>; errors: string[]; screen: { width: number; height: number }; title: string }

export class AgentGame {
  private win: BrowserWindow | null = null;
  private now: Loaded = { bundle: '{}', plugins: new Map(), errors: [], screen: { width: 0, height: 0 }, title: '' };
  /** Errores del juego que el agente todavía no leyó. */
  private errors: string[] = [];
  constructor(private readonly o: { player: string; folder: () => ProjectFolder | null }) {}

  close() { this.win?.destroy(); this.win = null; }

  async ask(a: PlayAsk, load?: () => Promise<Loaded>): Promise<PlayAnswer> {
    if (a.do === 'stop') { const open = !!this.win; this.close(); return { text: open ? 'Closed' : 'It wasn’t open' }; }
    if (a.do === 'start') { if (!load) throw new Error('Nothing to play'); return this.start(await load()); }
    if (!this.win) throw new Error('The game isn’t open. Use start first');
    if (a.do === 'state') return this.said(await this.call('state()'));
    if (a.do === 'act') return this.said(await this.call(`act(${JSON.stringify({ keys: a.keys, until: a.until, repeat: a.repeat, timeout: a.timeout ?? 10_000 })})`));
    const full = await this.win.webContents.capturePage(), { width } = full.getSize(), pic = a.width && a.width < width ? full.resize({ width: a.width, quality: 'best' }) : full, size = pic.getSize();
    return { text: `${size.width}x${size.height}`, image: { data: pic.toPNG().toString('base64'), mimeType: 'image/png' } };
  }

  private async start(next: Loaded): Promise<PlayAnswer> {
    this.close();
    // Cada vez empieza sin partidas ni ajustes de la anterior.
    await session.fromPartition(PARTITION).clearStorageData();
    this.now = next;
    this.errors = [...next.errors];
    const w = this.win = gameWindow({
      partition: PARTITION, quiet: true, screen: next.screen, title: next.title,
      serve: { player: this.o.player, folder: this.o.folder, bundle: () => this.now.bundle, plugin: id => this.now.plugins.get(id) },
      onError: m => { if (this.errors.length < 20) this.errors.push(m); },
    });
    w.webContents.setAudioMuted(true);
    w.on('closed', () => { if (this.win === w) this.win = null; });
    await w.loadURL(`${GAME}://play/?seed=1`);
    // Hasta que haya algo que hacer: la carga, las presentaciones y lo que corra solo al empezar.
    for (const end = Date.now() + START_MS; ;) {
      const s = await this.call('state()').catch(() => null);
      if (s && (s.kind !== 'busy' || Date.now() > end)) return this.said(s);
      if (!this.win) throw new Error('The game window was closed');
      if (Date.now() > end) throw new Error(`The game didn’t start.${this.fresh()}`);
      await new Promise(done => { setTimeout(done, 100); });
    }
  }

  private async call(code: string): Promise<Situation> {
    const w = this.win;
    if (!w) throw new Error('The game isn’t open. Use start first');
    // Si la ventana se cierra a mitad de camino, la respuesta no llegaría nunca.
    const gone = new Promise<never>((_, fail) => { w.once('closed', () => { fail(new Error('The game window was closed')); }); });
    // Lo que devuelve sale de una página donde también corren los plugins: se lee como texto y nada más.
    const r = await Promise.race([w.webContents.executeJavaScript(`window.tenfold.${code}`), gone]) as Partial<Situation> | null;
    return { kind: String(r?.kind), text: String(r?.text).slice(0, MAX_TEXT) };
  }
  private fresh() { const list = this.errors.splice(0); return list.length ? `\nErrors in the game:\n${list.join('\n')}` : ''; }
  private said(s: Situation): PlayAnswer { return { text: s.text + this.fresh() }; }
}
