// Canciones, ambiente, recorrido de la historia y plugins.
import { produce } from 'immer';
import { render } from 'tenfold-engine/audio/compose';
import { describe, expect, it } from 'vitest';
import {
  activePlugins, ambientCells, barOf, barOk, chordsOf, copyMap, cutNote, EMPTY_BAR, isStale, KITS, kitOf, loopPoints, makeBundle, newPlugin, notesOf, oggOpus, paint, PLUGIN_ID, pluginField, putNote, renameId, resizeMap, setAmbient, setTileProps, settingValues,
  setWeather, songErrors, songHash, songOf, SONG_TEMPLATES, starterProject, START_TILES as T, validate, type AnyCmd, type GameEvent, type KitId, type PluginManifest, type Project, type SongEntry,
} from '@tenfold-studio/core';
import { walkStory } from '@tenfold-studio/core/story';
import { village } from './util';

const fresh = () => starterProject('es', 'Prueba');

describe('canciones', () => {
  it('las plantillas están bien escritas', () => { for (const t of SONG_TEMPLATES) expect([t.id, songErrors(t.song)]).toEqual([t.id, []]); });
  it('el bucle calculado es el que dibuja el motor, con cada timbre', () => {
    const base = SONG_TEMPLATES.find(t => t.id === 'boss')!.song;
    for (const kit of Object.keys(KITS) as KitId[]) {
      const s: SongEntry = { ...base, kit, intro: [{ ...base.intro[0], bars: 1 }], loop: [{ ...base.loop[0], bars: 1 }] }, r = render(songOf('x', s), kitOf(s)), { loopStart, loopEnd } = loopPoints(s);
      expect(r.loopStart).toBeCloseTo(loopStart, 9);
      expect(r.loopEnd).toBeCloseTo(loopEnd, 9);
      expect(r.L.every(Number.isFinite)).toBe(true);
      expect(Math.max(...[0, 1, 2, 3].map(q => Math.abs(r.L[Math.floor(r.L.length * (q + 0.5) / 4)])))).toBeGreaterThan(0);
    }
  });
  it('edita un compás nota a nota', () => {
    const bar = putNote(EMPTY_BAR, { step: 0, len: 4, midi: 69 });
    expect(bar).toBe('A4 - - - . . . . . . . . . . . .');
    expect(barOf(notesOf(bar))).toBe(bar);
    expect(notesOf(putNote(bar, { step: 2, len: 20, midi: 72 }))).toEqual([{ step: 0, len: 2, midi: 69 }, { step: 2, len: 14, midi: 72 }]);
    expect(cutNote(bar, 3)).toBe(EMPTY_BAR);
    expect([barOk(bar), barOk('A4 - -'), barOk(EMPTY_BAR.replace('.', 'H9'))]).toEqual([true, false, false]);
  });
  it('sabe qué acordes calzan y cuándo el archivo quedó viejo', () => {
    expect(chordsOf('A minor')).toEqual(['Am', 'Bdim', 'C', 'Dm', 'Em', 'F', 'G']);
    const s = structuredClone(SONG_TEMPLATES[0].song);
    expect(isStale(s)).toBe(true);
    s.made = songHash(s);
    expect(isStale(s)).toBe(false);
    s.bpm++;
    expect(isStale(s)).toBe(true);
  });
  it('los errores salen en la revisión y el nombre cambia con el de su pista', () => {
    const p = fresh();
    p.data.audio.songs.tema = { ...structuredClone(SONG_TEMPLATES[0].song) };
    p.data.audio.music.tema = { url: 'music/tema.ogg', gain: 1 };
    renameId(p, 'music', 'tema', 'pueblo');
    expect([Object.keys(p.data.audio.songs), Object.keys(p.data.audio.music)]).toEqual([['pueblo'], ['pueblo']]);
    p.data.audio.songs.pueblo.loop[0].chords[0] = 'H';
    expect(validate(p).filter(q => q.code === 'song').map(q => q.path)).toEqual([['data', 'audio', 'songs', 'pueblo', 'loop', 0]]);
    expect(makeBundle(p)).not.toContain('"chords"');
  });
});

describe('archivo de una canción', () => {
  it('Ogg con el largo exacto, y sus páginas bien cerradas', () => {
    const packets = Array.from({ length: 180 }, (_, i) => ({ data: new Uint8Array(i % 7 ? 300 : 510).fill(i), samples: 960 })), file = oggOpus(packets, { channels: 2, preSkip: 312, total: 100000 }), v = new DataView(file.buffer), pages: { flags: number; granule: number; body: number }[] = [];
    const crc = (b: Uint8Array) => { let r = 0; for (const x of b) { r ^= x << 24; for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1; } return r >>> 0; };
    for (let at = 0; at < file.length;) {
      expect(String.fromCharCode(...file.subarray(at, at + 4))).toBe('OggS');
      const n = file[at + 26], body = file.subarray(at + 27, at + 27 + n).reduce((a, b) => a + b, 0), page = file.slice(at, at + 27 + n + body), sum = v.getUint32(at + 22, true);
      page.fill(0, 22, 26);
      expect([v.getUint32(at + 18, true), crc(page)]).toEqual([pages.length, sum]);
      pages.push({ flags: file[at + 5], granule: Number(v.getBigUint64(at + 6, true)), body });
      at += page.length;
    }
    expect([pages[0].flags, pages[0].body, pages.at(-1)!.flags, pages.at(-1)!.granule]).toEqual([2, 19, 4, 100312]);
    // Lo que pasa del final no se guarda: 105 paquetes de 960 muestras.
    expect(pages.slice(2).reduce((n, q) => n + q.body, 0)).toBe(packets.slice(0, 105).reduce((n, q) => n + q.data.length, 0));
  });
});

describe('ambiente', () => {
  it('una casilla hereda el de su tile y respeta lo pintado a mano', () => {
    const p = fresh(), m = p.maps[1], sets = p.data.tilesets, at = (x: number, y: number) => ambientCells(m.meta.ambient).get(y * m.meta.width + x) ?? '';
    paint(m, sets, 0, [{ x: 5, y: 5, gid: 1 + T.water }]);
    expect(at(5, 5)).toBe('water');
    expect(m.meta.ambient?.glints).toContain(5 * 24 + 5);
    setAmbient(m, [[5 * 24 + 5, 'deep']]);
    paint(m, sets, 0, [{ x: 5, y: 5, gid: 1 + T.grass }]);
    expect(at(5, 5)).toBe('deep');
    setAmbient(m, [[5 * 24 + 5, '']]);
    expect(at(5, 5)).toBe('');
  });
  it('cambiar el tile lo cambia en los mapas, y las medidas lo corren', () => {
    const p = fresh(), rock = 5 * 24 + 5;
    paint(p.maps[1], p.data.tilesets, 0, [{ x: 5, y: 5, gid: 1 + T.rock }]);
    const q = produce(p, d => { setTileProps(d, p, 'starter', [T.rock], { ambient: 'glint' }); });
    expect(ambientCells(q.maps[1].meta.ambient).get(rock)).toBe('glint');
    const r = produce(q, d => { resizeMap(d, 1, 30, 20, 2, 1); });
    expect(ambientCells(r.maps[1].meta.ambient).get(6 * 30 + 7)).toBe('glint');
    expect(ambientCells(r.maps[1].meta.ambient).size).toBe(ambientCells(q.maps[1].meta.ambient).size);
  });
  it('el clima y las nubes se quedan al pintar, y sin nada no deja rastro', () => {
    const p = fresh(), m = p.maps[1];
    delete m.meta.ambient;
    setWeather(m, { weather: 'snow', clouds: true });
    setAmbient(m, [[3, 'canopy']]);
    expect(m.meta.ambient).toEqual({ canopy: [3], weather: 'snow', clouds: true });
    setAmbient(m, [[3, '']]);
    setWeather(m, { weather: '', clouds: false });
    expect(m.meta.ambient).toBeUndefined();
  });
});

const event = (id: number, x: number, y: number, name: string, cmds: AnyCmd[], o: object = {}): GameEvent => ({ id, name, x, y, pages: [{ conds: [], graphic: { kind: 'none' }, trigger: 'action', priority: 'same', cmds, ...o }] }) as unknown as GameEvent;

describe('probar la historia', () => {
  it('juega la aldea de ejemplo hasta el jefe, y llega a los créditos si los hay', async () => {
    const p = village(), king = p.maps[1].events.find(e => e.name === 'Slime King')!, r = await walkStory(p);
    expect(r.steps.map(s => s.name)).toContain('Slime King');
    expect([r.ending, r.maps.missed, r.missed]).toEqual([null, [], []]);
    king.pages[0].cmds.push({ t: 'credits' });
    expect((await walkStory(p)).ending).toBe('credits');
    expect(r.steps.every(s => s.map > 0)).toBe(true);
  }, 30_000);
  it('avisa del mapa que nadie alcanza, del evento encerrado y del bucle sin fin', async () => {
    const p: Project = fresh();
    copyMap(p, structuredClone(p.maps[1]), 'Suelto');
    const m = p.maps[1], w = m.meta.width;
    for (const [x, y] of [[2, 2], [4, 2], [3, 1], [3, 3]]) m.meta.collision[y * w + x] = 15;
    m.events = [
      event(1, 3, 2, 'Encerrado', [{ t: 'flag', name: 'nunca', v: true }]),
      event(2, 8, 8, 'Cofre', [{ t: 'flag', name: 'cofre', v: true }, { t: 'say', text: 'Una llave.' } as AnyCmd]),
      event(3, 10, 8, 'Sin fin', [{ t: 'loop', cmds: [{ t: 'var', name: 'n', op: 'set', v: 1 } as AnyCmd] } as AnyCmd]),
      event(4, 14, 8, 'Mago', [{ t: 'magia:humo' }]),
    ];
    const r = await walkStory(p);
    expect(r.maps).toEqual({ reached: [1], missed: [2] });
    expect(r.missed.map(e => e.name)).toEqual(['Encerrado']);
    expect(r.steps.find(x => x.event === 2)).toMatchObject({ map: 1, name: 'Cofre', text: 'Una llave.' });
    expect(r.endless).toEqual([{ map: 1, event: 3 }]);
    expect(r.skipped).toEqual(['magia:humo']);
    expect(r.ending).toBeNull();
  }, 30_000);
});

describe('plugins', () => {
  it('un campo de texto puede ser de varias líneas', () => {
    expect(pluginField({ kind: 'text', label: 'x', multiline: true }, 'x')).toMatchObject({ kind: 'text', multiline: true });
    expect(pluginField({ kind: 'text', label: 'x' }, 'x')).not.toHaveProperty('multiline');
  });
  const plugin = (id: string): PluginManifest => JSON.parse(newPlugin(id, 'Saludos', 'es')['plugin.json']) as PluginManifest;
  it('avisa del que falta y de los comandos de uno apagado', () => {
    const p = fresh();
    p.plugins.saludos = plugin('saludos');
    p.maps[1].events = [event(1, 5, 5, 'Mago', [{ t: 'saludos:greet', who: 'Ana' }])];
    const codes = () => validate(p).map(q => q.code).filter(c => c.startsWith('plugin') || c === 'command');
    expect(codes()).toEqual(['plugin-off']);
    p.manifest.plugins = ['saludos', 'otro'];
    expect(codes()).toEqual(['plugin']);
    expect(activePlugins(p).map(m => m.id)).toEqual(['saludos']);
  });
  it('los ajustes parten de fábrica', () => {
    const p = fresh(), m = plugin('saludos');
    expect(settingValues(p, m)).toEqual({ shout: false });
    p.data.options.plugins = { saludos: { shout: true } };
    expect(settingValues(p, m)).toEqual({ shout: true });
    expect(['ab', 'a-b1', 'A', '../x', ''].map(s => PLUGIN_ID.test(s))).toEqual([true, true, false, false, false]);
  });
});
