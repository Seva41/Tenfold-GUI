export const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** Qué tan bien calza: al empezar, al empezar una palabra, en cualquier parte; o nada. */
export function score(name: string, query: string): number {
  const n = plain(name), i = n.indexOf(query);
  if (i < 0) return query.split(/\s+/).every(w => n.includes(w)) ? 1 : 0;
  return i === 0 ? 4 : /[\s\W]/.test(n[i - 1]) ? 3 : 2;
}
