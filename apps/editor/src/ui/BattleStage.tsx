// La pantalla de combate, medida como el motor (1152×648) y dibujada con los datos del proyecto. Cada uno se arrastra, o se
// mueve con las flechas, para decir dónde se para.
import { BATTLE_H, BATTLE_SCREEN, BATTLE_W, foeScale, l, nameOf, partySpots, type EnemyEntry, type ImageArt, type L } from '@tenfold-studio/core';
import { useRef, type ReactNode } from 'react';
import { assetUrl, characterArt } from '../lib/draw';
import { useStore } from '../lib/store';
import { ArtImage, useImage } from './Art';
import { useProject, useT } from './bits';

const T = { stage: l('Pantalla de combate', 'Battle screen'), move: (n: string, x: number, y: number): L => l(`${n}, en ${x}, ${y}. Usa las flechas para moverlo.`, `${n}, at ${x}, ${y}. Use the arrow keys to move it.`) };
type Spot = readonly [x: number, y: number];
type Move = (i: number, x: number, y: number, key: string) => void;
let strokes = 0;

/** Algo que pisa en (x, y). Con `onMove`, se puede llevar a otra parte. */
function Standing({ at: [x, y], label, onMove, children, hero }: { at: Spot; label: string; onMove?: (x: number, y: number, key: string) => void; children: ReactNode; hero?: boolean }) {
  const t = useT(), drag = useRef<{ dx: number; dy: number; key: string } | null>(null), clamp = (n: number, max: number) => Math.round(Math.min(max, Math.max(0, n)));
  const spot = (e: { clientX: number; clientY: number; currentTarget: HTMLElement }): Spot => { const r = e.currentTarget.parentElement!.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * BATTLE_W, (e.clientY - r.top) / r.height * BATTLE_H]; };
  const style = { left: `${x / BATTLE_W * 100}%`, top: `${y / BATTLE_H * 100}%`, zIndex: Math.round(y) };
  if (!onMove) return <span className="standing" data-hero={hero || undefined} style={style}>{children}</span>;
  return (
    <button type="button" className="standing" data-hero={hero || undefined} style={style} aria-label={t(T.move(label, Math.round(x), Math.round(y)))} title={`${label}: ${Math.round(x)}, ${Math.round(y)}`}
      onPointerDown={e => { if (e.button) return; const [px, py] = spot(e); drag.current = { dx: x - px, dy: y - py, key: `!battle${++strokes}` }; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={e => { const d = drag.current; if (!d) return; const [px, py] = spot(e); onMove(clamp(px + d.dx, BATTLE_W), clamp(py + d.dy, BATTLE_H), d.key); }}
      onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
      onKeyDown={e => { const by = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, Spot>)[e.key]; if (!by) return; e.preventDefault(); const n = e.shiftKey ? 10 : 1; onMove(clamp(x + by[0] * n, BATTLE_W), clamp(y + by[1] * n, BATTLE_H), `battle/${label}`); }}>
      {children}
    </button>
  );
}
const wide = (px: number) => ({ width: `${px / BATTLE_W * 100}cqw` });
function Foe({ enemy }: { enemy: EnemyEntry | undefined }) {
  const p = useProject(), art = enemy?.art, img = useImage(art?.image), w = art?.w ?? img?.width ?? 0, h = art?.h ?? img?.height ?? 0;
  if (!art || !w || !h) return <span className="no-art" style={{ ...wide(90), height: `${90 / BATTLE_W * 100}cqw` }}>{enemy?.name ?? '?'}</span>;
  return <span style={wide(w * foeScale(p, enemy, h))}><ArtImage art={{ ...art, w, h } satisfies ImageArt} /></span>;
}

export function BattleStage({ background, foes, onFoe, onHero }: { background?: string; foes: readonly { enemy?: string; at: Spot }[]; onFoe?: Move; onHero?: Move }) {
  const p = useProject(), t = useT(), when = useStore(s => s.assetsAt), { config } = p.data.battle, bg = background ?? p.data.battle.background, party = p.manifest.start.party.filter(id => p.data.actors[id]), max = p.manifest.start.maxActive;
  const heroes = partySpots(p).slice(0, max), S = BATTLE_SCREEN, slots = config.cardSlots ?? Math.max(2, Math.min(4, max, Object.keys(p.data.actors).length)), cw = config.cardW ?? S.cardW, ch = config.cardH ?? S.cardH, cy = config.cardY ?? S.cardY, x0 = BATTLE_W - 16 - slots * cw - (slots - 1) * 8, scale = config.heroScale ?? S.heroScale;
  return (
    <div className="battle-stage" role="group" aria-label={t(T.stage)} style={bg ? { backgroundImage: `url("${assetUrl(bg, when)}")` } : undefined}>
      {Array.from({ length: slots }, (_, i) => <span key={`c${i}`} className="battle-card" style={{ left: `${(x0 + i * (cw + 8)) / BATTLE_W * 100}%`, top: `${cy / BATTLE_H * 100}%`, width: `${cw / BATTLE_W * 100}%`, height: `${ch / BATTLE_H * 100}%` }} />)}
      {foes.map((f, i) => { const e = f.enemy ? p.data.enemies[f.enemy] : undefined; return <Standing key={`f${i}`} at={f.at} label={f.enemy ? nameOf(p, 'enemy', f.enemy) : `${i + 1}`} onMove={onFoe && ((x, y, key) => { onFoe(i, x, y, key); })}><Foe enemy={e} /></Standing>; })}
      {heroes.map((at, i) => {
        const id = party[i] as string | undefined, art = id ? characterArt(p, p.data.actors[id].character, 'left') : null;
        if (!id && !onHero) return null;
        return <Standing key={`h${i}`} hero at={at} label={id ? p.data.actors[id].name : `${i + 1}`} onMove={onHero && ((x, y, key) => { onHero(i, x, y, key); })}>{art ? <span style={wide(art.w! * scale)}><ArtImage art={art} still /></span> : <span className="no-art" style={{ ...wide(64), height: `${64 / BATTLE_W * 100}cqw` }}>{i + 1}</span>}</Standing>;
      })}
    </div>
  );
}
