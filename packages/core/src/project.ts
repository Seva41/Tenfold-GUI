// El proyecto: lo que el editor guarda en una carpeta y el reproductor lee. Donde el motor ya tiene un tipo se usa ese tal
// cual, más lo que en un juego escrito a mano sería código (arte de cada uno, fórmulas, textos con huecos, menús).
//
//   tenfold.json             el manifiesto (`Manifest`)
//   data/<documento>.json    un archivo por cada clave de `ProjectData`
//   maps/map<id>.json        el mapa en formato de Tiled, con sus datos (.meta.json) y sus eventos (.events.json)
//   assets/…  plugins/…      archivos del juego y código propio
import type { ActorDef, EnemyDef, ItemDef, SkillDef } from 'tenfold-engine/battle/types';
import type { BattleRules, StatusDef } from 'tenfold-engine/battle/rules';
import type { Cond, Dir, EventPage, MapEvent, MapMeta } from 'tenfold-engine/events/dsl';
import type { SpriteLayout } from 'tenfold-engine/map/actor';
import type { AmbientData } from 'tenfold-engine/map/ambient';
import type { BattleSceneConfig } from 'tenfold-engine/scenes/battle';
import type { Track } from 'tenfold-engine/audio/sound';
import type { UiTheme } from 'tenfold-engine/ui/theme';
import type { MapSceneConfig } from 'tenfold-engine/scenes/map';
import type { AnyCmd, PlayerCmd, PluginCmd } from './descriptors/events';
import type { SongEntry } from './song';
import type { Expr } from './formula';

/** Versión del formato que escribe este editor (migrate.ts sube los proyectos viejos). */
export const FORMAT_VERSION = 1;

/** Todo lo de `T` puede faltar, también adentro. */
export type Patch<T> = { [K in keyof T]?: T[K] extends readonly unknown[] | ((...a: never[]) => unknown) ? T[K] : T[K] extends object ? Patch<T[K]> : T[K] };

export interface StartPoint { map: number; x: number; y: number; dir: Dir }

export interface Manifest {
  formatVersion: number;
  /** Identifica las partidas guardadas y la app exportada: no cambiarlo cuando el juego ya se publicó. */
  id: string;
  name: string;
  version: string;
  author: string;
  /** Ícono de la app y de la pestaña, en `assets/`. Sin uno, va el de fábrica. */
  icon?: string;
  /** Idioma de los textos que pone el motor. */
  language: 'es' | 'en';
  screen: { width: number; height: number; background: string; pixelArt: boolean };
  start: StartPoint & {
    party: string[];
    gold: number;
    items: Record<string, number>;
    /** Integrantes que pelean a la vez. */
    maxActive: number;
    /** Lo primero que se lee en una partida nueva. */
    intro?: string;
  };
  save: { slots: number; autosave: boolean };
  /** Plugins encendidos, en orden de carga. */
  plugins: string[];
}

// ---------- Datos ----------

/** Un personaje de una hoja: la fila (y el bloque, si la hoja trae varios a lo ancho) y si es un objeto. */
export interface CharacterArt {
  image: string;
  row: number;
  /** Columna, en bloques de `cuadros por dirección × 4`. */
  block?: number;
  /** Cofre, palanca…: sin sombra y no gira hacia el jugador. */
  object?: boolean;
}

/** Una imagen, o un rectángulo de ella. */
export interface ImageArt { image: string; x?: number; y?: number; w?: number; h?: number; frames?: number; fps?: number; scale?: number }

export interface GraphicsData {
  /** Lado de una casilla (px). */
  tile: number;
  /** Tamaño de un cuadro de personaje. */
  frame: { w: number; h: number };
  layout: Partial<Omit<SpriteLayout, 'tile'>>;
  characters: Record<string, CharacterArt>;
  /** Sombra bajo los personajes (sin esto, ninguna; `''` dibuja una de fábrica). */
  shadow?: string;
  /** Caras para los diálogos. Una que falte usa el personaje con el mismo nombre, ampliado. */
  faces: Record<string, ImageArt>;
  /** Íconos de comandos, elementos, estados y objetos, por nombre. */
  icons: Record<string, ImageArt>;
  /** Hoja de piezas del ambiente (ondas, hojas, copos…) y nube propias, en el mismo orden que las de fábrica. */
  ambient?: { sheet?: string; cloud?: string };
}

export interface ActorEntry extends ActorDef {
  /** Personaje del mapa y del combate. */
  character: string;
  face?: string;
  /** Lo que trae puesto al unirse (espacio → objeto). */
  equipment?: Record<string, string>;
}
export interface EnemyEntry extends EnemyDef { art?: ImageArt }
export interface ItemEntry extends ItemDef { icon?: string; /** Color del nombre en las listas. */ color?: string }
export interface TroopEntry {
  name: string;
  members: { enemy: string; /** Dónde se para, en la pantalla de 1152×648. */ x?: number; y?: number }[];
  /** Fondo y música propios de este combate. */
  background?: string;
  music?: string;
}
/** Un estado con sus mensajes como plantillas (`{name} duerme.`). */
export interface StatusEntry extends Omit<StatusDef, 'skip'> { skip?: string; color?: string }
export interface ElementEntry { name: string; color: string }

/** Las reglas del motor, con las funciones escritas como fórmulas y los textos como plantillas. */
export type RulesData = Partial<Omit<BattleRules, 'damageBase' | 'shieldOf' | 'text'>> & {
  damageBase?: Expr;
  shieldOf?: Expr;
  text?: Partial<Record<keyof BattleRules['text'], string>>;
};

export interface ProgressionData {
  maxLevel: number;
  /** Con `level`. */
  expToNext: Expr;
  slots: { id: string; name: string }[];
  /** Estadísticas de los enemigos a cada nivel, antes de sus multiplicadores (con `level`). */
  enemyStats: Record<'hp' | 'mp' | 'atk' | 'def' | 'mag' | 'res' | 'agi', Expr>;
  enemyExp: Expr;
  enemyGold: Expr;
  /** Nivel de los enemigos comunes donde el mapa no dice otro (con `level`, el promedio del equipo, y `map`). */
  zoneLevel: Expr;
  statNames: Partial<Record<'hp' | 'mp' | 'atk' | 'def' | 'mag' | 'res' | 'agi', string>>;
}

export interface TilesetEntry {
  name: string;
  image: string;
  tile: number;
  columns: number;
  count: number;
  /** Borde de la imagen y espacio entre tiles (px), en las hojas que los traen. */
  margin?: number;
  spacing?: number;
  /** Lo que una casilla hereda al pintar con cada tile. */
  props: Record<string, TileProps>;
  /** Pinceles de 47 piezas: la esquina de la plantilla en el tileset. */
  autotiles?: { name: string; col: number; row: number; background?: [number, number, number] }[];
}
/** `solid` en 0 deja pasar aunque la capa de abajo bloquee (un puente sobre el agua); sin valor, no opina. */
export interface TileProps { solid?: number; counter?: boolean; region?: number; brush?: boolean; above?: boolean; ambient?: string }

export interface AudioData {
  music: Record<string, Track>;
  zones: Record<string, string[]>;
  zoneAliases: Record<string, string>;
  sfx: Record<string, string>;
  /** Patrón (expresión regular) → efecto. */
  sfxAliases: [string, string][];
  preloadZones: string[];
  volume: { music: number; master: number };
  /** Música de cada momento. */
  cues: { title?: string; battle?: string; boss?: string; victory?: string; credits?: string };
  /** Sonido de la interfaz y del combate → efecto. */
  ui: Record<string, string>;
  /** Canciones escritas en el compositor (audio/compose). */
  songs: Record<string, SongEntry>;
}

export type MenuEntryId = 'items' | 'equip' | 'formation' | 'status' | 'bestiary' | 'travel' | 'options' | 'save' | 'load' | 'title' | 'close';
export interface InterfaceData {
  theme: Patch<Omit<UiTheme, 'sound'>>;
  menu: { id: MenuEntryId; label: string; cond?: Cond }[];
  itemTabs: { name: string; kinds: string[]; empty: string }[];
  /** Filas del menú de opciones, en orden. */
  options: OptionId[];
  zoneBanner: boolean;
  /** Integrantes que no salen de la formación. */
  fixed: string[];
}
export type OptionId = 'master' | 'music' | 'sfx' | 'mute' | 'run' | 'shake' | 'ambient' | 'fps' | 'fpsCounter' | 'buttons' | 'fullscreen';

export interface TitleData {
  image?: string;
  background: string;
  font?: string;
  nameColor?: string;
  versionColor?: string;
  nameY?: number;
  showName: boolean;
  menu?: { width?: number; bottom?: number };
  /** Presentaciones propias, antes de la del motor. */
  splashes: { image: string; ms: number; background: string }[];
  engine: { style: 'logo' | 'seal' | 'none'; ms: number };
}

export interface CreditsData {
  styles: Record<string, { size: number; color: string; font?: string; bold?: boolean; gap?: number; image?: string; scale?: number }>;
  lines: ([style: string, text: string] | 'gap')[];
  speed?: number;
}

export interface TutorialEntry { title: string; lines: string[] }

export interface BattleData {
  config: Patch<BattleSceneConfig>;
  background?: string;
  /** Dónde se paran los enemigos según cuántos son: `[[x, y], …]` por cantidad, y con jefe. */
  slots?: { common?: [number, number][][]; boss?: [number, number][] };
  /** Efectos: la animación de cada nombre (`fx_<nombre>` en el motor). */
  fx: Record<string, ImageArt>;
  /** Lección del combate → tutorial. */
  lessons: Record<string, string>;
  /** Lo que pasa al perder un combate en que no se puede perder. */
  onDefeat: { mode: 'heal' | 'title'; text?: string };
}

/** Sucesos y dibujos de una cinemática (scenes/cutaway). Los valores aceptan fórmulas con `t`, `u`, `p`, `k`, `w` y `h`. */
export interface CutawayEntry {
  name: string;
  map: number;
  view: [number, number];
  end: number;
  size?: [number, number];
  blocks?: number[];
  breakAt?: number;
  gloom?: Expr;
  shapes: CutawayShape[];
  cues: CutawayCue[];
}
export type ShapeKind = 'rect' | 'line' | 'blob' | 'puff' | 'rock' | 'shockwave' | 'pool' | 'glint' | 'stamp';
export interface CutawayShape {
  kind: ShapeKind;
  layer: 'floor' | 'air';
  from: number;
  to: number;
  /** Copias (cada una con su `k`). */
  count?: number;
  /** Colores: uno, o tres tonos de claro a oscuro para humo, roca y onda. */
  colors: [number, number, number][];
  /** Posición (px del mapa), medidas y opacidad; qué usa cada dibujo está en su descriptor. */
  values: Record<string, Expr>;
  stamp?: { rows: string[]; pal: Record<string, [number, number, number]> };
}
export type CutawayCue = { at: number } & (
  | { do: 'balloon'; who: [number, number]; text: string }
  | { do: 'look'; who: [number, number]; dir: Dir }
  | { do: 'hop'; who: [number, number] }
  | { do: 'slide'; who: [number, number]; dx: number; dy: number; ms: number }
  | { do: 'jolt'; ms: number; strength: number }
  | { do: 'flash'; ms: number }
  | { do: 'sound'; name: string }
);

export interface TextsData {
  /** Textos del motor cambiados: ruta en `UiText` (`options.title`) → texto o plantilla. */
  ui: Record<string, string>;
}

export interface OptionsData {
  /** Ajustes con que empieza el jugador. */
  defaults: { master: number; music: number; sfx: number; mute: boolean; run: boolean; shake: boolean; ambient: boolean; fps: number; fpsCounter: boolean };
  fpsChoices: number[];
  /** Movimiento en el mapa. */
  map: Partial<Pick<MapSceneConfig, 'zoom' | 'walkMs' | 'runMs' | 'slideMs' | 'wanderMs' | 'iceRegion' | 'fadeInMs' | 'fadeMs' | 'balloonFont'>>;
  /** Cuánto cuenta un paso en la maleza para los combates al azar. */
  brushStep: number;
  /** Teclas por acción (nombres de `Phaser.Input.Keyboard.KeyCodes`); lo que falte queda como en el motor. */
  keys: Record<string, string[]>;
  /** Menú de depuración con F9 al jugar desde el editor. */
  debug: boolean;
  /** Ajustes de cada plugin que no son los de fábrica. */
  plugins?: Record<string, Record<string, unknown>>;
}

export interface WorldData {
  /** Mapa que hace de mapa mundi en el menú de viaje (0: ninguno). */
  map: number;
}

export interface CommonEvent { name: string; cmds: AnyCmd[] }

/** Los documentos de `data/`. */
export interface ProjectData {
  actors: Record<string, ActorEntry>;
  skills: Record<string, SkillDef>;
  enemies: Record<string, EnemyEntry>;
  troops: Record<string, TroopEntry>;
  items: Record<string, ItemEntry>;
  statuses: Record<string, StatusEntry>;
  elements: Record<string, ElementEntry>;
  rules: RulesData;
  progression: ProgressionData;
  battle: BattleData;
  graphics: GraphicsData;
  tilesets: Record<string, TilesetEntry>;
  audio: AudioData;
  interface: InterfaceData;
  title: TitleData;
  credits: CreditsData;
  tutorials: Record<string, TutorialEntry>;
  cutaways: Record<string, CutawayEntry>;
  common: Record<string, CommonEvent>;
  texts: TextsData;
  options: OptionsData;
  world: WorldData;
}
export type DocName = keyof ProjectData;

// ---------- Mapas ----------

export interface TiledProperty { name: string; type: string; value: unknown }
export interface TiledLayer {
  id: number; name: string; type: 'tilelayer'; width: number; height: number; x: number; y: number; opacity: number; visible: boolean;
  /** Tile global por casilla (0: vacío), con los bits de volteo de Tiled. */
  data: number[];
  properties?: TiledProperty[];
}
export interface TiledTilesetRef {
  firstgid: number; name: string; image: string; imagewidth: number; imageheight: number; tilewidth: number; tileheight: number;
  tilecount: number; columns: number; margin: number; spacing: number;
}
/** Un mapa de Tiled ortogonal con sus tilesets adentro: lo que Phaser carga con `tilemapTiledJSON`. */
export interface TiledMap {
  type: 'map'; version: string; orientation: 'orthogonal'; renderorder: 'right-down'; infinite: false;
  width: number; height: number; tilewidth: number; tileheight: number; nextlayerid: number; nextobjectid: number;
  layers: TiledLayer[]; tilesets: TiledTilesetRef[];
  [extra: string]: unknown;
}
export type GameEvent = MapEvent<PlayerCmd | PluginCmd>;
export type GamePage = EventPage<PlayerCmd | PluginCmd>;
export interface MetaDoc extends MapMeta {
  ambient?: AmbientData;
  /** Fondo de combate de este mapa. */
  battleback?: string;
  /** Carpeta en la lista de mapas y orden. */
  folder?: string;
  order?: number;
}
export interface MapDoc { tiled: TiledMap; meta: MetaDoc; events: GameEvent[] }

/** Un comando propio de un plugin, con los campos que el editor muestra. */
export interface PluginCommand { label: string; icon?: string; summary?: string; help?: string; fields: Record<string, unknown> }
export interface PluginManifest { id: string; name: string; version: string; description?: string; main: string; commands: Record<string, PluginCommand>; settings?: Record<string, unknown> }

export interface Project {
  manifest: Manifest;
  data: ProjectData;
  maps: Record<number, MapDoc>;
  plugins: Record<string, PluginManifest>;
}

/** Los ids de los mapas, en el orden de la lista. */
export const mapIds = (p: Pick<Project, 'maps'>): number[] => Object.keys(p.maps).map(Number)
  .sort((a, b) => (p.maps[a].meta.order ?? a) - (p.maps[b].meta.order ?? b) || a - b);
