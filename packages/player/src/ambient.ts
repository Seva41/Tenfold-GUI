// El ambiente de los mapas: las piezas que el motor anima (ondas, destellos, hojas, copos, mariposas) y la sombra de nube. Un
// proyecto puede traer su propia hoja; si no, se dibujan aquí mismo, píxel a píxel, en el mismo orden de cuadros.
import type { AmbientData } from 'tenfold-engine/map/ambient';
import { Ambient } from 'tenfold-engine/map/ambient';
import type Phaser from 'phaser';
import { imageKey, loadImage } from './art';
import { session } from './session';

const SHEET = 'amb', CLOUD = 'amb_cloud', SIZE = 16, COLUMNS = 8;
/** Primer cuadro y cantidad de cada pieza en la hoja, que va de a 8 por fila. */
export const FRAMES: Record<string, [number, number]> = {
  ripple: [0, 4], ripple_deep: [4, 4], ripple_lava: [8, 4], ripple_poison: [12, 4], glint: [16, 4], leaf: [20, 6], snow: [26, 3], butterfly_white: [29, 4], butterfly_yellow: [33, 4], butterfly_blue: [37, 4],
};
const COUNT = 41;
type Dot = (x: number, y: number, color: string, w?: number, h?: number) => void;

function ripple(dot: Dot, step: number, light: string, dark: string) {
  // Dos arcos chatos que se abren y se corren un poco.
  const w = 4 + step * 2, x = 8 - w / 2;
  dot(x, 6, light, w); dot(x - 1, 7, dark); dot(x + w, 7, dark);
  if (step < 3) dot(x + 2, 11, light, Math.max(2, w - 5)); else dot(x + 3, 10, dark, 3);
}
function glint(dot: Dot, step: number) {
  const n = [0, 1, 2, 3][step];
  dot(8, 8, '#ffffff');
  for (let i = 1; i <= n; i++) for (const [x, y] of [[8 - i, 8], [8 + i, 8], [8, 8 - i], [8, 8 + i]]) dot(x, y, i === n ? '#cfeaff' : '#ffffff');
}
const LEAF: readonly (readonly [number, number, number])[][] = [
  [[6, 8, 4], [7, 7, 2]], [[7, 6, 2], [6, 7, 3], [6, 8, 2]], [[8, 6, 1], [7, 7, 2], [7, 8, 2], [7, 9, 1]], [[7, 6, 2], [7, 7, 3], [8, 8, 2]], [[6, 7, 4], [7, 8, 2]], [[6, 8, 4]],
];
function butterfly(dot: Dot, step: number, wing: string, edge: string) {
  const open = [3, 2, 1, 2][step];
  dot(8, 7, '#3a2f38', 1, 3);
  for (const s of [-1, 1]) for (let i = 1; i <= open; i++) { const x = 8 + s * i; dot(x, 6 + (i === open ? 1 : 0), i === open ? edge : wing, 1, 2); dot(x, 8, i === open ? edge : wing, 1, i === open ? 1 : 2); }
}

function drawSheet(scene: Phaser.Scene) {
  const tex = scene.textures.createCanvas(SHEET, COLUMNS * SIZE, Math.ceil(COUNT / COLUMNS) * SIZE)!, ctx = tex.getContext();
  const at = (name: string, draw: (dot: Dot, step: number) => void) => {
    const [first, n] = FRAMES[name];
    for (let i = 0; i < n; i++) {
      const ox = ((first + i) % COLUMNS) * SIZE, oy = Math.floor((first + i) / COLUMNS) * SIZE;
      draw((x, y, color, w = 1, h = 1) => { ctx.fillStyle = color; ctx.fillRect(ox + Math.round(x), oy + Math.round(y), w, h); }, i);
    }
  };
  at('ripple', (d, i) => { ripple(d, i, '#d8f2ff', '#8fd0f2'); }); at('ripple_deep', (d, i) => { ripple(d, i, '#8fc0f0', '#5088d0'); });
  at('ripple_lava', (d, i) => { ripple(d, i, '#ffe08a', '#ff9a3a'); }); at('ripple_poison', (d, i) => { ripple(d, i, '#e8b8f4', '#b878d8'); });
  at('glint', glint);
  at('leaf', (d, i) => { for (const [x, y, w] of LEAF[i]) d(x, y, '#6fae4a', w); const [x, y] = LEAF[i][0]; d(x, y, '#9fd070'); });
  // El tercer copo es también la burbuja: redondo y claro, para que se pueda teñir.
  at('snow', (d, i) => { if (i === 0) d(8, 8, '#ffffff'); else if (i === 1) d(7, 7, '#ffffff', 2, 2); else { d(7, 6, '#ffffff', 2, 4); d(6, 7, '#ffffff', 4, 2); } });
  at('butterfly_white', (d, i) => { butterfly(d, i, '#ffffff', '#d8dcea'); }); at('butterfly_yellow', (d, i) => { butterfly(d, i, '#ffe36a', '#e8b030'); }); at('butterfly_blue', (d, i) => { butterfly(d, i, '#8ec4ff', '#4f86dc'); });
  tex.refresh();
}
function drawCloud(scene: Phaser.Scene) {
  const w = 160, h = 80, tex = scene.textures.createCanvas(CLOUD, w, h)!, ctx = tex.getContext();
  ctx.fillStyle = '#ffffff';
  for (const [x, y, r] of [[46, 46, 26], [78, 34, 30], [112, 46, 24], [80, 54, 24], [28, 54, 16], [134, 54, 16]]) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
  tex.refresh();
}
/** Corta la hoja propia en cuadros de 16×16, numerados como los de fábrica. */
function cut(scene: Phaser.Scene, key: string) {
  const tex = scene.textures.get(key), { width } = tex.getSourceImage() as { width: number }, cols = Math.max(1, Math.floor(width / SIZE));
  for (let i = 0; i < COUNT; i++) if (!tex.has(String(i))) tex.add(i, 0, (i % cols) * SIZE, Math.floor(i / cols) * SIZE, SIZE, SIZE);
}

export function loadAmbient(scene: Phaser.Scene) {
  const own = session().project.data.graphics.ambient;
  loadImage(scene, own?.sheet); loadImage(scene, own?.cloud);
}
/** Enciende el ambiente de un mapa recién dibujado. */
export function startAmbient(scene: Phaser.Scene, map: number): Ambient | null {
  const { data, maps } = session().project, doc = maps[map], air = doc?.meta.ambient as AmbientData | undefined;
  if (!air) return null;
  const own = data.graphics.ambient, has = (path?: string) => !!path && scene.textures.exists(imageKey(path));
  const sheet = has(own?.sheet) ? imageKey(own!.sheet!) : SHEET, cloud = has(own?.cloud) ? imageKey(own!.cloud!) : CLOUD;
  if (!scene.textures.exists(sheet)) drawSheet(scene);
  cut(scene, sheet);
  if (!scene.textures.exists(cloud)) drawCloud(scene);
  return new Ambient(scene, { data: air, mapW: doc.meta.width, frames: FRAMES, sheet, cloud, tile: data.graphics.tile, enabled: () => session().settings.data.ambient });
}
