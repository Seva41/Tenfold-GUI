// Aspectos para empezar: cambios sobre el tema del motor (`interface.theme`), para no partir de una hoja en blanco. Después de
// elegir uno se le cambia lo que se quiera.
import { l, type L } from './fields';
import type { InterfaceData } from './project';

export interface Look { label: L; theme: InterfaceData['theme'] }
export const LOOKS = {
  engine: { label: l('El del motor', 'The engine’s'), theme: {} },
  classic: { label: l('Azul clásico', 'Classic blue'), theme: {
    panel: { fill: 0x1a2fa0, alpha: 0.96, stroke: 0xffffff, strokeWidth: 4, radius: 6 }, colors: { accent: '#ffe27a', dim: '#8d9ae0', hint: '#c3ccff', faint: '#a9b5f2', body: '#ffffff', soft: '#dfe5ff' }, fill: { select: 0x3f57d6, selectIdle: 0x2b41b8, card: 0x2338ad, line: 0x4a60dd, edge: 0x8d9ae0, track: 0x0f1c66 },
  } },
  paper: { label: l('Pergamino', 'Parchment'), theme: {
    panel: { fill: 0xe9d9b4, alpha: 0.98, stroke: 0x6b4a2b, strokeWidth: 4, radius: 4 },
    colors: { text: '#38261a', accent: '#9c3a1c', dim: '#a08c6c', hint: '#725a3e', faint: '#806a4c', body: '#4a3526', soft: '#604833', good: '#2f6e35', bad: '#a62a22', info: '#1f5f86' },
    fill: { select: 0xd2b981, selectIdle: 0xdecb9c, card: 0xe0cda2, line: 0xc2a874, edge: 0x9a7d52, track: 0xb89d6a, good: 0x4b8a4f, info: 0x3b7ea6 }, shade: 0.4,
  } },
  handheld: { label: l('Portátil antigua', 'Old handheld'), theme: {
    panel: { fill: 0xf3f6ea, alpha: 1, stroke: 0x20301c, strokeWidth: 4, radius: 0 },
    colors: { text: '#20301c', accent: '#3f6b2c', dim: '#9aa88c', hint: '#5c6f50', faint: '#6d7f60', body: '#2c3e27', soft: '#465a3d', good: '#2d7a32', bad: '#a53a2c', info: '#2b6a78' },
    fill: { select: 0xc6d6ac, selectIdle: 0xdbe5c9, card: 0xe4ebd6, line: 0xb4c4a0, edge: 0x7d9068, track: 0xa9ba95, good: 0x4f8f4a, info: 0x4a8794 }, shade: 0.3,
  } },
  night: { label: l('Noche', 'Night'), theme: {
    panel: { fill: 0x0a0a0c, alpha: 0.86, stroke: 0x3a3a42, strokeWidth: 1, radius: 2 }, colors: { accent: '#ffffff', text: '#d6d6dc', dim: '#5e5e68', hint: '#8b8b96', faint: '#75757f', body: '#c4c4cc', soft: '#a4a4ae' }, fill: { select: 0x2c2c34, selectIdle: 0x1c1c22, card: 0x16161a, line: 0x2c2c34, edge: 0x4c4c56, track: 0x050506 }, shade: 0.6,
  } },
} as const satisfies Record<string, Look>;
export type LookId = keyof typeof LOOKS;
