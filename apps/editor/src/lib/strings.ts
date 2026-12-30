// Los textos propios del editor, en sus dos idiomas. Los de cada campo y comando están en sus descriptores (`core`).
import { l, type DocName, type L } from '@tenfold-studio/core';
import type { InterfaceTab, SectionId, SettingsTab, SoundTab, StoryTab } from './store';

export const S = {
  projectError: {
    missing: (f: string) => l(`En esa carpeta falta «${f}»: no es un proyecto de Tenfold Studio o está incompleto.`, `“${f}” is missing from that folder: it isn’t a Tenfold Studio project, or it’s incomplete.`),
    json: (f: string) => l(`No se puede leer «${f}»: el JSON tiene un error.`, `“${f}” can’t be read: its JSON has an error.`),
    newer: (_: string) => l('Este proyecto se hizo con una versión más nueva del editor.', 'This project was made with a newer version of the editor.'),
  },
  leave: l('Hay cambios sin guardar. ¿Seguir y perderlos?', 'There are unsaved changes. Go on and lose them?'),
  reloaded: l('El proyecto cambió en el disco y se volvió a leer.', 'The project changed on disk and was read again.'),
  changeField: (name: L) => l(`Cambiar «${name.es}»`, `Change “${name.en}”`),
  play: l('Jugar', 'Play'), export: l('Exportar', 'Export'), save: l('Guardar', 'Save'), saved: l('Guardado', 'Saved'), unsaved: l('Sin guardar', 'Unsaved'), undo: l('Deshacer', 'Undo'), redo: l('Rehacer', 'Redo'), search: l('Buscar o hacer algo', 'Search or do something'),
  cancel: l('Cancelar', 'Cancel'), close: l('Cerrar', 'Close'), advanced: l('Avanzado', 'Advanced'), restore: l('Volver al valor de fábrica', 'Back to the factory value'), changed: l('Cambiado respecto de fábrica', 'Changed from the factory value'), none: l('Ninguno', 'None'), choose: l('Elegir…', 'Choose…'), add: l('Agregar', 'Add'), remove: l('Quitar', 'Remove'), missing: l('no existe', 'doesn’t exist'),
  pickCell: l('Haz clic en el mapa para elegir la casilla.', 'Click the map to choose the tile.'), place: l('Lugar', 'Place'),
  nothing: l('Nada con ese nombre.', 'Nothing by that name.'), up: l('Subir', 'Move up'), down: l('Bajar', 'Move down'), copy: l('Duplicar', 'Duplicate'), del: l('Borrar', 'Delete'), rename: l('Cambiar el nombre', 'Rename'), done: l('Listo', 'Done'),
  byDefault: (name: string): L => l(`Por defecto (${name})`, `Default (${name})`), other: l('Otro…', 'Other…'), bring: l('Traer un archivo…', 'Import a file…'), share: l('Sale', 'Chosen'),
  pluginErrors: l('Un plugin no se pudo compilar: el juego corre sin él.', 'A plugin couldn’t be compiled: the game runs without it.'), baking: l('Dibujando la música…', 'Rendering the music…'), clear: l('Vaciar', 'Clear'), listen: l('Escuchar', 'Listen'), stop: l('Detener', 'Stop'), where: l('Dónde se usa', 'Where it’s used'), badId: l('Usa solo letras, números y guiones, sin repetir otro nombre.', 'Use only letters, numbers and hyphens, and don’t repeat another name.'),
  yes: l('Sí', 'Yes'), no: l('No', 'No'),
} as const;

export const SECTIONS: Record<SectionId, { name: L; icon: string; docs: readonly DocName[] }> = {
  project: { name: l('Resumen', 'Overview'), icon: 'layout-dashboard', docs: [] },
  maps: { name: l('Mapas', 'Maps'), icon: 'map', docs: ['tilesets'] },
  actors: { name: l('Personajes', 'Characters'), icon: 'users', docs: ['actors', 'progression', 'graphics'] },
  battle: { name: l('Combate', 'Battle'), icon: 'swords', docs: ['skills', 'enemies', 'troops', 'statuses', 'elements', 'rules', 'battle'] },
  items: { name: l('Objetos', 'Items'), icon: 'backpack', docs: ['items'] },
  story: { name: l('Historia', 'Story'), icon: 'book-open', docs: ['common'] },
  interface: { name: l('Interfaz', 'Interface'), icon: 'panels-top-left', docs: ['interface', 'title', 'credits', 'tutorials', 'texts', 'world'] },
  sound: { name: l('Sonido', 'Sound'), icon: 'music', docs: ['audio'] },
  cutaways: { name: l('Cinemáticas', 'Cinematics'), icon: 'clapperboard', docs: ['cutaways'] },
  plugins: { name: l('Plugins', 'Plugins'), icon: 'puzzle', docs: [] },
  settings: { name: l('Ajustes', 'Settings'), icon: 'settings', docs: ['options'] },
};

/** Las pestañas de cada sección que las tiene: las muestra la sección y las encuentra la búsqueda. */
export const SECTION_TABS = {
  actors: { actors: l('Personajes', 'Characters'), progression: l('Niveles', 'Levels'), graphics: l('Dibujos', 'Artwork') },
  battle: { skills: l('Habilidades', 'Skills'), enemies: l('Enemigos', 'Enemies'), troops: l('Grupos', 'Troops'), statuses: l('Estados', 'Statuses'), elements: l('Elementos', 'Elements'), rules: l('Reglas', 'Rules'), battle: l('Pantalla', 'Screen'), simulator: l('Simulador', 'Simulator') },
  interface: { look: l('Aspecto', 'Look'), menus: l('Menús', 'Menus'), title: l('Título', 'Title'), tutorials: l('Tutoriales', 'Tutorials'), credits: l('Créditos', 'Credits'), texts: l('Textos del motor', 'Engine texts') },
  sound: { music: l('Música', 'Music'), sfx: l('Efectos', 'Sound effects'), moments: l('Momentos', 'Moments'), zones: l('Zonas', 'Zones') },
  story: { common: l('Eventos comunes', 'Common events'), flags: l('Interruptores', 'Switches'), vars: l('Variables', 'Variables'), walk: l('Probar la historia', 'Try the story') },
  settings: { game: l('Juego', 'Game'), options: l('Movimiento y opciones', 'Movement and options'), keys: l('Teclas', 'Keys'), editor: l('Editor', 'Editor') },
} as const satisfies { actors: Record<string, L>; battle: Record<string, L>; interface: Record<InterfaceTab, L>; sound: Record<SoundTab, L>; story: Record<StoryTab, L>; settings: Record<SettingsTab, L> };

export const DOC_LABELS: Record<DocName, L> = {
  actors: l('Personajes', 'Characters'), skills: l('Habilidades', 'Skills'), enemies: l('Enemigos', 'Enemies'), troops: l('Grupos de enemigos', 'Enemy troops'), items: l('Objetos', 'Items'), statuses: l('Estados', 'Statuses'), elements: l('Elementos', 'Elements'),
  tilesets: l('Tilesets', 'Tilesets'), tutorials: l('Tutoriales', 'Tutorials'), cutaways: l('Cinemáticas', 'Cinematics'), common: l('Eventos comunes', 'Common events'), rules: l('Reglas', 'Rules'), progression: l('Niveles', 'Levels'), battle: l('Pantalla de combate', 'Battle screen'),
  graphics: l('Gráficos', 'Graphics'), audio: l('Sonido', 'Sound'), interface: l('Interfaz', 'Interface'), title: l('Título', 'Title'), credits: l('Créditos', 'Credits'), options: l('Opciones', 'Options'), texts: l('Textos', 'Texts'), world: l('Mapa mundi', 'World map'),
};
