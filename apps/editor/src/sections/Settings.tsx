// Ajustes: los del juego (el manifiesto), las opciones con que se juega y los de este editor.
import { l, MANIFEST_FIELDS, OPTIONS_FIELDS, type Field, type Fields, type L, type Path } from '@tenfold-studio/core';
import { FolderOpen, RefreshCw } from 'lucide-react';
import { api } from '../lib/api';
import { attempt, setLang, setTheme, useStore, type SettingsTab, type Theme } from '../lib/store';
import { SECTION_TABS } from '../lib/strings';
import { FieldSet } from '../ui/Form';
import { Group } from '../ui/Group';
import { useT } from '../ui/bits';
import { Keys } from './Keys';

const T = {
  title: l('Ajustes', 'Settings'), tabs: SECTION_TABS.settings,
  general: l('El juego', 'The game'), generalHelp: l('Nombre, idioma y datos generales.', 'Name, language and general details.'), other: l('Otras opciones', 'Other options'), otherHelp: l('La mayoría de los juegos no necesita cambiarlas.', 'Most games don’t need to change these.'),
  look: l('Apariencia', 'Appearance'), lookHelp: l('Estos ajustes cambian el editor, no el juego.', 'These settings change the editor, not the game.'), lang: l('Idioma del editor', 'Editor language'), theme: l('Tema', 'Theme'), folder: l('Carpeta del proyecto', 'Project folder'), folderHelp: l('Aquí están todos los archivos del juego. Puedes copiar la carpeta o usarla con git.', 'This folder contains all of the game’s files. You can copy it or use it with git.'), show: l('Mostrar la carpeta', 'Show folder'),
  version: l('Versión del editor', 'Editor version'), versionHelp: l('El editor no busca actualizaciones por su cuenta. Al hacerlo, consulta la página del proyecto en GitHub.', 'The editor doesn’t look for updates on its own. When you check, it asks the project’s page on GitHub.'), check: l('Buscar actualizaciones', 'Check for updates'),
  themes: { system: l('Según el sistema', 'Match system'), light: l('Claro', 'Light'), dark: l('Oscuro', 'Dark') } satisfies Record<Theme, L>,
};
const HELP: Record<string, L> = {
  screen: l('Resolución del juego. La imagen se amplía para ajustarse a la ventana.', 'The game’s resolution. The image is scaled up to fit the window.'), start: l('Equipo, dinero, objetos y posición al empezar una partida nueva.', 'Party, money, items and position at the start of a new game.'), save: l('Ranuras disponibles y autoguardado.', 'Available slots and autosave.'),
  map: l('Velocidad al caminar y zoom de la cámara. Si dejas un campo en blanco, se usa el valor del motor, que aparece en gris.', 'Walking speed and camera zoom. If you leave a field blank, the engine’s value is used, shown in gray.'), defaults: l('El jugador puede cambiarlos después en el menú de opciones.', 'Players can change them later in the options menu.'),
};

const isGroup = (f: Field): f is Extract<Field, { kind: 'object' }> => f.kind === 'object';

function Groups({ fields, path, title, help }: { fields: Fields; path: Path; title: L; help: L }) {
  const list = Object.entries(fields), groups = list.filter((e): e is [string, Extract<Field, { kind: 'object' }>] => isGroup(e[1]));
  const loose = <Group key="loose" title={title} help={help}><div className="grid"><FieldSet fields={fields} path={path} skip={groups.map(([k]) => k)} /></div></Group>;
  const rest = groups.map(([k, f]) => <Group key={k} title={f.label} help={HELP[k]}><div className="grid"><FieldSet fields={f.fields} path={[...path, k]} /></div></Group>);
  return path[0] === 'manifest' ? [loose, ...rest] : [...rest, loose];
}

export function Settings() {
  const t = useT(), at = useStore(s => s.tab), tab: SettingsTab = at in T.tabs ? at as SettingsTab : 'game', lang = useStore(s => s.lang), theme = useStore(s => s.theme), dir = useStore(s => s.dir);
  return (
    <>
      <header className="title-row"><h1>{t(T.title)}</h1></header>
      <div className="tabs" role="tablist">{(Object.keys(T.tabs) as SettingsTab[]).map(k => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { useStore.setState({ tab: k, focus: null }); }}>{t(T.tabs[k])}</button>)}</div>
      {tab === 'game' && <Groups fields={MANIFEST_FIELDS} path={['manifest']} title={T.general} help={T.generalHelp} />}
      {tab === 'options' && <Groups fields={OPTIONS_FIELDS} path={['data', 'options']} title={T.other} help={T.otherHelp} />}
      {tab === 'keys' && <Keys />}
      {tab === 'editor' && <>
        <Group title={T.look} help={T.lookHelp}><div className="grid">
          <div className="field"><label htmlFor="ed-lang">{t(T.lang)}</label><select id="ed-lang" value={lang} onChange={e => { setLang(e.target.value as 'es' | 'en'); }}><option value="es">Español</option><option value="en">English</option></select></div>
          <div className="field"><label htmlFor="ed-theme">{t(T.theme)}</label><select id="ed-theme" value={theme} onChange={e => { setTheme(e.target.value as Theme); }}>{(Object.keys(T.themes) as Theme[]).map(k => <option key={k} value={k}>{t(T.themes[k])}</option>)}</select></div>
        </div></Group>
        <Group title={T.folder} help={T.folderHelp}><p className="path">{dir}</p><button type="button" onClick={() => { void api.reveal(); }}><FolderOpen size={16} strokeWidth={1.6} />{t(T.show)}</button></Group>
        <Group title={T.version} help={T.versionHelp}><button type="button" onClick={() => { void attempt(() => api.checkUpdates()); }}><RefreshCw size={16} strokeWidth={1.6} />{t(T.check)}</button></Group>
      </>}
    </>
  );
}
