// Plugins: código propio del juego. Lo que declara `plugin.json` aparece como comandos y ajustes; `main.ts` se escribe aquí
// mismo o en cualquier editor de código, y solo corre dentro de la ventana del juego.
import { l, newPlugin, settingFields, slug, type L } from '@tenfold-studio/core';
import { ArrowDown, ArrowUp, FileCode, FolderOpen, Import, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { S } from '../lib/strings';
import { attempt, change, explain, notify, readPlugin, useStore, withPlugin } from '../lib/store';
import { Dialog, Icon, useProject, useT } from '../ui/bits';
import { FieldSet } from '../ui/Form';
import { Side } from '../ui/Side';

const T = {
  fresh: l('Plugin nuevo', 'New plugin'), bring: l('Importar un plugin desde una carpeta', 'Import a plugin from a folder'), create: l('Crear el plugin', 'Create the plugin'), name: l('Nombre', 'Name'), folder: (id: string): L => l(`Se guarda en plugins/${id}`, `Saved in plugins/${id}`), taken: l('Ya hay un plugin con ese nombre.', 'There’s already a plugin with that name.'),
  none: l('Los plugins agregan funciones que el editor no incluye, como comandos de eventos o cambios en las escenas del motor. Se escriben en TypeScript, y los nuevos traen un comando de ejemplo.', 'Plugins add features the editor doesn’t include, such as event commands or changes to the engine’s scenes. They’re written in TypeScript, and new ones come with a sample command.'),
  on: l('Activado', 'On'), use: l('Usar este plugin en el juego', 'Use this plugin in the game'), off: l('desactivado', 'off'), order: l('Cambiar el orden de los plugins', 'Change the plugin order'), earlier: l('Cargar antes', 'Load earlier'), later: l('Cargar después', 'Load later'), reveal: l('Abrir su carpeta', 'Open its folder'),
  drop: (n: string): L => l(`Mover «${n}» a la papelera`, `Move “${n}” to the trash`), ask: (n: string): L => l(`La carpeta de «${n}» se moverá a la papelera del sistema. No podrás deshacerlo desde el editor. ¿Quieres continuar?`, `The “${n}” folder will be moved to the system trash. You can’t undo this from the editor. Continue?`),
  code: l('Código', 'Code'), saved: l('Sin errores. Los cambios se guardan automáticamente.', 'No errors. Changes are saved automatically.'), saving: l('Guardando…', 'Saving…'), wrong: l('Error de compilación', 'Compilation error'), commands: l('Comandos que agrega', 'Commands it adds'), noCommands: l('Este plugin no agrega comandos.', 'This plugin doesn’t add any commands.'), settings: l('Ajustes', 'Settings'), about: l('Los plugins solo se ejecutan dentro de la ventana del juego. No tienen acceso a tus archivos ni al editor.', 'Plugins only run inside the game window. They have no access to your files or the editor.'),
  toggle: l('Activar o desactivar un plugin', 'Turn a plugin on or off'),
};
const WAIT = 700;

function NewPlugin({ onClose, onMade }: { onClose: () => void; onMade: (id: string) => void }) {
  const t = useT(), p = useProject(), lang = useStore(s => s.lang), [name, setName] = useState(''), id = slug(name, 'plugin').normalize('NFD').replace(/[^a-z0-9-]/g, '').replace(/^[^a-z]+/, '').slice(0, 40) || 'plugin', taken = id in p.plugins;
  const make = async () => { if (await withPlugin(id, () => api.createPlugin(id, newPlugin(id, name.trim() || t(T.fresh), lang)))) { onMade(id); onClose(); } };
  return (
    <Dialog title={t(T.fresh)} onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); if (!taken) void make(); }}>
        <div className="field"><label htmlFor="plugin-name">{t(T.name)}</label><input id="plugin-name" autoFocus value={name} onChange={e => { setName(e.target.value); }} /><p className={taken ? 'hint wrong' : 'help'}>{t(taken ? T.taken : T.folder(id))}</p></div>
        <div className="actions"><button type="button" onClick={onClose}>{t(S.cancel)}</button><button type="submit" className="primary" disabled={taken}>{t(T.create)}</button></div>
      </form>
    </Dialog>
  );
}

/** Los archivos del plugin. Se guardan solos al dejar de escribir, y cada vez se compilan para avisar de un error. */
function Code({ id }: { id: string }) {
  const t = useT(), [files, setFiles] = useState<Record<string, string> | null>(null), [file, setFile] = useState('main.ts'), [errors, setErrors] = useState<string[]>([]), [busy, setBusy] = useState(false), pending = useRef<{ file: string; text: string } | null>(null), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), gutter = useRef<HTMLPreElement>(null), turn = useRef(0);
  const flush = useCallback(async () => {
    const w = pending.current, n = ++turn.current;
    clearTimeout(timer.current); pending.current = null;
    if (!w) return;
    let found: string[];
    try { found = await api.writePlugin(id, w.file, w.text); if (w.file === 'plugin.json') await readPlugin(id); } catch (e) { found = [`${w.file}: ${t(explain(e))}`]; }
    if (n === turn.current) { setErrors(found); setBusy(!!pending.current); }
  }, [id, t]);
  const last = useRef(flush);
  last.current = flush;
  useEffect(() => {
    let live = true;
    void attempt(async () => { const f = await api.pluginFiles(id); if (!live) return; setFiles(f); setFile(x => (x in f ? x : Object.keys(f)[0] ?? '')); const found = await api.checkPlugin(id); if (live) setErrors(found); });
    // Al salir, lo que faltaba por guardar se guarda.
    return () => { live = false; void last.current(); };
  }, [id]);
  // Alguien pudo cambiarlos en su propio editor de código: al volver a la ventana se leen otra vez.
  useEffect(() => { const back = () => { if (!pending.current) void api.pluginFiles(id).then(setFiles).catch(console.error); }; window.addEventListener('focus', back); return () => { window.removeEventListener('focus', back); }; }, [id]);
  if (!files) return null;
  const text = files[file] ?? '', names = Object.keys(files).sort((a, b) => Number(b === 'main.ts') - Number(a === 'main.ts') || a.localeCompare(b));
  const write = (next: string) => { setFiles({ ...files, [file]: next }); if (pending.current && pending.current.file !== file) void flush(); pending.current = { file, text: next }; setBusy(true); clearTimeout(timer.current); timer.current = setTimeout(() => { void last.current(); }, WAIT); };
  return (
    <section>
      <div className="tabs code-files" role="tablist" aria-label={t(T.code)}>{names.map(f => <button key={f} type="button" role="tab" aria-selected={f === file} onClick={() => { void flush(); setFile(f); }}>{f}</button>)}</div>
      <div className="code"><pre ref={gutter} aria-hidden>{text.split('\n').map((_, i) => i + 1).join('\n')}</pre>
        <textarea spellCheck={false} wrap="off" aria-label={file} value={text} onScroll={e => { if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop; }} onBlur={() => { void flush(); }} onChange={e => { write(e.target.value); }}
          onKeyDown={e => { if (e.key !== 'Tab' || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return; e.preventDefault(); document.execCommand('insertText', false, '  '); }} /></div>
      {errors.length ? <div className="code-errors" role="alert"><strong>{t(T.wrong)}</strong><ul>{errors.map((x, i) => <li key={i}>{x.replace(`plugins/${id}/`, '')}</li>)}</ul></div> : <p className="help" role="status">{t(busy ? T.saving : T.saved)}</p>}
    </section>
  );
}

export function Plugins() {
  const p = useProject(), t = useT(), asked = useStore(s => s.pick), [picked, setPicked] = useState(asked), [making, setMaking] = useState(false), on = p.manifest.plugins, ids = [...on.filter(x => x in p.plugins), ...Object.keys(p.plugins).filter(x => !on.includes(x)).sort()], id = ids.includes(picked) ? picked : ids[0] as string | undefined, m = id ? p.plugins[id] : undefined;
  useEffect(() => { if (asked) setPicked(asked); }, [asked]);
  const enable = (x: string, yes: boolean) => { change(T.toggle, q => { q.manifest.plugins = yes ? [...q.manifest.plugins.filter(k => k !== x), x] : q.manifest.plugins.filter(k => k !== x); }); };
  const shift = (by: number) => { change(T.order, q => { const list = q.manifest.plugins, i = list.indexOf(id!); [list[i], list[i + by]] = [list[i + by], list[i]]; }); };
  const made = (x: string) => { enable(x, true); setPicked(x); };
  const bring = () => attempt(async () => { const x = await api.importPlugin(); if (x) { await readPlugin(x); made(x); } });
  const drop = async () => { if (!id || !m || !window.confirm(t(T.ask(m.name)))) return; if (await withPlugin(id, () => api.removePlugin(id))) { enable(id, false); notify(T.drop(m.name)); } };
  const tool = (label: L, icon: React.ReactNode, run: () => void, off = false) => <button type="button" className="icon" title={t(label)} aria-label={t(label)} disabled={off} onClick={run}>{icon}</button>, at = id ? on.indexOf(id) : -1, fields = m ? settingFields(m) : {}, commands = Object.entries(m?.commands ?? {});
  return (
    <div className="work">
      <div className="map-list">
        <div className="list-body"><ul>{ids.map(x => <li key={x}><button type="button" className="entry" aria-current={x === id || undefined} onClick={() => { setPicked(x); }}><span>{p.plugins[x].name}</span>{!on.includes(x) && <span className="muted num">{t(T.off)}</span>}</button></li>)}</ul></div>
        <div className="list-tools">{tool(T.fresh, <Plus size={16} strokeWidth={1.6} />, () => { setMaking(true); })}{tool(T.bring, <Import size={16} strokeWidth={1.6} />, () => { void bring(); })}{tool(T.earlier, <ArrowUp size={16} strokeWidth={1.6} />, () => { shift(-1); }, at < 1)}{tool(T.later, <ArrowDown size={16} strokeWidth={1.6} />, () => { shift(1); }, at < 0 || at === on.length - 1)}</div>
      </div>
      {id && m ? <>
        <div className="entry-form" key={id}>
          <div className="plugin-head"><div><h1>{m.name}</h1><p className="muted">{[m.version, m.description].filter(Boolean).join(', ')}</p></div><label><input type="checkbox" role="switch" aria-label={t(T.use)} checked={at >= 0} onChange={e => { enable(id, e.target.checked); }} />{t(T.on)}</label></div>
          <Code key={id} id={id} />
        </div>
        <Side name="plugin-width" start={320} min={260}>
          {Object.keys(fields).length > 0 && <section><h3>{t(T.settings)}</h3><div className="stack"><FieldSet fields={fields} path={['data', 'options', 'plugins', id]} /></div></section>}
          <section><h3>{t(T.commands)}</h3>{commands.length ? <ul className="plugin-commands">{commands.map(([k, c]) => <li key={k}><Icon name={c.icon ?? 'puzzle'} /><span>{typeof c.label === 'string' ? c.label : k}</span></li>)}</ul> : <p className="muted">{t(T.noCommands)}</p>}</section>
          <p className="help">{t(T.about)}</p>
          <div className="stack start plugin-side"><button type="button" onClick={() => { void attempt(() => api.revealPlugin(id)); }}><FolderOpen size={14} />{t(T.reveal)}</button><button type="button" onClick={() => { void drop(); }}><Trash2 size={14} />{t(T.drop(m.name))}</button></div>
        </Side>
      </> : <div className="stage none"><FileCode size={24} strokeWidth={1.4} /><p>{t(T.none)}</p><div className="inline-row"><button type="button" onClick={() => { setMaking(true); }}><Plus size={14} />{t(T.fresh)}</button><button type="button" onClick={() => { void bring(); }}><Import size={14} />{t(T.bring)}</button></div></div>}
      {making && <NewPlugin onClose={() => { setMaking(false); }} onMade={made} />}
    </div>
  );
}
