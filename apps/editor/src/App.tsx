// La ventana: barra de arriba, secciones a la izquierda, la hoja de trabajo y los problemas abajo.
import { l, type DocName, type L, type Problem } from '@tenfold-studio/core';
import { ChevronDown, ChevronUp, Package, Play, Redo2, Save, Search, Undo2 } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { api } from './lib/api';
import { S, SECTIONS } from './lib/strings';
import { closeProject, connect, discardRecovery, go, isDirty, openProject, play, recover, redo, reload, save, undo, useStore, type SectionId } from './lib/store';
import { BattleData } from './sections/BattleData';
import { Characters } from './sections/Characters';
import { Cutaways } from './sections/Cutaways';
import { ExportGame } from './sections/ExportGame';
import { Interface } from './sections/Interface';
import { Items } from './sections/Items';
import { Maps } from './sections/Maps';
import { Overview } from './sections/Overview';
import { Plugins } from './sections/Plugins';
import { Sound } from './sections/Sound';
import { Story } from './sections/Story';
import { Settings } from './sections/Settings';
import { NewProject, Welcome } from './sections/Welcome';
import { reveal } from './lib/work';
import { Boundary } from './ui/Boundary';
import { useDescribe } from './ui/Commands';
import { Dialog, Icon, Mark, useProject, useT } from './ui/bits';
import { Palette } from './ui/Palette';

const T = {
  problems: (e: number, w: number) => l([e && `${e} ${e === 1 ? 'error' : 'errores'}`, w && `${w} ${w === 1 ? 'aviso' : 'avisos'}`].filter(Boolean).join(', ') || 'Sin problemas', [e && `${e} ${e === 1 ? 'error' : 'errors'}`, w && `${w} ${w === 1 ? 'warning' : 'warnings'}`].filter(Boolean).join(', ') || 'No problems'),
  none: l('No se encontraron problemas.', 'No problems found.'), error: l('Error', 'Error'), warn: l('Aviso', 'Warning'), playing: l('Al jugar', 'While playing'),
  recovery: (d: string) => l(`Hay cambios sin guardar del ${d}.`, `There are unsaved changes from ${d}.`), recover: l('Recuperar', 'Restore'), discard: l('Descartar', 'Discard'),
  outside: (n: number) => l(n === 1 ? 'Un archivo del proyecto cambió fuera del editor.' : `${n} archivos del proyecto cambiaron fuera del editor.`, n === 1 ? 'A project file changed outside the editor.' : `${n} project files changed outside the editor.`), theirs: l('Cargar los cambios', 'Load the changes'), mine: l('Mantener mi versión', 'Keep my version'),
  conflict: l('El proyecto cambió fuera del editor', 'The project changed outside the editor'), conflictText: l('Estos archivos se modificaron fuera del editor desde que abriste el proyecto. Si los sobrescribes, se perderán esos cambios.', 'These files were modified outside the editor after you opened the project. If you overwrite them, those changes will be lost.'), over: l('Sobrescribir', 'Overwrite'), sections: l('Secciones', 'Sections'), project: l('Proyecto', 'Project'), fresh: l('Proyecto nuevo…', 'New project…'), open: l('Abrir…', 'Open…'), example: l('Abrir el ejemplo…', 'Open the example…'), folder: l('Mostrar la carpeta', 'Show folder'), shut: l('Cerrar el proyecto', 'Close the project'),
};
const MAC = api.platform === 'darwin', CMD = MAC ? '⌘' : 'Ctrl+';

const sectionOf = (p: Problem): SectionId => {
  if (p.path[0] === 'manifest') return 'settings';
  if (p.path[0] === 'data') return (Object.keys(SECTIONS) as SectionId[]).find(s => SECTIONS[s].docs.includes(p.path[1] as DocName)) ?? 'project';
  return p.path[0] === 'plugins' ? 'plugins' : 'maps';
};

function Banner({ children, actions }: { children: ReactNode; actions: ReactNode }) { return <div className="banner" role="status"><span>{children}</span>{actions}</div>; }

function Problems() {
  const t = useT(), list = useStore(s => s.problems), playErrors = useStore(s => s.playErrors), words = useDescribe();
  return (
    <div className="problems" id="problems">
      {!list.length && !playErrors.length && <p className="empty">{t(T.none)}</p>}
      <ul>
        {playErrors.map((m, i) => <li key={`p${i}`}><span className="row"><span className="pill bad">{t(T.playing)}</span><span>{m}</span></span></li>)}
        {list.map((p, i) => <li key={i}><button type="button" className="row" onClick={() => { if (!reveal(p.path, p.at)) go(sectionOf(p), { tab: p.path[1] === 'options' ? 'options' : 'game', focus: p.path.join('/') }); }}><span className={`pill ${p.level === 'error' ? 'bad' : 'warn'}`}>{t(p.level === 'error' ? T.error : T.warn)}</span><span>{t(p.text)}</span><span className="muted">{p.path.length > 1 && p.path[0] === 'maps' ? words.place(p.path) : t(SECTIONS[sectionOf(p)].name)}</span></button></li>)}
      </ul>
    </div>
  );
}

/** Lo del menú Archivo, a mano: en Windows la barra de menús no se ve. */
function ProjectMenu() {
  const t = useT(), name = useProject().manifest.name, dir = useStore(s => s.dir), ref = useRef<HTMLDivElement>(null);
  const item = (label: L, run: () => void) => <button type="button" onClick={() => { ref.current?.hidePopover(); run(); }}>{t(label)}</button>;
  return (
    <>
      <button type="button" title={dir} aria-label={`${t(T.project)}: ${name}`} popoverTarget="project-menu"><span className="scope">{name}</span><ChevronDown size={14} /></button>
      <div ref={ref} id="project-menu" className="menu" popover="auto">
        {item(T.fresh, () => { useStore.setState({ creating: 'starter' }); })}{item(T.open, () => { void openProject(); })}{item(T.example, () => { useStore.setState({ creating: 'village' }); })}
        <hr />{item(T.folder, () => { void api.reveal(); })}{item(T.shut, () => { void closeProject(); })}
      </div>
    </>
  );
}

function Studio() {
  const t = useT(), s = useStore(), dirty = isDirty(s), errors = s.problems.filter(x => x.level === 'error').length + s.playErrors.length, warns = s.problems.filter(x => x.level === 'warn').length;
  const hour = new Intl.DateTimeFormat(s.lang, { timeStyle: 'short' }), day = new Intl.DateTimeFormat(s.lang, { dateStyle: 'medium', timeStyle: 'short' });
  // Sobre un mapa cada píxel cuenta: en ventanas angostas las secciones quedan como íconos.
  const wide: Partial<Record<SectionId, () => ReactNode>> = { maps: Maps, actors: Characters, battle: BattleData, items: Items, interface: Interface, sound: Sound, cutaways: Cutaways, plugins: Plugins }, Wide = wide[s.section], full = !!Wide;
  return (
    <div className="studio" data-full={full || undefined}>
      <header className="bar">
        <div className="brand"><Mark size={22} /><ProjectMenu /></div>
        <button type="button" className="search" onClick={() => { useStore.setState({ palette: true }); }}><Search size={14} />{t(S.search)}<kbd>{CMD}K</kbd></button>
        <div className="tools">
          <button type="button" className="icon" title={s.past.length ? `${t(S.undo)}: ${t(s.past.at(-1)!.label)}` : t(S.undo)} aria-label={t(S.undo)} disabled={!s.past.length} onClick={undo}><Undo2 size={16} strokeWidth={1.6} /></button>
          <button type="button" className="icon" title={s.future.length ? `${t(S.redo)}: ${t(s.future[0].label)}` : t(S.redo)} aria-label={t(S.redo)} disabled={!s.future.length} onClick={redo}><Redo2 size={16} strokeWidth={1.6} /></button>
          <button type="button" disabled={!dirty} title={`${CMD}S`} onClick={() => { void save(); }}><Save size={16} strokeWidth={1.6} />{t(S.save)}</button>
          <button type="button" className="to-export" title={`${t(S.export)} (${CMD}E)`} aria-label={t(S.export)} onClick={() => { useStore.setState({ exporting: true }); }}><Package size={16} strokeWidth={1.6} /><span>{t(S.export)}</span></button>
          <button type="button" className="primary" title={MAC ? '⌘P' : 'F5'} onClick={() => { void play(); }}><Play size={14} fill="currentColor" />{t(S.play)}</button>
        </div>
      </header>
      <nav aria-label={t(T.sections)}>{(Object.keys(SECTIONS) as SectionId[]).map(id => <button key={id} type="button" aria-current={s.section === id ? 'page' : undefined} title={full ? t(SECTIONS[id].name) : undefined} aria-label={t(SECTIONS[id].name)} onClick={() => { go(id); }}><Icon name={SECTIONS[id].icon} /><span>{t(SECTIONS[id].name)}</span></button>)}</nav>
      <div className="sheet">
        {s.recovery && <Banner actions={<><button type="button" onClick={() => { void recover(); }}>{t(T.recover)}</button><button type="button" className="quiet" onClick={() => { void discardRecovery(); }}>{t(T.discard)}</button></>}>{t(T.recovery(day.format(s.recovery.at)))}</Banner>}
        {s.outside.length > 0 && <Banner actions={<><button type="button" onClick={() => { void reload(); }}>{t(T.theirs)}</button><button type="button" className="quiet" onClick={() => { useStore.setState({ outside: [] }); }}>{t(T.mine)}</button></>}>{t(T.outside(s.outside.length))}</Banner>}
        <main key={s.section} data-full={full || undefined}><Boundary>{s.section === 'project' ? <Overview /> : Wide ? <Wide /> : s.section === 'story' ? <Story /> : <Settings />}</Boundary></main>
        <footer>
          <button type="button" className="quiet" aria-expanded={s.problemsOpen} aria-controls="problems" onClick={() => { useStore.setState({ problemsOpen: !s.problemsOpen }); }}>{s.problemsOpen ? <ChevronDown size={14} /> : <ChevronUp size={14} />}<span className="state" data-level={errors ? 'bad' : warns ? 'warn' : 'good'} />{t(T.problems(errors, warns))}</button>
          <span className="muted">{s.baking ? t(S.baking) : dirty ? t(S.unsaved) : s.savedAt ? `${t(S.saved)} ${hour.format(s.savedAt)}` : ''}</span>
        </footer>
        {s.problemsOpen && <Problems />}
      </div>
      {s.palette && <Palette />}
      {s.exporting && <ExportGame />}
      {s.conflict.length > 0 && <Dialog title={t(T.conflict)} onClose={() => { useStore.setState({ conflict: [] }); }}><p>{t(T.conflictText)}</p><ul className="files">{s.conflict.map(f => <li key={f}>{f}</li>)}</ul><div className="actions"><button type="button" onClick={() => { useStore.setState({ conflict: [] }); }}>{t(S.cancel)}</button><button type="button" onClick={() => { void reload(); }}>{t(T.theirs)}</button><button type="button" className="primary" onClick={() => { void save(true); }}>{t(T.over)}</button></div></Dialog>}
    </div>
  );
}

export function App() {
  const open = useStore(s => !!s.project), lang = useStore(s => s.lang), creating = useStore(s => s.creating), notices = useStore(s => s.notices);
  useEffect(connect, []);
  useEffect(() => { document.documentElement.lang = lang; document.documentElement.dataset.os = MAC ? 'mac' : 'win'; }, [lang]);
  return <>{open ? <Studio /> : <><div className="drag" /><Welcome /></>}{creating && <NewProject key={creating} template={creating} />}<div className="notices" aria-live="polite">{notices.map(n => <p key={n.id} data-tone={n.tone}>{n.text[lang]}</p>)}</div></>;
}
