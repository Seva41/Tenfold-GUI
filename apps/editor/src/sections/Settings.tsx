// Ajustes: los del juego (el manifiesto), las opciones con que se juega y los de este editor.
import { l, MANIFEST_FIELDS, OPTIONS_FIELDS, type Field, type Fields, type L, type Path } from '@tenfold-studio/core';
import { Copy, FolderOpen, KeyRound, RefreshCw } from 'lucide-react';
import { api } from '../lib/api';
import { useAgent } from '../lib/agent';
import { attempt, notify, setLang, setTheme, useStore, type SettingsTab, type Theme } from '../lib/store';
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

const A = {
  title: l('Agentes de IA', 'AI agents'), help: l('Un agente como Claude Code, Codex o Cursor puede leer este proyecto, cambiarlo, simular combates y jugarlo. Solo se conecta desde este computador, y cada cambio suyo se puede deshacer.', 'An agent such as Claude Code, Codex or Cursor can read this project, change it, simulate battles and play it. It can only connect from this computer, and each of its changes can be undone.'),
  on: l('Permitir que se conecten a este proyecto', 'Let them connect to this project'), plugins: l('Permitir que escriban plugins', 'Let them write plugins'), pluginsHelp: l('Los plugins son código que se ejecuta en el juego, también en el exportado. Lo que escribe en ellos se guarda al momento y no se puede deshacer.', 'Plugins are code that runs in the game, including the exported one. What they write there is saved right away and can’t be undone.'),
  how: l('Copia la configuración y pégala en la de tu agente. Necesita Node.js. También sirve con el editor cerrado: en ese caso, el agente trabaja directamente sobre la carpeta.', 'Copy the configuration and paste it into your agent’s. It needs Node.js. It also works with the editor closed: the agent then works directly on the folder.'),
  copy: l('Copiar configuración', 'Copy configuration'), http: l('Sin Node.js', 'Without Node.js'), httpHelp: l('Conexión directa, solo con el editor abierto. Lleva la clave: no la compartas ni la guardes en el proyecto.', 'Direct connection, only while the editor is open. It includes the key: don’t share it or save it in the project.'),
  copyHttp: l('Copiar con la clave', 'Copy with the key'), renew: l('Cambiar la clave', 'Change the key'), copied: l('Configuración copiada', 'Configuration copied'), renewed: l('Clave cambiada. Las conexiones directas anteriores dejan de funcionar.', 'Key changed. Earlier direct connections stop working.'),
};
function Agents() {
  const t = useT(), s = useAgent(), copy = (how: 'command' | 'http') => attempt(async () => { await api.copyAgent(how); notify(A.copied); });
  return (
    <Group title={A.title} help={A.help}>
      <div className="stack">
        <label className="switch"><input type="checkbox" role="switch" checked={s.on} onChange={e => { void attempt(() => api.setAgent({ on: e.target.checked })); }} />{t(A.on)}</label>
        {s.error && <p className="hint wrong">{s.error}</p>}
        {s.on && <>
          <div><label className="switch"><input type="checkbox" role="switch" checked={s.plugins} onChange={e => { void attempt(() => api.setAgent({ plugins: e.target.checked })); }} />{t(A.plugins)}</label><p className="hint">{t(A.pluginsHelp)}</p></div>
          <div><button type="button" onClick={() => { void copy('command'); }}><Copy size={16} strokeWidth={1.6} />{t(A.copy)}</button><p className="hint">{t(A.how)}</p></div>
          <details><summary>{t(A.http)}</summary><p className="hint">{t(A.httpHelp)}</p><p className="path">{s.url}</p><div className="row-tools">
            <button type="button" onClick={() => { void copy('http'); }}><Copy size={16} strokeWidth={1.6} />{t(A.copyHttp)}</button>
            <button type="button" onClick={() => { void attempt(async () => { await api.newAgentKey(); notify(A.renewed); }); }}><KeyRound size={16} strokeWidth={1.6} />{t(A.renew)}</button>
          </div></details>
        </>}
      </div>
    </Group>
  );
}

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
        <Agents />
        <Group title={T.version} help={T.versionHelp}><button type="button" onClick={() => { void attempt(() => api.checkUpdates()); }}><RefreshCw size={16} strokeWidth={1.6} />{t(T.check)}</button></Group>
      </>}
    </>
  );
}
