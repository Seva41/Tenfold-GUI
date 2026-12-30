// Lo que pasa entre los eventos y las escenas: el puente del motor (`createHost`), los combates, guardar, los comandos que
// suma el reproductor y volver al título.
import { foeLabel, setTrial, zoneLevel, type AnyCmd, type PlayerCmd, type Trial } from '@tenfold-studio/core';
import { Battle, makeEnemy, rankOf, seeded } from 'tenfold-engine/battle/battle';
import { runGauntlet } from 'tenfold-engine/battle/gauntlet';
import type { Cmd, CustomCmd } from 'tenfold-engine/events/dsl';
import { run, tutorialFlag, type BattleResult, type Ctx } from 'tenfold-engine/events/interp';
import type { BattleSceneData } from 'tenfold-engine/scenes/battle';
import { playCutaway } from 'tenfold-engine/scenes/cutaway';
import { createHost } from 'tenfold-engine/scenes/host';
import { infoCard } from 'tenfold-engine/ui/card';
import { rollCredits } from 'tenfold-engine/ui/menus/credits';
import { nameInput } from 'tenfold-engine/ui/menus/name';
import { shopMenu } from 'tenfold-engine/ui/menus/shop';
import { drawFace, imageKey } from './art';
import { openMenu, saveSlot } from './menus';
import { pluginCommand } from './plugins';
import type { MapView } from './scenes/map';
import type { Ui } from './scenes/ui';
import { Save } from '@tenfold-studio/core/save';
import { session } from './session';

export const ui = () => session().game.scene.getScene('ui') as Ui;
export const map = () => { const m = session().game.scene.getScene('map') as MapView | null; return m && (m.sys.isActive() || m.sys.isPaused()) ? m : null; };
/** Una promesa que nunca termina: lo que venía después se abandona (la partida ya no sigue). */
const never = () => new Promise<never>(() => undefined);

/** Deja la partida y va al título. */
export function toTitle(): Promise<never> {
  const { game, sound } = session();
  ui().zone.hide();
  sound.stop();
  for (const key of ['battle', 'cutaway', 'map']) game.scene.stop(key);
  game.scene.start('title');
  game.scene.bringToTop('ui');
  return never();
}

/** Muestra un tutorial una sola vez por partida. */
export async function tutorial(id: string, scene = ui() as import('phaser').Scene) {
  const s = session(), t = s.project.data.tutorials[id], flag = tutorialFlag(id);
  if (!t || s.save.flags[flag]) return;
  s.save.flags[flag] = true;
  await infoCard(scene, () => ui().kit.input.next(), { title: t.title, lines: t.lines, hero: s.save.heroName, onOpen: () => { s.se('ok'); } });
}

export async function credits() {
  const s = session(), c = s.project.data.credits, had = s.cue('credits', 'push');
  await rollCredits(ui().kit, c.lines, {
    style: k => { const st = c.styles[k] ?? { size: 22, color: '#ffffff' }; return { ...st, ...(st.image ? { image: imageKey(st.image) } : {}) }; }, speed: c.speed,
  });
  if (had) s.sound.pop();
}

// ---------- Combates ----------

/** Lo que una escena de combate necesita saber del grupo contra el que se pelea. */
export interface FightInfo { troop: string; background?: string }
let fighting: FightInfo = { troop: '' };
export const currentFight = () => fighting;

function build(troop: string, canEscape: boolean, ids?: string[], bench?: string[]): Battle {
  const { project, save, rng } = session(), level = zoneLevel(project, save.map, save.partyLevel), members = project.data.troops[troop].members.map(m => m.enemy);
  return new Battle({
    party: save.combatants(id => save.nameOf(id), ids), enemies: members.map((id, i) => makeEnemy(id, level, i, foeLabel(members, i))), zoneLevel: level,
    rng: seeded(Math.floor(rng() * 1e9)), items: save.items, canEscape, known: save.bestiary, ...(bench ? { bench: save.combatants(id => save.nameOf(id), bench) } : {}),
  });
}

/** Muestra un combate ya armado y espera su resultado. La música vuelve sola a la del mapa. */
async function show(troop: string, battle: Battle, rewards: boolean): Promise<BattleResult> {
  const s = session(), { game, project, save } = s, t = project.data.troops[troop], meta = project.maps[save.map]?.meta;
  fighting = { troop, background: t.background ?? meta?.battleback ?? project.data.battle.background };
  ui().zone.hide();
  const track = t.music || (battle.enemies.some(e => rankOf(e.enemy)) ? project.data.audio.cues.boss : '') || project.data.audio.cues.battle;
  if (track) s.sound.push(track);
  // El mapa se dibuja debajo: en pausa, para que nada se mueva ni gaste mientras se pelea.
  const m = map(), pause = !!m && !m.sys.isPaused();
  if (pause) m.scene.pause();
  try {
    return await new Promise<BattleResult>((done, fail) => {
      game.scene.run('battle', { battle, done, fail, ...(rewards ? { rewards: () => save.applyVictory(battle) } : {}) } satisfies BattleSceneData);
      game.scene.bringToTop('ui');
    });
  } finally {
    game.scene.stop('battle');
    if (pause) m.scene.resume();
    if (track) s.sound.pop();
  }
}

const tidy = () => { const { items } = session().save; for (const [id, n] of Object.entries(items)) if (n <= 0) delete items[id]; };

export async function fight(troop: string, canEscape: boolean, canLose = false): Promise<BattleResult> {
  const s = session(), { project, save, book } = s;
  if (!project.data.troops[troop]?.members.length) { console.error(`El grupo «${troop}» no existe o está vacío`); return 'win'; }
  const battle = build(troop, canEscape), r = await show(troop, battle, true);
  book.record(save, battle, save.map, r === 'win');
  tidy();
  if (r !== 'lose') { save.syncFrom(battle); return r; }
  const { mode, text } = project.data.battle.onDefeat;
  save.healAll();
  if (mode === 'heal' || !canLose) await ui().say({ text: text || s.text.defeat, pos: 'middle', dim: true });
  if (mode === 'title' && !canLose) return toTitle();
  return r;
}

async function gauntlet(c: { troops: string[]; noRest?: string[] }): Promise<boolean> {
  const { project, save, book } = session(), { troops, enemies } = project.data;
  const fights = c.troops.filter(id => troops[id]?.members.length).map(troop => ({ troop, boss: troops[troop].members.some(m => enemies[m.enemy]?.boss) }));
  let last = '';
  const r = await runGauntlet(fights, [...save.everyone], {
    build: (f, party, bench) => { last = f.troop; return build(f.troop, false, party, bench); },
    fight: async b => { const res = await show(last, b, false); book.record(save, b, save.map, res === 'win'); return res; },
    sync: b => { save.syncFrom(b); tidy(); }, heal: () => { save.healAll(); },
  }, { active: save.maxActive, noRest: c.noRest });
  return r.won;
}

/** Un combate suelto, las veces que se quiera: para probarlo desde el editor sin llegar a él jugando. */
export async function tryBattle(t: Trial) {
  const s = session(), { project, text } = s;
  for (;;) {
    s.save = Save.fresh(project);
    s.save.map = project.maps[t.map] ? t.map : s.save.map;
    setTrial(s.save, project, t);
    if (s.bundle.setup) s.save.setUp(s.bundle.setup);
    const troops = t.troops.filter(id => project.data.troops[id]?.members.length);
    if (!troops.length || !s.save.party.length) { console.error('La prueba necesita un grupo con enemigos y alguien en el equipo'); return; }
    const r = troops.length > 1 ? (await gauntlet({ troops }) ? 'win' : 'lose') : await show(troops[0], build(troops[0], true), true);
    await ui().say({ text: text.trial[r], hold: true });
    if (await ui().choice([text.trial.again, text.trial.close], 1) !== 0) { window.close(); return; }
  }
}

// ---------- Eventos ----------

/** Una cara centrada en (x, y), del tamaño que deja el cuadro de diálogo. */
export const faceAt = (key: string, scene: import('phaser').Scene, x: number, y: number) => { const size = ui().kit.theme.dialog.faceWidth - 30; return drawFace(scene, key, key, x - size / 2, y - size / 2, size); };

export const host = createHost({
  map: () => map() as never,
  ui,
  face: faceAt,
  battle: fight,
  save: async () => { await saveSlot(); },
  healAll: () => { session().save.healAll(); },
  tutorial, credits,
  shop: async goods => {
    const { save, project, se } = { save: session().save, project: session().project, se: (id: string) => { session().se(id); } }, items = project.data.items;
    await shopMenu(ui().panels(), goods.filter(g => items[g.id]).map(g => ({ id: g.id, price: g.price ?? items[g.id].price })), {
      gold: () => save.gold, name: id => items[id].name, owned: id => save.count(id), detail: id => items[id].desc,
      buy: (id, price) => { save.addGold(-price); save.addItem(id, 1); se('done'); },
    });
  },
  nameInput: async (actor, max) => {
    const { save } = session(), name = await nameInput(ui().panels(), { initial: save.nameOf(actor), max });
    if (name.trim()) save.names[actor] = name.trim();
  },
  hp: (n, allowDeath) => {
    const { save } = session();
    for (const id of save.party) { const st = save.actor(id); st.hp = Math.max(allowDeath ? 0 : 1, Math.min(save.stats(id).hp, st.hp + n)); }
  },
});

/** Un evento común que se llama a sí mismo se corta aquí. */
const MAX_DEPTH = 50;
type EventCtx = Ctx<CustomCmd>;

async function custom(raw: CustomCmd, ctx: EventCtx, depth: number): Promise<boolean | void> {
  const c = raw as PlayerCmd, s = session(), { project } = s;
  switch (c.t) {
    case 'common': {
      const common = project.data.common[c.id];
      if (!common) { console.error(`No existe el evento común «${c.id}»`); return; }
      if (depth >= MAX_DEPTH) { console.error(`El evento común «${c.id}» se llama a sí mismo sin fin`); return; }
      // «Terminar el evento» dentro de un evento común solo termina ese evento común.
      await runCommands(common.cmds, ctx.map, ctx.event, depth + 1);
      return;
    }
    case 'cutaway': await cutaway(c.id); return;
    case 'gauntlet': { const won = await gauntlet(c), next = won ? c.win : c.lose; return next ? runCommands(next, ctx.map, ctx.event, depth) : undefined; }
    case 'toast': void ui().toast(c.text); return;
    case 'zone': ui().zone.show(c.text); return;
    case 'menu': await openMenu(c.id); ctx.host.refresh(); return;
    case 'title': return toTitle();
    case 'note': return;
    default: { const run = pluginCommand(raw, ctx); if (run) return run; console.warn(`Comando sin plugin que lo atienda: ${raw.t}`); }
  }
}

export function runCommands(cmds: readonly AnyCmd[], mapId: number, event: number, depth = 0): Promise<boolean> {
  const s = session(), ctx: EventCtx = { state: s.save, host, map: mapId, event, rng: s.rng };
  ctx.custom = c => custom(c, ctx, depth);
  return run(cmds as unknown as Cmd<CustomCmd>[], ctx);
}

export async function cutaway(id: string) {
  const m = map();
  if (!m || !session().project.data.cutaways[id]) { console.error(`No existe la cinemática «${id}»`); return; }
  ui().zone.hide();
  await playCutaway(m, 'cutaway', id, { top: 'ui' });
}

