// Lo que escribe el reproductor y no está entre los textos del motor (`uiText`), en los dos idiomas.
const ES = {
  recovers: (who: string) => `${who} se recupera`, noEffect: 'No tendría efecto.', battleOnly: 'Solo sirve en combate.', cannotUse: (who: string) => `${who} no puede usarlo.`,
  useOn: '¿En quién?', use: 'usar', see: 'ver', reserve: 'Reserva', expNext: (n: number) => `Faltan ${n} de experiencia`, maxLevel: 'Nivel máximo',
  seen: (seen: number, won: number) => `Vistos ${seen} · Vencidos ${won}`, levelLife: (lv: number, hp: number) => `Nivel ${lv} · Vida ${hp}`,
  weak: 'Débil a', resist: 'Resiste', missing: 'Por descubrir', drops: 'Suelta', ranks: { mini: 'MINI-JEFE', boss: 'JEFE', final: 'JEFE FINAL' },
  defeat: 'El equipo ha caído...', noSave: 'No se puede guardar aquí.', modified: 'Los archivos de este juego cambiaron o están incompletos.\nPara cambiarlo, edítalo en Tenfold Studio y expórtalo otra vez.', free: 'Libre', quit: ['¿Salir sin guardar?', 'Se pierde lo que avanzaste desde la última partida guardada.'] as [string, string],
  options: {
    title: 'Opciones', master: ['Volumen general', 'Todo el sonido.'], music: ['Música', 'Volumen de la música.'], sfx: ['Efectos', 'Volumen de los efectos.'], mute: ['Silencio', 'Apaga todo el sonido.'],
    run: ['Correr siempre', '{run} hace lo contrario.'], shake: ['Temblor de pantalla', 'Apágalo si marea.'], ambient: ['Animaciones del entorno', 'Agua, hojas, clima.'], fps: ['Límite de fps', 'Menos fps gastan menos batería.'],
    fpsCounter: ['Contador de fps', 'Muestra los cuadros por segundo.'], buttons: ['Botones en pantalla', 'Los de las ayudas.'], fullscreen: ['Pantalla completa', ''],
  },
  sample: { dialogue: 'Así se ven los diálogos: con \\C[3]colores\\C[0], nombres y varias líneas de texto.', question: '¿Te gusta cómo se ve?', answers: ['Sí, mucho', 'Quiero cambiarlo', 'Todavía no sé'] },
  trial: { win: 'Ganaste el combate.', lose: 'El equipo cayó.', escape: 'El equipo escapó.', again: 'Pelear otra vez', close: 'Cerrar' },
  buttons: { auto: 'Automático', keys: 'Teclado' } as Record<string, string>,
  debug: { travel: 'Viajar a un mapa', noEncounters: 'Sin combates al azar', noclip: 'Atravesar paredes', heal: 'Curar al equipo', healed: 'Equipo curado', gold: '+500 de dinero', level: 'Subir un nivel', join: 'Sumar un personaje', item: 'Dar un objeto', battle: 'Pelear contra un grupo', flags: 'Interruptores', cutaway: 'Ver una cinemática', map: 'Mapa', money: 'Dinero' },
};
type Text = typeof ES;
const EN: Text = {
  recovers: who => `${who} recovers`, noEffect: 'It would have no effect.', battleOnly: 'Only useful in battle.', cannotUse: who => `${who} can’t use it.`,
  useOn: 'On who?', use: 'use', see: 'view', reserve: 'Reserve', expNext: n => `${n} experience to go`, maxLevel: 'Maximum level',
  seen: (seen, won) => `Seen ${seen} · Defeated ${won}`, levelLife: (lv, hp) => `Level ${lv} · HP ${hp}`,
  weak: 'Weak to', resist: 'Resists', missing: 'Left to discover', drops: 'Drops', ranks: { mini: 'MINI-BOSS', boss: 'BOSS', final: 'FINAL BOSS' },
  defeat: 'The party has fallen...', noSave: 'You can’t save here.', modified: 'This game’s files were changed or are incomplete.\nTo change the game, edit it in Tenfold Studio and export it again.', free: 'Unlimited', quit: ['Quit without saving?', 'Progress since your last save will be lost.'],
  options: {
    title: 'Options', master: ['Master volume', 'All sound.'], music: ['Music', 'Music volume.'], sfx: ['Sound effects', 'Sound effect volume.'], mute: ['Mute', 'Turns all sound off.'],
    run: ['Always run', '{run} does the opposite.'], shake: ['Screen shake', 'Turn it off if it makes you dizzy.'], ambient: ['Environment animations', 'Water, leaves, weather.'], fps: ['FPS limit', 'A lower limit saves battery.'],
    fpsCounter: ['FPS counter', 'Shows frames per second.'], buttons: ['On-screen buttons', 'The ones in the hints.'], fullscreen: ['Fullscreen', ''],
  },
  sample: { dialogue: 'This is what dialogue looks like: \\C[3]colors\\C[0], names and several lines of text.', question: 'Do you like how it looks?', answers: ['Yes, a lot', 'I want to change it', 'Not sure yet'] },
  trial: { win: 'You won the battle.', lose: 'The party fell.', escape: 'The party escaped.', again: 'Fight again', close: 'Close' },
  buttons: { auto: 'Automatic', keys: 'Keyboard' },
  debug: { travel: 'Travel to a map', noEncounters: 'No random battles', noclip: 'Walk through walls', heal: 'Heal the party', healed: 'Party healed', gold: '+500 money', level: 'Gain a level', join: 'Add a character', item: 'Give an item', battle: 'Fight a troop', flags: 'Switches', cutaway: 'Watch a cinematic', map: 'Map', money: 'Money' },
};
export const texts = (lang: 'es' | 'en'): Text => (lang === 'es' ? ES : EN);
export type { Text };
