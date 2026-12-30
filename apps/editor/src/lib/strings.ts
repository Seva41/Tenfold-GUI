// Los textos propios del editor, en sus dos idiomas. Los de cada campo y comando están en sus descriptores (`core`).
import { l, type DocName, type L } from '@tenfold-studio/core';
import type { InterfaceTab, SectionId, SettingsTab, SoundTab, StoryTab } from './store';

export const S = {
  projectError: {
    missing: (f: string) => l(`Falta «${f}» en la carpeta. Puede que no sea un proyecto de Tenfold Studio o que esté incompleto.`, `“${f}” is missing from this folder. It may not be a Tenfold Studio project, or it may be incomplete.`),
    shape: (f: string, at: string) => l(`No se puede abrir «${f}»: ${at ? `«${at}» falta o no tiene la forma que debería` : 'su contenido no tiene la forma que debería'}. Corrígelo con un editor de texto o recupera una versión anterior. No se cambió nada.`, `Can’t open “${f}”: ${at ? `“${at}” is missing or isn’t what it should be` : 'its contents aren’t what they should be'}. Fix it in a text editor or restore an earlier version. Nothing was changed.`),
    json: (f: string) => l(`No se pudo leer «${f}» porque su JSON tiene un error.`, `Couldn’t read “${f}” because its JSON has an error.`),
    newer: (_: string) => l('Este proyecto se guardó con una versión más nueva del editor. Actualiza Tenfold Studio para abrirlo.', 'This project was saved with a newer version of the editor. Update Tenfold Studio to open it.'),
  },
  leave: l('Hay cambios sin guardar. ¿Quieres continuar y perderlos?', 'You have unsaved changes. Continue and lose them?'),
  reloaded: l('El proyecto cambió en el disco y se volvió a cargar.', 'The project changed on disk and was reloaded.'),
  changeField: (name: L) => l(`Cambiar «${name.es}»`, `Change “${name.en}”`),
  play: l('Jugar', 'Play'), export: l('Exportar', 'Export'), save: l('Guardar', 'Save'), saved: l('Guardado', 'Saved'), unsaved: l('Sin guardar', 'Unsaved'), undo: l('Deshacer', 'Undo'), redo: l('Rehacer', 'Redo'), search: l('Buscar o ejecutar una acción', 'Search or run an action'),
  cancel: l('Cancelar', 'Cancel'), close: l('Cerrar', 'Close'), advanced: l('Avanzado', 'Advanced'), restore: l('Restablecer el valor predeterminado', 'Reset to default'), changed: l('Distinto del valor predeterminado', 'Changed from default'), none: l('Ninguno', 'None'), choose: l('Elegir…', 'Choose…'), add: l('Agregar', 'Add'), remove: l('Quitar', 'Remove'), missing: l('no existe', 'doesn’t exist'),
  pickCell: l('Haz clic en el mapa para elegir una casilla.', 'Click the map to choose a tile.'), place: l('Lugar', 'Place'),
  nothing: l('Sin resultados.', 'No results.'), up: l('Subir', 'Move up'), down: l('Bajar', 'Move down'), copy: l('Duplicar', 'Duplicate'), del: l('Borrar', 'Delete'), rename: l('Cambiar el nombre', 'Rename'), done: l('Listo', 'Done'),
  byDefault: (name: string): L => l(`Por defecto (${name})`, `Default (${name})`), other: l('Otro…', 'Other…'), bring: l('Importar un archivo…', 'Import a file…'), share: l('Probabilidad', 'Chance'),
  pluginErrors: l('No se pudo compilar un plugin. El juego se ejecutará sin él.', 'A plugin failed to compile. The game will run without it.'), baking: l('Generando la música…', 'Rendering music…'), clear: l('Vaciar', 'Clear'), listen: l('Escuchar', 'Listen'), stop: l('Detener', 'Stop'), where: l('Dónde se usa', 'Where it’s used'), badId: l('Usa solo letras, números y guiones. El nombre no puede estar repetido.', 'Use only letters, numbers and hyphens. The name must be unique.'),
  waiting: l('El juego se abrirá cuando termine de generarse la música.', 'The game will open once the music has been rendered.'),
  uncheckable: (why: string): L => l(`No se pudo revisar el proyecto: ${why}`, `The project couldn’t be checked: ${why}`),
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
  sound: { music: l('Música', 'Music'), sfx: l('Efectos', 'Sound effects'), moments: l('Asignación', 'Assignments'), zones: l('Zonas', 'Zones') },
  story: { common: l('Eventos comunes', 'Common events'), flags: l('Interruptores', 'Switches'), vars: l('Variables', 'Variables'), walk: l('Probar la historia', 'Test the story') },
  settings: { game: l('Juego', 'Game'), options: l('Movimiento y opciones', 'Movement and options'), keys: l('Teclas', 'Keys'), editor: l('Editor', 'Editor') },
} as const satisfies { actors: Record<string, L>; battle: Record<string, L>; interface: Record<InterfaceTab, L>; sound: Record<SoundTab, L>; story: Record<StoryTab, L>; settings: Record<SettingsTab, L> };

export const DOC_LABELS: Record<DocName, L> = {
  actors: l('Personajes', 'Characters'), skills: l('Habilidades', 'Skills'), enemies: l('Enemigos', 'Enemies'), troops: l('Grupos de enemigos', 'Enemy troops'), items: l('Objetos', 'Items'), statuses: l('Estados', 'Statuses'), elements: l('Elementos', 'Elements'),
  tilesets: l('Tilesets', 'Tilesets'), tutorials: l('Tutoriales', 'Tutorials'), cutaways: l('Cinemáticas', 'Cinematics'), common: l('Eventos comunes', 'Common events'), rules: l('Reglas', 'Rules'), progression: l('Niveles', 'Levels'), battle: l('Pantalla de combate', 'Battle screen'),
  graphics: l('Gráficos', 'Graphics'), audio: l('Sonido', 'Sound'), interface: l('Interfaz', 'Interface'), title: l('Título', 'Title'), credits: l('Créditos', 'Credits'), options: l('Opciones', 'Options'), texts: l('Textos', 'Texts'), world: l('Mapamundi', 'World map'),
};
