// El mapa: la escena del motor con los mapas, los eventos y las opciones del proyecto.
import type { GameEvent, PlayerCmd, PluginCmd } from '@tenfold-gui/core';
import Phaser from 'phaser';
import type { Cmd, Dir, EffectCmd, MapEvent } from 'tenfold-engine/events/dsl';
import { DEFAULT_ACTIONS, type ActionInput, type DefaultAction } from 'tenfold-engine/input/actions';
import { GridMapScene, type MapEntry } from 'tenfold-engine/scenes/map';
import { charArt, charRow } from '../art';
import { fight, runCommands, ui } from '../flow';
import { debug, openMenu } from '../menus';
import { AUTO_SLOT, session } from '../session';
import { buildWorld, mapConfig, preloadWorld } from '../world';

type X = PlayerCmd | PluginCmd;
const K = Phaser.Input.Keyboard.KeyCodes;

/** Teclas del mapa: las del motor, con los cambios del proyecto, y F9 para la depuración. */
function actions(): Record<DefaultAction | 'debug', number[]> {
  const own = session().project.data.options.keys, out: Record<string, number[]> = { ...DEFAULT_ACTIONS, debug: [K.F9] };
  for (const [action, names] of Object.entries(own)) { const codes = names.map(n => (K as unknown as Record<string, number>)[n]).filter(c => c !== undefined); if (codes.length && action in out) out[action] = codes; }
  return out as Record<DefaultAction | 'debug', number[]>;
}

export class MapView extends GridMapScene<X, 'debug'> {
  /** Entró a un mapa: se guarda solo en cuanto el jugador queda libre (no a mitad de un evento). */
  private pendingSave = false;
  private last = 0;
  constructor() { super('map'); }

  private get doc() { return session().project.maps[this.mapId]; }
  protected override get mapConfig() { return mapConfig(this, this.mapId); }
  protected override get gameState() { return session().save; }
  protected override mapEvents(id: number) { return (session().project.maps[id]?.events ?? []) as GameEvent[] as MapEvent<X>[]; }
  protected override runCommands(cmds: Cmd<X>[], eventId: number) { return runCommands(cmds, this.mapId, eventId); }
  protected override preloadMap(id: number) { preloadWorld(this, id); }
  protected override loadMeta(id: number) { return session().project.maps[id].meta; }
  protected override buildMap(id: number) { return buildWorld(this, id); }
  protected override charRow(key: string) { return charRow(key); }
  protected override isObjectGraphic(key: string) { return !!charArt(key)?.object; }
  protected override isBlankGraphic(key: string) { return charRow(key) < 0; }
  protected override playerRow() { const { save, project } = session(), lead = save.party[0]; return lead ? charRow(project.data.actors[lead].character) : -1; }
  protected override playerHidden() { return session().save.hidden; }
  protected override setHidden(v: boolean) { session().save.hidden = v; }

  override init(data: MapEntry) {
    super.init(data);
    // Si la partida anterior se dejó a mitad de un evento, la escena sigue siendo la misma.
    this.busy = false;
    const { save } = session();
    Object.assign(save, { map: data.map, x: data.x, y: data.y, dir: data.dir ?? save.dir });
  }
  protected override onCreate() {
    const s = session(), { meta } = this.doc, { save } = s, isNew = this.last !== this.mapId;
    this.last = this.mapId;
    if (!save.visited.includes(this.mapId)) save.visited.push(this.mapId);
    this.afterMove();
    s.sound.bgm(meta.bgm);
    if (isNew && s.project.data.interface.zoneBanner && meta.name) ui().zone?.show(meta.name);
    this.pendingSave = s.project.manifest.save.autosave && !s.bundle.from;
    this.events.once('shutdown', () => { this.world = null; });
  }
  protected override onIdle() {
    if (this.pendingSave) { this.pendingSave = false; session().write(AUTO_SLOT); }
    // Quien va a la cabeza cambia con la formación.
    const row = this.playerRow();
    if (this.player.charRow !== row) { this.player.charRow = row; this.player.place(); this.player.face(this.player.dir); }
    return false;
  }
  protected override savePosition(x: number, y: number, dir: Dir) { Object.assign(session().save, { x, y, dir }); }
  protected override afterMove() {
    const { save, project } = session(), k = save.y * this.meta.width + save.x;
    if (this.mapId === project.data.world.map && !save.walked.includes(k)) save.walked.push(k);
  }
  override update(time: number, delta: number) { session().save.time += delta / 1000; super.update(time); }

  protected override onMenu() { return openMenu(); }
  protected override wantsRun(keys: ActionInput<'debug' | DefaultAction>) { return keys.running() !== session().settings.data.run; }
  protected override noclip() { return session().cheats.noclip; }
  protected override encountersOff() { return session().cheats.noEncounters; }
  protected override encounterAmount(x: number, y: number) { return this.meta.brush?.[y * this.meta.width + x] ? session().project.data.options.brushStep : 1; }
  protected override async startEncounter(troop: string) { this.cameras.main.flash(200); await fight(troop, true); }
  protected override shake(cam: Phaser.Cameras.Scene2D.Camera, ms: number, intensity: number) { if (session().settings.data.shake) cam.shake(ms, intensity); }
  protected override onTransfer() { session().se('door'); }
  protected override onPlates(name: string) { session().se('switch'); super.onPlates(name); }
  protected override playAudio(c: Extract<EffectCmd, { t: 'audio' }>) {
    const { sound } = session();
    if (c.kind === 'bgm') sound.bgm(c.name); else if (c.kind === 'se' || c.kind === 'me') sound.se(c.name);
  }

  protected override actions() { return actions(); }
  protected override onInput(keys: ActionInput<'debug' | DefaultAction>) {
    const s = session();
    if (!keys.take('debug') || !s.bundle.dev || !s.project.data.options.debug) return false;
    void this.openDebug();
    return true;
  }
  private async openDebug() { this.busy = true; try { await debug(); } finally { this.busy = false; this.clearKeys(); } this.refreshEvents(); }
}
