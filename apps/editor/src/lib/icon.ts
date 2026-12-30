// El ícono del juego exportado, en cada tamaño que piden Windows y macOS. Uno chico de pixel art se agranda sin suavizar.
import type { Project } from '@tenfold-studio/core';
import LOGO from '../../../../node_modules/tenfold-engine/src/brand/logo.svg?url';
import { ICON_SIZES, type IconSet } from '../../electron/icons';
import { assetUrl } from './draw';

export const iconUrl = (p: Project, at: number): string => (p.manifest.icon ? assetUrl(p.manifest.icon, at) : LOGO);
export async function drawIcons(p: Project, at: number): Promise<IconSet> {
  const img = new Image();
  img.src = iconUrl(p, at);
  await img.decode();
  const w = img.naturalWidth || 512, h = img.naturalHeight || 512, vector = !p.manifest.icon, out: Record<number, Uint8Array> = {};
  for (const size of ICON_SIZES) {
    const c = new OffscreenCanvas(size, size), g = c.getContext('2d')!, k = size / Math.max(w, h);
    g.imageSmoothingEnabled = vector || !p.manifest.screen.pixelArt || k < 1; g.imageSmoothingQuality = 'high';
    const dw = Math.max(1, Math.round(w * k)), dh = Math.max(1, Math.round(h * k));
    g.drawImage(img, Math.floor((size - dw) / 2), Math.floor((size - dh) / 2), dw, dh);
    out[size] = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
  }
  return out;
}
