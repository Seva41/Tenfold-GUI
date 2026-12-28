// Los textos propios del editor, en sus dos idiomas. Los de cada campo y comando están en sus descriptores (`core`).
import { l, type DocName, type L } from '@tenfold-gui/core';
import type { SectionId } from './store';

export const S = {
  projectError: {
    missing: (f: string) => l(`En esa carpeta falta «${f}»: no es un proyecto de Tenfold o está incompleto.`, `“${f}” is missing from that folder: it isn’t a Tenfold project, or it’s incomplete.`),
    json: (f: string) => l(`No se puede leer «${f}»: el JSON tiene un error.`, `“${f}” can’t be read: its JSON has an error.`),
    newer: (_: string) => l('Este proyecto se hizo con una versión más nueva del editor.', 'This project was made with a newer version of the editor.'),
  },
  leave: l('Hay cambios sin guardar. ¿Seguir y perderlos?', 'There are unsaved changes. Go on and lose them?'),
  reloaded: l('El proyecto cambió en el disco y se volvió a leer.', 'The project changed on disk and was read again.'),
  changeField: (name: L) => l(`Cambiar «${name.es}»`, `Change “${name.en}”`),
  play: l('Jugar', 'Play'), save: l('Guardar', 'Save'), saved: l('Guardado', 'Saved'), unsaved: l('Sin guardar', 'Unsaved'), undo: l('Deshacer', 'Undo'), redo: l('Rehacer', 'Redo'), search: l('Buscar o hacer algo', 'Search or do something'),
  cancel: l('Cancelar', 'Cancel'), close: l('Cerrar', 'Close'), advanced: l('Avanzado', 'Advanced'), restore: l('Volver al valor de fábrica', 'Back to the factory value'), changed: l('Cambiado respecto de fábrica', 'Changed from the factory value'), none: l('Ninguno', 'None'), choose: l('Elegir…', 'Choose…'), add: l('Agregar', 'Add'), remove: l('Quitar', 'Remove'), missing: l('no existe', 'doesn’t exist'),
  pickCell: l('Haz clic en el mapa para elegir la casilla.', 'Click the map to choose the tile.'), place: l('Lugar', 'Place'),
  nothing: l('Nada con ese nombre.', 'Nothing by that name.'), up: l('Subir', 'Move up'), down: l('Bajar', 'Move down'), copy: l('Duplicar', 'Duplicate'), del: l('Borrar', 'Delete'), rename: l('Cambiar el nombre', 'Rename'), done: l('Listo', 'Done'),
  yes: l('Sí', 'Yes'), no: l('No', 'No'),
} as const;

export const SECTIONS: Record<SectionId, { name: L; icon: string; docs: readonly DocName[]; later?: L }> = {
  project: { name: l('Resumen', 'Overview'), icon: 'layout-dashboard', docs: [] },
  maps: { name: l('Mapas', 'Maps'), icon: 'map', docs: ['tilesets'] },
  actors: { name: l('Personajes', 'Characters'), icon: 'users', docs: ['actors', 'progression', 'graphics'], later: l('Editar personajes llega con la fase de datos y combate.', 'Editing characters comes with the data and battle phase.') },
  battle: { name: l('Combate', 'Battle'), icon: 'swords', docs: ['skills', 'enemies', 'troops', 'statuses', 'elements', 'rules', 'battle'], later: l('Editar el combate llega con la fase de datos y combate.', 'Editing battles comes with the data and battle phase.') },
  items: { name: l('Objetos', 'Items'), icon: 'backpack', docs: ['items'], later: l('Editar objetos llega con la fase de datos y combate.', 'Editing items comes with the data and battle phase.') },
  story: { name: l('Historia', 'Story'), icon: 'book-open', docs: ['common'] },
  interface: { name: l('Interfaz', 'Interface'), icon: 'panels-top-left', docs: ['interface', 'title', 'credits', 'tutorials', 'texts', 'world'], later: l('El tema, los menús y el título llegan en la fase 4.', 'The theme, menus and title come in phase 4.') },
  sound: { name: l('Sonido', 'Sound'), icon: 'music', docs: ['audio'], later: l('La música y el compositor llegan en la fase 4.', 'Music and the composer come in phase 4.') },
  cutaways: { name: l('Cinemáticas', 'Cinematics'), icon: 'clapperboard', docs: ['cutaways'], later: l('La línea de tiempo llega en la fase 4.', 'The timeline comes in phase 4.') },
  plugins: { name: l('Plugins', 'Plugins'), icon: 'puzzle', docs: [], later: l('Los plugins llegan en la fase 4.', 'Plugins come in phase 4.') },
  settings: { name: l('Ajustes', 'Settings'), icon: 'settings', docs: ['options'] },
};

export const DOC_LABELS: Record<DocName, L> = {
  actors: l('Personajes', 'Characters'), skills: l('Habilidades', 'Skills'), enemies: l('Enemigos', 'Enemies'), troops: l('Grupos de enemigos', 'Enemy troops'), items: l('Objetos', 'Items'), statuses: l('Estados', 'Statuses'), elements: l('Elementos', 'Elements'),
  tilesets: l('Tilesets', 'Tilesets'), tutorials: l('Tutoriales', 'Tutorials'), cutaways: l('Cinemáticas', 'Cinematics'), common: l('Eventos comunes', 'Common events'), rules: l('Reglas', 'Rules'), progression: l('Niveles', 'Levels'), battle: l('Pantalla de combate', 'Battle screen'),
  graphics: l('Gráficos', 'Graphics'), audio: l('Sonido', 'Sound'), interface: l('Interfaz', 'Interface'), title: l('Título', 'Title'), credits: l('Créditos', 'Credits'), options: l('Opciones', 'Options'), texts: l('Textos', 'Texts'), world: l('Mapa mundi', 'World map'),
};
