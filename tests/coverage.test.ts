// Todo lo que trae el motor instalado tiene que tener un lugar en el editor. Al subir de versión, un módulo nuevo hace fallar
// esta prueba hasta que se decida en qué sección va, o por qué no se muestra.
import fs from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { root } from './util';

type Section = 'mapas' | 'personajes' | 'combate' | 'objetos' | 'historia' | 'interfaz' | 'sonido' | 'cinematicas' | 'ajustes' | 'jugar';
/** `in`: la sección que lo muestra. `internal`: no se muestra, y por qué. */
const MODULES: Record<string, { in: Section[] } | { internal: string }> = {
  'audio/compose': { in: ['sonido'] }, 'audio/sound': { in: ['sonido'] }, 'audio/synth': { in: ['sonido'] },
  'battle/auto': { in: ['combate'] }, 'battle/battle': { in: ['combate'] }, 'battle/bestiary': { in: ['interfaz'] }, 'battle/gauntlet': { in: ['combate', 'historia'] }, 'battle/rules': { in: ['combate'] }, 'battle/types': { in: ['combate', 'objetos', 'personajes'] },
  'dev/autotile': { in: ['mapas'] }, 'dev/debug': { in: ['jugar'] }, 'dev/lint': { in: ['mapas'] }, 'dev/walker': { in: ['historia'] },
  engine: { internal: 'solo el nombre del motor, para los créditos' },
  'events/dsl': { in: ['historia', 'mapas'] }, 'events/interp': { in: ['jugar'] }, 'events/worldmap': { in: ['interfaz'] },
  'input/actions': { in: ['ajustes'] }, 'input/gamepad': { in: ['ajustes'] }, 'input/pointer': { internal: 'esconde el puntero solo: no hay nada que configurar' },
  'map/actor': { in: ['mapas'] }, 'map/ambient': { in: ['mapas'] }, 'map/codemap': { internal: 'mapas escritos con caracteres: el editor los dibuja' }, 'map/effects': { in: ['historia'] },
  'map/grid': { internal: 'reglas de movimiento por casilla, sin opciones' }, 'map/tiled': { in: ['mapas'] }, 'map/world': { internal: 'colisión y encuentros: se editan en el mapa' },
  'platform/desktop': { in: ['ajustes'] }, 'platform/fullscreen': { in: ['interfaz'] }, 'platform/settings': { in: ['interfaz', 'ajustes'] },
  'render/arcs': { internal: 'cómo se dibujan los arcos' }, 'render/fps': { in: ['interfaz'] }, 'render/framerate': { in: ['interfaz'] }, 'render/glyphs': { in: ['interfaz'] }, 'render/graphics': { internal: 'arreglos de dibujo para pixel art' },
  'render/pixels': { in: ['cinematicas'] }, 'render/richtext': { internal: 'cómo se dibuja un texto con colores' }, 'render/sheet': { internal: 'pone en pantalla los dibujos de una cinemática' }, 'render/textmetrics': { internal: 'medidas de los textos' }, 'render/timeline': { in: ['cinematicas'] },
  'rpg/progress': { in: ['personajes'] }, 'rpg/state': { in: ['personajes', 'ajustes'] }, 'save/sanitize': { internal: 'revisa lo leído de una partida' }, 'save/slots': { in: ['ajustes'] },
  'scenes/battle': { in: ['combate'] }, 'scenes/cutaway': { in: ['cinematicas'] }, 'scenes/host': { internal: 'une los eventos con las escenas' }, 'scenes/map': { in: ['ajustes', 'mapas'] }, 'scenes/splash': { in: ['interfaz'] }, 'scenes/title': { in: ['interfaz'] }, 'scenes/ui': { in: ['interfaz'] },
  'text/locale': { in: ['interfaz'] }, 'text/markup': { in: ['historia'] }, 'text/spanish': { internal: 'artículos y géneros para los textos en español' },
  'ui/battle': { in: ['combate'] }, 'ui/card': { in: ['interfaz'] }, 'ui/keys': { in: ['ajustes'] }, 'ui/kit': { internal: 'las piezas con que se arman los menús' }, 'ui/theme': { in: ['interfaz'] }, 'ui/zone': { in: ['interfaz'] },
};
/** Los menús: qué pantalla del editor los cambia. */
const MENUS: readonly string[] = ['bestiary', 'common', 'credits', 'debug', 'equip', 'formation', 'items', 'member', 'name', 'options', 'shop', 'slots', 'title', 'travel'];
for (const m of MENUS) MODULES[`ui/menus/${m}`] = m === 'common' ? { internal: 'piezas que comparten los menús' } : { in: [m === 'debug' ? 'jugar' : m === 'name' || m === 'shop' ? 'historia' : 'interfaz'] };

it('cada módulo del motor tiene su lugar en el editor', () => {
  const src = path.join(root, 'node_modules/tenfold-engine/src');
  const found = fs.readdirSync(src, { recursive: true, encoding: 'utf8' }).map(f => f.split(path.sep).join('/')).filter(f => f.endsWith('.ts') && !f.endsWith('.d.ts')).map(f => f.slice(0, -3));
  const known = (m: string) => m in MODULES;
  expect(found.filter(m => !known(m))).toEqual([]);
  expect(Object.keys(MODULES).filter(m => !found.includes(m)), 'módulos que el motor ya no trae').toEqual([]);
});
