// Los componentes de la interfaz del motor, que además cuentan qué hay abierto y si se espera una tecla. Lo leen las pruebas y
// los agentes (`agent.ts`): el jugador no nota nada.
import { MenuInput } from 'tenfold-engine/ui/keys';
import { UiKit, type ListOptions, type MessageOptions } from 'tenfold-engine/ui/kit';

export type Shown = { kind: 'text'; text: string; who?: string } | { kind: 'choice'; options: string[]; at: number };
/** Lo abierto, con lo último al final. Un cuadro que da paso a una elección (`hold`) sigue hasta que se elige. */
export const shown: Shown[] = [];
const drop = (s: Shown) => { const i = shown.indexOf(s); if (i >= 0) shown.splice(i, 1); };

export class WatchedInput extends MenuInput {
  waiting = false;
  override raw() { this.waiting = true; return super.raw(); }
  override feed(e: KeyboardEvent) { this.waiting = false; super.feed(e); }
}
export class WatchedKit extends UiKit {
  private heldText: Shown | null = null;
  private release() { if (this.heldText) drop(this.heldText); this.heldText = null; }
  override async say(m: MessageOptions) {
    this.release();
    const s: Shown = { kind: 'text', text: m.text, ...(m.who ? { who: m.who } : {}) };
    shown.push(s);
    try { await super.say(m); } finally { if (m.hold) this.heldText = s; else drop(s); }
  }
  override async list(options: string[], o: ListOptions) {
    const s: Shown = { kind: 'choice', options, at: o.initial ?? 0 };
    shown.push(s);
    try { return await super.list(options, { ...o, onMove: i => { s.at = i; o.onMove?.(i); } }); } finally { drop(s); this.release(); }
  }
}
