// Archivos del proyecto ya leídos (imágenes, sonidos), para no pedirlos otra vez. Tiene un tope de peso: al pasarlo se sueltan
// los que llevan más tiempo sin usarse. Uno que se está usando no se suelta nunca: habría que pedirlo de nuevo en cada cuadro.

interface Item<T> { at: number; used: number; weight: number; ready: boolean; value: T | null; promise: Promise<T | null> }
export interface ShelfOptions<T> { load: (url: string) => Promise<T | null>; weigh: (value: T) => number; max: number; /** Milisegundos sin usarse para poder soltarlo. */ idle: number; clock?: () => number }

export class Shelf<T> {
  private readonly items = new Map<string, Item<T>>();
  private at = 0;
  constructor(private readonly o: ShelfOptions<T>) {}

  /** `at`: la versión de `assets/`. Con una más nueva, lo de las anteriores ya no sirve. */
  get(url: string, at: number): Promise<T | null> {
    if (at > this.at) { this.at = at; for (const [k, x] of this.items) if (x.at < at) this.items.delete(k); }
    const had = this.touch(url);
    if (had) return had.promise;
    const item: Item<T> = { at, used: this.now(), weight: 0, ready: false, value: null, promise: this.o.load(url).catch(() => null).then(value => {
      item.value = value; item.ready = true; item.weight = value === null ? 0 : this.o.weigh(value);
      this.trim();
      return value;
    }) };
    this.items.set(url, item);
    return item.promise;
  }
  /** Lo que ya está: `null` si falta o está roto, `undefined` si todavía no llega. */
  peek(url: string): T | null | undefined { const x = this.touch(url); return x?.ready ? x.value : undefined; }
  clear() { this.items.clear(); }
  get weight(): number { return [...this.items.values()].reduce((n, x) => n + x.weight, 0); }
  get size(): number { return this.items.size; }

  private now() { return (this.o.clock ?? Date.now)(); }
  /** Los más usados quedan al final. */
  private touch(url: string) { const x = this.items.get(url); if (x) { x.used = this.now(); this.items.delete(url); this.items.set(url, x); } return x; }
  private trim() {
    let over = this.weight - this.o.max;
    const now = this.now();
    for (const [k, x] of this.items) {
      if (over <= 0 || now - x.used < this.o.idle) return;
      if (!x.ready || !x.weight) continue;
      this.items.delete(k); over -= x.weight;
    }
  }
}
