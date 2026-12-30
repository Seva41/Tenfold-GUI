// La presentación de Tenfold Engine: lo primero que se ve en todo juego, siempre igual (core/license.ts decide si va). No escucha
// teclas, clics ni `navigator.webdriver`, así que no se salta; por eso no extiende la `SplashScene` del motor, que sí se puede.
import Phaser from 'phaser';
import logo from 'tenfold-engine/brand/logo-256.png';
import { engineMark, preloadEngineLogo } from 'tenfold-engine/scenes/splash';

const MS = 1800, FADE = 450;

export class EngineSplash extends Phaser.Scene {
  constructor(private readonly done: (scene: Phaser.Scene) => void, private readonly failed: (e: Error) => void) { super('engine-splash'); }
  preload() {
    this.load.once(Phaser.Loader.Events.FILE_LOAD_ERROR, () => { this.failed(new Error('Tenfold Engine: logo-256.png')); });
    preloadEngineLogo(this, logo);
  }
  create() {
    const { width, height } = this.scale, cam = this.cameras.main, k = Math.min(1, width / 480, height / 360);
    cam.setBackgroundColor(0x07060d);
    const { logo: mark, name } = engineMark(this, width / 2, height / 2 - 40 * k, { logo: 200 * k, size: Math.round(44 * k), gap: 50 * k });
    mark.setAlpha(0); name.setAlpha(0);
    this.tweens.add({ targets: mark, alpha: 1, duration: 600, ease: 'Cubic.easeOut' });
    this.tweens.add({ targets: name, alpha: 1, y: name.y - 10 * k, delay: 250, duration: 550, ease: 'Cubic.easeOut' });
    this.time.delayedCall(MS, () => { cam.fadeOut(FADE, 0, 0, 0); });
    cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => { this.done(this); });
  }
}

/** La muestra en un juego propio que se cierra al terminar: cuando se carga el primer plugin, ya se vio entera. */
export const showEngineSplash = (config: Phaser.Types.Core.GameConfig): Promise<void> => new Promise((resolve, reject) => {
  const game = new Phaser.Game({
    ...config, input: { keyboard: false, mouse: false, touch: false, gamepad: false }, audio: { noAudio: true }, banner: false,
    scene: [new EngineSplash(() => { game.events.once(Phaser.Core.Events.DESTROY, () => { resolve(); }); game.destroy(true); }, reject)],
  });
});
