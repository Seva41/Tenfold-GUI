// Lo que el editor copia del motor (nombres de sonidos, teclas de fábrica) tiene que ser lo que trae el instalado.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { expect, it } from 'vitest';
import { ACTIONS, keyName, keysOf, KEY_CODES, LOOKS, renameId, SOUND_NAMES, starterProject, validate } from '@tenfold-studio/core';
import { root } from './util';

const sources = (dir: string) => fs.readdirSync(path.join(root, dir), { recursive: true, encoding: 'utf8' }).filter(f => f.endsWith('.ts')).map(f => fs.readFileSync(path.join(root, dir, f), 'utf8')).join('\n');

it('todo sonido que el motor o el reproductor piden por su nombre se puede elegir', () => {
  const src = sources('node_modules/tenfold-engine/src') + sources('packages/player/src'), asked = new Set([...src.matchAll(/\b(?:sfx|se|sound)\??\.?\(\s*(?:[\w.!]+ \? )?'(\w+)'(?: : '(\w+)')?/g)].flatMap(m => [m[1], m[2]]).filter(Boolean));
  expect(asked.size).toBeGreaterThan(15);
  expect([...asked].filter(n => !SOUND_NAMES[n])).toEqual([]);
});
it('las teclas son las de Phaser y las de fábrica, las del motor', () => {
  const codes = createRequire(import.meta.url)(path.join(root, 'node_modules/phaser/src/input/keyboard/keys/KeyCodes.js')) as Record<string, number>;
  expect(Object.entries(KEY_CODES).filter(([k, v]) => codes[k] !== v)).toEqual([]);
  const src = fs.readFileSync(path.join(root, 'node_modules/tenfold-engine/src/input/actions.ts'), 'utf8'), block = /DEFAULT_ACTIONS = \{([^}]*)\}/.exec(src)![1];
  expect(Object.fromEntries([...block.matchAll(/(\w+): \[([^\]]*)\]/g)].map(m => [m[1], m[2].split(',').map(k => k.trim().replace('K.', ''))]))).toEqual(Object.fromEntries(Object.entries(ACTIONS).map(([k, a]) => [k, a.keys])));
  expect([keyName(90), keyName(120), keyName(999)]).toEqual(['Z', null, null]);
  expect(keysOf({ ok: ['E'], run: [] }, 'ok')).toEqual(['E']);
  expect(keysOf({ ok: ['E'], run: [] }, 'run')).toEqual(['SHIFT']);
});
it('cada aspecto de partida es un tema válido', () => {
  for (const [id, look] of Object.entries(LOOKS)) { const p = starterProject('es', 'Prueba'); p.data.interface.theme = structuredClone(look.theme) as typeof p.data.interface.theme; expect([id, validate(p)]).toEqual([id, []]); }
});
it('renombrar un efecto o un espacio de equipo sigue sus otros nombres', () => {
  const p = starterProject('es', 'Prueba'), slot = p.data.progression.slots[0].id;
  p.data.audio.sfx.golpe = 'sfx/a.ogg'; p.data.audio.sfxAliases = [['^Hit', 'golpe']]; p.data.audio.ui.hit = 'golpe';
  p.data.interface.itemTabs = [{ name: 'Todo', empty: '', kinds: ['item', slot] }];
  renameId(p, 'sfx', 'golpe', 'pum'); renameId(p, 'slot', slot, 'mano');
  expect([p.data.audio.sfxAliases, p.data.audio.ui.hit, p.data.interface.itemTabs[0].kinds]).toEqual([[['^Hit', 'pum']], 'pum', ['item', 'mano']]);
});
it('el ejemplo con que se comparan los combates es de la misma versión del motor', () => {
  const read = (dir: string) => Object.fromEntries(fs.readdirSync(path.join(root, dir), { recursive: true, encoding: 'utf8' }).filter(f => f.endsWith('.ts')).map(f => [f, fs.readFileSync(path.join(root, dir, f), 'utf8')]));
  expect(read('node_modules/tenfold-example/src')).toEqual(read('node_modules/tenfold-engine/src'));
});
