// Los plugins en el disco: se compilan sin correrlos y no alcanzan nada fuera de su carpeta.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { newPlugin } from '@tenfold-studio/core';
import { compilePlugin, createPlugin, importPlugin, pluginFiles, writePlugin } from '../apps/editor/electron/plugins';
import { ProjectFolder } from '../apps/editor/electron/project-fs';
import { TEMPLATE } from './util';

let tmp = '', f: ProjectFolder;
const m = { id: 'saludos', main: 'main.ts' };
beforeEach(() => { tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tenfold-'))); fs.cpSync(TEMPLATE, path.join(tmp, 'juego'), { recursive: true }); fs.writeFileSync(path.join(tmp, 'secreto.ts'), 'export default "secreto";'); f = new ProjectFolder(path.join(tmp, 'juego')); f.read(); createPlugin(f, 'saludos', newPlugin('saludos', 'Saludos', 'es')); });
afterEach(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

it('el de partida compila, y lo que escribe el editor no parece un cambio de afuera', async () => {
  const r = await compilePlugin(f, m);
  expect(r.errors).toEqual([]);
  expect(r.code).toContain('greet');
  expect(Object.keys(pluginFiles(f, 'saludos')).sort()).toEqual(['main.ts', 'plugin.json']);
  expect(f.changedOutside()).toEqual([]);
  expect(() => { createPlugin(f, 'saludos', {}); }).toThrow(/Ya hay/);
});
it('usa el motor y Phaser del juego, y sus propios archivos', async () => {
  writePlugin(f, 'saludos', 'lib/uno.ts', 'export const uno: number = 1;');
  writePlugin(f, 'saludos', 'main.ts', "import Phaser from 'phaser';\nimport { rand } from 'tenfold-engine/render/pixels';\nimport { uno } from './lib/uno';\nexport default () => [Phaser, rand(uno)];");
  const r = await compilePlugin(f, m);
  expect(r.errors).toEqual([]);
  expect(r.code).toContain('tenfoldNeed(["phaser","tenfold-engine/render/pixels"])');
});
it('no sale de su carpeta ni alcanza el sistema', async () => {
  for (const what of ['node:fs', 'electron', 'react', '../../../secreto', '../../data/items.json', '/etc/hosts', path.join(tmp, 'secreto'), 'tenfold-engine/../../secreto']) {
    writePlugin(f, 'saludos', 'main.ts', `import x from ${JSON.stringify(what)};\nexport default x;`);
    const r = await compilePlugin(f, m);
    expect([what, r.code, r.errors.length]).toEqual([what, '', 1]);
  }
  fs.symlinkSync(tmp, path.join(tmp, 'juego/plugins/saludos/afuera'));
  writePlugin(f, 'saludos', 'main.ts', "import x from './afuera/secreto';\nexport default x;");
  expect((await compilePlugin(f, m)).code).toBe('');
  expect((await compilePlugin(f, { ...m, main: '../../../secreto.ts' })).code).toBe('');
  for (const file of ['../../tenfold.json', '../otro/main.ts', 'afuera/secreto.ts', 'x.sh', '/tmp/x.ts']) expect(() => { writePlugin(f, 'saludos', file, 'x'); }, file).toThrow();
  for (const id of ['../x', 'A', '', 'a/b']) expect(() => pluginFiles(f, id), id).toThrow();
});
it('un error dice su línea, y un plugin.json roto no se guarda', async () => {
  writePlugin(f, 'saludos', 'main.ts', 'export default 1;\nconst = 2;');
  expect((await compilePlugin(f, m)).errors[0]).toMatch(/main\.ts:2: /);
  const before = pluginFiles(f, 'saludos')['plugin.json'];
  for (const bad of ['{', '[]', 'null']) expect(() => { writePlugin(f, 'saludos', 'plugin.json', bad); }).toThrow();
  expect(pluginFiles(f, 'saludos')['plugin.json']).toBe(before);
});
it('traer uno copia solo su texto', () => {
  const from = path.join(tmp, 'Clima');
  fs.mkdirSync(path.join(from, 'node_modules/x'), { recursive: true });
  for (const [file, text] of Object.entries({ 'plugin.json': '{"name":"Clima"}', 'main.ts': 'export default 1', 'run.sh': 'x', 'node_modules/x/a.js': 'x', '.env.json': '{}' })) fs.writeFileSync(path.join(from, file), text);
  expect(importPlugin(f, from)).toBe('clima');
  expect(Object.keys(pluginFiles(f, 'clima')).filter(k => k !== '.env.json').sort()).toEqual(['main.ts', 'plugin.json']);
  expect(() => importPlugin(f, tmp)).toThrow(/plugin\.json/);
});
