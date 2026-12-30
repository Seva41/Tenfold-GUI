// El lenguaje de eventos del motor (events/dsl) descrito para el editor: comandos, condiciones, pasos de una ruta, páginas
// y eventos. También los comandos que suma el reproductor (`PlayerCmd`), que en un juego escrito a mano serían código.
import type { Cond, CoreCmd, EventPage, MapEvent, RouteStep } from 'tenfold-engine/events/dsl';
import { f, l, type FieldsOf, type Option, type Variant } from '../fields';

type Of<T, D extends string, V> = Extract<T, Record<D, V>>;
/** Una variante por cada valor del discriminador, con todos sus campos descritos. */
type Variants<T extends Record<D, string>, D extends string> = { readonly [K in T[D]]: Variant & { fields: FieldsOf<Of<T, D, K>, D> } };

/**
 * Comandos que el reproductor agrega a los del motor. Usan piezas que el motor trae pero que no tienen un comando propio
 * (cinemáticas, combates seguidos, el mapa de viaje…).
 */
export type PlayerCmd =
  /** Corre un evento común (una lista de comandos con nombre, compartida por varios eventos). */
  | { t: 'common'; id: string }
  /** Muestra una cinemática dibujada (scenes/cutaway). */
  | { t: 'cutaway'; id: string }
  /** Combates seguidos con banca (battle/gauntlet). */
  | { t: 'gauntlet'; troops: string[]; noRest?: string[]; win?: AnyCmd[]; lose?: AnyCmd[] }
  /** Un aviso corto que no detiene el juego. */
  | { t: 'toast'; text: string }
  /** El nombre de un lugar, arriba a la izquierda. */
  | { t: 'zone'; text: string }
  /** Abre un menú del juego. */
  | { t: 'menu'; id: 'main' | 'items' | 'equip' | 'formation' | 'bestiary' | 'travel' | 'options' | 'load' }
  /** Vuelve al título. */
  | { t: 'title' }
  /** Una nota para quien hace el juego: no hace nada. */
  | { t: 'note'; text: string };

/** Un comando de un plugin: el editor lo muestra con los campos que declara su `plugin.json`. */
export interface PluginCmd { t: `${string}:${string}`; [k: string]: unknown }
export type AnyCmd = CoreCmd<PlayerCmd | PluginCmd> | PlayerCmd | PluginCmd;

const opt = (value: string | number, es: string, en: string): Option => ({ value, label: l(es, en) });
const OPS = [opt('==', 'es igual a', 'equals'), opt('>=', 'es al menos', 'is at least'), opt('<=', 'es como mucho', 'is at most'), opt('>', 'es mayor que', 'is greater than'), opt('<', 'es menor que', 'is less than'), opt('!=', 'es distinto de', 'is not')];
const FRAMES = { unit: 'frames', min: 0, max: 36000 } as const;

export const COMMAND_GROUPS = {
  text: l('Texto', 'Text'), flow: l('Flujo', 'Flow'), state: l('Partida', 'Game state'), party: l('Equipo', 'Party'),
  move: l('Movimiento', 'Movement'), screen: l('Pantalla y sonido', 'Screen and sound'), battle: l('Combate', 'Battle'),
  system: l('Sistema', 'System'), plugin: l('Plugins', 'Plugins'),
} as const;

export const CORE_COMMANDS = {
  say: {
    label: l('Mostrar diálogo', 'Show dialogue'), icon: 'message-square', group: 'text', summary: l('{who}: {text}', '{who}: {text}'),
    fields: {
      who: f.text(l('Quién habla', 'Speaker'), { optional: true }),
      face: f.ref(l('Cara', 'Face'), 'face', { optional: true }),
      text: f.rich(l('Texto', 'Text')),
      pos: f.choice(l('Posición', 'Position'), [opt('bottom', 'Abajo', 'Bottom'), opt('middle', 'En el centro', 'Middle'), opt('top', 'Arriba', 'Top')], { optional: true, advanced: true }),
      dim: f.bool(l('Oscurecer el fondo', 'Dim the background'), false, { optional: true, advanced: true }),
      hold: f.internal(),
    },
  },
  choice: {
    label: l('Mostrar opciones', 'Show choices'), icon: 'list', group: 'text', summary: l('Elegir: {options}', 'Choose: {options}'),
    help: l('El diálogo anterior sigue en pantalla mientras el jugador elige.', 'The previous dialogue stays on screen while the player chooses.'),
    fields: {
      options: f.is('options', l('Opciones', 'Options')),
      branches: f.is('branches', l('Comandos de cada opción', 'Commands for each option')),
      cancel: f.int(l('Opción al cancelar (n.º)', 'Option when canceling (no.)'), 0, { optional: true, min: 0, ordinal: true, placeholder: l('No se puede cancelar', 'Can’t cancel') }),
    },
  },
  if: {
    label: l('Si se cumple…', 'If…'), icon: 'git-branch', group: 'flow', summary: l('Si {cond}', 'If {cond}'),
    fields: { cond: f.is('cond', l('Condición', 'Condition')), then: f.is('commands', l('Entonces', 'Then')), else: f.is('commands', l('Si no', 'Otherwise'), { optional: true }) },
  },
  loop: {
    label: l('Repetir', 'Loop'), icon: 'repeat', group: 'flow', summary: l('Repetir', 'Loop'),
    help: l('Se repite hasta llegar a «Salir del bucle».', 'Repeats until it reaches “Break loop”.'),
    fields: { cmds: f.is('commands', l('Comandos', 'Commands')), max: f.int(l('Máximo de repeticiones', 'Maximum repeats'), 10000, { optional: true, advanced: true, min: 1, max: 10000 }) },
  },
  break: { label: l('Salir del bucle', 'Break loop'), icon: 'corner-down-right', group: 'flow', summary: l('Salir del bucle', 'Break loop'), fields: {} },
  exit: { label: l('Terminar el evento', 'Exit event'), icon: 'octagon-x', group: 'flow', summary: l('Terminar el evento', 'Exit event'), fields: {} },
  wait: { label: l('Esperar', 'Wait'), icon: 'timer', group: 'flow', summary: l('Esperar {frames}', 'Wait {frames}'), fields: { frames: f.int(l('Tiempo', 'Time'), 30, FRAMES) } },
  flag: {
    label: l('Cambiar un interruptor', 'Set a switch'), icon: 'toggle-right', group: 'state', summary: l('{name} = {v}', '{name} = {v}'),
    fields: { name: f.ref(l('Interruptor', 'Switch'), 'flag', { free: true }), v: f.bool(l('Encendido', 'On'), true) },
  },
  self: {
    label: l('Cambiar un interruptor propio', 'Set a self switch'), icon: 'toggle-left', group: 'state', summary: l('Propio {key} = {v}', 'Self {key} = {v}'),
    help: l('Pertenece solo a este evento. Por ejemplo, permite que un cofre quede abierto.', 'Belongs only to this event. For example, it can keep a chest open.'),
    fields: { key: f.ref(l('Interruptor propio', 'Self switch'), 'self', { init: 'A', free: true }), v: f.bool(l('Encendido', 'On'), true) },
  },
  var: {
    label: l('Cambiar una variable', 'Change a variable'), icon: 'variable', group: 'state', summary: l('{name}: {op} {v}', '{name}: {op} {v}'),
    fields: {
      name: f.ref(l('Variable', 'Variable'), 'var', { free: true }),
      op: f.choice(l('Operación', 'Operation'), [opt('set', 'Asignar', 'Set to'), opt('add', 'Sumar', 'Add'), opt('sub', 'Restar', 'Subtract'), opt('mul', 'Multiplicar por', 'Multiply by'), opt('div', 'Dividir por', 'Divide by'), opt('mod', 'Resto de dividir por', 'Remainder of'), opt('rand', 'Al azar desde', 'Random from')]),
      v: f.num(l('Valor', 'Value'), 0),
      max: f.num(l('Hasta', 'To'), 10, { optional: true, when: o => o.op === 'rand' }),
    },
  },
  gold: { label: l('Dar o quitar dinero', 'Give or take money'), icon: 'coins', group: 'state', summary: l('Dinero {n}', 'Money {n}'), fields: { n: f.int(l('Cantidad', 'Amount'), 100, { help: l('Usa un número negativo para quitar.', 'Use a negative number to take.') }) } },
  item: {
    label: l('Dar o quitar un objeto', 'Give or take an item'), icon: 'package', group: 'state', summary: l('{id} ×{n}', '{id} ×{n}'),
    fields: { id: f.ref(l('Objeto', 'Item'), 'item'), n: f.int(l('Cantidad', 'Amount'), 1, { help: l('Usa un número negativo para quitar.', 'Use a negative number to take.') }) },
  },
  party: {
    label: l('Cambiar el equipo', 'Change the party'), icon: 'users', group: 'party', summary: l('{actor}: {add}', '{actor}: {add}'),
    fields: { actor: f.ref(l('Personaje', 'Character'), 'actor'), add: f.bool(l('Se une (si no, se va)', 'Joins (otherwise leaves)'), true) },
  },
  name: {
    label: l('Pedir un nombre', 'Ask for a name'), icon: 'text-cursor-input', group: 'party', summary: l('Nombre de {actor}', 'Name for {actor}'),
    fields: { actor: f.ref(l('Personaje', 'Character'), 'actor'), max: f.int(l('Largo máximo', 'Maximum length'), 10, { min: 1, max: 20 }) },
  },
  hp: {
    label: l('Cambiar la vida del equipo', 'Change the party’s HP'), icon: 'heart', group: 'party', summary: l('Vida {n}', 'HP {n}'),
    fields: { n: f.int(l('Cantidad', 'Amount'), -10, { help: l('Usa un número negativo para hacer daño.', 'Use a negative number to deal damage.') }), allowDeath: f.bool(l('Puede dejar la vida en cero', 'Can bring HP down to zero')) },
  },
  healAll: { label: l('Curar a todos', 'Heal everyone'), icon: 'heart-pulse', group: 'party', summary: l('Curar a todos', 'Heal everyone'), fields: {} },
  transfer: {
    label: l('Transferir al jugador', 'Transfer the player'), icon: 'door-open', group: 'move', summary: l('Ir a {map} ({x}, {y})', 'Go to {map} ({x}, {y})'),
    fields: { map: f.ref(l('Mapa', 'Map'), 'map'), x: f.int(l('Columna', 'Column'), 0, { min: 0 }), y: f.int(l('Fila', 'Row'), 0, { min: 0 }), dir: f.dir(l('Mirando a', 'Facing'), { optional: true }) },
  },
  route: {
    label: l('Mover a alguien', 'Move someone'), icon: 'route', group: 'move', summary: l('Mover: {target}', 'Move: {target}'),
    fields: { target: f.is('target', l('A quién', 'Who')), steps: f.is('steps', l('Pasos', 'Steps')), wait: f.bool(l('Esperar a que termine', 'Wait until finished'), true) },
  },
  balloon: {
    label: l('Mostrar un globo', 'Show a balloon'), icon: 'message-circle', group: 'move', summary: l('Globo {id}: {target}', 'Balloon {id}: {target}'),
    fields: {
      target: f.is('target', l('Sobre quién', 'Over who')),
      id: f.choice(l('Globo', 'Balloon'), [opt(1, '! Sorpresa', '! Surprise'), opt(2, '? Duda', '? Question'), opt(3, '♪ Música', '♪ Music'), opt(4, '♥ Cariño', '♥ Love'), opt(5, '# Enojo', '# Anger'), opt(6, '; Sudor', '; Sweat'), opt(7, '~ Confusión', '~ Confusion'), opt(8, '… Silencio', '… Silence'), opt(9, '* Idea', '* Idea'), opt(10, 'Zz Sueño', 'Zz Sleep')]),
    },
  },
  erase: { label: l('Borrar este evento', 'Erase this event'), icon: 'eraser', group: 'move', summary: l('Borrar este evento', 'Erase this event'), help: l('Vuelve a aparecer cuando el jugador entra otra vez al mapa.', 'It comes back when the player enters the map again.'), fields: {} },
  transparent: { label: l('Ocultar al jugador', 'Hide the player'), icon: 'eye-off', group: 'move', summary: l('Jugador oculto: {v}', 'Player hidden: {v}'), fields: { v: f.bool(l('Oculto', 'Hidden'), true) } },
  tint: {
    label: l('Teñir la pantalla', 'Tint the screen'), icon: 'palette', group: 'screen', summary: l('Teñir {rgb} en {frames}', 'Tint {rgb} over {frames}'),
    fields: { rgb: f.numbers(l('Color (de −255 a 255)', 'Color (−255 to 255)'), { length: 3, init: [-80, -80, -80], labels: [l('Rojo', 'Red'), l('Verde', 'Green'), l('Azul', 'Blue')] }), frames: f.int(l('Duración', 'Duration'), 30, FRAMES) },
  },
  flash: { label: l('Destello', 'Flash'), icon: 'sun', group: 'screen', summary: l('Destello de {frames}', 'Flash for {frames}'), fields: { frames: f.int(l('Duración', 'Duration'), 20, FRAMES) } },
  shake: { label: l('Temblor', 'Shake'), icon: 'vibrate', group: 'screen', summary: l('Temblor de {frames}', 'Shake for {frames}'), fields: { frames: f.int(l('Duración', 'Duration'), 30, FRAMES) } },
  audio: {
    label: l('Reproducir un sonido', 'Play a sound'), icon: 'music', group: 'screen', summary: l('{kind}: {name}', '{kind}: {name}'),
    fields: {
      kind: f.choice(l('Tipo', 'Type'), [opt('bgm', 'Música', 'Music'), opt('bgs', 'Ambiente', 'Ambience'), opt('me', 'Fanfarria', 'Jingle'), opt('se', 'Efecto', 'Sound effect'), opt('fadebgs', 'Apagar el ambiente', 'Fade out ambience')]),
      name: f.ref(l('Sonido', 'Sound'), 'music', { when: o => o.kind !== 'fadebgs' }),
    },
  },
  battle: {
    label: l('Empezar un combate', 'Start a battle'), icon: 'swords', group: 'battle', summary: l('Combate: {troop}', 'Battle: {troop}'),
    fields: {
      troop: f.ref(l('Grupo de enemigos', 'Troop'), 'troop'),
      canEscape: f.bool(l('Se puede huir', 'Can escape'), true), canLose: f.bool(l('Se puede perder', 'Can lose')),
      win: f.is('commands', l('Si gana', 'On victory'), { optional: true }),
      lose: f.is('commands', l('Si pierde', 'On defeat'), { optional: true, when: o => !!o.canLose }),
      escape: f.is('commands', l('Si huye', 'On escape'), { optional: true, when: o => !!o.canEscape }),
    },
  },
  shop: {
    label: l('Abrir una tienda', 'Open a shop'), icon: 'store', group: 'system', summary: l('Tienda: {goods}', 'Shop: {goods}'),
    fields: {
      goods: f.list(l('Lo que vende', 'Goods'), {
        id: f.ref(l('Objeto', 'Item'), 'item'),
        price: f.int(l('Precio', 'Price'), 0, { optional: true, min: 0, placeholder: l('El del objeto', 'The item’s own') }),
        cond: f.is('cond', l('Solo si', 'Only if'), { optional: true, advanced: true }),
      }),
    },
  },
  save: { label: l('Guardar la partida', 'Save the game'), icon: 'save', group: 'system', summary: l('Guardar la partida', 'Save the game'), fields: {} },
  tutorial: { label: l('Mostrar un tutorial', 'Show a tutorial'), icon: 'graduation-cap', group: 'text', summary: l('Tutorial: {id}', 'Tutorial: {id}'), help: l('Se muestra una sola vez por partida.', 'Shown only once per playthrough.'), fields: { id: f.ref(l('Tutorial', 'Tutorial'), 'tutorial') } },
  credits: { label: l('Mostrar los créditos', 'Roll the credits'), icon: 'clapperboard', group: 'system', summary: l('Créditos', 'Credits'), fields: {} },
} as const satisfies Variants<CoreCmd, 't'>;

export const PLAYER_COMMANDS = {
  common: { label: l('Ejecutar un evento común', 'Run a common event'), icon: 'copy-check', group: 'flow', summary: l('Evento común: {id}', 'Common event: {id}'), fields: { id: f.ref(l('Evento común', 'Common event'), 'common') } },
  cutaway: { label: l('Mostrar una cinemática', 'Play a cinematic'), icon: 'film', group: 'screen', summary: l('Cinemática: {id}', 'Cinematic: {id}'), fields: { id: f.ref(l('Cinemática', 'Cinematic'), 'cutaway') } },
  gauntlet: {
    label: l('Combates seguidos', 'Back-to-back battles'), icon: 'shield-half', group: 'battle', summary: l('Combates seguidos: {troops}', 'Back-to-back: {troops}'),
    help: l('Pelea el equipo activo y la reserva espera en la banca.', 'The active party fights while the reserve waits on the bench.'),
    fields: {
      troops: f.refs(l('Grupos, en orden', 'Troops, in order'), 'troop'),
      noRest: f.refs(l('Sin descanso después de', 'No rest after'), 'troop', { optional: true, advanced: true }),
      win: f.is('commands', l('Si gana', 'On victory'), { optional: true }), lose: f.is('commands', l('Si pierde', 'On defeat'), { optional: true }),
    },
  },
  toast: { label: l('Mostrar un aviso', 'Show a notification'), icon: 'bell', group: 'text', summary: l('Aviso: {text}', 'Notification: {text}'), fields: { text: f.text(l('Texto', 'Text')) } },
  zone: { label: l('Mostrar el nombre del lugar', 'Show a place name'), icon: 'map-pin', group: 'text', summary: l('Lugar: {text}', 'Place: {text}'), fields: { text: f.text(l('Nombre', 'Name')) } },
  menu: {
    label: l('Abrir un menú', 'Open a menu'), icon: 'panel-top-open', group: 'system', summary: l('Menú: {id}', 'Menu: {id}'),
    fields: { id: f.choice(l('Menú', 'Menu'), [opt('main', 'Principal', 'Main'), opt('items', 'Objetos', 'Items'), opt('equip', 'Equipo', 'Equipment'), opt('formation', 'Formación', 'Formation'), opt('bestiary', 'Bestiario', 'Bestiary'), opt('travel', 'Mapa de viaje', 'Travel map'), opt('options', 'Opciones', 'Options'), opt('load', 'Cargar partida', 'Load game')]) },
  },
  title: { label: l('Volver al título', 'Return to the title'), icon: 'house', group: 'system', summary: l('Volver al título', 'Return to the title'), fields: {} },
  note: { label: l('Nota', 'Note'), icon: 'sticky-note', group: 'text', summary: l('Nota: {text}', 'Note: {text}'), fields: { text: f.text(l('Nota', 'Note'), { multiline: true }) } },
} as const satisfies Variants<PlayerCmd, 't'>;

export const COMMANDS: Readonly<Record<string, Variant>> = { ...CORE_COMMANDS, ...PLAYER_COMMANDS };

const has = (es: string, en: string) => f.bool(l(es, en), true);
export const CONDITIONS = {
  flag: { label: l('Interruptor', 'Switch'), icon: 'toggle-right', group: 'state', summary: l('{name} está {v}', '{name} is {v}'), fields: { name: f.ref(l('Interruptor', 'Switch'), 'flag', { free: true }), v: has('Encendido', 'On') } },
  self: { label: l('Interruptor propio', 'Self switch'), icon: 'toggle-left', group: 'state', summary: l('propio {key} es {v}', 'self {key} is {v}'), fields: { key: f.ref(l('Interruptor propio', 'Self switch'), 'self', { init: 'A', free: true }), v: has('Encendido', 'On') } },
  var: { label: l('Variable', 'Variable'), icon: 'variable', group: 'state', summary: l('{name} {op} {v}', '{name} {op} {v}'), fields: { name: f.ref(l('Variable', 'Variable'), 'var', { free: true }), op: f.choice(l('Comparación', 'Comparison'), OPS), v: f.num(l('Valor', 'Value'), 1) } },
  gold: { label: l('Dinero', 'Money'), icon: 'coins', group: 'state', summary: l('dinero {op} {v}', 'money {op} {v}'), fields: { op: f.choice(l('Comparación', 'Comparison'), OPS, { init: '>=' }), v: f.int(l('Cantidad', 'Amount'), 100) } },
  item: { label: l('Tiene un objeto', 'Has an item'), icon: 'package', group: 'state', summary: l('tiene {id}: {v}', 'has {id}: {v}'), fields: { id: f.ref(l('Objeto', 'Item'), 'item'), v: has('Lo tiene', 'Has it') } },
  actor: { label: l('Personaje reclutado', 'Character recruited'), icon: 'user-check', group: 'party', summary: l('{id} reclutado: {v}', '{id} recruited: {v}'), fields: { id: f.ref(l('Personaje', 'Character'), 'actor'), v: has('Reclutado', 'Recruited') } },
  active: { label: l('Personaje en el equipo activo', 'Character in the active party'), icon: 'user', group: 'party', summary: l('{id} activo: {v}', '{id} active: {v}'), fields: { id: f.ref(l('Personaje', 'Character'), 'actor'), v: has('Activo', 'Active') } },
  all: { label: l('Se cumplen todas', 'All of these'), icon: 'list-checks', group: 'flow', summary: l('todas: {of}', 'all: {of}'), fields: { of: f.is('conds', l('Condiciones', 'Conditions')) } },
  any: { label: l('Se cumple alguna', 'Any of these'), icon: 'list-plus', group: 'flow', summary: l('alguna: {of}', 'any: {of}'), fields: { of: f.is('conds', l('Condiciones', 'Conditions')) } },
  not: { label: l('No se cumple', 'Not'), icon: 'ban', group: 'flow', summary: l('no: {c}', 'not: {c}'), fields: { c: f.is('cond', l('Condición', 'Condition')) } },
} as const satisfies { readonly [K in Cond['k']]: Variant & { fields: FieldsOf<K extends 'all' | 'any' ? { of: Cond[] } : Of<Cond, 'k', K>, 'k'> } };

export const ROUTE_STEPS = {
  move: { label: l('Dar un paso', 'Step'), icon: 'move', group: 'move', summary: l('Paso: {dir}', 'Step: {dir}'), fields: { dir: f.dir(l('Hacia', 'Direction')) } },
  forward: { label: l('Paso adelante', 'Step forward'), icon: 'arrow-up', group: 'move', summary: l('Adelante', 'Forward'), fields: {} },
  turn: { label: l('Girar', 'Turn'), icon: 'rotate-cw', group: 'move', summary: l('Mirar: {dir}', 'Face: {dir}'), fields: { dir: f.dir(l('Hacia', 'Direction')) } },
  wait: { label: l('Esperar', 'Wait'), icon: 'timer', group: 'move', summary: l('Esperar {frames}', 'Wait {frames}'), fields: { frames: f.int(l('Tiempo', 'Time'), 20, FRAMES) } },
  through: { label: l('Atravesar', 'Pass through'), icon: 'ghost', group: 'state', summary: l('Atravesar: {v}', 'Pass through: {v}'), fields: { v: f.bool(l('Atraviesa todo', 'Can pass through everything'), true) } },
  transparent: { label: l('Ocultar', 'Hide'), icon: 'eye-off', group: 'state', summary: l('Oculto: {v}', 'Hidden: {v}'), fields: { v: f.bool(l('Oculto', 'Hidden'), true) } },
  dirfix: { label: l('No girar al moverse', 'Keep facing'), icon: 'lock', group: 'state', summary: l('Sin girar: {v}', 'Keep facing: {v}'), fields: { v: f.bool(l('Mantiene la dirección', 'Keeps its direction'), true) } },
} as const satisfies Variants<RouteStep, 'm'>;

export const PAGE_FIELDS = {
  conds: f.is('conds', l('Aparece si', 'Shown when')),
  graphic: f.is('graphic', l('Gráfico', 'Graphic')),
  trigger: f.choice(l('Se activa', 'Trigger'), [opt('action', 'Al hablarle o examinarlo', 'Action button'), opt('touch', 'Al tocarlo o pisarlo', 'On touch'), opt('auto', 'Automático (detiene el juego)', 'Automatic (pauses the game)'), opt('parallel', 'Automático en paralelo', 'Automatic, in parallel')]),
  priority: f.choice(l('Altura', 'Priority'), [opt('same', 'Bloquea el paso', 'Same as the player (blocks)'), opt('below', 'Se puede pisar', 'Below the player'), opt('above', 'Pasa por encima', 'Above the player')]),
  move: f.choice(l('Movimiento', 'Movement'), [opt('fixed', 'Quieto', 'Still'), opt('random', 'Pasea al azar', 'Wanders')]),
  through: f.bool(l('Se puede atravesar', 'Can be walked through'), false, { advanced: true }),
  push: f.bool(l('Se puede empujar', 'Can be pushed'), false, { optional: true, advanced: true }),
  plate: f.ref(l('Placa de presión', 'Pressure plate'), 'plate', { optional: true, advanced: true, free: true, help: l('Cuando todas las placas con este nombre tienen un bloque encima, se enciende el interruptor del mismo nombre.', 'When every plate with this name has a block on it, the switch with the same name turns on.') }),
  cmds: f.is('commands', l('Comandos', 'Commands')),
} as const satisfies FieldsOf<EventPage>;

export const EVENT_FIELDS = {
  id: f.internal(0),
  name: f.text(l('Nombre', 'Name')),
  x: f.int(l('Columna', 'Column'), 0, { min: 0 }),
  y: f.int(l('Fila', 'Row'), 0, { min: 0 }),
  pages: f.internal([]),
} as const satisfies FieldsOf<MapEvent>;
