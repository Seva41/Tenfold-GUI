// Presentaciones, carga y título. Las presentaciones propias van antes que la del motor.
import Phaser from 'phaser';
import type { MapEntry } from 'tenfold-engine/scenes/map';
import { SplashScene } from 'tenfold-engine/scenes/splash';
import { TitleScene } from 'tenfold-engine/scenes/title';
import { canQuit, quitGame } from 'tenfold-engine/platform/desktop';
import logo from 'tenfold-engine/brand/logo-256.png';
import { buildCharacters, imageKey, loadCommon, loadImage } from '../art';
import { credits, tryBattle, ui } from '../flow';
import { options, pickSlot } from '../menus';
import { runPreview } from '../preview';
import type { FirstEntry } from './map';
import { fail } from '../problem';
import { Save } from '@tenfold-studio/core/save';
import { AUTO_SLOT, session } from '../session';

const color = (css: string | undefined, or = '#000000') => Phaser.Display.Color.HexStringToColor(css || or).color;

/** Una imagen del juego a pantalla completa unos segundos. */
class ImageSplash extends SplashScene {
  constructor(key: string, private readonly image: string, next: string, ms: number, background: string) { super(key, { next, ms, background: color(background) }); }
  override preload() { loadImage(this, this.image); }
  protected override draw() {
    if (!this.textures.exists(imageKey(this.image))) return;
    const { width, height } = this.scale, pic = this.add.image(width / 2, height / 2, imageKey(this.image)).setAlpha(0);
    const fit = Math.min(width / pic.width, height / pic.height, 4);
    pic.setScale(fit >= 1 ? Math.floor(fit) : fit);
    this.tweens.add({ targets: pic, alpha: 1, duration: 500 });
  }
}

/** Las escenas de presentación, en orden; la última lleva a la carga. */
export function splashes(): Phaser.Scene[] {
  const { trial, preview } = session().bundle;
  if (trial || (preview && preview.kind !== 'splash')) return [];
  const { title } = session().project.data, own = title.splashes.filter((s, i) => s.image && (preview?.kind !== 'splash' || preview.index === i || preview.index < 0)), engine = title.engine.style !== 'none', out: Phaser.Scene[] = [];
  own.forEach((s, i) => { out.push(new ImageSplash(`splash${i}`, s.image, i < own.length - 1 ? `splash${i + 1}` : engine ? 'splash' : 'boot', s.ms, s.background)); });
  if (engine) out.push(new SplashScene('splash', { next: 'boot', logoUrl: logo, ms: title.engine.ms, style: title.engine.style === 'seal' ? 'seal' : 'logo' }));
  return out;
}

/** Empieza una partida nueva, o sigue la que ya está cargada. */
function begin(scene: Phaser.Scene, fresh: boolean, at?: Partial<MapEntry>) {
  const s = session();
  if (fresh) { s.save = Save.fresh(s.project); if (s.bundle.setup) s.save.setUp(s.bundle.setup); s.dirty.forget(); }
  if (at) Object.assign(s.save, at);
  const { map, x, y, dir } = s.save, intro = s.project.manifest.start.intro;
  scene.scene.start('map', { map, x, y, dir, ...(fresh && !at && intro ? { intro } : {}) } satisfies FirstEntry);
  scene.scene.bringToTop('ui');
}

export class Boot extends Phaser.Scene {
  constructor() { super('boot'); }
  preload() {
    const { width, height } = this.scale, g = this.add.graphics();
    this.load.on('progress', (v: number) => { g.clear().fillStyle(0xffffff, 0.2).fillRect(width / 2 - 120, height / 2 - 3, 240, 6).fillStyle(0xffffff, 0.9).fillRect(width / 2 - 120, height / 2 - 3, 240 * v, 6); });
    loadCommon(this);
  }
  create() {
    const { from, trial, preview } = session().bundle;
    // La presentación se repite sola; las demás pantallas tienen su propio bucle.
    if (preview?.kind === 'splash') { this.time.delayedCall(600, () => { const next = splashes()[0]; if (next) this.scene.start(next.sys.settings.key); }); return; }
    buildCharacters(this);
    if (trial) { this.scene.launch('ui'); this.time.delayedCall(50, () => { this.scene.stop('boot'); void tryBattle(trial).catch(fail); }); return; }
    if (preview && preview.kind !== 'title') { void runPreview(this, preview).catch(fail); return; }
    if (!from) { this.scene.start('title'); return; }
    // «Jugar desde aquí»: una partida nueva en esa casilla, sin pasar por el título.
    this.scene.launch('ui');
    this.time.delayedCall(50, () => { begin(this, true, from); });
  }
}

export class Title extends TitleScene {
  constructor() {
    const { data, manifest } = session().project, t = data.title;
    super('title', { ...(t.showName ? { name: manifest.name, version: manifest.version } : {}), background: color(t.background), font: t.font, nameColor: t.nameColor, versionColor: t.versionColor, nameY: t.nameY, menu: t.menu });
  }
  protected override get kit() { return ui().kit; }
  protected override get store() {
    const s = session(), { credits: c } = s.project.data;
    return {
      hasSave: () => s.slots.any(), pickSlot, load: (n: number) => s.load(n), autosaveAtRisk: () => s.slots.autosaveAtRisk(), autosave: AUTO_SLOT, options,
      ...(c.lines.length ? { credits } : {}), canQuit, quit: quitGame,
    };
  }
  protected override queueAssets() { loadImage(this, session().project.data.title.image); }
  protected override draw() {
    const { image } = session().project.data.title, { width, height } = this.scale;
    if (image && this.textures.exists(imageKey(image))) { const pic = this.add.image(width / 2, height / 2, imageKey(image)); pic.setScale(Math.max(width / pic.width, height / pic.height)); }
    super.draw();
  }
  protected override onOpen() { session().cue('title'); }
  protected override async openUi() { if (!this.scene.isActive('ui')) this.scene.launch('ui'); this.scene.bringToTop('ui'); }
  protected override start(slot: number) { begin(this, slot < 0); }
}
