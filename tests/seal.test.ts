// La presentación obligatoria del motor: el sello de los juegos exportados y los archivos sueltos de la app.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { isSealed, makeSeal, needsEngineSplash, readSeal, sha256 } from '@tenfold-studio/core';
import { changedOwn, hashOwn } from '../apps/editor/electron/own-files';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tenfold-seal-'));
afterAll(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

it('todo juego muestra la presentación del motor, diga lo que diga su paquete', () => {
  expect(needsEngineSplash({})).toBe(true);
  expect(needsEngineSplash({ license: 'x' })).toBe(true);
});
it('la huella es SHA-256, con cualquier largo', () => {
  for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 128, 1000, 100_003]) { const b = crypto.randomBytes(n); expect(sha256(b), String(n)).toBe(crypto.createHash('sha256').update(b).digest('hex')); }
});
it('un sello con la lista cambiada, sin el proyecto o sin el código no vale', () => {
  const files = { 'assets/index.js': 'a', 'assets/logo.png': 'b', 'project/bundle.json': 'c' }, text = makeSeal(files), { mark } = JSON.parse(text) as { mark: string };
  expect(readSeal(text)).toEqual(files);
  for (const bad of [{ ...files, 'assets/index.js': 'z' }, { 'assets/index.js': 'a', 'project/bundle.json': 'c' }, { ...files, 'assets/otro.js': 'd' }]) expect(readSeal(JSON.stringify({ files: bad, mark }))).toBeNull();
  expect(readSeal(makeSeal({ 'assets/index.js': 'a' }))).toBeNull(); expect(readSeal(makeSeal({ 'project/bundle.json': 'c', 'assets/logo.png': 'b' }))).toBeNull();
  for (const bad of ['', '{', 'null', '[]', '{}', '{"files":[]}', '{"files":{"project/bundle.json":1}}']) expect(readSeal(bad)).toBeNull();
});
it('el sello cubre el código, el logo, los plugins y el proyecto', () => {
  expect(['assets/index-a.js', 'assets/logo-256.png', 'project/plugins/x.js', 'project/bundle.json'].every(isSealed)).toBe(true);
  expect(['index.html', 'icon.png', 'licenses.txt', 'seal.json', 'project/assets/a.png'].some(isSealed)).toBe(false);
});
it('la app nota si le cambian o le falta un archivo suelto', () => {
  const o = { player: path.join(tmp, 'player'), desktop: path.join(tmp, 'desktop'), worker: path.join(tmp, 'worker.cjs') };
  fs.mkdirSync(path.join(o.player, 'assets'), { recursive: true }); fs.mkdirSync(o.desktop);
  const files = [path.join(o.player, 'index.html'), path.join(o.player, 'assets/index.js'), path.join(o.desktop, 'main.cjs'), path.join(o.desktop, 'preload.cjs'), o.worker];
  for (const f of files) fs.writeFileSync(f, f);
  const hashes = hashOwn(o);
  expect(Object.keys(hashes)).toEqual(['player/assets/index.js', 'player/index.html', 'desktop/main.cjs', 'desktop/preload.cjs', 'worker']);
  expect(changedOwn(o, hashes)).toEqual([]);
  for (const [f, name] of [[files[1], 'player/assets/index.js'], [files[4], 'worker']]) { fs.writeFileSync(f, 'x'); expect(changedOwn(o, hashes)).toEqual([name]); fs.writeFileSync(f, f); }
  fs.rmSync(files[2]); expect(changedOwn(o, hashes)).toEqual(['desktop/main.cjs']); expect(() => hashOwn(o)).toThrow('main.cjs');
});
