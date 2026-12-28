// El mapa de Tiled de un proyecto en una escena: lo comparten la de mapa y la de cinemáticas.
import type { Project } from '@tenfold-gui/core';
import Phaser from 'phaser';
import { DEFAULT_MAP_CONFIG, type MapSceneConfig } from 'tenfold-engine/scenes/map';
import { CHARS, imageKey, loadImage, shadowKey, spriteLayout } from './art';
import { session } from './session';

const FLIPS = 0xe0000000;
const isAbove = (l: Project['maps'][number]['tiled']['layers'][number]) => !!l.properties?.some(p => p.name === 'above' && p.value === true);

export function preloadWorld(scene: Phaser.Scene, id: number) {
  const { maps, data } = session().project;
  for (const t of maps[id]?.tiled.tilesets ?? []) loadImage(scene, data.tilesets[t.name]?.image);
}

export function mapConfig(scene: Phaser.Scene, map: number): MapSceneConfig {
  const p = session().project;
  return {
    ...DEFAULT_MAP_CONFIG, ...p.data.options.map, chars: CHARS, shadow: shadowKey(scene), layout: spriteLayout(p),
    background: Phaser.Display.Color.HexStringToColor(p.manifest.screen.background).color, tilesheet: `loose:${map}`,
  };
}

/** Dibuja las capas: las de abajo desde la profundidad 0 y las marcadas con `above`, sobre los personajes. */
export function buildWorld(scene: Phaser.Scene, id: number): Phaser.Tilemaps.Tilemap {
  const p = session().project, doc = p.maps[id], key = `map${id}`;
  if (!doc) throw new Error(`No existe el mapa ${id}`);
  if (!scene.cache.tilemap.exists(key)) scene.cache.tilemap.add(key, { format: Phaser.Tilemaps.Formats.TILED_JSON, data: structuredClone(doc.tiled) });
  const map = scene.make.tilemap({ key });
  const sets = doc.tiled.tilesets.map(t => { const image = p.data.tilesets[t.name]?.image; return image && scene.textures.exists(imageKey(image)) ? map.addTilesetImage(t.name, imageKey(image)) : null; }).filter(t => !!t);
  let below = 0, above = 0;
  for (const l of doc.tiled.layers) {
    if (l.type !== 'tilelayer' || !l.visible) continue;
    // Bajo los eventos que se pisan (5) y bajo los que van encima (25), sin importar cuántas capas haya.
    const depth = isAbove(l) ? 20 + 0.1 * above++ : 0.1 * below++;
    if (sets.length) map.createLayer(l.name, sets)?.setDepth(depth).setAlpha(l.opacity);
  }
  looseTiles(scene, id);
  return map;
}

/** Los tiles que algún evento usa de gráfico, en una textura propia: el cuadro es su número en el mapa menos uno. */
function looseTiles(scene: Phaser.Scene, id: number) {
  const p = session().project, doc = p.maps[id], key = `loose:${id}`;
  if (scene.textures.exists(key)) return;
  const gids = [...new Set(doc.events.flatMap(e => e.pages.flatMap(q => (q.graphic.kind === 'tile' ? [q.graphic.gid] : []))))], size = p.data.graphics.tile;
  const texture = scene.textures.createCanvas(key, Math.max(1, gids.length) * size, size)!, ctx = texture.getContext();
  gids.forEach((raw, i) => {
    const gid = raw & ~FLIPS, set = doc.tiled.tilesets.findLast(t => t.firstgid <= gid), image = set && p.data.tilesets[set.name]?.image;
    if (set && image && scene.textures.exists(imageKey(image))) {
      const n = gid - set.firstgid, src = scene.textures.get(imageKey(image)).getSourceImage() as CanvasImageSource;
      ctx.drawImage(src, (n % set.columns) * set.tilewidth, Math.floor(n / set.columns) * set.tileheight, set.tilewidth, set.tileheight, i * size, 0, size, size);
    }
    texture.add(raw - 1, 0, i * size, 0, size, size);
  });
  texture.refresh();
}
