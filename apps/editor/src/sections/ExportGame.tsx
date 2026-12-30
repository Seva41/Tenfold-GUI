// Exportar: para dónde, con qué ícono y versión; cómo va; y qué quedó.
import { EXPORT_TARGETS, l, makeBundle, MANIFEST_FIELDS, type ExportTarget, type L } from '@tenfold-studio/core';
import { FolderOpen, Globe } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ExportDone, ExportProgress, ExportStep } from '../../electron/export';
import { api } from '../lib/api';
import { drawIcons, iconUrl } from '../lib/icon';
import { S } from '../lib/strings';
import { explain, prepare, useStore } from '../lib/store';
import { Dialog, useProject, useT } from '../ui/bits';
import { FieldSet } from '../ui/Form';

const T = {
  title: (n: string) => l(`Exportar «${n}»`, `Export “${n}”`), to: l('Plataformas', 'Platforms'), start: l('Exportar…', 'Export…'), icon: l('Ícono', 'Icon'),
  zip: l('Crear también un .zip para cada plataforma', 'Also create a .zip for each platform'),
  download: l('Las apps de escritorio necesitan Electron. Se descarga la primera vez, unos 120 MB por sistema.', 'Desktop apps need Electron. It’s downloaded the first time, about 120 MB per system.'),
  onlyMac: l('Solo se puede crear desde un Mac.', 'Can only be created on a Mac.'),
  errors: (n: number) => l(`Hay ${n} ${n === 1 ? 'error' : 'errores'} sin corregir. Es posible que el juego no funcione bien.`, `There ${n === 1 ? 'is 1 error' : `are ${n} errors`} left to fix. The game may not work properly.`), see: l('Ver los errores', 'View the errors'),
  done: l('Listo', 'Done'), show: l('Mostrar en la carpeta', 'Show in folder'), web: l('Probar en el navegador', 'Try in browser'),
  unsigned: l('Las apps no tienen firma de desarrollador, así que Windows y macOS mostrarán una advertencia la primera vez que se abran.', 'The apps aren’t signed, so Windows and macOS will show a warning the first time they’re opened.'),
};
const TARGETS: Record<ExportTarget, { name: L; help: L }> = {
  web: { name: l('Web', 'Web'), help: l('Una carpeta que puedes subir a itch.io o a tu propio sitio.', 'A folder you can upload to itch.io or your own site.') },
  windows: { name: l('Windows', 'Windows'), help: l('Una app para Windows 10 y 11.', 'An app for Windows 10 and 11.') },
  'mac-arm64': { name: l('Mac con Apple Silicon', 'Mac with Apple Silicon'), help: l('M1 o posterior.', 'M1 or later.') },
  'mac-intel': { name: l('Mac con Intel', 'Mac with Intel'), help: l('La mayoría de los Mac anteriores a 2021.', 'Most Macs from before 2021.') },
};
const STEPS: Record<ExportStep, L> = { files: l('Preparando los archivos', 'Preparing files'), download: l('Descargando Electron', 'Downloading Electron'), build: l('Creando la app', 'Building the app'), zip: l('Comprimiendo', 'Compressing'), done: l('Listo', 'Done') };
const WAITING = l('En espera', 'Waiting'), MAC = api.platform === 'darwin';
const can = (x: ExportTarget) => MAC || !x.startsWith('mac');

interface Choice { targets: ExportTarget[]; zip: boolean }
function remembered(): Choice {
  try { const v = JSON.parse(localStorage.getItem('export') ?? '') as Choice; return { targets: EXPORT_TARGETS.filter(x => can(x) && v.targets.includes(x)), zip: !!v.zip }; } catch { return { targets: ['web'], zip: true }; }
}

export function ExportGame() {
  const t = useT(), p = useProject(), at = useStore(s => s.assetsAt), errors = useStore(s => s.problems.filter(x => x.level === 'error').length), [choice, setChoice] = useState(remembered), [at2, setAt] = useState<Partial<Record<ExportTarget, ExportProgress>> | null>(null), [done, setDone] = useState<ExportDone | null>(null), [failed, setFailed] = useState<L | null>(null);
  const mb = (bytes: number) => `${new Intl.NumberFormat(useStore.getState().lang, { maximumFractionDigits: bytes < 1e7 ? 1 : 0 }).format(bytes / 1e6)} MB`;
  const { targets, zip } = choice, busy = at2 !== null && !done, desktop = targets.some(x => x !== 'web');
  useEffect(() => api.onExport(e => { setAt(s => s && { ...s, [e.target]: e }); }), []);
  const close = () => { if (!busy) useStore.setState({ exporting: false }); };
  const set = (c: Choice) => { setChoice(c); localStorage.setItem('export', JSON.stringify(c)); };
  const run = async () => {
    setFailed(null); setAt({});
    try {
      const project = await prepare();
      const r = project && await api.exportGame({ targets, zip, bundle: makeBundle(project), icons: await drawIcons(project, at) });
      if (r) { setDone(r); return; }
    } catch (e) { console.error(e); setFailed(explain(e)); }
    setAt(null);
  };
  if (at2) {
    const list = EXPORT_TARGETS.filter(x => targets.includes(x));
    return (
      <Dialog title={done ? t(T.done) : t(T.title(p.manifest.name))} onClose={close}>
        <ul className="export-list" aria-live="polite">{list.map(x => {
          const e = at2[x], made = done?.made.find(m => m.target === x);
          return (
            <li key={x} data-step={e?.step}>
              <strong>{t(TARGETS[x].name)}</strong>{!done && <span className="muted">{t(e ? STEPS[e.step] : WAITING)}{e?.part !== undefined && e.step !== 'done' && <span className="num"> {Math.floor(e.part * 100)}%</span>}</span>}
              {!done && <progress aria-label={t(TARGETS[x].name)} max={1} {...(e?.step === 'done' ? { value: 1 } : !e ? { value: 0 } : e.part === undefined ? {} : { value: e.part })} />}
              {made && <span className="path">{[made.path, made.zip && `${made.zip} (${mb(made.bytes ?? 0)})`].filter(Boolean).join(', ')}</span>}
            </li>);
        })}</ul>
        {done && <p className="path">{done.dir}</p>}
        {done && desktop && <p className="help">{t(T.unsigned)}</p>}
        <div className="actions">
          {done ? <>{done.made.some(m => m.target === 'web') && <button type="button" onClick={() => { void api.tryWeb(); }}><Globe size={16} strokeWidth={1.6} />{t(T.web)}</button>}<button type="button" onClick={() => { void api.revealExport(); }}><FolderOpen size={16} strokeWidth={1.6} />{t(T.show)}</button><button type="button" className="primary" onClick={close}>{t(S.close)}</button></>
            : <button type="button" onClick={() => { void api.cancelExport(); }}>{t(S.cancel)}</button>}
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog wide title={t(T.title(p.manifest.name))} onClose={close}>
      <div className="export-game"><img src={iconUrl(p, at)} alt={t(T.icon)} width={64} height={64} data-pixel={(p.manifest.icon && p.manifest.screen.pixelArt) || undefined} /><div className="grid"><FieldSet fields={MANIFEST_FIELDS} path={['manifest']} only={['version', 'author', 'icon']} /></div></div>
      <fieldset className="export-targets"><legend>{t(T.to)}</legend>{EXPORT_TARGETS.map(x => <label key={x} data-off={!can(x) || undefined}><input type="checkbox" role="switch" disabled={!can(x)} checked={targets.includes(x)} onChange={e => { set({ zip, targets: EXPORT_TARGETS.filter(y => (y === x ? e.target.checked : targets.includes(y))) }); }} /><span>{t(TARGETS[x].name)}<small>{t(can(x) ? TARGETS[x].help : T.onlyMac)}</small></span></label>)}</fieldset>
      <label className="export-zip"><input type="checkbox" role="switch" checked={zip} onChange={e => { set({ targets, zip: e.target.checked }); }} />{t(T.zip)}</label>
      {desktop && <p className="help">{t(T.download)}</p>}
      {errors > 0 && <p className="warning">{t(T.errors(errors))} <button type="button" className="link" onClick={() => { useStore.setState({ exporting: false, problemsOpen: true }); }}>{t(T.see)}</button></p>}
      {failed && <p className="failed" role="alert">{t(failed)}</p>}
      <div className="actions"><button type="button" onClick={close}>{t(S.cancel)}</button><button type="button" className="primary" disabled={!targets.length} onClick={() => { void run(); }}>{t(T.start)}</button></div>
    </Dialog>
  );
}
