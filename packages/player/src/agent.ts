// El juego para quien no lo ve: qué pasa en la pantalla, en texto, y teclas que se aprietan cuando el juego las espera. Lo usa la
// ventana de juego de un agente. Lo que devuelve va en inglés, como todo lo que lee un agente.
import { plainText } from '@tenfold-studio/core';
import Phaser from 'phaser';
import type { DefaultAction } from 'tenfold-engine/input/actions';
import { map, ui } from './flow';
import { mapActions } from './keys';
import type { Fight } from './scenes/battle';
import { session } from './session';
import { shown, type WatchedInput } from './watch';

/** `free`: el jugador puede caminar. `menu`: algo espera una tecla y no es un diálogo ni una lista. `busy`: nada la espera. */
export type Kind = 'free' | 'text' | 'choice' | 'menu' | 'battle' | 'busy';
export interface Situation { kind: Kind; map: number | null; text: string }

const DELTA = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] } as const;
/** Hasta qué distancia se cuentan los eventos: pueden haberse movido de donde dice el mapa. */
const NEAR = 6;
const MAX_LINES = 60, some = (list: string[], n = MAX_LINES) => (list.length > n ? [...list.slice(0, n), `… ${list.length - n} more`] : list);
const battle = (): Fight | null => { const g = session().game; return g.scene.isActive('battle') ? g.scene.getScene('battle') as Fight : null; };

function kindNow(): Kind {
  const waiting = !!(ui()?.kit?.input as WatchedInput | undefined)?.waiting, top = shown.at(-1);
  if (waiting && top) return top.kind;
  if (battle()?.waiting) return 'battle';
  if (map()?.free) return 'free';
  return waiting && !battle() ? 'menu' : 'busy';
}

/** Los textos que se ven, de arriba abajo; los de una misma línea, juntos. */
function visible(): string[] {
  const found: { x: number; y: number; s: string }[] = [];
  const enter = (list: Phaser.GameObjects.GameObject[]) => {
    for (const o of list) {
      const v = o as Phaser.GameObjects.Container;
      if (!v.visible || v.alpha < 0.05) continue;
      if (o instanceof Phaser.GameObjects.Container) { enter(o.list); continue; }
      if (!(o instanceof Phaser.GameObjects.Text) || !o.text.trim()) continue;
      const m = o.getWorldTransformMatrix();
      if (m.tx > -o.width && m.ty > -o.height && m.tx < o.scene.scale.width / o.scene.cameras.main.zoom && m.ty < o.scene.scale.height / o.scene.cameras.main.zoom) found.push({ x: m.tx, y: Math.round(m.ty / 8), s: o.text.trim().replace(/\s*\n\s*/g, ' / ') });
    }
  };
  for (const scene of session().game.scene.getScenes(true)) if (scene.sys.settings.key !== 'map') enter(scene.children.list);
  const rows = new Map<number, typeof found>();
  for (const f of found) { const row = rows.get(f.y); if (row) row.push(f); else rows.set(f.y, [f]); }
  return [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, row]) => row.sort((a, b) => a.x - b.x).map(f => f.s).join(' | '));
}

/** Dónde está la partida, qué hay en pantalla y cómo está el equipo. */
export function situation(): Situation {
  const { save, project } = session(), kind = kindNow(), m = map(), fight = battle(), top = shown.at(-1), held = shown.at(-2), lines: string[] = [];
  const say = (s: typeof top) => (s?.kind === 'text' ? [`${s.who ? `${s.who}: ` : ''}${plainText(s.text, save.heroName)}`] : []);
  if (m) lines.push(`map ${save.map} ${JSON.stringify(project.maps[save.map]?.meta.name ?? '')} at ${save.x},${save.y} facing ${save.dir}`);
  const words: Record<Kind, string> = { free: 'The player can walk', text: 'A dialogue waits for ok:', choice: 'A choice is open:', menu: 'Something waits for a key:', battle: 'The battle waits for an order:', busy: 'Something is running; no key is expected' };
  lines.push(words[kind]);
  if (kind === 'text') lines.push(...say(top));
  if (kind === 'choice' && top?.kind === 'choice') lines.push(...say(held), ...some(top.options.map((o, i) => `${i === top.at ? '>' : ' '} ${o}`), 30));
  if (kind === 'menu' || kind === 'battle' || kind === 'busy') lines.push(...some(visible()).map(s => ` ${s}`));
  if (kind === 'free' && m) {
    const [dx, dy] = DELTA[save.dir], name = (e: typeof m.standing[number]) => `#${e.id} ${JSON.stringify(e.name)}`, far = (e: typeof m.standing[number]) => Math.abs(e.x - save.x) + Math.abs(e.y - save.y);
    const front = m.standing.find(e => e.x === save.x + dx && e.y === save.y + dy), near = m.standing.filter(e => far(e) <= NEAR).sort((a, b) => far(a) - far(b));
    if (front) lines.push(`In front: ${name(front)}`);
    if (near.length) lines.push(`Near: ${some(near.map(e => `${name(e)} at ${e.x},${e.y}`), 8).join(', ')}`);
  }
  if (fight) {
    const b = fight.fighters, one = (c: typeof b.party[number]) => ` ${c.name} HP ${c.hp}/${c.stats.hp}${c.side === 'party' ? ` MP ${c.mp}/${c.stats.mp}` : ''}${c.shieldMax ? ` shield ${c.shield}/${c.shieldMax}` : ''}${c.statuses.length ? ` ${c.statuses.map(s => s.id).join(',')}` : ''}`;
    lines.push(`Round ${b.round}. Enemies:`, ...b.enemies.map(one), 'Party:', ...b.party.map(one));
  } else {
    lines.push(`Party: ${save.party.map(id => { const a = save.actor(id), s = save.stats(id); return `${id} level ${a.level} HP ${a.hp}/${s.hp} MP ${a.mp}/${s.mp}`; }).join('; ') || 'nobody'}`);
    const list = (o: Record<string, unknown>) => some(Object.entries(o).filter(([, v]) => v).map(([k, v]) => (v === true ? k : `${k} ${String(v)}`)), 40).join(', ') || 'none';
    lines.push(`Money ${save.gold}. Items: ${list(save.items)}. Switches on: ${list(save.flags)}. Variables: ${list(save.vars)}`);
  }
  return { kind, map: m ? save.map : null, text: lines.join('\n') };
}

const wait = (ms: number) => new Promise<void>(done => { setTimeout(done, ms); });
const KEYS: Record<string, [key: string, code: number]> = { up: ['ArrowUp', 38], down: ['ArrowDown', 40], left: ['ArrowLeft', 37], right: ['ArrowRight', 39], ok: ['Enter', 13], cancel: ['Escape', 27] };
/** La tecla de un nombre. En el mapa mandan las que eligió el proyecto; Enter, Escape y las flechas valen siempre (`keys.ts`). */
function keyOf(name: string): [string, number] | null {
  if (Object.hasOwn(KEYS, name)) { const [key, code] = KEYS[name]; return [key, mapActions()[name as DefaultAction].includes(code) ? code : mapActions()[name as DefaultAction][0]]; }
  if (/^[a-z0-9]$/i.test(name)) return [name.toLowerCase(), name.toUpperCase().charCodeAt(0)];
  const f = /^F(\d{1,2})$/i.exec(name);
  return f && Number(f[1]) >= 1 && Number(f[1]) <= 12 ? [`F${f[1]}`, 111 + Number(f[1])] : null;
}
async function press([key, keyCode]: [string, number]) {
  const send = (type: string) => { window.dispatchEvent(new KeyboardEvent(type, { key, keyCode, which: keyCode, bubbles: true, cancelable: true })); };
  send('keydown'); await wait(50); send('keyup'); await wait(50);
}

export interface Act { keys: string[]; until?: Exclude<Kind, 'menu' | 'busy'> | 'map'; repeat?: boolean; timeout: number }
/** Aprieta las teclas, cada una cuando el juego la espera, y sigue hasta que pase lo pedido. Devuelve qué pasó, además de cómo quedó. */
export async function act(a: Act): Promise<Situation> {
  const list = a.keys.flatMap(k => { const [, name, n] = /^(.+?)(?:\*(\d{1,3}))?$/.exec(k.trim()) ?? ['', '']; return Array.from({ length: Number(n ?? 1) }, () => name); }), bad = list.find(k => !keyOf(k));
  const end = performance.now() + a.timeout, from = situation(), left = () => end - performance.now(), notes: string[] = [];
  if (bad !== undefined) return { ...from, text: `Unknown key “${bad}”. Use up, down, left, right, ok, cancel, a letter or an F-key\n${from.text}` };
  /** Espera a que el juego quiera una tecla. En algo que corre solo (una animación larga) no se queda para siempre. */
  const settle = async (max: number) => { const stop = Math.min(end, performance.now() + max); while (kindNow() === 'busy' && performance.now() < stop) await wait(30); };
  const met = () => (a.until === 'map' ? (map()?.free ?? false) && session().save.map !== from.map : kindNow() === a.until);
  const walks = (k: string | undefined) => !!k && Object.hasOwn(DELTA, k);
  let pressed = 0, first = true;
  while (first || (a.until && a.repeat && list.length && !met() && left() > 0)) {
    first = false;
    for (let i = 0; i < list.length && left() > 0; i++) {
      await settle(5000);
      if (a.until && pressed && met()) break;
      const was = kindNow(), at = session().save.map;
      await press(keyOf(list[i])!); pressed++;
      await settle(3000);
      // Caminando pasó algo (un combate, un diálogo, otro mapa): las flechas que faltan eran para el mapa de antes.
      if (was === 'free' && walks(list[i]) && walks(list[i + 1]) && (kindNow() !== 'free' || session().save.map !== at)) { notes.push(`Stopped walking after ${pressed} keys: something happened`); if (!a.repeat) i = list.length; break; }
    }
    if (a.repeat && !list.length) break;
  }
  if (a.until) { while (!met() && left() > 0) await wait(50); if (!met()) notes.push(`Waited ${Math.round(a.timeout / 1000)} s and “${a.until}” didn’t happen`); }
  const now = situation();
  return { ...now, text: [...notes, now.text].join('\n') };
}
