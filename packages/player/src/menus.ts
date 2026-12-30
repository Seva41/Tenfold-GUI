// Los menús del juego: los del motor (`ui/menus`) con los datos del proyecto y la partida. El menú principal muestra las
// entradas que el proyecto eligió.
import { STAT_LABELS, type MenuEntryId, type OptionId, type PlayerCmd } from '@tenfold-studio/core';
import { rankNumber, STATS } from '@tenfold-studio/core/runtime';
import type { EnemyDef, Effect, StatKey } from 'tenfold-engine/battle/types';
import { arrivalOf } from 'tenfold-engine/dev/debug';
import { worldSpots } from 'tenfold-engine/events/worldmap';
import { fullscreen } from 'tenfold-engine/platform/fullscreen';
import { fpsShown, toggleFps } from 'tenfold-engine/render/fps';
import type { EquipSlot } from 'tenfold-engine/rpg/progress';
import { uiText } from 'tenfold-engine/text/locale';
import { bestiaryView } from 'tenfold-engine/ui/menus/bestiary';
import { debugMenu, flagsMenu, fpsEntry, pickFrom, toggleEntry } from 'tenfold-engine/ui/menus/debug';
import { equipMenu } from 'tenfold-engine/ui/menus/equip';
import { formationMenu } from 'tenfold-engine/ui/menus/formation';
import { inventoryMenu } from 'tenfold-engine/ui/menus/items';
import { memberSheet } from 'tenfold-engine/ui/menus/member';
import { actionRow, backRow, cycleRow, optionsMenu, rangeRow, resetRow, toggleRow, type OptionRow } from 'tenfold-engine/ui/menus/options';
import { loadMenu, saveMenu, type SlotMenuStore } from 'tenfold-engine/ui/menus/slots';
import { confirmLeave } from 'tenfold-engine/ui/menus/title';
import { nearestWalkable, revealed, travelMap } from 'tenfold-engine/ui/menus/travel';
import type Phaser from 'phaser';
import { idsOf } from '@tenfold-studio/core';
import { actorFace, animOf, drawIcon, frameOf } from './art';
import { cutaway, fight, map, toTitle, ui } from './flow';
import { pluginMenu } from './plugins';
import { AUTO_SLOT, session } from './session';
import { buildWorld } from './world';

const KIND_COLOR: Record<string, string> = { item: '#8fd8ff', key: '#ffe066' };
export const itemColor = (id: string): string => { const i = session().project.data.items[id]; return i?.color ?? KIND_COLOR[i?.kind ?? 'item'] ?? '#ffb070'; };
const itemName = (id: string) => session().project.data.items[id]?.name ?? id;
const icon = (id: string, x: number, y: number, scale: number, kit = ui().panels()) => drawIcon(kit.scene, session().project.data.items[id]?.icon, x, y, scale);
const statName = (k: StatKey) => { const { data, manifest } = session().project; return data.progression.statNames[k] || STAT_LABELS[k][manifest.language]; };
/** Desde este tamaño, los menús de equipo y de opciones del motor se acomodan solos: la cámara no se aleja. */
const FITS = [640, 480] as const;
const slotName = (id: string) => session().project.data.progression.slots.find(s => s.id === id)?.name;
const kindName = (kind: string) => slotName(kind) ?? (kind === 'key' ? uiText.items.key : uiText.items.item);
const face = (id: string, x: number, y: number, size: number, kit = ui().panels()) => actorFace(kit.scene, id, x, y, size);

// ---------- Objetos ----------

/** Aplica un efecto a un integrante fuera del combate. Devuelve si cambió algo. */
function applyEffect(e: Effect, id: string): boolean {
  const { save } = session(), st = save.actor(id), max = save.stats(id);
  switch (e.e) {
    case 'heal': {
      if (st.hp <= 0 || st.hp >= max.hp) return false;
      st.hp = Math.min(max.hp, Math.round(st.hp + (e.flat ?? 0) + max.hp * (e.pct ?? 0) + max.mag * (e.power ?? 0)));
      return true;
    }
    case 'mp': if (st.mp >= max.mp) return false; st.mp = Math.max(0, Math.min(max.mp, st.mp + e.flat)); return true;
    case 'revive': if (st.hp > 0) return false; st.hp = Math.max(1, Math.round(max.hp * e.pct)); return true;
    default: return false;
  }
}
const FIELD_EFFECTS = new Set<Effect['e']>(['heal', 'mp', 'revive']);
const usable = (id: string) => { const i = session().project.data.items[id]; return i?.kind === 'item' && !i.battleOnly && !!i.effects?.some(e => FIELD_EFFECTS.has(e.e)); };

async function useItem(id: string) {
  const s = session(), { save, text: t } = s, kit = ui().panels(), item = s.project.data.items[id];
  if (!usable(id)) { if (item.kind === 'item') { s.se('error'); await kit.toast(t.battleOnly); } return; }
  const everyone = item.target === 'allies';
  let who = save.party;
  if (!everyone) {
    const i = await kit.list(save.party.map(a => `${save.nameOf(a)}  ${save.actor(a).hp}/${save.stats(a).hp}`), { x: kit.width / 2 - 170, bottom: kit.height / 2 + save.party.length * kit.theme.lineH / 2 + 24, width: 340, allowCancel: true });
    if (i < 0) return;
    who = [save.party[i]];
    if (item.users && !item.users.includes(who[0])) { s.se('error'); await kit.toast(t.cannotUse(save.nameOf(who[0]))); return; }
  }
  const special = item.special?.who === 'target' && !everyone && item.special.ids.includes(who[0]) ? item.special.effects : item.effects!;
  const changed = who.filter(a => special.map(e => applyEffect(e, a)).some(Boolean));
  if (!changed.length) { s.se('error'); await kit.toast(t.noEffect); return; }
  save.addItem(id, -1);
  s.se('heal');
  await kit.toast(t.recovers(changed.map(a => save.nameOf(a)).join(', ')));
}

const items = () => {
  const s = session(), { save, project } = s;
  return inventoryMenu(ui().panels(), {
    tabs: project.data.interface.itemTabs.map(tab => ({
      name: tab.name, empty: tab.empty, ok: tab.kinds.includes('item') ? s.text.use : s.text.see,
      ids: () => Object.keys(project.data.items).filter(id => save.count(id) > 0 && tab.kinds.includes(project.data.items[id].kind)),
    })),
    count: id => save.count(id), name: itemName, color: itemColor, icon, dim: id => project.data.items[id].kind === 'item' && !usable(id),
    tag: id => (project.data.items[id].battleOnly ? uiText.items.combat : ''), showCount: id => project.data.items[id].kind !== 'key' || save.count(id) > 1,
    detail: id => ({ kind: kindName(project.data.items[id].kind), text: project.data.items[id].desc || itemName(id) }), use: useItem,
  });
};

// ---------- Integrantes ----------

const bonusText = (id: string) => STATS.flatMap(k => { const n = session().project.data.items[id]?.bonus?.[k]; return n ? [`${statName(k)} ${n > 0 ? '+' : ''}${n}`] : []; }).join('  ');
const equip = (want?: string) => {
  const s = session(), { save, project } = s, slot = (x: string) => x as EquipSlot, kit = ui().panels(...FITS);
  return equipMenu(kit, {
    members: save.everyone, slots: project.data.progression.slots, stats: STATS.map(k => ({ key: k, label: statName(k) })),
    options: (who, sl) => [null, ...save.equippable(who, slot(sl))], worn: (who, sl) => save.actor(who)[slot(sl)] ?? null,
    statsOf: (who, change) => { const st = { ...save.actor(who) } as Record<string, unknown>; if (change) st[change.slot] = change.item ?? undefined; return { ...save.progression.statsOf(save.actorDef(who)!, st as { level: number }) }; },
    gauge: (who, k) => (k === 'hp' ? save.actor(who).hp : k === 'mp' ? save.actor(who).mp : undefined),
    score: id => STATS.reduce((n, k) => n + ((id && project.data.items[id]?.bonus?.[k]) || 0) * (k === 'hp' ? 0.2 : 1), 0),
    name: itemName, count: id => save.count(id), icon: (id, x, y, k) => icon(id, x, y, k, kit), face: (id, x, y, size) => face(id, x, y, size, kit), memberName: id => save.nameOf(id), level: id => save.actor(id).level,
    subtitle: id => `${uiText.level(save.actor(id).level)}  ${save.actorDef(id)?.role ?? ''}`, inReserve: id => save.reserve.includes(id),
    describe: id => [project.data.items[id].desc, bonusText(id)].filter(Boolean).join('<br>'),
    idle: who => { const st = save.actor(who); return st.level >= save.progression.maxLevel ? s.text.maxLevel : s.text.expNext(save.progression.expToNext(st.level) - st.exp); },
    equip: (who, sl, item) => { save.equip(who, slot(sl), item); s.se('ok'); },
  }, want);
};

const life = (id: string): [number, number] => { const { save } = session(); return [save.actor(id).hp, save.stats(id).hp]; };
const magic = (id: string): [number, number] => { const { save } = session(); return [save.actor(id).mp, save.stats(id).mp]; };
function sheet(at?: string) {
  const { save, project } = session(), slots = project.data.progression.slots;
  return memberSheet(ui().panels(), {
    members: save.everyone, name: id => save.nameOf(id), level: id => save.actor(id).level, subtitle: id => save.actorDef(id)?.role ?? '', inReserve: id => save.reserve.includes(id), life, magic,
    exp: id => { const st = save.actor(id); return st.level >= save.progression.maxLevel ? null : [st.exp, save.progression.expToNext(st.level)]; },
    stats: id => {
      const all = save.stats(id), bare = save.progression.statsOf(save.actorDef(id)!, { level: save.actor(id).level });
      return STATS.filter(k => k !== 'hp' && k !== 'mp').map(k => ({ label: statName(k), value: all[k], bonus: all[k] - bare[k] }));
    },
    worn: id => slots.map(s => ({ slot: s.name, item: save.actor(id)[s.id as EquipSlot] ?? null })), itemName, icon, face,
    skills: id => save.progression.knownSkills(save.actorDef(id)!, save.actor(id).level).filter(k => k !== 'attack' && project.data.skills[k])
      .map(k => { const d = project.data.skills[k]; return { name: d.name, desc: d.desc, ...(d.mp ? { cost: `${d.mp} ${statName('mp')}` } : {}), fresh: save.isFresh(id, k) }; }),
    seen: id => { save.seeSkills(id); },
  }, at);
}

const formation = () => {
  const { save, project } = session(), fixed = new Set(project.data.interface.fixed);
  return formationMenu(ui().panels(), {
    party: save.party, reserve: save.reserve, maxActive: save.maxActive, fixed: id => fixed.has(id), sheet, fresh: id => !!save.actor(id).fresh?.length, name: id => save.nameOf(id), level: id => save.actor(id).level,
    role: id => save.actorDef(id)?.role ?? '', life, magic, worn: id => save.progression.slots.map(s => save.actor(id)[s]), face, icon,
  });
};

// ---------- Bestiario y viaje ----------

const RANK = [null, 'mini', 'boss', 'final'] as const;
const bestiary = () => {
  const { save, book, project, text: t } = session(), list = book.entries(), element = (id: string): [string, string] => [project.data.elements[id]?.name ?? id, project.data.elements[id]?.color ?? '#ffffff'];
  const rank = (d: EnemyDef) => RANK[rankNumber(d)];
  return bestiaryView(ui().panels(), {
    count: list.length, progress: () => book.completion(save),
    entry: i => { const k = book.knowledge(save, list[i]); return { name: k ? list[i].name : '???', color: rank(list[i]) ? '#ff9a8a' : '#ffffff', known: !!k, done: k?.done ?? 0 }; },
    detail: i => {
      const d = list[i], k = book.knowledge(save, d), r = rank(d);
      if (!k) return null;
      const rows = [{ title: t.weak, parts: k.weak.map(element) }, { title: t.resist, parts: k.resist.map(element) }, ...(k.missing ? [{ title: t.missing, parts: [[String(k.missing), '#9fb0d0']] as [string, string][] }] : []),
        ...(d.drop && k.done >= 1 ? [{ title: t.drops, parts: [[itemName(d.drop.item), itemColor(d.drop.item)]] as [string, string][] }] : [])];
      return { name: d.name, title: d.title, ...(r ? { rank: [t.ranks[r], '#ff9a8a'] as [string, string] } : {}), done: k.done, facts: [[t.seen(k.log.seen, k.log.won), '#c8d0e0', 18], [t.levelLife(k.log.lv, k.log.hp), '#c8d0e0', 18]], rows: rows.filter(q => q.parts.length) };
    },
    portrait: (i, x, y, size) => {
      const art = project.data.enemies[list[i].id]?.art, f = frameOf(ui().panels().scene, art);
      if (!f) return null;
      const fit = Math.min(size / f.w, size / f.h), sprite = ui().panels().scene.add.sprite(x + size / 2, y + size / 2, f.key, f.frame).setScale(fit >= 1 ? Math.floor(fit) : fit), anim = animOf(ui().panels().scene, `foe_${list[i].id}`, art);
      if (anim) sprite.play(anim);
      return sprite;
    },
  });
};

const travel = async () => {
  const { save, project, game } = session(), id = project.data.world.map, m = project.maps[id];
  if (!m) return;
  const scene = map() ?? ui(), key = `travel:${id}`, { width: mw, height: mh } = m.meta, tile = project.data.graphics.tile;
  if (!game.textures.exists(key)) {
    const tm = buildWorld(scene, id), dt = game.textures.addDynamicTexture(key, mw * tile, mh * tile)!, made = tm.layers.map(l => l.tilemapLayer).filter(l => !!l);
    for (const l of made) dt.draw(l);
    dt.render();
    tm.destroy();
  }
  const { spots } = worldSpots(new Map(Object.entries(project.maps).map(([k, d]) => [Number(k), d.events])), id), blocked = (k: number) => m.meta.collision[k] === 15;
  const places = save.visited.filter(v => v !== id && spots.has(v) && project.maps[v]);
  const here: [number, number] | null = save.map === id ? [save.x, save.y] : spots.get(save.map) ?? null;
  await travelMap(ui().panels(), {
    base: { key, mw, mh }, tile, seen: revealed(save.walked, nearestWalkable(mw, mh, blocked)), pins: places.map(v => [project.maps[v].meta.name, spots.get(v)!]), here,
    place: project.maps[save.map]?.meta.name ?? '', places: places.map(v => project.maps[v].meta.name),
  });
};

// ---------- Opciones y partidas ----------

export async function options() {
  const s = session(), { settings, project, game } = s, kit = ui().panels(...FITS), d = settings.data, t = s.text.options, B = ['auto', 'keys', 'xbox', 'ps', 'nintendo'] as const;
  const range = (k: 'master' | 'music' | 'sfx') => rangeRow(kit, t[k][0], t[k][1], () => d[k], v => { settings.set(k, v); });
  const toggle = (k: 'mute' | 'run' | 'shake' | 'ambient') => toggleRow(kit, t[k][0], t[k][1], () => d[k], v => { settings.set(k, v); });
  const ROWS: Record<OptionId, () => OptionRow> = {
    master: () => range('master'), music: () => range('music'), sfx: () => range('sfx'), mute: () => toggle('mute'), run: () => toggle('run'), shake: () => toggle('shake'), ambient: () => toggle('ambient'),
    fps: () => cycleRow(kit, t.fps[0], t.fps[1], project.data.options.fpsChoices, () => d.fps, v => { settings.set('fps', v); }, v => (v ? `${v} fps` : s.text.free)),
    fpsCounter: () => toggleRow(kit, t.fpsCounter[0], t.fpsCounter[1], () => d.fpsCounter, v => { settings.set('fpsCounter', v); if (v !== fpsShown()) toggleFps(game); }),
    buttons: () => cycleRow(kit, t.buttons[0], t.buttons[1], B, () => d.buttons, v => { settings.set('buttons', v); }, v => s.text.buttons[v] ?? { xbox: 'Xbox', ps: 'PlayStation', nintendo: 'Nintendo' }[v as 'xbox']),
    fullscreen: () => actionRow(t.fullscreen[0], t.fullscreen[1], async () => { await fullscreen.toggle(); }, () => (fullscreen.on ? uiText.yes : uiText.no)),
  };
  await optionsMenu(kit, [...project.data.interface.options.flatMap(id => (ROWS[id] ? [ROWS[id]()] : [])), resetRow(kit, () => { settings.reset(); }), backRow()], { title: t.title });
}

const clock = (s: number) => `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}`;
export function slotStore(): SlotMenuStore {
  const s = session(), { project } = s, auto = project.manifest.save.autosave;
  return {
    manual: s.slots.slots.filter(n => n !== AUTO_SLOT), ...(auto ? { autosave: AUTO_SLOT } : {}), latest: () => s.slots.latest(), save: n => s.write(n), remove: n => s.slots.remove(n),
    info: n => {
      const g = s.slots.read(n);
      if (!g) return null;
      const d = g.data, lead = Array.isArray(d.party) ? d.party[0] : '', level = d.actors?.[lead]?.level ?? 1;
      return { label: `${d.names?.[lead] ?? project.data.actors[lead]?.name ?? '?'} ${uiText.level(level)} · ${project.maps[d.map]?.meta.name ?? '?'} · ${clock(Number(d.time) || 0)}` };
    },
  };
}
const slotsKit = () => ui().panels(840, 648);
export const pickSlot = () => loadMenu(slotsKit(), slotStore());
export const saveSlot = () => saveMenu(slotsKit(), slotStore());

/** Carga otra partida desde el menú: el mapa vuelve a empezar donde se guardó. */
async function load(): Promise<void> {
  const slot = await pickSlot();
  if (slot < 0 || !session().load(slot)) return;
  const { save } = session();
  session().sound.stop();
  map()?.scene.start('map', { map: save.map, x: save.x, y: save.y, dir: save.dir });
  await new Promise<never>(() => undefined);
}

// ---------- Menú principal y depuración ----------

const RUN: Record<Exclude<MenuEntryId, 'close'>, () => Promise<unknown>> = {
  items, equip: () => equip(), formation, status: () => sheet(), bestiary, travel, options, load, save: () => saveSlot(),
  title: async () => { const s = session(); if (await confirmLeave(ui().kit, { saved: () => s.dirty.clean(), save: async () => { await saveSlot(); } })) await toTitle(); },
};

const SYSTEM = new Set<MenuEntryId>(['options', 'save', 'load', 'title', 'close']);

export async function openMenu(id: Extract<PlayerCmd, { t: 'menu' }>['id'] | 'status' = 'main'): Promise<void> {
  if (id !== 'main') { await RUN[id](); return; }
  const { project, save } = session(), own = pluginMenu(), kit = ui().panels(360, (project.data.interface.menu.length + own.length) * ui().kit.theme.lineH + 90);
  let sel = 0;
  for (;;) {
    const shown = project.data.interface.menu.filter(e => (e.id !== 'travel' || project.maps[project.data.world.map]) && (!e.cond || save.check(e.cond, save.map, 0)));
    const entries: { label: string; id?: MenuEntryId; run: () => Promise<unknown> }[] = shown.map(e => ({ ...e, run: e.id === 'close' ? () => Promise.resolve() : RUN[e.id] }));
    // Las de los plugins van antes de las del sistema (opciones, guardar…).
    const system = shown.findIndex(e => SYSTEM.has(e.id));
    entries.splice(system < 0 ? entries.length : system, 0, ...own.map(e => ({ label: e.label(), run: e.run })));
    if (!entries.length) return;
    const close = entries.findIndex(e => e.id === 'close');
    const i = await kit.list(entries.map(e => e.label), { x: 40, bottom: 40 + entries.length * kit.theme.lineH + 32, width: 280, initial: Math.min(sel, entries.length - 1), ...(close < 0 ? { allowCancel: true } : { cancel: close }) });
    if (i < 0 || entries[i].id === 'close') return;
    sel = i;
    await entries[i].run();
  }
}

export async function debug() {
  const s = session(), { save, project, cheats, text } = s, t = text.debug, kit = ui().panels(), { data, maps } = project;
  const pick = async (ids: string[], label: (id: string) => string) => { const i = await pickFrom(kit, ids.map(label)); return i < 0 ? null : ids[i]; };
  await debugMenu(kit, [
    { name: t.travel, run: async () => {
      const id = Number(await pick(Object.keys(maps), k => `${k}  ${maps[Number(k)].meta.name}`));
      if (!id) return;
      const [x, y] = arrivalOf(id, maps[id].meta, Object.values(maps).map(m => m.events), project.manifest.start);
      await map()?.transferTo(id, x, y);
      return 'close';
    } },
    toggleEntry(t.noEncounters, () => cheats.noEncounters, v => { cheats.noEncounters = v; }), toggleEntry(t.noclip, () => cheats.noclip, v => { cheats.noclip = v; }),
    { name: t.flags, run: () => flagsMenu(kit, idsOf(project, 'flag'), n => !!save.flags[n], (n, v) => { save.flags[n] = v; }, () => map()?.refreshEvents()) },
    { name: t.heal, run: async () => { save.healAll(); await kit.toast(t.healed); } }, { name: t.gold, run: () => { save.addGold(500); } },
    { name: t.level, run: () => { for (const id of save.everyone) { const st = save.actor(id); save.progression.gainExp(save.actorDef(id)!, st, Math.max(0, save.progression.expToNext(st.level) - st.exp)); } } },
    { name: t.join, run: async () => { const id = await pick(Object.keys(data.actors).filter(a => !save.hasActor(a)), a => data.actors[a].name); if (id) save.join(id); } },
    { name: t.item, run: async () => { const id = await pick(Object.keys(data.items), itemName); if (id) save.addItem(id, 1); } },
    { name: t.battle, run: async () => { const id = await pick(Object.keys(data.troops), k => data.troops[k].name || k); if (id) { await fight(id, true, true); return 'close'; } } },
    { name: t.cutaway, run: async () => { const id = await pick(Object.keys(data.cutaways), k => data.cutaways[k].name); if (id) { await cutaway(id); return 'close'; } } },
    fpsEntry(s.game as Phaser.Game),
  ], { info: () => [`${t.map} ${save.map}  (${save.x}, ${save.y})`, `${t.money} ${save.gold}`], width: 420 });
}
