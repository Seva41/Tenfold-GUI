// Objetos: consumibles, equipo y objetos clave, con quién puede usar cada uno.
import { ITEM_KINDS, l, type L } from '@tenfold-studio/core';
import { Character, Sprite, useProject, useT } from '../ui/bits';
import { Records, type Part } from '../ui/Records';

const T = { fresh: l('Objeto nuevo', 'New item'), none: l('Todavía no hay objetos.', 'No items yet.'), use: l('Uso', 'Use'), other: l('Casos especiales', 'Special cases'), who: l('Quién puede usarlo', 'Who can use it'), nobody: l('Nadie puede usarlo. Elige un personaje o quita la restricción.', 'No one can use it. Choose a character or remove the restriction.') };
const PARTS: readonly Part[] = [{ fields: ['kind', 'price', 'icon', 'desc'] }, { title: T.use, fields: ['target', 'battleOnly', 'effects', 'msg'] }, { fields: ['bonus'] }, { title: T.other, fields: ['users', 'special', 'fuse', 'color'] }];

export function Items() {
  const p = useProject(), t = useT();
  const groups = (ids: readonly string[]): (readonly [L, readonly string[]])[] => ITEM_KINDS.map(k => [k.label, ids.filter(id => p.data.items[id].kind === k.value)] as const);
  return <Records doc="items" words={{ fresh: T.fresh, none: T.none }} parts={PARTS} groups={groups} note={id => (p.data.items[id].kind === 'key' ? null : <span className="muted num">{p.data.items[id].price}</span>)} side={id => {
    const i = p.data.items[id], who = Object.values(p.data.actors).filter(a => !i.users || i.users.includes(a.id));
    return <>{i.icon && <div className="portrait"><Sprite art={p.data.graphics.icons[i.icon]} size={96} /></div>}{i.kind !== 'key' && <section><h3>{t(T.who)}</h3>{who.length ? <ul className="cast small">{who.map(a => <li key={a.id}><Character id={a.character} size={32} /><span>{a.name}</span></li>)}</ul> : <p className="muted">{t(T.nobody)}</p>}</section>}</>;
  }} />;
}
