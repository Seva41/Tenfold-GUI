// El mapa: la escena del motor con los mapas, los eventos y las opciones del proyecto.
import type { GameEvent, PlayerCmd, PluginCmd } from '@tenfold-studio/core';
import Phaser from 'phaser';
import type { Cmd, Dir, EffectCmd, MapEvent } from 'tenfold-engine/events/dsl';
import type { ActionInput, DefaultAction } from 'tenfold-engine/input/actions';
import { GridMapScene, type MapEntry } from 'tenfold-engine/scenes/map';
import { charArt, charRow } from '../art';
import { fight, runCommands, ui } from '../flow';
import { startAmbient } from '../ambient';
import { mapActions } from '../keys';
import { debug, openMenu } from '../menus';
import { AUTO_SLOT, session } from '../session';
import { buildWorld, mapConfig, preloadWorld } from '../world';

type X = PlayerCmd | PluginCmd;

/** Cómo se entra a un mapa. `intro`: lo primero que se lee en una partida nueva. */
export interface FirstEntry extends MapEntry { intro?: string }

export class MapView extends GridMapScene<X, 'debug'> {
  /** Entró a un mapa: se guarda solo en cuanto el jugador queda libre (no a mitad de un evento). */
  private pendingSave = false;
  private last = 0;
  private intro = '';
  constructor() { super('map'); }

  /** El jugador puede caminar. */
  get free() { return !!this.world && this.ready && !this.busy && !this.player.moving; }
  /** Los eventos que hay ahora y dónde están, contando a los que se movieron. */
  get standing() { return (this.world?.events ?? []).filter(e => e.page).map(e => ({ id: e.ev.id, name: e.ev.name, x: e.body.x, y: e.body.y })); }
  /** El mapa ya está dibujado. */
  get shown() { return !!this.world; }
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

  override init({ intro = '', ...data }: FirstEntry) {
    // Aparte: reiniciar la sala vuelve a entrar con los mismos datos, y la introducción se lee una sola vez.
    super.init(data);
    this.intro = intro;
    // Si la partida anterior se dejó a mitad de un evento, la escena sigue siendo la misma.
    this.busy = false;
    const { save } = session();
    Object.assign(save, { map: data.map, x: data.x, y: data.y, dir: data.dir ?? save.dir });
  }
  protected override afterBuild() { startAmbient(this, this.mapId); }
  protected override onCreate() {
    const s = session(), { meta } = this.doc, { save } = s, isNew = this.last !== this.mapId;
    this.last = this.mapId;
    if (!save.visited.includes(this.mapId)) save.visited.push(this.mapId);
    this.afterMove();
    s.sound.bgm(meta.bgm);
    if (isNew && s.project.data.interface.zoneBanner && meta.name) ui().zone?.show(meta.name);
    this.pendingSave = s.project.manifest.save.autosave && !s.bundle.from && !s.bundle.preview;
    this.events.once('shutdown', () => { this.world = null; });
    if (this.intro) void this.readIntro(this.intro);
  }
  /** Como en un evento: el jugador queda quieto hasta que se termina de leer. */
  private async readIntro(text: string) { this.busy = true; try { await ui().say({ text, pos: 'middle' }); } finally { this.busy = false; this.clearKeys(); } }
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

  protected override actions() { return mapActions(); }
  protected override onInput(keys: ActionInput<'debug' | DefaultAction>) {
    const s = session();
    if (!keys.take('debug') || !s.bundle.dev || !s.project.data.options.debug) return false;
    void this.openDebug();
    return true;
  }
  private async openDebug() { this.busy = true; try { await debug(); } finally { this.busy = false; this.clearKeys(); } this.refreshEvents(); }
}
