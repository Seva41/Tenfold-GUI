// Las teclas del juego: qué hace cada una, y cuáles chocan.
import { ACTIONS, keyLabel, keyName, keysOf, l, type ActionId, type L } from '@tenfold-studio/core';
import { Plus, RotateCcw, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { S } from '../lib/strings';
import { notify } from '../lib/store';
import { put } from '../lib/values';
import { useProject, useT } from '../ui/bits';
import { Group } from '../ui/Group';

const T = {
  title: l('Teclas', 'Keys'), help: l('Valen en el mapa y en los menús. El mando funciona siempre, y con él las flechas, Enter y Esc.', 'They apply on the map and in menus. The gamepad always works, and with it the arrow keys, Enter and Esc.'), add: l('Agregar una tecla', 'Add a key'), press: l('Aprieta una tecla…', 'Press a key…'), bad: l('Esa tecla no se puede usar.', 'That key can’t be used.'), clash: (who: string): L => l(`También es «${who}»`, `Also “${who}”`),
};

export function Keys() {
  const t = useT(), keys = useProject().data.options.keys, [wait, setWait] = useState<ActionId | null>(null), ids = Object.keys(ACTIONS) as ActionId[];
  const set = (a: ActionId, next: readonly string[]) => { put(['data', 'options', 'keys', a], !next.length || (next.length === ACTIONS[a].keys.length && next.every(k => (ACTIONS[a].keys as readonly string[]).includes(k))) ? undefined : [...next], T.title); };
  useEffect(() => {
    if (!wait) return;
    const heard = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopPropagation();
      const k = keyName(e.keyCode), now = keysOf(keys, wait);
      if (!k) notify(T.bad, 'error'); else if (!now.includes(k)) set(wait, [...now, k]);
      setWait(null);
    }, off = () => { setWait(null); };
    window.addEventListener('keydown', heard, true); window.addEventListener('pointerdown', off);
    return () => { window.removeEventListener('keydown', heard, true); window.removeEventListener('pointerdown', off); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wait, keys]);
  return (
    <Group title={T.title} help={T.help}>
      <ul className="key-rows">{ids.map(a => { const own = keysOf(keys, a); return (
        <li key={a}><strong>{t(ACTIONS[a].label)}</strong>
          <span className="chips">{own.map(k => { const other = ids.find(b => b !== a && keysOf(keys, b).includes(k)); return <span key={k} className="chip" data-bad={other || undefined} title={other && t(T.clash(t(ACTIONS[other].label)))}>{t(keyLabel(k))}{own.length > 1 && <button type="button" aria-label={`${t(S.remove)} ${t(keyLabel(k))}`} onClick={() => { set(a, own.filter(x => x !== k)); }}><X size={12} /></button>}</span>; })}
            <button type="button" className="quiet" aria-label={`${t(T.add)}: ${t(ACTIONS[a].label)}`} onClick={() => { setWait(a); }}>{wait === a ? t(T.press) : <><Plus size={14} />{t(S.add)}</>}</button></span>
          {keys[a]?.length ? <button type="button" className="icon" title={t(S.restore)} aria-label={`${t(S.restore)}: ${t(ACTIONS[a].label)}`} onClick={() => { set(a, []); }}><RotateCcw size={14} /></button> : <span />}</li>); })}</ul>
    </Group>
  );
}
