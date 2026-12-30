// Las rutas que escribe un agente: `enemies/slime/hp`, `maps/2/events/#5/pages/0/cmds/3`, `manifest/start`. Un evento se nombra por
// su número (`#5`) y no por su lugar en la lista, que cambia al borrar otro.
import { DOCS, type DocName, type Path, type Project } from '@tenfold-studio/core';
import { AgentError } from './host';

const has = (o: object, k: string | number) => Object.hasOwn(o, k);
export const isDoc = (s: string | number): s is DocName => typeof s === 'string' && has(DOCS, s);
const near = (o: object) => { const k = Object.keys(o); return k.length > 40 ? `${k.slice(0, 40).join(', ')}… (${k.length})` : k.join(', '); };

/** Lee una ruta. Lo que falte al final se deja como viene: puede ser un campo por agregar. `-` es el final de una lista. */
export function parsePath(p: Project, text: string): Path {
  const parts = text.trim().replace(/^\/+|\/+$/g, '').split('/').map(s => s.replace(/~1/g, '/').replace(/~0/g, '~'));
  if (parts.some(s => s === '' || s === '__proto__' || s === 'constructor' || s === 'prototype')) throw new AgentError(`Invalid path: “${text}”`);
  if (isDoc(parts[0])) parts.unshift('data');
  if (!['manifest', 'data', 'maps'].includes(parts[0]) || (parts[0] === 'data' && parts[1] !== undefined && !isDoc(parts[1]))) throw new AgentError(`Unknown path “${text}”. It starts with manifest, maps/<id> or one of: ${Object.keys(DOCS).join(', ')}`);
  const out: (string | number)[] = [];
  let at: unknown = p;
  parts.forEach((s, i) => {
    let key: string | number = s;
    if (i === 1 && parts[0] === 'maps') {
      key = Number(s);
      if (!has(p.maps, key)) throw new AgentError(`There is no map ${s}. Maps: ${Object.keys(p.maps).join(', ')}`);
    } else if (Array.isArray(at)) {
      if (parts[0] === 'maps' && parts[2] === 'events' && i === 3) {
        const id = Number(s.replace(/^#/, ''));
        key = p.maps[Number(parts[1])].events.findIndex(e => e.id === id);
        if (key < 0) throw new AgentError(`Map ${parts[1]} has no event #${s.replace(/^#/, '')}`);
      } else if (s === '-') key = at.length;
      else if (/^\d+$/.test(s)) key = Number(s);
      else throw new AgentError(`“${s}” in “${text}” should be a position in a list`);
    }
    out.push(key);
    at = at && typeof at === 'object' && has(at, key) ? (at as Record<string | number, unknown>)[key] : undefined;
  });
  return out;
}

const part = (k: string | number) => String(k).replace(/~/g, '~0').replace(/\//g, '~1');
export function formatPath(p: Project, path: Path): string {
  const own = path[0] === 'data' ? path.slice(1) : path;
  return own.map((k, i) => (path[0] === 'maps' && path[2] === 'events' && i === 3 && typeof k === 'number' && p.maps[Number(path[1])]?.events[k] ? `#${p.maps[Number(path[1])].events[k].id}` : part(k))).join('/');
}

/** Lo que hay en una ruta; un error útil si no existe. */
export function existing(p: Project, path: Path): unknown {
  let at: unknown = p;
  path.forEach((k, i) => {
    if (!at || typeof at !== 'object' || !has(at, k)) {
      const where = formatPath(p, path.slice(0, i)) || 'the project', kids = at && typeof at === 'object' ? near(at) : '';
      throw new AgentError(`“${String(k)}” doesn’t exist in ${where}${kids ? `. It has: ${kids}` : ''}`);
    }
    at = (at as Record<string | number, unknown>)[k];
  });
  return at;
}

/** Lo que un agente lee y cambia de una vez: una ficha, un evento, el suelo de un mapa. Si otro lo cambió, tiene que leerlo de nuevo. */
export interface Unit { key: string; now: (p: Project) => unknown }
export function unitOf(p: Project, path: Path): Unit {
  if (path[0] === 'manifest') return { key: 'manifest', now: q => q.manifest };
  if (path[0] === 'maps') {
    const map = Number(path[1]), e = path[2] === 'events' && typeof path[3] === 'number' ? p.maps[map]?.events[path[3]] : undefined;
    if (e) { const { id } = e; return { key: `maps/${map}/events/#${id}`, now: q => q.maps[map]?.events.find(x => x.id === id) }; }
    return path[2] === 'meta' ? { key: `maps/${map}/meta`, now: q => q.maps[map]?.meta } : { key: `maps/${map}`, now: q => q.maps[map]?.tiled };
  }
  const doc = path[1] as DocName, id = path[2];
  if (DOCS[doc].shape === 'many' && id !== undefined) return { key: `${doc}/${id}`, now: q => { const bag = q.data[doc] as unknown as Record<string, unknown>; return has(bag, id) ? bag[id] : undefined; } };
  return { key: doc, now: q => q.data[doc] };
}
