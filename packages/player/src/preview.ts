// Una sola pantalla del juego, para verla al lado del formulario que la cambia. Es el juego de verdad con una partida de
// muestra: todos en el equipo y algo de cada objeto.
import type { Preview } from '@tenfold-studio/core';
import { Save } from '@tenfold-studio/core/save';
import type Phaser from 'phaser';
import type { MapEntry } from 'tenfold-engine/scenes/map';
import { shopMenu } from 'tenfold-engine/ui/menus/shop';
import { infoCard } from 'tenfold-engine/ui/card';
import { credits, cutaway, faceAt, map, ui } from './flow';
import { openMenu, saveSlot } from './menus';
import { session } from './session';

const wait = (ms: number) => new Promise<void>(r => { setTimeout(r, ms); });

function sample(): Save {
  const { project } = session(), save = Save.fresh(project), { data } = project;
  for (const id of Object.keys(data.actors).slice(0, 8)) save.join(id);
  for (const id of Object.keys(data.items)) save.addItem(id, data.items[id].kind === 'key' ? 1 : 3);
  save.addGold(500);
  save.visited = Object.keys(project.maps).map(Number);
  const m = project.maps[data.world.map];
  if (m) save.walked = m.meta.collision.map((_, i) => i);
  return save;
}

async function show(p: Preview) {
  const s = session(), { project, text } = s, box = ui();
  switch (p.kind) {
    case 'dialogue': {
      const lead = project.data.actors[project.manifest.start.party[0]], face = lead && (project.data.graphics.faces[lead.character] || project.data.graphics.characters[lead.character]) ? lead.character : '';
      await box.say({ text: p.text || text.sample.dialogue, who: p.who ?? lead?.name, ...(face ? { face: (x, y) => faceAt(face, box, x, y)! } : {}) }); return;
    }
    case 'choice': await box.say({ text: text.sample.question, hold: true }); await box.choice([...text.sample.answers], 1); return;
    case 'menu':
      if (p.id === 'shop') { const { items } = project.data, goods = Object.keys(items).filter(id => items[id].kind !== 'key').map(id => ({ id, price: items[id].price })); await shopMenu(box.panels(), goods, { gold: () => s.save.gold, name: id => items[id].name, owned: id => s.save.count(id), detail: id => items[id].desc, buy: () => undefined }); return; }
      if (p.id === 'save') { await saveSlot(); return; }
      await openMenu(p.id); return;
    case 'credits': await credits(); return;
    case 'tutorial': { const t = project.data.tutorials[p.id]; if (t) await infoCard(box, () => box.kit.input.next(), { title: t.title, lines: t.lines, hero: s.save.heroName }); return; }
    case 'zone': box.zone.show(project.maps[s.save.map]?.meta.name || project.manifest.name); await wait(4000); return;
    case 'cutaway': await cutaway(p.id); return;
    default: await wait(1e8);
  }
}

/** Arranca la vista previa desde la escena de carga. */
export async function runPreview(boot: Phaser.Scene, p: Preview) {
  const s = session(), { project } = s;
  /** Le dice a la página que ya hay algo que mirar. */
  const ready = () => { setTimeout(() => { s.game.events.emit('tenfold-preview'); }, 180); };
  s.save = sample();
  boot.scene.launch('ui');
  const want = p.kind === 'cutaway' ? project.data.cutaways[p.id]?.map : p.kind === 'map' ? p.map : s.save.map, at = project.maps[want ?? 0] ? want! : Number(Object.keys(project.maps)[0] ?? 0);
  if (project.maps[at]) {
    const { meta } = project.maps[at], home = at === project.manifest.start.map;
    Object.assign(s.save, { map: at, ...(home ? {} : { x: Math.floor(meta.width / 2), y: Math.floor(meta.height / 2) }) });
    boot.scene.start('map', { map: at, x: s.save.x, y: s.save.y, dir: 'down' } satisfies MapEntry);
    boot.scene.bringToTop('ui');
    while (!map()?.shown) await wait(30);
    // Nadie camina ni empieza un evento mientras se mira.
    map()!.busy = true;
  } else boot.scene.stop('boot');
  await wait(60);
  for (;;) { ready(); await show(p); await wait(500); }
}
