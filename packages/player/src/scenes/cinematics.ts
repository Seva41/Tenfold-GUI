// Las cinemáticas del proyecto: los mismos mapas y personajes que el juego, sin jugador.
import type { CutawayCue, GameEvent } from '@tenfold-studio/core';
import { cutawayArt } from '@tenfold-studio/core/cutaway';
import Phaser from 'phaser';
import type { MapEvent } from 'tenfold-engine/events/dsl';
import { CutawayScene, type Cutaway } from 'tenfold-engine/scenes/cutaway';
import type { Cue } from 'tenfold-engine/render/timeline';
import { charArt, charRow } from '../art';
import { startAmbient } from '../ambient';
import { session } from '../session';
import { buildWorld, mapConfig, preloadWorld } from '../world';

export class Cinematics extends CutawayScene {
  private map = 0;
  constructor() { super('cutaway'); }
  protected override get mapConfig() { return mapConfig(this, this.map); }
  protected override get gameState() { return session().save; }
  protected override mapEvents(id: number) { return (session().project.maps[id]?.events ?? []) as GameEvent[] as unknown as MapEvent[]; }
  protected override preloadMap(id: number) { this.map = id; preloadWorld(this, id); }
  protected override buildMap(id: number) { return buildWorld(this, id); }
  protected override afterBuild(id: number) { startAmbient(this, id); }
  protected override charRow(key: string) { return charRow(key); }
  protected override isObjectGraphic(key: string) { return !!charArt(key)?.object; }
  protected override isBlankGraphic(key: string) { return charRow(key) < 0; }
  protected override shake(cam: Phaser.Cameras.Scene2D.Camera, ms: number, intensity: Phaser.Math.Vector2) { if (session().settings.data.shake) super.shake(cam, ms, intensity); }
  protected override cutaway(id: string): Cutaway<this> {
    const e = session().project.data.cutaways[id];
    return { art: cutawayArt(e), cues: () => e.cues.map(c => this.cue(c)) };
  }
  private cue(c: CutawayCue): Cue {
    const who = 'who' in c ? this.actorAt(c.who[0], c.who[1]) : null;
    switch (c.do) {
      case 'balloon': return { at: c.at, run: () => { this.balloon(who, c.text); } };
      case 'look': return { at: c.at, run: () => { this.look(who, c.dir); } };
      case 'hop': return { at: c.at, run: () => { this.hop(who); } };
      case 'slide': return { at: c.at, run: () => { this.slide(who, c.dx, c.dy, c.ms); } };
      case 'jolt': return { at: c.at, run: () => { this.jolt(c.ms, c.strength); } };
      case 'flash': return { at: c.at, run: () => { this.cameras.main.flash(c.ms); } };
      case 'sound': return { at: c.at, run: () => { session().sound.se(c.name); } };
    }
  }
}
