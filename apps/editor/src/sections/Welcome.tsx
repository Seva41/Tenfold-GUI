// Sin proyecto abierto: empezar uno, abrir otro o seguir con uno de antes.
import { l, type Lang } from '@tenfold-studio/core';
import { FolderOpen, X } from 'lucide-react';
import { useState } from 'react';
import type { Template } from '../../electron/api';
import { S } from '../lib/strings';
import { createProject, forgetRecent, openProject, openRecent, useStore } from '../lib/store';
import { Dialog, Mark, useT } from '../ui/bits';

const T = {
  title: l('Tenfold Studio', 'Tenfold Studio'), sub: l('Editor visual de RPG por turnos en 2D.', 'A visual editor for 2D turn-based RPGs.'),
  fresh: l('Proyecto nuevo', 'New project'), freshSub: l('Incluye un mapa, un héroe y un enemigo.', 'Includes one map, one hero and one enemy.'), example: l('Aldea de ejemplo', 'Example village'), exampleSub: l('Un juego corto y completo que puedes jugar y modificar.', 'A short, complete game you can play and modify.'),
  open: l('Abrir una carpeta', 'Open a folder'), recent: l('Recientes', 'Recent'), noRecent: l('Aquí aparecerán los proyectos que abras.', 'Projects you open will appear here.'), gone: l('No se encuentra la carpeta', 'Folder not found'), forget: l('Quitar de la lista', 'Remove from the list'),
  name: l('Nombre del juego', 'Game name'), lang: l('Idioma del juego', 'Game language'), langHelp: l('Se usa en los menús y mensajes del motor. Puedes cambiarlo después.', 'Used for the engine’s menus and messages. You can change it later.'), exampleLang: l('Los diálogos del ejemplo están en inglés.', 'The example’s dialogue is in English.'), create: l('Elegir ubicación…', 'Choose location…'), mine: l('Mi juego', 'My game'),
};

export function NewProject({ template }: { template: Template }) {
  const t = useT(), ui = useStore(s => s.lang), [name, setName] = useState(template === 'village' ? 'Example Village' : T.mine[ui]), [lang, setLang] = useState<Lang>(template === 'village' ? 'en' : ui), [busy, setBusy] = useState(false);
  const close = () => { useStore.setState({ creating: null }); };
  return (
    <Dialog title={t(template === 'village' ? T.example : T.fresh)} onClose={close}>
      <form onSubmit={e => { e.preventDefault(); setBusy(true); void createProject({ template, name, lang }).finally(() => { setBusy(false); }); }}>
        <div className="field"><label htmlFor="new-name">{t(T.name)}</label><input id="new-name" autoFocus required maxLength={80} value={name} onChange={e => { setName(e.target.value); }} onFocus={e => { e.target.select(); }} /></div>
        {template === 'village' ? <p className="help">{t(T.exampleLang)}</p>
          : <div className="field"><label htmlFor="new-lang">{t(T.lang)}</label><select id="new-lang" value={lang} onChange={e => { setLang(e.target.value as Lang); }}><option value="es">Español</option><option value="en">English</option></select><p className="help">{t(T.langHelp)}</p></div>}
        <div className="actions"><button type="button" onClick={close}>{t(S.cancel)}</button><button type="submit" className="primary" disabled={busy || !name.trim()}>{t(T.create)}</button></div>
      </form>
    </Dialog>
  );
}

export function Welcome() {
  const t = useT(), lang = useStore(s => s.lang), recents = useStore(s => s.recents), date = new Intl.DateTimeFormat(lang, { dateStyle: 'medium' });
  const start = (creating: Template) => () => { useStore.setState({ creating }); };
  return (
    <main className="welcome">
      <div className="welcome-start">
        <Mark size={72} />
        <h1>{t(T.title)}</h1>
        <p>{t(T.sub)}</p>
        <div className="choices">
          <button type="button" className="choice" onClick={start('starter')}><strong>{t(T.fresh)}</strong><span>{t(T.freshSub)}</span></button>
          <button type="button" className="choice" onClick={start('village')}><strong>{t(T.example)}</strong><span>{t(T.exampleSub)}</span></button>
        </div>
        <button type="button" onClick={() => { void openProject(); }}><FolderOpen size={16} strokeWidth={1.6} />{t(T.open)}</button>
      </div>
      <section className="welcome-recent" aria-labelledby="recent">
        <h2 id="recent">{t(T.recent)}</h2>
        {recents.length ? <ul>{recents.map(r => (
          <li key={r.dir}>
            <button type="button" className="recent" disabled={!r.exists} onClick={() => { void openRecent(r.dir); }}><strong>{r.name}</strong><span className="where" title={r.dir}>{r.exists ? r.dir : t(T.gone)}</span><span className="when">{date.format(r.at)}</span></button>
            <button type="button" className="icon" aria-label={`${t(T.forget)}: ${r.name}`} title={t(T.forget)} onClick={() => { void forgetRecent(r.dir); }}><X size={14} /></button>
          </li>))}</ul> : <p className="empty">{t(T.noRecent)}</p>}
      </section>
    </main>
  );
}
