// Las herramientas de un agente, sobre cualquier `AgentHost`. Cada una responde con texto corto y con un tope.
import {
  activePlugins, atLevel, defaultTrial, DOCS, eachRef, FILE_REFS, idsOf, levelsAround, mapIds, newPlugin, partyLevel, plainText, PLUGIN_ID, sameValue, usesOf, validate, verdict, walkProject,
  type DocName, type L, type Path, type Project, type Problem, type RefKind, type Setup, type Trial, type TrialResult,
} from '@tenfold-studio/core';
import type { StoryReport } from '@tenfold-studio/core/story';
import { searchDocs } from './docs';
import { applyOps, type Op } from './edit';
import { AgentError, type AgentHost, type PlayUntil, type Reply } from './host';
import { existing, formatPath, parsePath, unitOf, type Unit } from './paths';
import { clip, docLines, eventLine, eventLines, js, LIMIT, mapGrid, mapHead, mapLine, mapsOf, page, problemLine, valueLines, type MapView } from './render';
import { schemaLines } from './schema';

export interface Answer { text: string; image?: { data: string; mimeType: string } }
type Args = Record<string, unknown>;
/** Lo último que cada agente vio de cada parte: así se nota si otro la cambió. */
type Seen = Map<string, unknown>;
const MAX_FIGHTS = 5000, MAX_CLIENTS = 32;
const pct = (n: number, of: number) => `${Math.round((n / Math.max(1, of)) * 100)}%`, one = (n: number) => Math.round(n * 10) / 10;
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);

export class Toolbox {
  private readonly seen = new Map<string, Seen>();
  constructor(private readonly host: AgentHost) {}

  /** `client`: quién llama; cada uno tiene su propia memoria de lo que leyó. Un error que se puede corregir sale como `AgentError`. */
  async call(name: string, args: Args = {}, client = ''): Promise<Answer> {
    const seen = this.seen.get(client) ?? new Map<string, unknown>();
    this.seen.delete(client); this.seen.set(client, seen);
    if (this.seen.size > MAX_CLIENTS) this.seen.delete(this.seen.keys().next().value!);
    const tool = Object.hasOwn(this.tools, name) ? this.tools[name as keyof Toolbox['tools']] : undefined;
    if (!tool) throw new AgentError(`Unknown tool “${name}”`);
    const r = await tool(args, seen), a: Answer = typeof r === 'string' ? { text: r } : Array.isArray(r) ? { text: r.join('\n') } : r;
    return a.text.length > LIMIT ? { ...a, text: page(a.text) } : a;
  }

  /** Lo mismo, con los errores ya dichos: así viaja por un canal o por HTTP. */
  async reply(name: string, args: Args = {}, client = ''): Promise<Reply> {
    try { return await this.call(name, args, client); } catch (e) { return { text: e instanceof AgentError ? e.message : `It failed: ${e instanceof Error ? e.message : String(e)}`, error: true }; }
  }

  private look(seen: Seen, p: Project, path: Path) { const u = unitOf(p, path); seen.set(u.key, u.now(p)); }
  /** El agente acaba de cambiar el proyecto: lo que tenía al día lo sigue teniendo. */
  private follow(seen: Seen, base: Project) { const next = this.host.project(); for (const [key, was] of seen) if (sameValue(this.unit(base, key), was)) seen.set(key, this.unit(next, key)); }
  private problems(): Problem[] { return validate(this.host.project(), this.host.assets()); }

  private readonly tools = {
    overview: (): string[] => {
      const p = this.host.project(), { manifest: m } = p, problems = this.problems(), errors = problems.filter(x => x.level === 'error'), maps = mapsOf(p), start = m.start;
      const counts = (Object.keys(DOCS) as DocName[]).filter(d => DOCS[d].shape === 'many').map(d => `${d} ${Object.keys(p.data[d]).length}`).join(', ');
      return [
        `${js(m.name)} ${m.version}, texts in ${m.language}, ${m.screen.width}x${m.screen.height}, ${p.data.graphics.tile} px tiles`,
        `Working on ${this.host.kind === 'studio' ? 'the open editor' : 'the project folder (the editor doesn’t have it open)'}. ${this.host.dirty() ? 'There are unsaved changes.' : 'Everything is saved.'}`,
        ...(this.host.looking?.() ?? []).map(s => `The person is looking at ${s}`),
        `New game: map ${start.map} at ${start.x},${start.y}, party ${start.party.join(', ') || 'none'}`,
        `Data: ${counts}. Also: ${(Object.keys(DOCS) as DocName[]).filter(d => DOCS[d].shape === 'one').join(', ')}`,
        `Plugins: ${Object.values(p.plugins).map(x => `${x.id}${m.plugins.includes(x.id) ? '' : ' (off)'}`).join(', ') || 'none'}${this.host.canWritePlugins() ? '' : ' (read only)'}`,
        `Maps (${maps.length}):`, ...maps.slice(0, 40).map(s => ` ${clip(s, 90)}`), ...(maps.length > 40 ? [` … ${maps.length - 40} more: read maps`] : []),
        `Problems: ${errors.length} errors, ${problems.length - errors.length} warnings${errors.length ? ':' : ''}`, ...errors.slice(0, 5).map(x => ` ${clip(problemLine(p, x), 200)}`),
      ];
    },

    read: (a: Args, seen: Seen): string => {
      const p = this.host.project(), paths = strings(a.paths), offset = Number(a.offset ?? 0), view = (a.view ?? 'solid') as MapView, area = a.area as number[] | undefined;
      const out = paths.flatMap(text => {
        const head = paths.length > 1 ? [`== ${text}`] : [];
        if (/^\/?maps\/?$/.test(text)) return [...head, ...mapsOf(p)];
        const path = parsePath(p, text), v = existing(p, path);
        // Leer una lista de fichas no es haberlas visto: solo cuenta lo que se mostró entero.
        if (path.length > 2 || path[0] !== 'data' || DOCS[path[1] as DocName].shape === 'one') this.look(seen, p, path);
        if (path[0] === 'maps' && path.length === 2) {
          const id = Number(path[1]);
          this.look(seen, p, [...path, 'meta']);
          return [...head, ...mapHead(p, id), ...mapGrid(p, id, view, area, a.layer as string | number | undefined)];
        }
        if (a.raw) return [...head, ...JSON.stringify(v, null, 1).split('\n')];
        if (path[0] === 'maps' && path[2] === 'events' && path.length === 3) return [...head, ...p.maps[Number(path[1])].events.map(e => eventLine(p, Number(path[1]), e))];
        if (path[0] === 'maps' && path[2] === 'events' && path.length === 4) return [...head, ...eventLines(p.maps[Number(path[1])].events[Number(path[3])])];
        if (path[0] === 'data' && path.length === 2) return [...head, ...docLines(p, path[1] as DocName)];
        return [...head, ...valueLines(v)];
      });
      return page(out.join('\n'), offset);
    },

    find: (a: Args): string[] => {
      const p = this.host.project();
      if (typeof a.uses === 'string') {
        const [, kind, id] = /^([a-zA-Z]+):(.+)$/.exec(a.uses) ?? [], known = kind as RefKind;
        if (!id) throw new AgentError('uses is kind:id, like item:potion');
        const uses = usesOf(p, known, id);
        // Los usos en comandos se entienden mejor con su evento.
        const where = (path: Path) => { const e = path[0] === 'maps' && path[2] === 'events' ? p.maps[Number(path[1])].events[Number(path[3])] : undefined; return `${formatPath(p, path)}${e ? ` (${e.name}, ${p.maps[Number(path[1])].meta.name})` : ''}`; };
        if (uses.length) return [`${uses.length} uses of ${a.uses}`, ...uses.slice(0, 100).map(where), ...(uses.length > 100 ? [`… ${uses.length - 100} more`] : [])];
        const kinds = new Set<string>(); eachRef(p, u => { kinds.add(u.kind); });
        return [FILE_REFS.has(known) || idsOf(p, known).includes(id) ? `${a.uses} exists and nothing uses it` : `Nothing uses ${a.uses}, and it doesn’t exist${kinds.has(kind) ? '' : `. Kinds in use: ${[...kinds].join(', ')}`}`];
      }
      if (typeof a.text !== 'string' || !a.text.trim()) throw new AgentError('Say what to find with text or uses');
      const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(), want = fold(a.text.trim()), hits: string[] = [], add = (path: Path, s: string) => {
        const plain = plainText(s) || s, i = Math.max(0, fold(plain).indexOf(want));
        hits.push(`${formatPath(p, path)}: ${i > 40 ? '…' : ''}${clip(plain.slice(Math.max(0, i - 40)), 120)}`);
      };
      for (const d of Object.keys(DOCS) as DocName[]) if (DOCS[d].shape === 'many') for (const id of Object.keys(p.data[d])) if (fold(id).includes(want)) hits.push(`${d}/${id}`);
      for (const id of mapIds(p)) if (fold(p.maps[id].meta.name).includes(want)) hits.push(`maps/${mapLine(p, id)}`);
      walkProject(p, ({ field, value, path }) => {
        if (typeof value === 'string' && value && !(path[0] === 'maps' && path[2] === 'meta' && path[3] === 'name') && fold(value).includes(want)) add(path, value);
        else if (field.kind === 'options' && Array.isArray(value)) value.forEach((s, i) => { if (fold(String(s)).includes(want)) add([...path, i], String(s)); });
      });
      p.data.credits.lines.forEach((x, i) => { const s = js(x); if (fold(s).includes(want)) add(['data', 'credits', 'lines', i], s); });
      return hits.length ? [...hits.slice(0, 60), ...(hits.length > 60 ? [`… ${hits.length - 60} more: search for something longer`] : [])] : [`Nothing contains “${a.text}”`];
    },

    schema: (a: Args): string[] => { const lines = schemaLines(this.host.project(), String(a.of ?? '').trim()); return lines.length ? lines : ['There are none']; },

    edit: (a: Args, seen: Seen): string[] => {
      const base = this.host.project(), ops = (Array.isArray(a.ops) ? a.ops : []) as Op[];
      if (!ops.length) throw new AgentError('ops is empty');
      const stale = (u: Unit) => { const now = u.now(base); return seen.has(u.key) && now !== undefined && !sameValue(seen.get(u.key), now); };
      const r = applyOps(base, this.host.assets(), ops, { plugins: this.host.canWritePlugins(), stale });
      if (r.project === base) return ['No difference: the project already had those values'];
      const name = typeof a.label === 'string' && a.label.trim() ? clip(a.label.trim(), 60) : r.notes[0].replace(/:$/, '');
      this.host.change({ es: `Agente: ${name}`, en: `Agent: ${name}` }, r.recipe);
      // Lo que cambió este mismo pedido (también los usos de un id renombrado) ya lo conoce.
      const next = this.host.project();
      for (const u of r.touched) seen.set(u.key, u.now(next));
      this.follow(seen, base);
      return [`Done, not saved yet.`, ...r.notes, ...(r.warnings.length ? ['New warnings:', ...r.warnings.slice(0, 15), ...(r.warnings.length > 15 ? [`… ${r.warnings.length - 15} more`] : [])] : [])];
    },

    check: (a: Args): string[] => {
      const p = this.host.project(), under = typeof a.path === 'string' && a.path ? parsePath(p, a.path) : [], list = this.problems().filter(x => under.every((k, i) => x.path[i] === k));
      return list.length ? [`${list.filter(x => x.level === 'error').length} errors, ${list.filter(x => x.level === 'warn').length} warnings`, ...list.slice(0, 60).map(x => clip(problemLine(p, x), 240)), ...(list.length > 60 ? [`… ${list.length - 60} more: check one path at a time`] : [])] : ['No problems'];
    },

    project: async (a: Args, seen: Seen): Promise<string> => {
      if (a.do === 'save') {
        if (!this.host.dirty()) return 'There was nothing to save';
        const r = await this.host.save();
        if (!r.ok) throw new AgentError(r.conflicts.length ? `Not saved: these files changed on disk since they were read: ${r.conflicts.join(', ')}. ${r.note ?? 'The person has to decide which version stays'}` : r.note ?? 'Not saved');
        return `Saved.${r.note ? ` ${r.note}` : ''}`;
      }
      if (a.do !== 'undo' && a.do !== 'redo') throw new AgentError('do should be save, undo or redo');
      const base = this.host.project(), l: L | null = a.do === 'undo' ? this.host.undo() : this.host.redo();
      this.follow(seen, base);
      return l ? `${a.do === 'undo' ? 'Undone' : 'Redone'}: ${l.en}` : `Nothing to ${a.do}`;
    },

    simulate: async (a: Args): Promise<string[]> => {
      const p = this.host.project(), t = this.trial(p, a), fights = Math.min(MAX_FIGHTS, Math.max(1, Number(a.fights ?? 200))), level = partyLevel(t), levels = a.compare ? levelsAround(level, p.data.progression.maxLevel, 7).filter(x => x !== level) : [];
      const r = await this.host.simulate(t, fights, levels);
      return simLines(p, t, r.result, r.levels);
    },

    story: async (a: Args): Promise<string[]> => storyLines(this.host.project(), await this.host.story(Math.min(20_000, Math.max(1, Number(a.steps ?? 2000))))),

    play: async (a: Args): Promise<Answer> => {
      const { play } = this.host, p = this.host.project();
      if (!play) throw new AgentError('Playing needs this project open in Tenfold Studio, with the agent connection on. Use story or simulate instead');
      const go = play.bind(this.host);
      switch (a.do) {
        case 'start': {
          const setup = (a.setup ?? undefined) as Setup | undefined;
          for (const id of Object.keys(setup?.items ?? {})) if (!Object.hasOwn(p.data.items, id)) throw new AgentError(`No item “${id}”`);
          for (const id of setup?.join ?? []) if (!Object.hasOwn(p.data.actors, id)) throw new AgentError(`No actor “${id}”`);
          if (a.troops) return go({ do: 'start', trial: this.trial(p, a), setup });
          if (a.title) return go({ do: 'start', setup });
          const s = p.manifest.start, map = Number(a.map ?? s.map);
          if (!Object.hasOwn(p.maps, map)) throw new AgentError(`There is no map ${map}`);
          const { width, height } = p.maps[map].meta, own = map === s.map, x = Number(a.x ?? (own ? s.x : -1)), y = Number(a.y ?? (own ? s.y : -1));
          if (x < 0 || y < 0 || x >= width || y >= height) throw new AgentError(`Say x and y inside map ${map} (${width}x${height})`);
          return go({ do: 'start', from: { map, x, y, dir: (a.dir as 'up' | undefined) ?? 'down' }, setup });
        }
        case 'act': return go({ do: 'act', keys: strings(a.keys), ...(a.until ? { until: a.until as PlayUntil } : {}), ...(a.repeat ? { repeat: true } : {}), timeout: Math.min(60, Math.max(1, Number(a.seconds ?? 10))) * 1000 });
        case 'state': return go({ do: 'state' });
        case 'shot': return go({ do: 'shot', width: Math.min(1280, Math.max(160, Number(a.width ?? 640))) });
        case 'stop': return go({ do: 'stop' });
        default: throw new AgentError('do should be start, act, state, shot or stop');
      }
    },

    plugin: async (a: Args): Promise<string> => {
      const p = this.host.project(), id = String(a.id ?? ''), file = String(a.file ?? '');
      if (a.do === 'list') return Object.values(p.plugins).map(m => `${m.id} ${js(m.name)} ${m.version}${p.manifest.plugins.includes(m.id) ? '' : ' (off)'}${Object.keys(m.commands ?? {}).length ? `, commands ${Object.keys(m.commands).map(c => `${m.id}:${c}`).join(', ')}` : ''}`).join('\n') || 'No plugins';
      if (!PLUGIN_ID.test(id)) throw new AgentError('id should be lowercase letters, numbers and hyphens');
      if (a.do === 'read') {
        const files = await this.host.pluginFiles(id);
        if (!Object.keys(files).length) throw new AgentError(`There is no plugin “${id}”. There are: ${Object.keys(p.plugins).join(', ') || 'none'}`);
        if (!file) return Object.entries(files).map(([f, t]) => `${f} (${t.split('\n').length} lines)`).join('\n');
        if (!Object.hasOwn(files, file)) throw new AgentError(`No file “${file}”. There are: ${Object.keys(files).join(', ')}`);
        return page(files[file], Number(a.offset ?? 0), 40_000);
      }
      const said = (errors: string[]) => (errors.length ? `It doesn’t compile:\n${errors.join('\n')}` : `Compiles.${activePlugins(p).some(m => m.id === id) ? '' : ' It’s off: add its id to manifest/plugins to use it.'}`);
      if (a.do === 'check') return said(await this.host.checkPlugin(id));
      if (a.do !== 'create' && a.do !== 'write') throw new AgentError('do should be list, read, create, write or check');
      if (!this.host.canWritePlugins()) throw new AgentError('Writing plugins isn’t allowed here: the person has to allow it in Settings, Editor (or start the server with --plugins)');
      if (a.do === 'create') { await this.host.createPlugin(id, newPlugin(id, String(a.name ?? id), p.manifest.language)); return `Created with a sample command. ${said(await this.host.checkPlugin(id))}`; }
      if (typeof a.text !== 'string' || !file) throw new AgentError('write needs file and text');
      let text = a.text;
      if (typeof a.old === 'string') {
        const had = (await this.host.pluginFiles(id))[file] as string | undefined, n = had === undefined || !a.old ? 0 : had.split(a.old).length - 1;
        if (n !== 1) throw new AgentError(had === undefined ? `No file “${file}”` : `“old” should appear once in ${file} and appears ${n} times`);
        text = had!.replace(a.old, () => a.text as string);
      }
      return `${file} saved. ${said(await this.host.writePlugin(id, file, text))}`;
    },

    docs: async (a: Args): Promise<string[]> => searchDocs(await this.host.docs(), String(a.query ?? '')),
  };

  private unit(p: Project, key: string): unknown { try { return unitOf(p, parsePath(p, key)).now(p); } catch { return undefined; } }

  private trial(p: Project, a: Args): Trial {
    const troops = strings(a.troops), bad = troops.find(id => !Object.hasOwn(p.data.troops, id));
    if (!troops.length || bad !== undefined) throw new AgentError(`${bad === undefined ? 'troops is empty' : `No troop “${bad}”`}. There are: ${clip(Object.keys(p.data.troops).join(', '), 1500)}`);
    const base = defaultTrial(p, troops), ids = a.party ? strings(a.party) : base.party.map(m => m.id), stranger = ids.find(id => !Object.hasOwn(p.data.actors, id));
    if (!ids.length || stranger !== undefined) throw new AgentError(`${stranger === undefined ? 'The party is empty' : `No actor “${stranger}”`}. There are: ${Object.keys(p.data.actors).join(', ')}`);
    const level = a.level === undefined ? base.party[0]?.level ?? 1 : Number(a.level), items = (a.items ?? base.items) as Record<string, number>, unknown = Object.keys(items).find(id => !Object.hasOwn(p.data.items, id));
    if (unknown !== undefined) throw new AgentError(`No item “${unknown}”`);
    return atLevel({ ...base, items, party: ids.map(id => ({ id, level })) }, Math.min(p.data.progression.maxLevel, Math.max(1, level)));
  }
}

export function simLines(p: Project, t: Trial, r: TrialResult, levels: readonly [number, number][]): string[] {
  const n = Math.max(1, r.fights), wins = Math.max(1, r.wins), rounds = Object.entries(r.rounds).reduce((a, [k, v]) => a + Number(k) * v, 0) / n;
  const items = Object.entries(r.items).map(([id, k]) => `${id} ${one(k / n)}`).join(', ');
  return [
    `${t.troops.join(' then ')}, party level ${partyLevel(t)}: wins ${pct(r.wins, r.fights)} of ${r.fights} (${verdict(r).en}), ${one(rounds)} rounds, ${pct(r.hp, wins)} HP left when winning${r.stalled ? `, ${r.stalled} never ended` : ''}`,
    ...(t.troops.length > 1 ? [`Reached and beat: ${t.troops.map((id, i) => `${id} ${pct(r.reached[i], r.fights)}`).join(', ')}`] : []),
    ...Object.entries(r.members).map(([id, m]) => `${id}: fell in ${pct(m.fell, r.fights)}, per battle ${one(m.damage / n)} damage, ${one(m.healed / n)} healed, ${one(m.taken / n)} taken; uses ${Object.entries(m.actions).sort((a, b) => b[1].uses - a[1].uses).slice(0, 5).map(([k, x]) => `${k} ${one(x.uses / n)}`).join(', ') || 'nothing'}`),
    `Per battle: ${one(r.exp / wins)} exp, ${one(r.gold / wins)} money when winning${items ? `; items used ${items}` : ''}`,
    ...(levels.length ? [`By level: ${[...levels, [partyLevel(t), r.wins / n] as const].sort((a, b) => a[0] - b[0]).map(([l, w]) => `${l}: ${Math.round(w * 100)}%`).join(', ')}`] : []),
    ...(p.manifest.plugins.length ? ['Plugins aren’t part of the simulation.'] : []),
  ];
}
export function storyLines(p: Project, r: StoryReport): string[] {
  const map = (id: number) => `${id} ${js(p.maps[id]?.meta.name ?? '')}`, some = (list: string[], n = 30) => [...list.slice(0, n), ...(list.length > n ? [`… ${list.length - n} more`] : [])];
  return [
    `${r.steps.length} steps. ${r.ending ? `Reached the ${r.ending === 'credits' ? 'credits' : 'title'}` : 'Never reached an ending'}${r.why === 'limit' ? '; stopped at the step limit' : r.why === 'stopped' ? '; it was stopped' : ''}`,
    `Maps reached: ${r.maps.reached.map(map).join(', ') || 'none'}`, ...(r.maps.missed.length ? [`Maps never reached: ${r.maps.missed.map(map).join(', ')}`] : []),
    ...(r.missed.length ? ['Events that never ran:', ...some(r.missed.map(e => ` maps/${e.map}/events/#${e.event} ${js(e.name)} at ${e.x},${e.y}`))] : []),
    ...(r.endless.length ? ['Loops that never end:', ...some(r.endless.map(e => ` maps/${e.map}/events/#${e.event}`))] : []),
    ...(r.skipped.length ? [`Plugin commands it skipped: ${r.skipped.join(', ')}. What depends on them may show up as unreached`] : []),
    'Last steps:', ...r.steps.slice(-5).map(s => ` maps/${s.map}/events/#${s.event} ${js(s.name)}${s.text ? `: ${clip(plainText(s.text), 60)}` : ''}`),
  ];
}

