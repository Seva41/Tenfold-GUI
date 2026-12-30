// La marca del editor: el abanico del motor cerrado y enderezado hasta ser un puntero, con cuatro pliegues. De aquí salen el
// dibujo de la barra, el ícono de la app (tools/make-icon.ts) y las imágenes del repo (tools/readme-shots.ts).
export const BRAND_NAME = 'Tenfold Studio';

/** La punta y el borde en zigzag (cresta y valle), de derecha a izquierda, en una hoja de 512. */
const TIP = [140, 82], RIDGE = 366, VALLEY = 300, FOLDS = 4, FROM = 135, TO = 180;
const EDGE = Array.from({ length: FOLDS + 1 }, (_, i) => {
  const a = (FROM + (TO - FROM) * i / FOLDS - 90) * Math.PI / 180, r = i % 2 ? VALLEY : RIDGE;
  return [TIP[0] + r * Math.cos(a), TIP[1] + r * Math.sin(a)].map(n => n.toFixed(1));
});
/** Un trazo de SVG por pliegue; los tonos se alternan. */
export const FOLD_PATHS = EDGE.slice(1).map((p, i) => `M${TIP.join(' ')}L${EDGE[i].join(' ')}L${p.join(' ')}Z`);
/** Sin fondo: los naranjas del motor, que se ven sobre claro y sobre oscuro. */
export const BARE = ['#ffa04a', '#e0602f'] as const;
/** El recuadro del puntero solo, sin el aire de la insignia. */
export const BARE_BOX = '80 76 378 378';

/** El puntero solo, en una hoja de 512. */
export const pointer = (tones: readonly [string, string]): string => `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">${FOLD_PATHS.map((d, i) => `<path d="${d}" fill="${tones[i % 2]}"/>`).join('')}</svg>`;
/** Los tonos sobre la insignia naranja, y los fondos claro y oscuro (el del motor) del ícono de macOS. */
export const ON_BADGE = ['#fff6ea', '#2a1f3d'] as const, GROUND = { light: '#ffa04a', dark: '#16121f' } as const;
/** La insignia: el puntero claro y oscuro sobre el naranja del motor. */
export const badge = (): string => `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="${GROUND.light}"/>${pointer(ON_BADGE)}</svg>`;
