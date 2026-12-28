// Ajustes: los del juego (el manifiesto), las opciones con que se juega y los de este editor.
import { l, MANIFEST_FIELDS, OPTIONS_FIELDS, type Field, type Fields, type L, type Path } from '@tenfold-gui/core';
import { FolderOpen } from 'lucide-react';
import type { ReactNode } from 'react';
import { api } from '../lib/api';
import { change, setLang, setTheme, useStore, type SettingsTab, type Theme } from '../lib/store';
import { FieldSet } from '../ui/Form';
import { MapPicture, useProject, useT } from '../ui/bits';

const T = {
  title: l('Ajustes', 'Settings'), tabs: { game: l('Juego', 'Game'), options: l('Movimiento y opciones', 'Movement and options'), editor: l('Editor', 'Editor') } satisfies Record<SettingsTab, L>,
  general: l('El juego', 'The game'), generalHelp: l('Cómo se llama y en qué idioma habla el motor.', 'What it’s called and which language the engine speaks.'), other: l('Otras opciones', 'Other options'), otherHelp: l('Detalles que casi ningún juego necesita cambiar.', 'Details almost no game needs to change.'),
  pick: l('Haz clic en el mapa para elegir la casilla donde empieza la partida.', 'Click the map to choose the tile where the game starts.'), startAt: l('Dónde empieza la partida', 'Where the game starts'),
  look: l('Apariencia', 'Appearance'), lookHelp: l('Solo cambia este editor, no el juego.', 'It only changes this editor, not the game.'), lang: l('Idioma del editor', 'Editor language'), theme: l('Tema', 'Theme'), folder: l('Carpeta del proyecto', 'Project folder'), folderHelp: l('Todo el juego está aquí, en archivos de texto e imágenes. Sirve para git y para copiarlo.', 'The whole game is here, as text files and images. It works with git, and you can copy it.'), show: l('Mostrar la carpeta', 'Show the folder'),
  themes: { system: l('Como el sistema', 'Same as the system'), light: l('Claro', 'Light'), dark: l('Oscuro', 'Dark') } satisfies Record<Theme, L>,
};
const HELP: Record<string, L> = {
  screen: l('El tamaño con que se dibuja el juego. En la ventana se agranda hasta donde quepa.', 'The size the game is drawn at. It grows to fit the window.'), start: l('Lo que tiene y dónde está quien empieza a jugar.', 'What new players have and where they are.'), save: l('Cuántas partidas se pueden guardar.', 'How many games can be saved.'),
  map: l('Qué tan rápido se camina y cuánto se acerca la cámara. En blanco vale el valor del motor, que se ve en gris.', 'How fast walking is and how close the camera gets. Left blank, the engine’s value applies, shown in gray.'), defaults: l('Quien juega los puede cambiar después en el menú de opciones.', 'Players can change them later in the options menu.'),
};

function Group({ title, help, children }: { title: L; help?: L; children: ReactNode }) {
  const t = useT();
  return <section className="setting"><div><h2>{t(title)}</h2>{help && <p>{t(help)}</p>}</div><div className="panel">{children}</div></section>;
}
const isGroup = (f: Field): f is Extract<Field, { kind: 'object' }> => f.kind === 'object';

function StartPicker() {
  const p = useProject(), t = useT(), { map, x, y } = p.manifest.start;
  if (!p.maps[map]) return null;
  return <div className="field" data-wide><p>{t(T.pick)}</p><div className="picker" style={{ maxWidth: `min(100%, ${Math.round(420 * p.maps[map].meta.width / p.maps[map].meta.height)}px)` }}><MapPicture id={map} label={p.maps[map].meta.name} pin={{ x, y }} onCell={(cx, cy) => { change(T.startAt, d => { d.manifest.start.x = cx; d.manifest.start.y = cy; }); }} /></div></div>;
}

function Groups({ fields, path, title, help }: { fields: Fields; path: Path; title: L; help: L }) {
  const list = Object.entries(fields), groups = list.filter((e): e is [string, Extract<Field, { kind: 'object' }>] => isGroup(e[1]));
  const loose = <Group key="loose" title={title} help={help}><div className="grid"><FieldSet fields={fields} path={path} skip={groups.map(([k]) => k)} /></div></Group>;
  const rest = groups.map(([k, f]) => <Group key={k} title={f.label} help={HELP[k]}><div className="grid">{k === 'start' && <StartPicker />}<FieldSet fields={f.fields} path={[...path, k]} /></div></Group>);
  return path[0] === 'manifest' ? [loose, ...rest] : [...rest, loose];
}

export function Settings() {
  const t = useT(), tab = useStore(s => s.tab), lang = useStore(s => s.lang), theme = useStore(s => s.theme), dir = useStore(s => s.dir);
  return (
    <>
      <header className="title-row"><h1>{t(T.title)}</h1></header>
      <div className="tabs" role="tablist">{(Object.keys(T.tabs) as SettingsTab[]).map(k => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { useStore.setState({ tab: k, focus: null }); }}>{t(T.tabs[k])}</button>)}</div>
      {tab === 'game' && <Groups fields={MANIFEST_FIELDS} path={['manifest']} title={T.general} help={T.generalHelp} />}
      {tab === 'options' && <Groups fields={OPTIONS_FIELDS} path={['data', 'options']} title={T.other} help={T.otherHelp} />}
      {tab === 'editor' && <>
        <Group title={T.look} help={T.lookHelp}><div className="grid">
          <div className="field"><label htmlFor="ed-lang">{t(T.lang)}</label><select id="ed-lang" value={lang} onChange={e => { setLang(e.target.value as 'es' | 'en'); }}><option value="es">Español</option><option value="en">English</option></select></div>
          <div className="field"><label htmlFor="ed-theme">{t(T.theme)}</label><select id="ed-theme" value={theme} onChange={e => { setTheme(e.target.value as Theme); }}>{(Object.keys(T.themes) as Theme[]).map(k => <option key={k} value={k}>{t(T.themes[k])}</option>)}</select></div>
        </div></Group>
        <Group title={T.folder} help={T.folderHelp}><p className="path">{dir}</p><button type="button" onClick={() => { void api.reveal(); }}><FolderOpen size={16} strokeWidth={1.6} />{t(T.show)}</button></Group>
      </>}
    </>
  );
}
