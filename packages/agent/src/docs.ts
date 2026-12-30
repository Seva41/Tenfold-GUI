// Las guías del motor y del editor, por secciones: se busca y se lee solo la que hace falta.
import { AgentError } from './host';
import { clip } from './render';

interface Section { id: string; title: string; text: string }
export function sections(files: Readonly<Record<string, string>>): Section[] {
  return Object.entries(files).flatMap(([file, text]) => {
    const name = file.replace(/\.md$/, ''), out: Section[] = [];
    let title = '', lines: string[] = [], code = false;
    const flush = () => { const body = lines.join('\n').trim(); if (body) out.push({ id: `${name}#${title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'intro'}`, title: title || name, text: body }); };
    for (const line of text.split('\n')) {
      if (line.startsWith('```')) code = !code;
      const h = code ? null : /^#{1,3} (.+)$/.exec(line);
      if (h) { flush(); title = h[1].replace(/`/g, ''); lines = []; } else lines.push(line);
    }
    flush();
    return out;
  });
}

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export function searchDocs(files: Readonly<Record<string, string>>, query: string): string[] {
  const all = sections(files), exact = all.find(s => s.id === query);
  if (exact) return [`${exact.id} — ${exact.title}`, exact.text];
  const words = plain(query).split(/[^\p{L}\p{N}_]+/u).filter(w => w.length > 1);
  if (!words.length) throw new AgentError('Write what to look for, or the id of a section');
  const found = all.map(s => {
    const title = plain(`${s.id} ${s.title}`), text = plain(s.text);
    const hits = words.map(w => (title.includes(w) ? 6 : 0) + Math.min(4, text.split(w).length - 1));
    return { s, score: hits.filter(Boolean).length * 10 + hits.reduce((a, b) => a + b, 0) };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score);
  if (!found.length) return [`Nothing about “${query}”. Guides: ${Object.keys(files).join(', ')}`];
  const [best, ...rest] = found;
  return [`${best.s.id} — ${best.s.title}`, clip(best.s.text, 6000), ...(rest.length ? ['', 'Other sections (ask for one by its id):', ...rest.slice(0, 8).map(x => `${x.s.id} — ${x.s.title}`)] : [])];
}
