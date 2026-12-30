// Arranca el juego: lee el proyecto (`project/bundle.json`), arma las escenas y las muestra. Con `?seed=N` los combates
// salen siempre iguales y con `?size=1280x720` el juego se arma a esa resolución.
import { BUNDLE_FILE, type Bundle } from '@tenfold-studio/core';
import Phaser from 'phaser';
import 'tenfold-engine/render/graphics';
import 'tenfold-engine/input/gamepad';
import 'tenfold-engine/input/pointer';
import { installFrameLimiter } from 'tenfold-engine/render/framerate';
import { toggleFps } from 'tenfold-engine/render/fps';
import { confirmQuit, onCloseRequest, quitGame } from 'tenfold-engine/platform/desktop';
import { act, situation } from './agent';
import { cutaway, fight, map, ui } from './flow';
import { extended, loadPlugins, pluginScenes, pluginsReady } from './plugins';
import { fail } from './problem';
import { Fight } from './scenes/battle';
import { Boot, splashes, Title } from './scenes/boot';
import { Cinematics } from './scenes/cinematics';
import { MapView } from './scenes/map';
import { Panels, Ui } from './scenes/ui';
import { PROJECT_URL, Session, session, setSession } from './session';

async function start() {
  const res = await fetch(PROJECT_URL + BUNDLE_FILE);
  if (!res.ok) throw new Error(`${PROJECT_URL}${BUNDLE_FILE}: ${res.status}`);
  const bundle = await res.json() as Bundle, params = new URLSearchParams(location.search), seed = Number(params.get('seed'));
  const s = new Session(bundle, Number.isFinite(seed) && seed > 0 ? seed : Date.now() % 1e9), { manifest } = bundle.project;
  setSession(s);
  // El motor y las escenas se extienden antes de crear el juego.
  if (!bundle.preview) await loadPlugins();
  document.title = manifest.name;
  document.documentElement.lang = manifest.language;
  document.body.style.backgroundColor = manifest.screen.background;
  const size = /^(\d{3,4})x(\d{3,4})$/.exec(params.get('size') ?? ''), pixel = manifest.screen.pixelArt;
  const game = new Phaser.Game({
    type: Phaser.AUTO, parent: 'game', width: size ? Number(size[1]) : manifest.screen.width, height: size ? Number(size[2]) : manifest.screen.height, pixelArt: pixel,
    // Figuras con triángulos y no con SDF: en pixel art, los bordes de ancho impar quedan nítidos.
    render: { sdfShapes: !pixel }, backgroundColor: manifest.screen.background, scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    // La interfaz, al final: se dibuja encima de todo.
    scene: [...splashes(), new Boot(), new (extended('title', Title))(), new (extended('map', MapView))(), new (extended('cutaway', Cinematics))(), new (extended('battle', Fight))(), ...pluginScenes(), new Panels(), new (extended('ui', Ui))()],
  });
  s.game = game;
  installFrameLimiter(game, () => s.settings.data.fps);
  if (s.settings.data.fpsCounter) toggleFps(game);
  pluginsReady(game);
  // Una vista previa no suena, y avisa cuando ya se ve para que el editor la muestre.
  if (bundle.preview) {
    game.events.once('tenfold-preview', () => { parent.postMessage({ tenfold: 'ready' }, '*'); });
    if (bundle.preview.kind === 'title' || bundle.preview.kind === 'splash') setTimeout(() => { game.events.emit('tenfold-preview'); }, 700);
  } else {
    // El navegador deja sonar recién con una tecla o un clic.
    for (const e of ['keydown', 'pointerdown']) window.addEventListener(e, () => { s.sound.unlock(); });
    s.sound.unlock();
  }
  // En la app de escritorio, cerrar la ventana con avances sin guardar pregunta primero.
  let asking = false;
  onCloseRequest(() => {
    if (asking) return;
    asking = true;
    void (async () => { if (!map() || s.dirty.clean() || await confirmQuit(...s.text.quit)) quitGame(); })().finally(() => { asking = false; });
  });
  // Para las pruebas, las vistas previas del editor y la consola.
  (window as unknown as { tenfold: unknown }).tenfold = {
    session, save: () => session().save, map, ui, battling: () => game.scene.isActive('battle'), cutaway: () => (game.scene.getScene('cutaway') as Cinematics).second,
    fight: async (troop: string) => { const m = map(); if (m) m.busy = true; try { return await fight(troop, true, true); } finally { if (m) m.busy = false; } },
    playCutaway: cutaway, state: situation, act,
  };
}

start().catch(fail);
