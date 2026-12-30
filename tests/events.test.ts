// Plantillas de eventos, copiar y pegar, y las frases con que el editor cuenta lo que hace cada comando.
import { describe, expect, it } from 'vitest';
import { COMMANDS, commandsOf, CONDITIONS, copyEvent, Describe, describeCommand, EVENT_TEMPLATES, eachRef, freeCell, newCommand, pasteEvent, placeTemplate, readClip, starterProject, usesOf, validate, type TemplateId } from '@tenfold-studio/core';
import { village } from './util';

const ids = Object.keys(EVENT_TEMPLATES) as TemplateId[];
describe('plantillas', () => {
  it.each(ids)('«%s» crea un evento sin errores', id => {
    for (const p of [starterProject('es', 'x'), village()]) {
      const before = validate(p).filter(x => x.level === 'error').length, { index, focus } = placeTemplate(p, 1, 9, 9, id, 'es'), e = p.maps[1].events[index];
      expect(validate(p).filter(x => x.level === 'error').length).toBe(before);
      if (focus) expect((focus.reduce<any>((o, k) => o[k], e)).t).toBeTypeOf('string');
    }
  });
  it('la aldea da sus propios dibujos', () => {
    const p = village(), key = (id: TemplateId, page = 0) => { const g = p.maps[1].events[placeTemplate(p, 1, 1, 1, id, 'en').index].pages[page].graphic; return g.kind === 'char' ? g.key : g.kind; };
    expect([key('chest'), key('chest', 1), key('sign'), key('block'), key('recruit'), key('person'), key('plate')]).toEqual(['chest', 'chestOpen', 'sign', 'block', 'leo', 'elder', 'tile']);
  });
  it('un proyecto sin dibujos ni datos también puede usarlas', () => {
    const p = starterProject('es', 'x');
    p.data.graphics.characters = {}; p.data.items = {}; p.data.troops = {}; p.data.actors = {};
    for (const id of ids) expect(() => placeTemplate(p, 1, 2, 2, id, 'es')).not.toThrow();
  });
});

describe('portapapeles', () => {
  it('un evento va a otro proyecto con número propio y su tile', () => {
    const from = village(), to = starterProject('es', 'x'), { index } = placeTemplate(from, 1, 3, 3, 'plate', 'es'), e = from.maps[1].events[index];
    e.pages[0].cmds = [{ t: 'balloon', target: e.id, id: 1 }, { t: 'route', target: 2, steps: [], wait: true }];
    placeTemplate(to, 1, 1, 1, 'blank', 'es');
    const clip = readClip(copyEvent(from, from.maps[1], e));
    if (clip?.tenfold !== 'event') throw new Error('no es un evento');
    const got = to.maps[1].events[pasteEvent(to, 1, 7, 8, clip)];
    expect([got.id, got.x, got.y, (got.pages[0].cmds[0] as any).target, (got.pages[0].cmds[1] as any).target]).toEqual([2, 7, 8, 2, 2]);
    expect(got.pages[0].graphic.kind).toBe('tile');
  });
  it('un texto cualquiera no es un evento', () => {
    for (const s of ['', 'hola', '{}', '[]', 'null', '{"tenfold":"event"}', '{"tenfold":"event","event":{"pages":[]}}', '{"tenfold":"event","event":{"pages":[{"cmds":[3]}]}}', '{"tenfold":"commands","cmds":[{}]}']) expect(readClip(s), s).toBeNull();
    expect(freeCell({ ...village().maps[1], events: [{ id: 1, name: '', x: 0, y: 0, pages: [] }] }, 0, 0)).not.toEqual([0, 0]);
  });
});

describe('frases', () => {
  const p = village(), say = (c: any, lang: 'es' | 'en' = 'es') => describeCommand(p, c, lang, 1);
  it('cuentan el comando con nombres y no con ids', () => {
    expect(say({ t: 'say', text: '\\C[2]Fuego\\C[0], \\N[1]<br>ya' })).toBe('Fuego, Ana ya');
    expect(say({ t: 'say', who: 'Elder', text: 'Hi' })).toBe('Elder: Hi');
    expect(say({ t: 'party', actor: 'leo', add: true })).toMatch(/^Leo: sí$/);
    expect(say({ t: 'flag', name: 'Puerta', v: false })).toBe('Puerta = apagado');
    expect(say({ t: 'wait', frames: 90 })).toBe('Esperar 1.5 s');
    expect(say({ t: 'route', target: 2, wait: true, steps: [{ m: 'move', dir: 'up' }] })).toBe('Mover: Leo');
    expect(say({ t: 'if', cond: { k: 'any', of: [{ k: 'flag', name: 'A', v: true }, { k: 'gold', op: '>=', v: 5 }] }, then: [] }, 'en')).toBe('If any: A is on or money is at least 5');
    expect(new Describe(p, 'es').steps([{ m: 'move', dir: 'up' }, { m: 'move', dir: 'left' }, { m: 'wait', frames: 60 }, { m: 'move', dir: 'down' }])).toBe('↑← esperar 1 s ↓');
    expect(new Describe(p, 'es').place(['maps', 1, 'events', 0, 'pages', 1, 'cmds', 0])).toBe(`${p.maps[1].meta.name} › Elder › página 2`);
  });
  it('todo comando y condición tiene la suya, recién puesto', () => {
    for (const [t, v] of Object.entries(commandsOf(p))) for (const lang of ['es', 'en'] as const) { const s = describeCommand(p, newCommand(t, v), lang); expect(s, t).toBeTruthy(); expect(s, t).not.toMatch(/[{}]|undefined|\[object/); }
    expect(Object.keys(COMMANDS).length).toBeGreaterThan(35);
    expect(Object.keys(CONDITIONS)).toHaveLength(10);
  });
  it('un comando recién puesto no apunta a nada que no exista', () => {
    const q = village();
    q.data.common.test = { name: 'x', cmds: Object.entries(commandsOf(q)).map(([t, v]) => newCommand(t, v)) };
    const bad: string[] = [];
    eachRef(q, u => { if (u.path[1] === 'common' && !['self', 'flag'].includes(u.kind)) bad.push(`${u.kind}:${u.id}`); });
    expect(bad).toEqual([]);
    expect(usesOf(q, 'self', 'A').length).toBeGreaterThan(0);
  });
});
