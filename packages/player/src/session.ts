// Lo que comparten las escenas mientras se juega: el proyecto, la partida, los ajustes del jugador, el sonido y las ranuras.
import { aliasPattern, type Bundle, type Project } from '@tenfold-studio/core';
import { buildCatalog, textPatch } from '@tenfold-studio/core/runtime';
import type Phaser from 'phaser';
import { SoundEngine } from 'tenfold-engine/audio/sound';
import { seeded, setBattleCatalog } from 'tenfold-engine/battle/battle';
import { createBestiary, type Bestiary } from 'tenfold-engine/battle/bestiary';
import { Pad } from 'tenfold-engine/input/gamepad';
import { createSettings, type Settings } from 'tenfold-engine/platform/settings';
import { bool, int, isRecord, oneOf } from 'tenfold-engine/save/sanitize';
import { createSaveSlots, dirtyTracker, type SaveSlots } from 'tenfold-engine/save/slots';
import { setLocale } from 'tenfold-engine/text/locale';
import { Save, type SaveData } from '@tenfold-studio/core/save';
import { texts, type Text } from './text';

/** Carpeta del proyecto, vista desde la página: igual en el editor, en la web y en la app de escritorio. */
export const PROJECT_URL = 'project/';
export const assetUrl = (path: string) => `${PROJECT_URL}assets/${path.split('/').map(encodeURIComponent).join('/')}`;
/** Ranura del autoguardado. */
export const AUTO_SLOT = 0;

const BUTTONS = ['auto', 'keys', 'xbox', 'ps', 'nintendo'] as const;
export type Prefs = Project['data']['options']['defaults'] & { buttons: (typeof BUTTONS)[number] };

export class Session {
  readonly project: Project;
  readonly text: Text;
  readonly settings: Settings<Prefs>;
  readonly sound: SoundEngine;
  readonly slots: SaveSlots<SaveData>;
  readonly dirty: ReturnType<typeof dirtyTracker>;
  readonly book: Bestiary;
  readonly rng: () => number;
  readonly cheats = { noEncounters: false, noclip: false };
  save: Save;
  game!: Phaser.Game;

  constructor(readonly bundle: Bundle, seed: number) {
    const p = this.project = bundle.project, { data, manifest } = p, a = data.audio;
    setBattleCatalog(buildCatalog(p));
    setLocale(manifest.language, textPatch(p));
    this.text = texts(manifest.language);
    this.rng = seeded(seed);
    this.save = Save.fresh(p);

    const defaults: Prefs = { ...data.options.defaults, buttons: 'auto' };
    // Una vista previa no toca los ajustes ni las partidas de quien juega.
    const store = bundle.preview ? `${manifest.id}~preview` : manifest.id;
    this.settings = createSettings(`${store}.settings`, defaults, v => {
      const r = isRecord(v) ? v : {}, d = defaults, vol = (k: 'master' | 'music' | 'sfx') => int(r[k], 0, 10, d[k]);
      return { master: vol('master'), music: vol('music'), sfx: vol('sfx'), mute: bool(r.mute, d.mute), run: bool(r.run, d.run), shake: bool(r.shake, d.shake), ambient: bool(r.ambient, d.ambient), fps: int(r.fps, 0, 1000, d.fps), fpsCounter: bool(r.fpsCounter, d.fpsCounter), buttons: oneOf(BUTTONS, r.buttons, d.buttons) };
    });
    const pad = () => { Pad.force = this.settings.data.buttons; };
    pad(); this.settings.onChange(pad);

    this.sound = new SoundEngine({
      music: Object.fromEntries(Object.entries(a.music).map(([k, t]) => [k, { ...t, url: assetUrl(t.url) }])),
      sfx: Object.fromEntries(Object.entries(a.sfx).map(([k, f]) => [k.toLowerCase(), assetUrl(f)])),
      zones: a.zones, zoneAliases: a.zoneAliases, preloadZones: a.preloadZones, sfxAliases: a.sfxAliases.flatMap(([re, to]): [RegExp, string][] => { const found = aliasPattern(re); return found ? [[found, to.toLowerCase()]] : []; }),
      musicVol: a.volume.music, masterVol: a.volume.master, settings: this.settings,
    });

    const manual = Array.from({ length: manifest.save.slots }, (_, i) => i + 1);
    this.slots = createSaveSlots({ prefix: `${store}.save.`, slots: manifest.save.autosave ? [AUTO_SLOT, ...manual] : manual, ...(manifest.save.autosave ? { autoSlot: AUTO_SLOT } : {}) });
    this.dirty = dirtyTracker(() => JSON.stringify({ ...this.save.toJSON(), time: 0 }));
    this.book = createBestiary({ troops: Object.fromEntries(Object.entries(data.troops).map(([id, t]) => [id, { members: t.members.map(m => m.enemy) }])) });
  }

  /** Un sonido de la interfaz o del combate: el que eligió el juego o, si no eligió, el del motor con ese nombre. */
  se(id: string) { this.sound.se(this.project.data.audio.ui[id] || id); }
  /** Música de un momento (título, combate…); sin una elegida, se queda la que haya. */
  cue(name: keyof Project['data']['audio']['cues'], how: 'play' | 'push' = 'play') {
    const track = this.project.data.audio.cues[name];
    if (track) { if (how === 'push') this.sound.push(track); else this.sound.bgm(track); }
    return !!track;
  }

  write(slot: number): boolean {
    const ok = this.slots.write(slot, this.save.toJSON());
    if (ok) this.dirty.mark();
    return ok;
  }
  load(slot: number): boolean {
    const info = this.slots.read(slot);
    if (!info) return false;
    this.save = Save.fromJSON(this.project, info.data);
    this.dirty.mark();
    return true;
  }
}

let current: Session | null = null;
export const setSession = (s: Session) => { current = s; };
export function session(): Session {
  if (!current) throw new Error('El juego todavía no empezó');
  return current;
}
