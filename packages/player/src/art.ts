// El arte de un proyecto en texturas de Phaser: cada imagen se carga una vez y se usa por partes. Los personajes de todas
// las hojas se juntan en una sola textura, que es lo que pide el motor: un número de fila por personaje.
import type { CharacterArt, ImageArt, Project } from '@tenfold-studio/core';
import type Phaser from 'phaser';
import { DEFAULT_LAYOUT, type SpriteLayout } from 'tenfold-engine/map/actor';
import { assetUrl, session } from './session';

export const CHARS = 'chars', SHADOW = 'shadow';
export const imageKey = (path: string) => `img:${path}`;

/** Pide una imagen si falta (en `preload`). */
export function loadImage(scene: Phaser.Scene, path: string | undefined) {
  if (path && !scene.textures.exists(imageKey(path))) scene.load.image(imageKey(path), assetUrl(path));
}

/** Una imagen o una parte de ella, como textura y cuadro. Null si la imagen no se pudo cargar. */
export function frameOf(scene: Phaser.Scene, art: ImageArt | undefined, step = 0): { key: string; frame: string; w: number; h: number } | null {
  if (!art?.image || !scene.textures.exists(imageKey(art.image))) return null;
  const key = imageKey(art.image), texture = scene.textures.get(key), src = texture.getSourceImage() as { width: number; height: number };
  const n = art.frames ?? 1, w = art.w ?? Math.floor((src.width - (art.x ?? 0)) / n), h = art.h ?? src.height - (art.y ?? 0);
  // Los cuadros van a lo ancho y siguen en la fila de abajo.
  const cols = Math.max(1, Math.floor((src.width - (art.x ?? 0)) / w)), x = (art.x ?? 0) + (step % cols) * w, y = (art.y ?? 0) + Math.floor(step / cols) * h, frame = `${x},${y},${w},${h}`;
  if (!texture.has(frame)) texture.add(frame, 0, x, y, w, h);
  return { key, frame, w, h };
}

/** La animación de un arte con varios cuadros (la crea la primera vez). */
export function animOf(scene: Phaser.Scene, key: string, art: ImageArt | undefined, repeat = -1): string | undefined {
  if (!art || (art.frames ?? 1) < 2) return undefined;
  if (!scene.anims.exists(key)) {
    const frames = Array.from({ length: art.frames! }, (_, i) => frameOf(scene, art, i)).filter(f => !!f).map(f => ({ key: f.key, frame: f.frame }));
    if (!frames.length) return undefined;
    scene.anims.create({ key, frames, frameRate: art.fps ?? 6, repeat });
  }
  return key;
}

// ---------- Personajes ----------

export const spriteLayout = (p: Project): SpriteLayout => ({ ...DEFAULT_LAYOUT, lift: 0, frameDy: 0, shadowDy: 7, ...p.data.graphics.layout, tile: p.data.graphics.tile });
const rows = (p: Project) => Object.keys(p.data.graphics.characters);
export const charRow = (key: string) => rows(session().project).indexOf(key);
export const charArt = (key: string): CharacterArt | undefined => session().project.data.graphics.characters[key];
const perRow = (p: Project) => { const l = spriteLayout(p); return l.framesPerDir * l.dirOrder.length; };
/** Cuadro de un personaje quieto, mirando hacia `dir`. */
export function charFrame(key: string, dir: 'down' | 'left' | 'right' | 'up' = 'down'): number {
  const p = session().project, l = spriteLayout(p);
  return charRow(key) * perRow(p) + l.dirOrder.indexOf(dir) * l.framesPerDir;
}

export function loadCommon(scene: Phaser.Scene) {
  const g = session().project.data.graphics;
  for (const c of Object.values(g.characters)) loadImage(scene, c.image);
  for (const a of [...Object.values(g.faces), ...Object.values(g.icons)]) loadImage(scene, a.image);
  loadImage(scene, g.shadow);
}

/** Junta los personajes en la textura `chars`: el cuadro `fila × cuadros + n`, en columnas para no pasarse de alto. */
export function buildCharacters(scene: Phaser.Scene) {
  const p = session().project, g = p.data.graphics, { w, h } = g.frame, per = perRow(p), keys = rows(p);
  if (scene.textures.exists(CHARS)) return;
  const across = Math.max(1, Math.floor(4096 / (per * w))), down = Math.ceil(Math.max(1, keys.length) / across);
  const texture = scene.textures.createCanvas(CHARS, across * per * w, down * h)!, ctx = texture.getContext();
  keys.forEach((key, row) => {
    const c = g.characters[key], x0 = (row % across) * per * w, y0 = Math.floor(row / across) * h;
    if (scene.textures.exists(imageKey(c.image))) ctx.drawImage(scene.textures.get(imageKey(c.image)).getSourceImage() as CanvasImageSource, (c.block ?? 0) * per * w, c.row * h, per * w, h, x0, y0, per * w, h);
    else { ctx.fillStyle = '#ff00ff'; for (let i = 0; i < per; i++) ctx.fillRect(x0 + i * w + 2, y0 + 2, w - 4, h - 4); }
    for (let i = 0; i < per; i++) texture.add(row * per + i, 0, x0 + i * w, y0, w, h);
  });
  texture.refresh();
  if (g.shadow === '') {
    const s = scene.textures.createCanvas(SHADOW, 12, 4)!, c = s.getContext();
    c.beginPath(); c.ellipse(6, 2, 6, 2, 0, 0, Math.PI * 2); c.fill(); s.refresh();
  }
}
/** Textura de la sombra, si el juego usa. */
export const shadowKey = (scene: Phaser.Scene): string | undefined => {
  const s = session().project.data.graphics.shadow;
  if (s === undefined) return undefined;
  const key = s ? imageKey(s) : SHADOW;
  return scene.textures.exists(key) ? key : undefined;
};

/** Cara de alguien en un cuadro de `size` con la esquina en (x, y): la suya o su personaje, ampliado. */
export function drawFace(scene: Phaser.Scene, face: string | undefined, character: string | undefined, x: number, y: number, size: number): Phaser.GameObjects.Sprite {
  const f = face ? frameOf(scene, session().project.data.graphics.faces[face]) : null, cx = x + size / 2, cy = y + size / 2;
  if (f) return scene.add.sprite(cx, cy, f.key, f.frame).setScale(size / Math.max(f.w, f.h));
  const key = character ?? face ?? '', { w, h } = session().project.data.graphics.frame;
  if (charRow(key) < 0) return scene.add.sprite(cx, cy, '__DEFAULT').setVisible(false);
  // Por enteros, para que el píxel se mantenga.
  return scene.add.sprite(cx, cy, CHARS, charFrame(key)).setScale(Math.max(1, Math.floor(size / Math.max(w, h))));
}
export function actorFace(scene: Phaser.Scene, id: string, x: number, y: number, size: number) {
  const a = session().project.data.actors[id];
  return drawFace(scene, a?.face, a?.character, x, y, size);
}
/** Ícono centrado en (x, y), de `size` píxeles por `scale`. */
export function drawIcon(scene: Phaser.Scene, icon: string | undefined, x: number, y: number, scale: number) {
  const f = icon ? frameOf(scene, session().project.data.graphics.icons[icon]) : null;
  return f ? scene.add.image(x, y, f.key, f.frame).setScale(scale) : null;
}
