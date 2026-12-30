// Interfaz: el aspecto de cuadros y menús, qué hay en cada menú, el título y las presentaciones, los tutoriales, los créditos y
// los textos del motor. Al lado, siempre, la pantalla de verdad.
import { CREDITS_FIELDS, engineTexts, INTERFACE_FIELDS, ITEM_KINDS, l, LOOKS, OPTION_ROWS, THEME_FIELDS, TITLE_FIELDS, type InterfaceData, type L, type LookId, type OptionId, type Preview as Shown } from '@tenfold-studio/core';
import { Plus, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { S, SECTION_TABS } from '../lib/strings';
import { change, useStore, type InterfaceTab } from '../lib/store';
import { fieldsIn, put, same } from '../lib/values';
import { score } from '../lib/search';
import { useProject, useT } from '../ui/bits';
import { RowTools } from '../ui/Commands';
import { FieldSet } from '../ui/Form';
import { Preview } from '../ui/Preview';
import { Records, Tabs, type Part } from '../ui/Records';
import { Rich } from '../ui/Rich';
import { Side } from '../ui/Side';

const TABS = SECTION_TABS.interface;
const T = {
  preview: l('Vista previa', 'Preview'), screen: l('Pantalla', 'Screen'), start: l('Punto de partida', 'Starting point'), startHelp: l('Cambia todo el aspecto de una vez. Después ajusta lo que quieras.', 'Changes the whole look at once. Adjust anything afterwards.'), apply: l('Elegir un aspecto', 'Choose a look'), letters: l('Letra y cursor', 'Font and cursor'),
  replace: l('Se perderán los cambios que hiciste en el aspecto. ¿Seguir?', 'The changes you made to the look will be lost. Go on?'),
  menuHelp: l('Lo que se abre con Escape en el mapa. «Solo si» esconde una entrada hasta que se cumpla.', 'What opens with Escape on the map. “Only if” hides an entry until it’s met.'), tabsTitle: l('Pestañas del inventario', 'Inventory tabs'), kinds: l('Muestra', 'Shows'), empty: l('Si está vacía', 'When empty'), name: l('Nombre', 'Name'), newTab: l('Pestaña nueva', 'New tab'),
  options: l('Menú de opciones', 'Options menu'), optionsHelp: l('Lo que puede ajustar quien juega. Lo apagado conserva el valor de Ajustes.', 'What players can adjust. Anything off keeps its value from Settings.'), more: l('En el mapa', 'On the map'), world: l('Mapa de viaje', 'Travel map'), worldHelp: l('El mapa que muestra «Mapa de viaje», con lo ya recorrido. Sin uno, la entrada no aparece.', 'The map “Travel map” shows, with the parts already explored. Without one, the entry doesn’t appear.'),
  titleLook: l('La pantalla de título', 'The title screen'), before: l('Antes del título', 'Before the title'), splash: (n: number): L => l(`Presentación ${n}`, `Splash ${n}`), engine: l('Logo del motor', 'Engine logo'),
  freshTutorial: l('Tutorial nuevo', 'New tutorial'), noTutorials: l('Todavía no hay tutoriales. Una ficha explica algo la primera vez que aparece: se muestra con el comando «Tutorial».', 'No tutorials yet. A card explains something the first time it comes up: show it with the “Tutorial” command.'), lines: l('Párrafos', 'Paragraphs'), linesHelp: l('Cada línea es un párrafo con su viñeta.', 'Each line is a paragraph with its own bullet.'),
  roll: l('Lo que pasa por la pantalla', 'What scrolls by'), rollHelp: l('Pega un texto de varias líneas y cada una queda en su fila.', 'Paste several lines of text and each one gets its own row.'), style: l('Estilo', 'Style'), text: l('Texto', 'Text'), gap: l('Espacio', 'Space'), addLine: l('Agregar una línea', 'Add a line'), addGap: l('Agregar un espacio', 'Add a space'), noLines: l('Los créditos están vacíos.', 'The credits are empty.'),
  textsHelp: l('Todo lo que dice el motor por su cuenta. Lo que dejes en blanco sigue como está, en gris. Lo que va entre llaves lo pone el juego.', 'Everything the engine says on its own. Whatever you leave blank stays as it is, in gray. The game fills in what’s between braces.'), filter: l('Buscar un texto', 'Search for a text'), changed: l('Solo los que cambié', 'Only the ones I changed'), noneChanged: l('No has cambiado ningún texto.', 'You haven’t changed any text.'), whole: l('(lo arma el motor)', '(built by the engine)'), missingHole: (h: string): L => l(`Falta ${h}`, `${h} is missing`),
};

/** La vista previa del costado, con qué pantalla mirar. */
function Look({ screens, start }: { screens: Readonly<Record<string, readonly [L, Shown]>>; start: string }) {
  const t = useT(), [at, setAt] = useState(start), now = screens[at] ? at : start;
  return (
    <Side name="preview-width" start={480} min={340}>
      <label className="inline-row"><span>{t(T.screen)}</span><select value={now} onChange={e => { setAt(e.target.value); }}>{Object.keys(screens).map(k => <option key={k} value={k}>{t(screens[k][0])}</option>)}</select></label>
      <Preview show={screens[now][1]} label={`${t(T.preview)}: ${t(screens[now][0])}`} />
    </Side>
  );
}
const Part_ = ({ title, help, children }: { title: L; help?: L; children: ReactNode }) => { const t = useT(); return <section><h3>{t(title)}</h3>{help && <p className="help">{t(help)}</p>}{children}</section>; };

// ---------- Aspecto ----------

const GROUPS = ['panel', 'colors', 'dialog', 'fill', 'list'] as const;
const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
function LookTab() {
  const t = useT(), p = useProject(), theme = p.data.interface.theme, base = ['data', 'interface', 'theme'];
  const choose = (id: LookId) => {
    const known = (Object.keys(LOOKS) as LookId[]).some(k => same(LOOKS[k].theme, theme));
    if (!known && !window.confirm(t(T.replace))) return;
    change(T.apply, q => { q.data.interface.theme = structuredClone(LOOKS[id].theme) as InterfaceData['theme']; });
  };
  return (
    <div className="work">
      <div className="entry-form">
        <Part_ title={T.start} help={T.startHelp}><div className="looks" role="radiogroup" aria-label={t(T.start)}>{(Object.keys(LOOKS) as LookId[]).map(k => { const { label, theme: x } = LOOKS[k] as { label: L; theme: InterfaceData['theme'] }; return (
          <button key={k} type="button" role="radio" aria-checked={same(x, theme)} onClick={() => { choose(k); }}>
            <span className="look" aria-hidden style={{ background: hex(x.panel?.fill ?? 0x10182c), borderColor: hex(x.panel?.stroke ?? 0xe8ecf4), borderRadius: Math.min(6, x.panel?.radius ?? 10) }}><i style={{ background: x.colors?.accent ?? '#ffe066' }} /><i style={{ background: x.colors?.text ?? '#ffffff' }} /><i style={{ background: x.colors?.hint ?? '#9aa4b8' }} /></span>{t(label)}
          </button>); })}</div></Part_>
        <Part_ title={T.letters}><div className="grid"><FieldSet fields={THEME_FIELDS} path={base} skip={GROUPS} /></div></Part_>
        {GROUPS.map(k => <Part_ key={k} title={THEME_FIELDS[k].label}><div className="grid"><FieldSet fields={fieldsIn(THEME_FIELDS[k])} path={[...base, k]} /></div></Part_>)}
      </div>
      <Look start="dialogue" screens={{ dialogue: [l('Diálogo', 'Dialogue'), { kind: 'dialogue' }], choice: [l('Elección', 'Choice'), { kind: 'choice' }], main: [l('Menú principal', 'Main menu'), { kind: 'menu', id: 'main' }], items: [l('Inventario', 'Inventory'), { kind: 'menu', id: 'items' }], equip: [l('Equipo', 'Equipment'), { kind: 'menu', id: 'equip' }], shop: [l('Tienda', 'Shop'), { kind: 'menu', id: 'shop' }], title: [l('Título', 'Title'), { kind: 'title' }] }} />
    </div>
  );
}

// ---------- Menús ----------

function ItemTabs() {
  const t = useT(), p = useProject(), tabs = p.data.interface.itemTabs, kinds = [...ITEM_KINDS.map(k => ({ id: String(k.value), name: t(k.label) })), ...p.data.progression.slots.filter(s => !ITEM_KINDS.some(k => k.value === s.id))];
  const edit = (fn: (list: InterfaceData['itemTabs']) => void, key?: string) => { change(T.tabsTitle, q => { fn(q.data.interface.itemTabs); }, key); };
  return (
    <div className="rows">
      {tabs.map((x, i) => (
        <div className="list-row" key={i}>
          <div className="grid">
            <label className="mini">{t(T.name)}<input value={x.name} onChange={e => { const v = e.target.value; edit(q => { q[i].name = v; }, `itemTabs/${i}/name`); }} /></label>
            <label className="mini">{t(T.empty)}<input value={x.empty} onChange={e => { const v = e.target.value; edit(q => { q[i].empty = v; }, `itemTabs/${i}/empty`); }} /></label>
            <div className="field" data-wide><span className="toggles" role="group" aria-label={t(T.kinds)}>{kinds.map(k => <button key={k.id} type="button" aria-pressed={x.kinds.includes(k.id)} onClick={() => { edit(q => { q[i].kinds = x.kinds.includes(k.id) ? x.kinds.filter(y => y !== k.id) : kinds.map(y => y.id).filter(y => y === k.id || x.kinds.includes(y)); }); }}>{k.name}</button>)}</span></div>
          </div>
          <RowTools first={i === 0} last={i === tabs.length - 1} onShift={by => { edit(q => { [q[i], q[i + by]] = [q[i + by], q[i]]; }); }} onDrop={() => { edit(q => { q.splice(i, 1); }); }} />
        </div>
      ))}
      <button type="button" className="quiet" onClick={() => { edit(q => { q.push({ name: t(T.newTab), kinds: ['item'], empty: '' }); }); }}><Plus size={14} />{t(S.add)}</button>
    </div>
  );
}
function OptionRows() {
  const t = useT(), on = useProject().data.interface.options, all = Object.keys(OPTION_ROWS) as OptionId[], set = (next: OptionId[]) => { put(['data', 'interface', 'options'], next, T.options); };
  const shift = (i: number, by: number) => { const next = [...on]; [next[i], next[i + by]] = [next[i + by], next[i]]; set(next); };
  return <ul className="ordered">{[...on, ...all.filter(x => !on.includes(x))].map((id, i) => { const lit = i < on.length; return <li key={id} data-off={!lit || undefined}><label><input type="checkbox" role="switch" checked={lit} onChange={() => { set(lit ? on.filter(x => x !== id) : [...on, id]); }} />{t(OPTION_ROWS[id])}</label>{lit && <RowTools first={i === 0} last={i === on.length - 1} onShift={by => { shift(i, by); }} onDrop={() => { set(on.filter(x => x !== id)); }} />}</li>; })}</ul>;
}
function MenusTab() {
  const base = ['data', 'interface'], menu = (id: Extract<Shown, { kind: 'menu' }>['id']): Shown => ({ kind: 'menu', id });
  return (
    <div className="work">
      <div className="entry-form">
        <Part_ title={INTERFACE_FIELDS.menu.label} help={T.menuHelp}><div className="grid menu-rows"><FieldSet fields={INTERFACE_FIELDS} path={base} only={['menu']} /></div></Part_>
        <Part_ title={T.tabsTitle}><ItemTabs /></Part_>
        <Part_ title={T.options} help={T.optionsHelp}><OptionRows /></Part_>
        <Part_ title={T.world} help={T.worldHelp}><div className="grid"><FieldSet fields={{ map: { kind: 'ref', ref: 'map', label: T.world, optional: true } }} path={['data', 'world']} /></div></Part_>
        <Part_ title={T.more}><div className="grid"><FieldSet fields={INTERFACE_FIELDS} path={base} only={['zoneBanner', 'fixed']} /></div></Part_>
      </div>
      <Look start="main" screens={{ main: [l('Menú principal', 'Main menu'), menu('main')], items: [l('Inventario', 'Inventory'), menu('items')], equip: [l('Equipo', 'Equipment'), menu('equip')], formation: [l('Formación', 'Formation'), menu('formation')], bestiary: [l('Bestiario', 'Bestiary'), menu('bestiary')], options: [l('Opciones', 'Options'), menu('options')], travel: [l('Mapa de viaje', 'Travel map'), menu('travel')], save: [l('Guardar', 'Save'), menu('save')], zone: [l('Nombre del lugar', 'Place name'), { kind: 'zone' }] }} />
    </div>
  );
}

// ---------- Título ----------

function TitleTab() {
  const n = useProject().data.title.splashes.length, screens: Record<string, readonly [L, Shown]> = { title: [TABS.title, { kind: 'title' }], ...Object.fromEntries(Array.from({ length: n }, (_, i) => [`s${i}`, [T.splash(i + 1), { kind: 'splash', index: i }] as const])), engine: [T.engine, { kind: 'splash', index: n }], all: [T.before, { kind: 'splash', index: -1 }] };
  return (
    <div className="work">
      <div className="entry-form">
        <Part_ title={T.titleLook}><div className="grid"><FieldSet fields={TITLE_FIELDS} path={['data', 'title']} skip={['splashes', 'engine']} /></div></Part_>
        <Part_ title={T.before}><div className="grid"><FieldSet fields={TITLE_FIELDS} path={['data', 'title']} only={['splashes', 'engine']} /></div></Part_>
      </div>
      <Look start="title" screens={screens} />
    </div>
  );
}

// ---------- Tutoriales ----------

function Paragraphs({ id }: { id: string }) {
  const t = useT(), lines = useProject().data.tutorials[id].lines;
  return <><p className="help">{t(T.linesHelp)}</p><Rich id="tutorial-lines" value={lines.join('\n')} onValue={v => { put(['data', 'tutorials', id, 'lines'], v === '' ? [] : v.split('\n'), T.lines); }} /></>;
}
const TUTORIAL_PARTS: readonly Part[] = [{ title: T.lines, body: id => <Paragraphs id={id} /> }];

function TutorialSide({ id }: { id: string }) { const t = useT(); return <Preview show={{ kind: 'tutorial', id }} label={`${t(T.preview)}: ${t(TABS.tutorials)}`} />; }

// ---------- Créditos ----------

function CreditsTab() {
  const t = useT(), { styles, lines } = useProject().data.credits, names = Object.keys(styles), set = (next: typeof lines, key?: string) => { put(['data', 'credits', 'lines'], next, T.roll, key); }, list = useRef<HTMLDivElement>(null), [made, setMade] = useState(-1);
  useEffect(() => { if (made >= 0) { list.current?.querySelectorAll('li')[made]?.querySelector('input')?.focus(); setMade(-1); } }, [made]);
  const add = (i: number, row: (typeof lines)[number]) => { set(lines.toSpliced(i, 0, row)); if (row !== 'gap') setMade(i); }, last = lines.findLast(x => x !== 'gap')?.[0] ?? names[0] ?? 'title';
  return (
    <div className="work">
      <div className="entry-form">
        <Part_ title={T.roll} help={T.rollHelp}>
          <div ref={list}>{lines.length ? <ol className="credit-lines">{lines.map((x, i) => (
            <li key={i}>
              {x === 'gap' ? <span className="muted">{t(T.gap)}</span> : <>
                <select aria-label={t(T.style)} value={x[0]} onChange={e => { set(lines.with(i, [e.target.value, x[1]])); }}>{[...new Set([...names, x[0]])].map(k => <option key={k} value={k}>{k}</option>)}</select>
                <input aria-label={t(T.text)} value={x[1]} onChange={e => { set(lines.with(i, [x[0], e.target.value]), `credits/${i}`); }} onKeyDown={e => { if (e.key === 'Enter') add(i + 1, [x[0], '']); }}
                  onPaste={e => { const rows = e.clipboardData.getData('text').split(/\r?\n/); if (rows.length < 2) return; e.preventDefault(); const v = rows.map((r): (typeof lines)[number] => (r.trim() ? [x[0], r.trim()] : 'gap')); set(lines.toSpliced(i, x[1] ? 0 : 1, ...v)); }} /></>}
              <RowTools first={i === 0} last={i === lines.length - 1} onShift={by => { const next = [...lines]; [next[i], next[i + by]] = [next[i + by], next[i]]; set(next); }} onDrop={() => { set(lines.toSpliced(i, 1)); }} />
            </li>))}</ol> : <p className="empty">{t(T.noLines)}</p>}</div>
          <span className="inline-row"><button type="button" onClick={() => { add(lines.length, [last, '']); }}><Plus size={14} />{t(T.addLine)}</button><button type="button" className="quiet" onClick={() => { add(lines.length, 'gap'); }}>{t(T.addGap)}</button></span>
        </Part_>
        <section><div className="grid"><FieldSet fields={CREDITS_FIELDS} path={['data', 'credits']} /></div></section>
      </div>
      <Side name="preview-width" start={480} min={340}><Preview show={{ kind: 'credits' }} label={`${t(T.preview)}: ${t(TABS.credits)}`} /></Side>
    </div>
  );
}

// ---------- Textos ----------

/** Cómo se llama cada grupo de textos del motor (la primera parte de su ruta). Los sueltos van juntos. */
const TEXT_GROUPS: Readonly<Record<string, L>> = {
  title: TABS.title, options: T.options, slots: l('Ranuras de guardado', 'Save slots'), shop: l('Tienda', 'Shop'), name: l('Elegir un nombre', 'Choosing a name'), items: l('Inventario', 'Inventory'), equip: l('Equipo', 'Equipment'), formation: l('Formación', 'Formation'), member: l('Ficha de un integrante', 'Character sheet'), bestiary: l('Bestiario', 'Bestiary'), travel: T.world,
  battle: l('Combate', 'Battle'), elements: l('Elementos', 'Elements'), pad: l('Mando', 'Gamepad'), tutorial: TABS.tutorials, debug: l('Menú de depuración', 'Debug menu'),
};
const LOOSE = l('Generales', 'General'), holesOf = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])];
function TextsTab() {
  const t = useT(), p = useProject(), focus = useStore(s => s.focus), own = p.data.texts.ui, all = useMemo(() => Object.entries(engineTexts(p.manifest.language)), [p.manifest.language]), [query, setQuery] = useState(''), [only, setOnly] = useState(false), q = query.trim().toLowerCase();
  useEffect(() => { if (focus?.startsWith('data/texts/ui/')) document.getElementById(`text-${focus.slice(14)}`)?.focus(); }, [focus]);
  const shown = all.filter(([k, v]) => (!only || own[k] !== undefined) && (!q || score(`${v} ${own[k] ?? ''} ${k}`, q) > 0)), groups = new Map<string, typeof shown>();
  for (const x of shown) { const [head, tail] = x[0].split('.'), g = tail && TEXT_GROUPS[head] ? head : ''; groups.set(g, [...groups.get(g) ?? [], x]); }
  const set = (k: string, v: string) => { change(S.changeField(TABS.texts), d => { if (v === '') delete d.data.texts.ui[k]; else d.data.texts.ui[k] = v; }, `texts/${k}`); };
  return (
    <div className="page-scroll">
      <p className="muted about">{t(T.textsHelp)}</p>
      <div className="inline-row"><input type="search" className="text-filter" placeholder={t(T.filter)} aria-label={t(T.filter)} value={query} onChange={e => { setQuery(e.target.value); }} /><label className="switch"><input type="checkbox" role="switch" checked={only} onChange={e => { setOnly(e.target.checked); }} />{t(T.changed)}</label></div>
      {!shown.length && <p className="empty">{t(only && !q ? T.noneChanged : S.nothing)}</p>}
      {[...groups].map(([g, rows]) => (
        <section key={g} className="texts"><h3>{t(TEXT_GROUPS[g] ?? LOOSE)}</h3>
          <ul>{rows.map(([k, v]) => { const mine = own[k], lost = mine === undefined ? [] : holesOf(v).filter(h => /\d/.test(h) && !mine.includes(h)); return (
            <li key={k} title={k}><label htmlFor={`text-${k}`}>{v || <span className="muted">{t(T.whole)}</span>}</label><span><input id={`text-${k}`} value={mine ?? ''} placeholder={v} onChange={e => { set(k, e.target.value); }} />{lost.length > 0 && <span className="hint">{t(T.missingHole(lost.join(', ')))}</span>}</span>{mine !== undefined ? <button type="button" className="icon" title={t(S.restore)} aria-label={`${t(S.restore)}: ${v || k}`} onClick={() => { set(k, ''); }}><RotateCcw size={14} /></button> : <span />}</li>); })}</ul>
        </section>
      ))}
    </div>
  );
}

export function Interface() {
  const at = useStore(s => s.tab), tab: InterfaceTab = at in TABS ? at as InterfaceTab : 'look';
  return (
    <>
      <Tabs tabs={TABS} tab={tab} onTab={k => { useStore.setState({ tab: k, focus: null }); }} />
      {tab === 'look' && <LookTab />}
      {tab === 'menus' && <MenusTab />}
      {tab === 'title' && <TitleTab />}
      {tab === 'tutorials' && <Records doc="tutorials" words={{ fresh: T.freshTutorial, none: T.noTutorials }} parts={TUTORIAL_PARTS} skip={['lines']} side={id => <TutorialSide id={id} />} />}
      {tab === 'credits' && <CreditsTab />}
      {tab === 'texts' && <TextsTab />}
    </>
  );
}
