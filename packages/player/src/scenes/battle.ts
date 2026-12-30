// El combate: la escena del motor con el arte, los colores y las posiciones del proyecto.
import type { Patch } from '@tenfold-studio/core';
import Phaser from 'phaser';
import type { Combatant } from 'tenfold-engine/battle/battle';
import { DEFAULT_BATTLE_CONFIG, scaleConfig, TurnBattleScene, type BattleLesson, type BattleSceneConfig, type BattleSound } from 'tenfold-engine/scenes/battle';
import { actorFace, animOf, charFrame, CHARS, charRow, frameOf, imageKey, loadImage } from '../art';
import { currentFight, tutorial } from '../flow';
import { session } from '../session';

/** Junta los cambios del proyecto con la configuración: los grupos se mezclan y las listas se reemplazan. */
function merge<T extends object>(base: T, patch: Patch<T>): T {
  const out = { ...base } as Record<string, unknown>;
  for (const [k, v] of Object.entries(patch)) if (v !== undefined) out[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...(out[k] as object), ...v } : v;
  return out as T;
}
const color = (css: string) => Phaser.Display.Color.HexStringToColor(css).color;
type Who = Pick<Combatant, 'id' | 'side'>;

export class Fight extends TurnBattleScene {
  private config: BattleSceneConfig | null = null;
  /** Espera una orden del jugador. */
  waiting = false;
  constructor() { super('battle'); }
  private get data1() { return session().project.data; }

  // Se consulta en cada cuadro: se arma una vez por combate.
  protected override get battleConfig() {
    if (this.config) return this.config;
    const d = this.data1, colors = (r: Record<string, { color?: string }>) => Object.fromEntries(Object.entries(r).flatMap(([k, v]) => (v.color ? [[k, color(v.color)]] : [])));
    const base = merge<BattleSceneConfig>(DEFAULT_BATTLE_CONFIG, { cardSlots: Math.max(2, Math.min(4, session().save.maxActive, Object.keys(d.actors).length)), ...d.battle.config } as Patch<BattleSceneConfig>);
    return (this.config = scaleConfig({ ...base, elementColor: { ...base.elementColor, ...colors(d.elements) }, statusColor: { ...base.statusColor, ...colors(d.statuses) } }, this.layout.width, this.layout.height));
  }
  override init(data: Parameters<TurnBattleScene['init']>[0]) { super.init(data); this.config = null; }

  protected override preloadArt() {
    const d = this.data1, foes = new Set<string>(), add = (id: string) => {
      const e = d.enemies[id];
      if (!e || foes.has(id)) return;
      foes.add(id);
      // También los que pueda llamar.
      for (const p of e.phases ?? []) p.summon?.forEach(add);
      for (const a of [...e.actions, ...(e.phases ?? []).flatMap(p => p.actions ?? [])]) for (const fx of d.skills[a.skill]?.effects ?? []) if (fx.e === 'summon') fx.ids.forEach(add);
    };
    this.battle.enemies.forEach(e => { add(e.id); });
    for (const id of foes) loadImage(this, d.enemies[id].art?.image);
    for (const a of Object.values(d.battle.fx)) loadImage(this, a.image);
    loadImage(this, currentFight().background);
  }
  protected override prepareArt() {
    for (const [name, art] of Object.entries(this.data1.battle.fx)) {
      const key = `fx_${name}`;
      // La escena busca la textura y la animación con el mismo nombre.
      if (!this.textures.exists(key) && this.textures.exists(imageKey(art.image))) this.textures.addImage(key, this.textures.get(imageKey(art.image)).getSourceImage() as HTMLImageElement);
      animOf(this, key, { ...art, frames: Math.max(2, art.frames ?? 1), fps: art.fps ?? 20 }, 0);
    }
  }
  protected override drawBackground() {
    const { background } = currentFight(), key = background && imageKey(background);
    if (!key || !this.textures.exists(key)) { super.drawBackground(); return; }
    const pic = this.add.image(this.W / 2, this.H / 2, key);
    pic.setScale(Math.max(this.W / pic.width, this.H / pic.height));
  }
  protected override foeSlots(n: number, boss: boolean): [number, number][] {
    const base = super.foeSlots(n, boss), { battle, troops } = this.data1, at = ([x, y]: readonly [number, number]): [number, number] => [Math.round(x * this.W / 1152), Math.round(y * this.H / 648)];
    const own = boss ? battle.slots?.boss : battle.slots?.common?.[n];
    const members = troops[currentFight().troop]?.members ?? [];
    return base.map((slot, i) => { const m = members[i]; return m?.x !== undefined && m.y !== undefined ? at([m.x, m.y]) : own?.[i] ? at(own[i]) : slot; });
  }

  protected override foeArt(c: Combatant) {
    const art = this.data1.enemies[c.id]?.art, f = frameOf(this, art);
    return f && { ...f, anim: animOf(this, `foe_${c.id}`, art), frames: art?.frames, ...(art?.scale ? { scale: art.scale } : {}) };
  }
  private character(c: Who) { const key = this.data1.actors[c.id]?.character ?? ''; return charRow(key) < 0 ? null : key; }
  protected override heroArt(c: Combatant) { const key = this.character(c); return key ? { key: CHARS, frame: charFrame(key, 'left') } : null; }
  protected override cardFace(c: Combatant, x: number, y: number) { return actorFace(this, c.id, x - 32, y - 32, 64); }
  protected override memberIcon(id: string, x: number, y: number, size: number) { return actorFace(this, id, x - size / 2, y - size / 2, size); }
  protected override turnIcon(c: Combatant, x: number, y: number, size: number) {
    if (c.side === 'party') return actorFace(this, c.id, x - (size - 6) / 2, y - (size - 6) / 2, size - 6);
    const f = this.foeArt(c);
    if (!f) return null;
    const fit = (size - 6) / Math.max(f.w, f.h);
    return this.add.image(x, y, f.key, f.frame).setScale(fit >= 1 ? Math.floor(fit) : fit);
  }
  protected override iconFrame(name: string) { const f = frameOf(this, this.data1.graphics.icons[name]); return f && { key: f.key, frame: f.frame }; }
  protected override elementName(el: string) { return this.data1.elements[el]?.name ?? super.elementName(el); }

  /** Los que pelean, para contar cómo va (`agent.ts`). */
  get fighters() { return this.battle; }
  protected override async key() { this.waiting = true; try { return await super.key(); } finally { this.waiting = false; } }

  protected override sfx(id: BattleSound) { session().se(id); }
  protected override victoryMusic() { if (!session().cue('victory')) session().se('victory'); }
  protected override shake(ms: number, intensity: number) { if (session().settings.data.shake) super.shake(ms, intensity); }
  protected override async lesson(id: BattleLesson) { const t = this.data1.battle.lessons[id]; if (t) await tutorial(t, this); }
}
