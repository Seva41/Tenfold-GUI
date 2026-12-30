// Los demás documentos del proyecto (progresión, gráficos, sonido, interfaz, título, cinemáticas…) descritos para el
// editor. `DOCS` dice qué forma tiene cada archivo de `data/`: una ficha suelta o un registro de fichas por id.
import type { BattleSceneConfig } from 'tenfold-engine/scenes/battle';
import { DEFAULT_THEME } from 'tenfold-engine/ui/theme';
import { f, l, type Field, type Fields, type FieldsOf, type L, type Option, type RefKind } from '../fields';
import type {
  AudioData, BattleData, CommonEvent, CreditsData, CutawayCue, CutawayEntry, CutawayShape, DocName, GraphicsData, InterfaceData, Manifest, MenuEntryId, MetaDoc,
  OptionId, OptionsData, ProgressionData, ShapeKind, TilesetEntry, TitleData, TutorialEntry,
} from '../project';
import { ACTOR_FIELDS, ELEMENT_FIELDS, ENEMY_FIELDS, IMAGE_FIELDS, ITEM_FIELDS, ITEM_KINDS, RULE_FIELDS, SKILL_FIELDS, STAT_LABELS, STATUS_FIELDS, TROOP_FIELDS } from './battle';
import { BATTLE_SCREEN, FX_NAMES } from './screen';

const opt = (value: string | number, es: string, en: string): Option => ({ value, label: l(es, en) });
const ms = (es: string, en: string, init: number, o: { advanced?: boolean; optional?: boolean } = {}): Field => f.int(l(es, en), init, { unit: 'ms', min: 0, ...o });
const X = l('Columna', 'Column'), Y = l('Fila', 'Row');

export const MANIFEST_FIELDS = {
  formatVersion: f.internal(1),
  id: f.text(l('Identificador', 'Identifier'), { advanced: true, help: l('Identifica la app y sus partidas guardadas. No lo cambies después de publicar el juego.', 'Identifies the app and its saved games. Don’t change it after publishing the game.') }),
  name: f.text(l('Nombre del juego', 'Game name')),
  version: f.text(l('Versión', 'Version')),
  author: f.text(l('Autor', 'Author')),
  icon: f.ref(l('Ícono', 'Icon'), 'image', { optional: true, help: l('Ícono del juego exportado. Usa una imagen cuadrada. Las pequeñas se amplían.', 'The icon of the exported game. Use a square image. Small ones are scaled up.') }),
  language: f.choice(l('Idioma de los menús', 'Menu language'), [opt('es', 'Español', 'Spanish'), opt('en', 'Inglés', 'English')]),
  screen: f.object(l('Pantalla', 'Screen'), {
    width: f.int(l('Ancho', 'Width'), 960, { unit: 'px', min: 320, max: 3840 }), height: f.int(l('Alto', 'Height'), 540, { unit: 'px', min: 240, max: 2160 }),
    background: f.color(l('Color de los bordes', 'Border color'), 'css', '#000000', { advanced: true }), pixelArt: f.bool(l('Pixel art (sin suavizar)', 'Pixel art (no smoothing)'), true),
  } satisfies FieldsOf<Manifest['screen']>),
  start: f.object(l('Partida nueva', 'New game'), {
    map: f.ref(l('Mapa inicial', 'Starting map'), 'map', { init: 1 }), x: f.int(X, 1, { min: 0 }), y: f.int(Y, 1, { min: 0 }), dir: f.dir(l('Mirando a', 'Facing')),
    party: f.refs(l('Equipo inicial', 'Starting party'), 'actor'), gold: f.int(l('Dinero', 'Money'), 0, { min: 0 }),
    items: f.record(l('Objetos', 'Items'), 'item', f.int(l('Cantidad', 'Amount'), 1, { min: 0 })),
    maxActive: f.int(l('Máximo de personajes en combate', 'Maximum characters in battle'), 4, { min: 1, max: 4 }),
    intro: f.rich(l('Texto al empezar', 'Opening text'), { optional: true }),
  } satisfies FieldsOf<Manifest['start']>),
  save: f.object(l('Partidas guardadas', 'Saved games'), { slots: f.int(l('Ranuras', 'Slots'), 3, { min: 1, max: 9 }), autosave: f.bool(l('Autoguardado al cambiar de mapa', 'Autosave when changing maps'), true) } satisfies FieldsOf<Manifest['save']>),
  plugins: f.internal([]),
} as const satisfies FieldsOf<Manifest>;

const statFormulas = Object.fromEntries(Object.entries(STAT_LABELS).map(([k, label]) => [k, f.formula(label, ['level'], 1)])) as Fields;
export const PROGRESSION_FIELDS = {
  maxLevel: f.int(l('Nivel máximo', 'Maximum level'), 50, { min: 1, max: 999 }),
  expToNext: f.formula(l('Experiencia para subir de nivel', 'Experience to the next level'), ['level'], '20 + level * 15'),
  slots: f.list(l('Espacios de equipo', 'Equipment slots'), { id: f.choice(l('Tipo de objeto', 'Item type'), ITEM_KINDS.filter(k => k.value !== 'item' && k.value !== 'key')), name: f.text(l('Nombre', 'Name')) }),
  statNames: f.object(l('Nombres de las estadísticas', 'Stat names'), Object.fromEntries(Object.entries(STAT_LABELS).map(([k, label]) => [k, f.text(label, { optional: true })])), { advanced: true }),
  enemyStats: f.object(l('Estadísticas de los enemigos por nivel', 'Enemy stats by level'), statFormulas),
  enemyExp: f.formula(l('Experiencia que da un enemigo', 'Experience an enemy gives'), ['level', 'rank'], '6 + level * 4'),
  enemyGold: f.formula(l('Dinero que da un enemigo', 'Money an enemy gives'), ['level', 'rank'], '3 + level * 2'),
  zoneLevel: f.formula(l('Nivel de los enemigos si el mapa no lo define', 'Enemy level when the map doesn’t set one'), ['level', 'map'], 1),
} as const satisfies FieldsOf<ProgressionData>;

const point = (es: string, en: string): Field => f.numbers(l(es, en), { length: 2, labels: [l('x', 'x'), l('y', 'y')] });
const C = (es: string, en: string, init: string): Field => f.color(l(es, en), 'css', init, { optional: true });
const N = (es: string, en: string, init: number): Field => f.color(l(es, en), 'number', init, { optional: true });
/** Cuándo ofrece el combate un tutorial. También `status_<estado>`, la primera vez que alguien lo sufre. */
export const LESSONS = [
  opt('battle', 'El primer combate', 'The first battle'), opt('boss', 'El primer jefe', 'The first boss'), opt('weakness', 'Al descubrir una debilidad', 'On finding a weakness'), opt('break', 'Al romper a un enemigo', 'On breaking an enemy'),
  opt('charge', 'Al anunciarse un ataque cargado', 'On a charged attack'), opt('buffs', 'Al recibir la primera mejora', 'On the first buff'), opt('fallen', 'Cuando cae alguien', 'When someone falls'),
  opt('status_poison', 'Al sufrir veneno', 'On poison'), opt('status_sleep', 'Al sufrir sueño', 'On sleep'), opt('status_mute', 'Al sufrir mudez', 'On silence'), opt('status_stun', 'Al sufrir aturdimiento', 'On stun'),
] as const;

const B = BATTLE_SCREEN, size = (es: string, en: string, init: number, o: { min?: number; max?: number } = {}): Field => f.int(l(es, en), init, { optional: true, unit: 'px', min: 1, ...o });
/** La pantalla de combate, medida para 1152×648. */
export const BATTLE_CONFIG_FIELDS = {
  heroScale: f.int(l('Escala del equipo', 'Party scale'), B.heroScale, { optional: true, min: 1, max: 12 }),
  rankHeight: f.object(l('Alto de los enemigos', 'Enemy height'), { common: size('Común', 'Common', B.rankHeight.common), mini: size('Mini-jefe', 'Mini-boss', B.rankHeight.mini), boss: size('Jefe', 'Boss', B.rankHeight.boss), final: size('Jefe final', 'Final boss', B.rankHeight.final) }, { help: l('Los dibujos se amplían en múltiplos enteros hasta acercarse a este alto.', 'Artwork is scaled in whole multiples until it gets close to this height.') }),
  colors: f.object(l('Colores', 'Colors'), {
    panel: N('Paneles', 'Panels', B.colors.panel), panel2: N('Paneles, segundo tono', 'Panels, second tone', B.colors.panel2), line: N('Bordes', 'Borders', B.colors.line), accent: N('Acento', 'Accent', B.colors.accent), select: N('Elegido', 'Selected', B.colors.select),
    hp: N('Vida', 'HP', B.colors.hp), hpMid: N('Vida a medias', 'HP, medium', B.colors.hpMid), hpLow: N('Vida baja', 'HP, low', B.colors.hpLow), mp: N('Magia', 'MP', B.colors.mp),
    shield: N('Escudo', 'Shield', B.colors.shield), broken: N('Roto', 'Broken', B.colors.broken), charge: N('Ataque cargado', 'Charged attack', B.colors.charge),
  } satisfies FieldsOf<BattleSceneConfig['colors']>),
  font: f.text(l('Letra', 'Font'), { optional: true, advanced: true, placeholder: l('Trebuchet MS', 'Trebuchet MS') }),
  cardSlots: f.int(l('Espacios reservados para tarjetas', 'Reserved card slots'), B.cardSlots, { optional: true, min: 1, max: 4, advanced: true, placeholder: l('Según el equipo', 'Based on the party') }),
  cardY: { ...size('Tarjetas: desde arriba', 'Cards: from the top', B.cardY), advanced: true }, cardH: { ...size('Tarjetas: alto', 'Cards: height', B.cardH), advanced: true }, cardW: { ...size('Tarjetas: ancho', 'Cards: width', B.cardW), advanced: true }, plateW: { ...size('Placa de un enemigo: ancho', 'Enemy plate: width', B.plateW), advanced: true },
  // Los colores salen de los elementos y los estados; dónde pisa cada uno se arrastra en la pantalla.
  elementColor: f.internal(), statusColor: f.internal(), partyFeet: f.internal(),
} as const satisfies FieldsOf<BattleSceneConfig>;

export const BATTLE_FIELDS = {
  background: f.ref(l('Fondo', 'Background'), 'battleback', { optional: true }),
  onDefeat: f.object(l('Al perder', 'On defeat'), { mode: f.choice(l('Qué pasa', 'What happens'), [opt('heal', 'El equipo se recupera y sigue', 'The party recovers and goes on'), opt('title', 'Vuelve al título', 'Back to the title')]), text: f.rich(l('Texto', 'Text'), { optional: true }) }),
  lessons: f.record(l('Tutoriales del combate', 'Battle tutorials'), 'text', f.ref(l('Tutorial', 'Tutorial'), 'tutorial'), { known: LESSONS }),
  fx: f.record(l('Efectos visuales', 'Visual effects'), 'text', f.object(l('Animación', 'Animation'), IMAGE_FIELDS), { known: FX_NAMES }),
  // Dónde se para cada uno se arrastra en la pantalla de combate.
  slots: f.internal(), config: f.object(l('Aspecto', 'Look'), BATTLE_CONFIG_FIELDS),
} as const satisfies FieldsOf<BattleData>;

export const CHARACTER_FIELDS: Fields = {
  image: f.ref(l('Hoja', 'Sheet'), 'image'), row: f.int(l('Fila', 'Row'), 0, { min: 0 }), block: f.int(l('Bloque a lo ancho', 'Block across'), 0, { min: 0, optional: true, advanced: true }),
  object: f.bool(l('Es un objeto (sin sombra, no gira)', 'Is an object (no shadow, doesn’t turn)'), false, { optional: true }),
};
export const GRAPHICS_FIELDS = {
  tile: f.int(l('Tamaño de una casilla', 'Tile size'), 16, { unit: 'px', min: 8, max: 128 }),
  frame: f.object(l('Cuadro de un personaje', 'Character frame'), { w: f.int(l('Ancho', 'Width'), 16, { unit: 'px', min: 4 }), h: f.int(l('Alto', 'Height'), 16, { unit: 'px', min: 4 }) }),
  characters: f.record(l('Personajes', 'Characters'), 'character', f.object(l('Personaje', 'Character'), CHARACTER_FIELDS)),
  faces: f.record(l('Caras', 'Faces'), 'face', f.object(l('Cara', 'Face'), IMAGE_FIELDS)),
  icons: f.record(l('Íconos', 'Icons'), 'icon', f.object(l('Ícono', 'Icon'), IMAGE_FIELDS)),
  shadow: f.ref(l('Sombra', 'Shadow'), 'image', { optional: true, advanced: true }),
  ambient: f.object(l('Ambiente', 'Ambience'), {
    sheet: f.ref(l('Hoja de piezas', 'Piece sheet'), 'image', { optional: true, help: l('Cuadros de 16×16 en el mismo orden que la hoja predeterminada: ondas, destello, hoja, copos y mariposas.', '16×16 frames in the same order as the default sheet: ripples, glint, leaf, flakes and butterflies.') }), cloud: f.ref(l('Nube', 'Cloud'), 'image', { optional: true }),
  } satisfies FieldsOf<NonNullable<GraphicsData['ambient']>>, { optional: true, advanced: true }),
  layout: f.object(l('Diseño de la hoja', 'Sheet layout'), {
    framesPerDir: f.int(l('Cuadros por dirección', 'Frames per direction'), 3, { optional: true, min: 1 }),
    lift: f.int(l('Altura sobre la sombra', 'Height over the shadow'), 0, { optional: true, unit: 'px' }), frameDy: f.int(l('Corrección vertical', 'Vertical offset'), 0, { optional: true, unit: 'px' }),
    shadowDy: f.int(l('Distancia de la sombra', 'Shadow distance'), 7, { optional: true, unit: 'px' }), dirOrder: f.internal(), depthBase: f.internal(),
  } satisfies FieldsOf<GraphicsData['layout']>, { advanced: true }),
} as const satisfies FieldsOf<GraphicsData>;

export const TILESET_FIELDS = {
  name: f.text(l('Nombre', 'Name')), image: f.ref(l('Imagen', 'Image'), 'image'),
  tile: f.internal(16), columns: f.internal(1), count: f.internal(1), margin: f.internal(), spacing: f.internal(), props: f.internal({}), autotiles: f.internal(),
} as const satisfies FieldsOf<TilesetEntry>;

const audioFile = (es: string, en: string) => f.ref(l(es, en), 'audioFile');
export const AUDIO_FIELDS = {
  music: f.record(l('Pistas', 'Tracks'), 'text', f.object(l('Pista', 'Track'), {
    url: audioFile('Archivo', 'File'), gain: f.num(l('Volumen', 'Volume'), 1, { min: 0, max: 2, step: 0.05 }),
    loopStart: f.num(l('El bucle empieza en', 'Loop starts at'), 0, { optional: true, unit: 's', min: 0, step: 0.01 }), loopEnd: f.num(l('El bucle termina en', 'Loop ends at'), 0, { optional: true, unit: 's', min: 0, step: 0.01 }),
  })),
  zones: f.record(l('Zonas', 'Zones'), 'music', f.refs(l('Pistas', 'Tracks'), 'music')),
  sfx: f.record(l('Efectos', 'Sound effects'), 'sfx', audioFile('Archivo', 'File')),
  cues: f.object(l('Música por situación', 'Music by situation'), Object.fromEntries(([['title', 'Título', 'Title'], ['battle', 'Combate', 'Battle'], ['boss', 'Jefe', 'Boss'], ['victory', 'Victoria', 'Victory'], ['credits', 'Créditos', 'Credits']] as const).map(([k, es, en]) => [k, f.ref(l(es, en), 'music', { optional: true })]))),
  ui: f.record(l('Sonidos de la interfaz', 'Interface sounds'), 'text', f.ref(l('Efecto', 'Sound effect'), 'sfx')),
  volume: f.object(l('Volumen general', 'Overall volume'), { music: f.num(l('Música', 'Music'), 0.45, { min: 0, max: 1, step: 0.05 }), master: f.num(l('General', 'Master'), 0.78, { min: 0, max: 1, step: 0.05 }) }, { advanced: true }),
  zoneAliases: f.record(l('Otros nombres de las zonas', 'Other zone names'), 'text', f.ref(l('Zona', 'Zone'), 'music'), { advanced: true }),
  preloadZones: f.refs(l('Zonas siempre cargadas', 'Zones kept loaded'), 'music', { advanced: true }),
  sfxAliases: f.internal([]), songs: f.internal({}),
} as const satisfies FieldsOf<AudioData>;

export const MENU_ENTRIES = {
  items: l('Objetos', 'Items'), equip: l('Equipo', 'Equipment'), formation: l('Formación', 'Formation'), status: l('Ficha', 'Status'), bestiary: l('Bestiario', 'Bestiary'),
  travel: l('Mapa de viaje', 'Travel map'), options: l('Opciones', 'Options'), save: l('Guardar', 'Save'), load: l('Cargar', 'Load'), title: l('Volver al título', 'Return to title'), close: l('Cerrar', 'Close'),
} as const satisfies Record<MenuEntryId, L>;
export const OPTION_ROWS = {
  master: l('Volumen general', 'Master volume'), music: l('Música', 'Music'), sfx: l('Efectos', 'Sound effects'), mute: l('Silencio', 'Mute'), run: l('Correr siempre', 'Always run'),
  shake: l('Temblor de pantalla', 'Screen shake'), ambient: l('Animaciones del entorno', 'Environment animations'), fps: l('Límite de fps', 'FPS limit'), fpsCounter: l('Contador de fps', 'FPS counter'),
  buttons: l('Botones en pantalla', 'On-screen buttons'), fullscreen: l('Pantalla completa', 'Fullscreen'),
} as const satisfies Record<OptionId, L>;
const choices = (o: Record<string, L>): Option[] => Object.entries(o).map(([value, label]) => ({ value, label }));

const T = DEFAULT_THEME;
export const THEME_FIELDS = {
  font: f.text(l('Letra', 'Font'), { optional: true, placeholder: l('Verdana', 'Verdana') }),
  size: f.int(l('Tamaño de letra', 'Font size'), T.size, { optional: true, min: 8, max: 72, unit: 'px' }), lineH: f.int(l('Alto de línea', 'Line height'), T.lineH, { optional: true, min: 8, max: 96, unit: 'px' }),
  panel: f.object(l('Paneles', 'Panels'), {
    fill: N('Fondo', 'Background', T.panel.fill), alpha: f.pct(l('Opacidad', 'Opacity'), T.panel.alpha, { optional: true }), stroke: N('Borde', 'Border', T.panel.stroke),
    strokeWidth: f.num(l('Grosor del borde', 'Border width'), T.panel.strokeWidth, { optional: true, min: 0, max: 12, unit: 'px' }), radius: f.num(l('Redondeo', 'Corner radius'), T.panel.radius, { optional: true, min: 0, max: 40, unit: 'px' }),
  } satisfies FieldsOf<typeof T.panel>, { optional: true }),
  colors: f.object(l('Colores de los textos', 'Text colors'), {
    text: C('Texto', 'Text', T.colors.text), accent: C('Cursor y quien habla', 'Cursor and speaker', T.colors.accent), dim: C('No se puede elegir', 'Not available', T.colors.dim), hint: C('Ayudas', 'Hints', T.colors.hint),
    faint: C('Notas', 'Notes', T.colors.faint), body: C('Descripciones', 'Descriptions', T.colors.body), soft: C('Rótulos', 'Labels', T.colors.soft), good: C('Mejora', 'Better', T.colors.good), bad: C('Empeora', 'Worse', T.colors.bad), info: C('Elegido', 'Picked', T.colors.info),
  } satisfies FieldsOf<typeof T.colors>, { optional: true }),
  fill: f.object(l('Rellenos', 'Fills'), {
    select: N('Resaltado', 'Highlighted', T.fill.select), selectIdle: N('Resaltado sin foco', 'Highlighted, no focus', T.fill.selectIdle), card: N('Tarjeta', 'Card', T.fill.card), line: N('Líneas', 'Lines', T.fill.line),
    edge: N('Borde apagado', 'Idle border', T.fill.edge), track: N('Fondo de las barras', 'Bar background', T.fill.track), good: N('Puesto', 'Worn', T.fill.good), info: N('Elegido', 'Picked', T.fill.info),
  } satisfies FieldsOf<typeof T.fill>, { optional: true, advanced: true }),
  shade: f.pct(l('Oscurecimiento detrás de los menús', 'Dimming behind menus'), T.shade, { optional: true }),
  cursor: f.text(l('Cursor', 'Cursor'), { init: T.cursor, optional: true, max: 3 }), more: f.text(l('Indicador de «continuar»', '“Continue” indicator'), { init: T.more, optional: true, max: 3 }),
  dialog: f.object(l('Cuadro de diálogo', 'Dialogue box'), {
    height: f.int(l('Alto', 'Height'), T.dialog.height, { optional: true, unit: 'px', min: 40 }), margin: f.int(l('Margen', 'Margin'), T.dialog.margin, { optional: true, unit: 'px', min: 0 }),
    lines: f.int(l('Líneas', 'Lines'), T.dialog.lines, { optional: true, min: 1, max: 10 }), faceWidth: f.int(l('Ancho de la cara', 'Face width'), T.dialog.faceWidth, { optional: true, unit: 'px', min: 0 }), shade: f.pct(l('Oscurecimiento', 'Dimming'), T.dialog.shade, { optional: true }),
  } satisfies FieldsOf<typeof T.dialog>, { optional: true }),
  list: f.object(l('Listas', 'Lists'), { rows: f.int(l('Filas a la vista', 'Visible rows'), T.list.rows, { optional: true, min: 2, max: 20 }), minWidth: f.int(l('Ancho mínimo', 'Minimum width'), T.list.minWidth, { optional: true, unit: 'px', min: 80 }) } satisfies FieldsOf<typeof T.list>, { optional: true, advanced: true }),
  toastMs: ms('Duración de los avisos', 'Notification duration', T.toastMs, { optional: true, advanced: true }),
} as const satisfies FieldsOf<InterfaceData['theme']>;

export const INTERFACE_FIELDS = {
  theme: f.object(l('Aspecto', 'Look'), THEME_FIELDS),
  menu: f.list(l('Menú principal', 'Main menu'), { id: f.choice(l('Entrada', 'Entry'), choices(MENU_ENTRIES)), label: f.text(l('Texto', 'Text')), cond: f.is('cond', l('Solo si', 'Only if'), { optional: true, advanced: true }) }),
  itemTabs: f.list(l('Pestañas del inventario', 'Inventory tabs'), { name: f.text(l('Nombre', 'Name')), kinds: f.internal([]), empty: f.text(l('Si está vacía', 'When empty')) }, { advanced: true }),
  options: f.list(l('Menú de opciones', 'Options menu'), {}, {}),
  zoneBanner: f.bool(l('Mostrar el nombre del lugar al entrar', 'Show the place name on entry'), true),
  fixed: f.refs(l('Siempre en el equipo activo', 'Always in the active party'), 'actor'),
} as const satisfies FieldsOf<InterfaceData>;

export const TITLE_FIELDS = {
  image: f.ref(l('Imagen de fondo', 'Background image'), 'image', { optional: true }), background: f.color(l('Color de fondo', 'Background color'), 'css', '#0b1020'),
  showName: f.bool(l('Mostrar el nombre del juego', 'Show the game’s name'), true), nameColor: C('Color del nombre', 'Name color', '#ffe066'), versionColor: C('Color de la versión', 'Version color', '#9aa4b8'),
  font: f.text(l('Letra', 'Font'), { optional: true, placeholder: l('Georgia', 'Georgia') }), nameY: f.pct(l('Posición vertical del nombre', 'Vertical position of the name'), 0.3, { optional: true }),
  menu: f.object(l('Menú', 'Menu'), { width: f.int(l('Ancho', 'Width'), 320, { optional: true, unit: 'px' }), bottom: f.int(l('Borde inferior', 'Bottom edge'), 496, { optional: true, unit: 'px' }) }, { optional: true, advanced: true }),
  splashes: f.list(l('Presentaciones', 'Splash screens'), { image: f.ref(l('Imagen', 'Image'), 'image'), ms: ms('Duración', 'Duration', 2200), background: f.color(l('Fondo', 'Background'), 'css', '#000000') }),
  engine: f.object(l('Logo del motor', 'Engine logo'), { style: f.choice(l('Estilo', 'Style'), [opt('logo', 'Logo grande', 'Large logo'), opt('seal', 'Sello', 'Seal'), opt('none', 'No mostrar', 'Hidden')]), ms: ms('Duración', 'Duration', 1800) }),
} as const satisfies FieldsOf<TitleData>;

export const CREDITS_FIELDS = {
  styles: f.record(l('Estilos', 'Styles'), 'text', f.object(l('Estilo', 'Style'), {
    size: f.int(l('Tamaño', 'Size'), 24, { unit: 'px', min: 8 }), color: f.color(l('Color', 'Color'), 'css', '#ffffff'), bold: f.bool(l('Negrita', 'Bold'), false, { optional: true }), font: f.text(l('Letra', 'Font'), { optional: true }),
    gap: f.int(l('Espacio debajo', 'Space below'), 10, { optional: true, unit: 'px' }), image: f.ref(l('Imagen en vez de texto', 'Image instead of text'), 'image', { optional: true }), scale: f.num(l('Escala', 'Scale'), 1, { optional: true, step: 0.5 }),
  } satisfies FieldsOf<CreditsData['styles'][string]>)),
  lines: f.internal([]), speed: f.num(l('Velocidad', 'Speed'), 0.045, { optional: true, min: 0.005, step: 0.005, advanced: true }),
} as const satisfies FieldsOf<CreditsData>;

export const TUTORIAL_FIELDS = { title: f.text(l('Título', 'Title')), lines: f.internal([]) } as const satisfies FieldsOf<TutorialEntry>;
export const COMMON_FIELDS = { name: f.text(l('Nombre', 'Name')), cmds: f.is('commands', l('Comandos', 'Commands')) } as const satisfies FieldsOf<CommonEvent>;

// ---------- Cinemáticas ----------

/** Variables de los dibujos: segundo de la escena, segundos y avance desde que empezó el dibujo, número de copia y total. */
export const SHAPE_VARS = ['t', 'u', 'p', 'k', 'n'] as const;
const px = (es: string, en: string, init: string | number): Field => f.formula(l(es, en), SHAPE_VARS, init);
const at = { x: px('x', 'x', 0), y: px('y', 'y', 0) }, alpha = { alpha: px('Opacidad', 'Opacity', 1) };
const r = (init: string | number) => ({ r: px('Radio', 'Radius', init) });
/** Qué valores usa cada dibujo de `render/pixels` y cuántos colores. */
export const SHAPES = {
  puff: { label: l('Humo o polvo', 'Smoke or dust'), icon: 'cloud', colors: 3, fields: { ...at, ...r('6 + 9 * p'), alpha: px('Opacidad', 'Opacity', '1 - p') } },
  rock: { label: l('Piedra', 'Stone'), icon: 'gem', colors: 3, fields: { ...at, ...r(3), rot: px('Giro', 'Rotation', 'u * 8') } },
  shockwave: { label: l('Onda expansiva', 'Shockwave'), icon: 'radio', colors: 3, fields: { ...at, ...r('90 * u'), w: px('Grosor', 'Thickness', '9 * (1 - p)'), alpha: px('Opacidad', 'Opacity', '1 - p') } },
  pool: { label: l('Charco de luz', 'Pool of light'), icon: 'sun-dim', colors: 1, fields: { ...at, ...r(30), ...alpha } },
  glint: { label: l('Destello', 'Glint'), icon: 'sparkle', colors: 2, fields: { ...at, ...r(5) } },
  blob: { label: l('Círculo', 'Circle'), icon: 'circle', colors: 1, fields: { ...at, ...r(6), ...alpha } },
  rect: { label: l('Rectángulo', 'Rectangle'), icon: 'square', colors: 1, fields: { ...at, w: px('Ancho', 'Width', 10), h: px('Alto', 'Height', 10), ...alpha } },
  line: { label: l('Línea', 'Line'), icon: 'minus', colors: 1, fields: { ...at, x2: px('x final', 'end x', 10), y2: px('y final', 'end y', 10), ...alpha } },
  stamp: { label: l('Dibujo de píxeles', 'Pixel drawing'), icon: 'grid-3x3', colors: 0, fields: { ...at, rot: px('Giro', 'Rotation', 0), scale: px('Escala', 'Scale', 1) } },
} as const satisfies Record<ShapeKind, { label: L; icon: string; colors: number; fields: Fields }>;

const seconds = (es: string, en: string, init: number): Field => f.num(l(es, en), init, { unit: 's', min: 0, step: 0.05 });
const SHAPE_FIELDS = {
  kind: f.choice(l('Dibujo', 'Shape'), Object.entries(SHAPES).map(([value, s]) => ({ value, label: s.label }))), layer: f.choice(l('Capa', 'Layer'), [opt('floor', 'Bajo los personajes', 'Under the characters'), opt('air', 'Encima', 'Over them')]),
  from: seconds('Empieza', 'Starts', 0), to: seconds('Termina', 'Ends', 1), count: f.int(l('Copias', 'Copies'), 1, { optional: true, min: 1, max: 400 }), colors: f.internal([]), values: f.internal({}), stamp: f.internal(),
} as const satisfies FieldsOf<CutawayShape>;
const who = point('Personaje en la casilla', 'Character at tile');
export const CUES = {
  balloon: { label: l('Globo', 'Balloon'), icon: 'message-circle', fields: { who, text: f.text(l('Símbolo', 'Symbol'), { init: '!' }) } }, look: { label: l('Mirar', 'Look'), icon: 'rotate-cw', fields: { who, dir: f.dir(l('Hacia', 'Direction')) } },
  hop: { label: l('Saltar', 'Hop'), icon: 'arrow-up', fields: { who } }, slide: { label: l('Desplazar', 'Slide'), icon: 'move-horizontal', fields: { who, dx: f.num(l('Distancia en x', 'X distance'), 8, { unit: 'px' }), dy: f.num(l('Distancia en y', 'Y distance'), 0, { unit: 'px' }), ms: ms('Duración', 'Duration', 400) } },
  jolt: { label: l('Temblor', 'Shake'), icon: 'vibrate', fields: { ms: ms('Duración', 'Duration', 500), strength: f.num(l('Fuerza', 'Strength'), 0.005, { min: 0, max: 0.05, step: 0.001 }) } }, flash: { label: l('Destello', 'Flash'), icon: 'sun', fields: { ms: ms('Duración', 'Duration', 150) } },
  sound: { label: l('Sonido', 'Sound'), icon: 'volume-2', fields: { name: f.ref(l('Efecto', 'Sound effect'), 'sfx') } },
} as const satisfies { readonly [K in CutawayCue['do']]: { label: L; icon: string; fields: FieldsOf<Extract<CutawayCue, { do: K }>, 'do' | 'at'> } };

export const CUTAWAY_FIELDS = {
  name: f.text(l('Nombre', 'Name')), map: f.ref(l('Mapa', 'Map'), 'map', { init: 1 }), view: point('Posición de la cámara (píxeles)', 'Camera position (pixels)'), end: seconds('Duración', 'Duration', 3),
  blocks: f.internal(), breakAt: { ...seconds('Los bloques se rompen en', 'Blocks break at', 1), optional: true }, gloom: f.formula(l('Oscuridad', 'Darkness'), ['t'], 0, { optional: true }), size: { ...point('Tamaño de los dibujos', 'Drawing size'), optional: true, advanced: true },
  shapes: f.list(l('Dibujos', 'Shapes'), SHAPE_FIELDS), cues: f.internal([]),
} as const satisfies FieldsOf<CutawayEntry>;

// ---------- Opciones y mapas ----------

export const OPTIONS_FIELDS = {
  map: f.object(l('Movimiento en el mapa', 'Movement on the map'), {
    zoom: f.int(l('Zoom', 'Zoom'), 3, { optional: true, min: 1, max: 8 }), walkMs: ms('Duración de un paso al caminar', 'Walking step duration', 150, { optional: true }), runMs: ms('Duración de un paso al correr', 'Running step duration', 85, { optional: true }),
    slideMs: ms('Duración de un paso en el hielo', 'Ice step duration', 95, { optional: true, advanced: true }), wanderMs: ms('Duración de un paso al pasear', 'Wandering step duration', 240, { optional: true, advanced: true }),
    iceRegion: f.int(l('Región de hielo', 'Ice region'), 9, { optional: true, min: 1, max: 255 }), fadeInMs: ms('Fundido al entrar', 'Fade in', 180, { optional: true, advanced: true }), fadeMs: ms('Fundido al salir', 'Fade out', 160, { optional: true, advanced: true }), balloonFont: f.text(l('Letra de los globos', 'Balloon font'), { optional: true, advanced: true }),
  } satisfies FieldsOf<OptionsData['map']>),
  defaults: f.object(l('Ajustes iniciales del jugador', 'Default player settings'), {
    master: f.int(OPTION_ROWS.master, 10, { min: 0, max: 10 }), music: f.int(OPTION_ROWS.music, 8, { min: 0, max: 10 }), sfx: f.int(OPTION_ROWS.sfx, 8, { min: 0, max: 10 }), mute: f.bool(OPTION_ROWS.mute), run: f.bool(OPTION_ROWS.run),
    shake: f.bool(OPTION_ROWS.shake, true), ambient: f.bool(OPTION_ROWS.ambient, true), fps: f.int(OPTION_ROWS.fps, 0, { min: 0, max: 240 }), fpsCounter: f.bool(OPTION_ROWS.fpsCounter),
  } satisfies FieldsOf<OptionsData['defaults']>, { advanced: true }),
  fpsChoices: f.numbers(l('Límites de fps disponibles', 'Available FPS limits'), { init: [0, 30, 60, 120], advanced: true }), brushStep: f.num(l('Valor de cada paso en la maleza', 'Value of each step in tall grass'), 2, { min: 1, step: 0.5, advanced: true }),
  keys: f.internal({}), debug: f.bool(l('Menú de depuración (F9) al jugar desde el editor', 'Debug menu (F9) when playing from the editor'), true, { advanced: true }),
  plugins: f.internal(),
} as const satisfies FieldsOf<OptionsData>;

export const META_FIELDS = {
  id: f.internal(0), name: f.text(l('Nombre', 'Name')), width: f.internal(20), height: f.internal(15), bgm: f.ref(l('Música', 'Music'), 'music'), bgs: f.ref(l('Ambiente', 'Ambience'), 'music'),
  battleback: f.ref(l('Fondo de combate', 'Battle background'), 'battleback', { optional: true }), disableDash: f.bool(l('No se puede correr', 'No running')),
  encounters: f.list(l('Combates al azar', 'Random battles'), { troop: f.ref(l('Grupo', 'Troop'), 'troop'), weight: f.num(l('Peso', 'Weight'), 1, { min: 0 }), regions: f.numbers(l('Regiones (vacío: todas)', 'Regions (empty: all)'), {}) }),
  encounterStep: f.int(l('Pasos entre combates, en promedio', 'Average steps between battles'), 30, { min: 1 }), level: f.int(l('Nivel de los enemigos', 'Enemy level'), 1, { optional: true, min: 1 }),
  collision: f.internal([]), counter: f.internal([]), regions: f.internal([]), brush: f.internal(), ambient: f.internal(), folder: f.text(l('Carpeta', 'Folder'), { optional: true, advanced: true }), order: f.internal(),
} as const satisfies FieldsOf<MetaDoc>;

/** Cómo es cada documento de `data/`: una ficha (`one`) o un registro de fichas por id (`many`). */
export const DOCS = {
  actors: { shape: 'many', ref: 'actor', fields: ACTOR_FIELDS }, skills: { shape: 'many', ref: 'skill', fields: SKILL_FIELDS }, enemies: { shape: 'many', ref: 'enemy', fields: ENEMY_FIELDS }, troops: { shape: 'many', ref: 'troop', fields: TROOP_FIELDS },
  items: { shape: 'many', ref: 'item', fields: ITEM_FIELDS }, statuses: { shape: 'many', ref: 'status', fields: STATUS_FIELDS }, elements: { shape: 'many', ref: 'element', fields: ELEMENT_FIELDS }, tilesets: { shape: 'many', ref: 'tileset', fields: TILESET_FIELDS },
  tutorials: { shape: 'many', ref: 'tutorial', fields: TUTORIAL_FIELDS }, cutaways: { shape: 'many', ref: 'cutaway', fields: CUTAWAY_FIELDS }, common: { shape: 'many', ref: 'common', fields: COMMON_FIELDS },
  rules: { shape: 'one', fields: RULE_FIELDS }, progression: { shape: 'one', fields: PROGRESSION_FIELDS }, battle: { shape: 'one', fields: BATTLE_FIELDS }, graphics: { shape: 'one', fields: GRAPHICS_FIELDS }, audio: { shape: 'one', fields: AUDIO_FIELDS },
  interface: { shape: 'one', fields: INTERFACE_FIELDS }, title: { shape: 'one', fields: TITLE_FIELDS }, credits: { shape: 'one', fields: CREDITS_FIELDS }, options: { shape: 'one', fields: OPTIONS_FIELDS },
  texts: { shape: 'one', fields: { ui: f.internal({}) } }, world: { shape: 'one', fields: { map: f.ref(l('Mapamundi', 'World map'), 'map') } },
} as const satisfies Record<DocName, { shape: 'one'; fields: Fields } | { shape: 'many'; ref: RefKind; fields: Fields }>;
export const DOC_NAMES = Object.keys(DOCS) as DocName[];
