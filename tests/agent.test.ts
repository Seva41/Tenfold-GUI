// Las herramientas para agentes: lo que responden, lo que rechazan y cuánto ocupan.
import { AgentError, LIMIT, Toolbox } from '@tenfold-studio/agent';
import { INSTRUCTIONS, TOOLS } from '@tenfold-studio/agent/defs';
import { checkFields, mapIds, type Path } from '@tenfold-studio/core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FolderHost } from '../apps/editor/electron/agent-folder';
import { ProjectFolder } from '../apps/editor/electron/project-fs';
import { words } from '../apps/editor/electron/plugins';
import { readGuides } from '../apps/editor/electron/agent-files';
import { readFiles, root, TEMPLATE, village } from './util';

words.t = (_, en) => en;
let dir: string, host: FolderHost, box: Toolbox;
const guides = () => readGuides({ studio: path.join(root, 'docs'), engine: path.join(root, 'node_modules/tenfold-engine/docs') });
const open = (plugins = false) => { host = new FolderHost(new ProjectFolder(dir), { plugins, guides }); box = new Toolbox(host); };
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tenfold-agent-')); fs.cpSync(TEMPLATE, dir, { recursive: true }); open(); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

const call = async (name: string, args: Record<string, unknown> = {}, client = '') => (await box.call(name, args, client)).text;
const edit = (...ops: Record<string, unknown>[]) => call('edit', { ops });
/** Un pedido que no entra: devuelve por qué, y revisa que no haya tocado nada. */
async function refused(...ops: Record<string, unknown>[]): Promise<string> {
  const before = host.project();
  const why = await edit(...ops).then(t => { throw new Error(`Entró: ${t}`); }, (e: unknown) => { if (!(e instanceof AgentError)) throw e; return e.message; });
  expect(host.project()).toBe(before);
  return why;
}

describe('lo que ocupan', () => {
  it('las herramientas caben en 8.000 caracteres', () => { expect(JSON.stringify(TOOLS.map(({ name, description, input }) => ({ name, description, inputSchema: input }))).length + INSTRUCTIONS.length).toBeLessThan(8000); });
  it('cada respuesta tiene su tope', async () => {
    expect((await call('overview')).length).toBeLessThan(4000);
    const asks: [string, Record<string, unknown>][] = [
      ...mapIds(host.project()).flatMap((id): [string, Record<string, unknown>][] => (['solid', 'tiles', 'regions'] as const).map(view => ['read', { paths: [`maps/${id}`], view }])),
      ...Object.keys(host.project().data).map((d): [string, Record<string, unknown>] => ['read', { paths: [d] }]), ...['manifest', 'map', 'event', 'templates', 'commands', 'conditions', 'effects', 'steps', 'plugins', 'interface', 'command:say'].map((of): [string, Record<string, unknown>] => ['schema', { of }]),
      ['read', { paths: ['maps/1/tiled'], raw: true }], ['check', {}], ['story', {}], ['simulate', { troops: ['slimes'], fights: 20 }], ['find', { text: 'e' }], ['docs', { query: 'battle' }],
    ];
    for (const [name, args] of asks) { const text = await call(name, args); expect(text.length, `${name} ${JSON.stringify(args)}`).toBeGreaterThan(0); expect(text.length, `${name} ${JSON.stringify(args)}`).toBeLessThanOrEqual(LIMIT); }
  });
  it('lo que no cupo se puede pedir desde donde quedó', async () => {
    const all = JSON.stringify(host.project().maps[1], null, 1), first = await call('read', { paths: ['maps/1/tiled', 'maps/1/meta'], raw: true });
    expect(all.length).toBeGreaterThan(LIMIT);
    const offset = Number(/offset[^\d]*(\d+)/.exec(first)?.[1]);
    expect(offset).toBeGreaterThan(0);
    expect(await call('read', { paths: ['maps/1/tiled', 'maps/1/meta'], raw: true, offset })).not.toBe(first);
  });
});

describe('editar', () => {
  it('varias operaciones son un solo paso de deshacer', async () => {
    const before = host.project();
    await edit({ op: 'create', doc: 'enemies', name: 'Frog', value: { level: 2, mult: { hp: 2 } } }, { op: 'create', doc: 'troops', id: 'frogs', name: 'Frogs', value: { members: [{ enemy: 'frog' }, { enemy: 'frog' }] } }, { op: 'place', map: 1, x: 2, y: 5, template: 'person', name: 'Rana' });
    const p = host.project();
    expect(p.data.enemies.frog.mult.hp).toBe(2);
    expect(p.data.troops.frogs.members).toHaveLength(2);
    expect(p.maps[1].events.at(-1)).toMatchObject({ name: 'Rana', x: 2, y: 5 });
    expect(await call('project', { do: 'undo' })).toContain('Undone');
    expect(host.project()).toBe(before);
    await call('project', { do: 'redo' });
    expect(host.project()).toBe(p);
  });
  it('cambia, inserta y borra comandos', async () => {
    const cmds = () => host.project().maps[1].events[0].pages[0].cmds, id = host.project().maps[1].events[0].id, at = `maps/1/events/#${id}/pages/0/cmds`, n = cmds().length;
    await edit({ op: 'insert', path: at, at: 0, values: [{ t: 'say', text: 'uno' }, { t: 'say', text: 'dos' }] });
    expect(cmds().slice(0, 2).map(c => (c as { text: string }).text)).toEqual(['uno', 'dos']);
    await edit({ op: 'set', path: `${at}/1/text`, value: 'tres' }, { op: 'remove', path: `${at}/0` });
    expect(cmds()).toHaveLength(n + 1);
    expect(cmds()[0]).toMatchObject({ text: 'tres' });
  });
  it('copia y renombra con todos sus usos', async () => {
    await edit({ op: 'copy', path: 'enemies/slime', id: 'goo', name: 'Goo' }, { op: 'rename', path: 'enemies/slime', to: 'blob' });
    const { data } = host.project();
    expect(Object.keys(data.enemies)).toEqual(expect.arrayContaining(['goo', 'blob']));
    expect(data.enemies.slime).toBeUndefined();
    expect(JSON.stringify(data.troops)).not.toContain('"enemy":"slime"');
  });
  it('pinta, crea y cambia mapas', async () => {
    await edit({ op: 'paint', map: 1, solid: 15, rect: [2, 5, 2, 1] }, { op: 'paint', map: 1, region: 3, cells: [[2, 5]] }, { op: 'paint', map: 1, tile: 'village:2', rect: [1, 1, 2, 2] });
    const { meta, tiled } = host.project().maps[1];
    expect([2, 3].map(x => meta.collision[5 * meta.width + x])).toEqual([15, 15]);
    expect(meta.regions[5 * meta.width + 2]).toBe(3);
    expect(new Set([1, 2].map(x => tiled.layers[0].data[meta.width + x])).size).toBe(1);
    const said = await edit({ op: 'map', name: 'Cave', width: 12, height: 9 }), id = Number(/maps\/(\d+)/.exec(said)![1]);
    expect(host.project().maps[id].meta).toMatchObject({ name: 'Cave', width: 12, height: 9 });
    await edit({ op: 'map', map: id, width: 14, height: 9 });
    expect(host.project().maps[id].tiled.layers.every(l => l.data.length === 14 * 9)).toBe(true);
  });
  it('un cambio malo no entra, ni los que venían con él', async () => {
    const good = { op: 'create', doc: 'items', name: 'Rope' };
    expect(await refused(good, { op: 'set', path: 'enemies/slime/hp', value: 3 })).toContain('unknown field');
    expect(await refused(good, { op: 'set', path: 'enemies/slime/level', value: 'three' })).toContain('expected a number');
    expect(await refused(good, { op: 'set', path: 'skills/attack/target', value: 'everybody' })).toContain('target');
    expect(await refused(good, { op: 'remove', path: 'enemies/slime' })).toContain('slime');
    expect(await refused(good, { op: 'set', path: 'maps/1/tiled/width', value: 2 })).toContain('paint or map');
    expect(await refused(good, { op: 'set', path: 'maps/1/meta/collision/0', value: 2 })).toContain('paint');
    expect(await refused(good, { op: 'remove', path: 'skills/attack' })).toContain('engine needs');
    expect(await refused(good, { op: 'insert', path: 'maps/1/events/#1/pages/0/cmds', values: [{ t: 'dance' }] })).toContain('dance');
    expect(await refused(good, { op: 'paint', map: 1, solid: 1, cells: [[999, 0]] })).toContain('outside the map');
  });
  it('una ruta no sale del proyecto', async () => {
    for (const at of ['enemies/__proto__/x', 'enemies/constructor/x', '__proto__/x', '../manifest/name', 'enemies/../manifest', 'plugins/x/main', 'maps/1/__proto__', 'enemies/slime/mult/__proto__/x', 'maps/99/meta/name', '']) expect(await refused({ op: 'set', path: at, value: 1 }), at).toMatch(/^Nothing was changed/);
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });
  it('rechaza lo que otro cambió después de que el agente lo leyó', async () => {
    await call('read', { paths: ['enemies/slime'] }, 'a');
    host.change({ es: '', en: '' }, p => { p.data.enemies.slime.level = 5; });
    const set = { ops: [{ op: 'set', path: 'enemies/slime/level', value: 2 }] };
    await expect(box.call('edit', set, 'a')).rejects.toThrow('changed since you read it');
    expect(host.project().data.enemies.slime.level).toBe(5);
    // Otra ficha, u otro agente que no la leyó, no se enteran.
    await box.call('edit', { ops: [{ op: 'set', path: 'enemies/slime_king/level', value: 9 }] }, 'a');
    await call('read', { paths: ['enemies/slime'] }, 'a');
    await box.call('edit', set, 'a');
    await box.call('edit', { ops: [{ op: 'set', path: 'enemies/slime/level', value: 3 }] }, 'a');
    expect(host.project().data.enemies.slime.level).toBe(3);
  });
});

describe('guardar', () => {
  it('abrir y guardar un cambio solo toca ese archivo; deshacerlo deja todo igual', async () => {
    const before = readFiles(dir);
    expect(await call('project', { do: 'save' })).toContain('nothing to save');
    await edit({ op: 'set', path: 'enemies/slime/level', value: 3 });
    await call('project', { do: 'save' });
    const after = readFiles(dir);
    expect(Object.keys(after).filter(f => after[f] !== before[f])).toEqual(['data/enemies.json']);
    await call('project', { do: 'undo' });
    await call('project', { do: 'save' });
    expect(readFiles(dir)).toEqual(before);
  });
  it('no pisa lo que cambió por fuera', async () => {
    await edit({ op: 'set', path: 'enemies/slime/level', value: 3 });
    const file = path.join(dir, 'data/enemies.json'), other = fs.readFileSync(file, 'utf8').replace('"slime_king"', '"slime_king" ');
    fs.writeFileSync(file, other);
    await expect(call('project', { do: 'save' })).rejects.toThrow('data/enemies.json');
    expect(fs.readFileSync(file, 'utf8')).toBe(other);
    await call('project', { do: 'undo' });
    host.sync();
    await edit({ op: 'set', path: 'enemies/slime/level', value: 3 });
    expect(await call('project', { do: 'save' })).toContain('Saved');
  });
});

describe('plugins', () => {
  it('sin permiso no se escriben ni se encienden', async () => {
    await expect(call('plugin', { do: 'create', id: 'fog' })).rejects.toThrow('isn’t allowed');
    await expect(call('plugin', { do: 'write', id: 'fog', file: 'main.ts', text: '' })).rejects.toThrow('isn’t allowed');
    expect(fs.existsSync(path.join(dir, 'plugins'))).toBe(false);
    fs.mkdirSync(path.join(dir, 'plugins/fog'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'plugins/fog/plugin.json'), '{"name":"Fog","version":"1.0.0"}');
    host.sync();
    expect(await refused({ op: 'set', path: 'manifest/plugins', value: ['fog'] })).toContain('allow plugins');
    expect(await call('overview')).toContain('fog (off)');
  });
  it('con permiso se crean, se compilan y se encienden; nunca fuera de su carpeta', async () => {
    open(true);
    expect(await call('plugin', { do: 'create', id: 'fog', name: 'Fog' })).toContain('Compiles');
    await edit({ op: 'set', path: 'manifest/plugins', value: ['fog'] });
    expect(await call('schema', { of: 'plugins' })).toContain('fog');
    expect(await call('plugin', { do: 'write', id: 'fog', file: 'main.ts', text: 'export default () => { let x = ; };' })).toMatch(/doesn’t compile[\s\S]*main\.ts:1/);
    expect(await call('plugin', { do: 'write', id: 'fog', file: 'main.ts', text: 'import x from "node:fs"; export default () => { x.rmSync("/"); };' })).toContain('Can’t import');
    for (const file of ['../../project.json', '/etc/x.txt', '../other/main.ts', 'run.sh']) await expect(call('plugin', { do: 'write', id: 'fog', file, text: '{}' }), file).rejects.toThrow(AgentError);
    await expect(call('plugin', { do: 'write', id: '../data', file: 'x.json', text: '{}' })).rejects.toThrow('id should be');
    await call('project', { do: 'undo' });
    expect(host.project().plugins.fog).toBeDefined();
    expect(host.dirty()).toBe(false);
  });
});

describe('los campos', () => {
  const p = village(), parts: Path[] = [['manifest'], ...Object.keys(p.data).map((d): Path => ['data', d]), ...mapIds(p).map((id): Path => ['maps', id])];
  it('el proyecto de ejemplo no tiene nada fuera de lugar', () => { expect(parts.flatMap(x => checkFields(p, x))).toEqual([]); });
  it('nota un tipo, un rango, una opción y una clave que no van', () => {
    const q = village(), e = q.data.enemies.slime as unknown as Record<string, unknown>;
    e.level = '1'; e.rank = 'huge'; e.extra = 1; e.actionsPerTurn = 99;
    expect(checkFields(q, ['data', 'enemies']).map(x => x.path.at(-1)).sort()).toEqual(['actionsPerTurn', 'extra', 'level', 'rank']);
  });
});

it('sin el editor abierto, jugar lo dice', async () => { await expect(call('play', { do: 'start' })).rejects.toThrow('Tenfold Studio'); });
it('busca usos y textos', async () => {
  expect(await call('find', { uses: 'enemy:slime' })).toMatch(/troops\/slime/);
  expect(await call('find', { text: 'SLIMES' })).toContain('troops/slimes');
  expect(await call('docs', { query: 'plugin' })).toContain('studio/plugins');
});
