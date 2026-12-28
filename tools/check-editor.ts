// Usa el editor de verdad (Electron con Playwright): crea un proyecto, lo cambia, deshace, guarda, lo juega, nota los
// cambios de afuera, recupera lo que quedó sin guardar y revisa que el juego esté aislado. Antes: `npm run build`.
// Uso: npx tsx tools/check-editor.ts [carpeta de capturas]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron, type ElectronApplication, type Page } from 'playwright';
import { readFiles, root } from '../tests/util';

const out = process.argv[2] ?? path.join(root, 'editor-shots');
fs.rmSync(path.join(root, 'editor-shots'), { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tenfold-check-')));
const failures: string[] = [];
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${msg}`); if (!ok) failures.push(msg); };

async function launch(name: string, lang = 'es'): Promise<{ app: ElectronApplication; page: Page; errors: string[]; pick: string }> {
  const pick = path.join(tmp, name);
  fs.mkdirSync(pick, { recursive: true });
  const app = await _electron.launch({ args: [path.join(root, 'apps/editor'), `--lang=${lang}`], env: { ...process.env as Record<string, string>, TENFOLD_USER_DATA: path.join(tmp, `${name}-data`), TENFOLD_PICK: pick } });
  const page = await app.firstWindow(), errors: string[] = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.waitForSelector('main');
  await page.evaluate(l => { localStorage.setItem('lang', l); }, lang);
  await page.reload(); await page.waitForSelector('main');
  return { app, page, errors, pick };
}
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(out, `${name}.png`) });
const theme = async (page: Page, t: 'light' | 'dark') => { await page.emulateMedia({ colorScheme: t }); await page.waitForTimeout(150); };
async function create(page: Page, name: string, example = false) {
  await page.locator('.choice').nth(example ? 1 : 0).click();
  await page.fill('#new-name', name); await page.click('dialog button.primary');
  await page.waitForSelector('.studio');
  await page.waitForTimeout(700);
}
const kill = async (app: ElectronApplication) => { const p = app.process(), gone = new Promise(r => p.once('exit', r)); p.kill('SIGKILL'); await gone; };

async function working() {
  const { app, page, errors, pick } = await launch('work');
  await shot(page, '01-welcome');
  await create(page, 'Isla Ñandú');
  const dir = path.join(pick, 'isla-nandu'), manifest = () => JSON.parse(fs.readFileSync(path.join(dir, 'tenfold.json'), 'utf8'));
  check(manifest().name === 'Isla Ñandú' && fs.existsSync(path.join(dir, 'assets/tiles/starter.png')), 'a new project is created in its own folder');
  await shot(page, '02-new-project');
  const before = readFiles(dir);

  await page.locator('nav button').last().click();
  const name = page.locator('[data-field="name"] input');
  await name.fill('Isla Ñandú 2');
  check(await page.locator('.scope').textContent() === 'Isla Ñandú 2', 'a change shows at once');
  await page.click('button[aria-label="Deshacer"]');
  check(await name.inputValue() === 'Isla Ñandú', 'undo brings the name back in one step');
  check(await page.locator('.tools button').nth(2).isDisabled(), 'undoing everything leaves nothing to save');
  await page.click('button[aria-label="Rehacer"]');
  check(await name.inputValue() === 'Isla Ñandú 2', 'redo');
  const pic = page.locator('.picker .map-picture'), box = (await pic.boundingBox())!;
  await pic.scrollIntoViewIfNeeded();
  await pic.click({ position: { x: box.width * (5.5 / 24), y: box.height * (4.5 / 16) } });
  await shot(page, '03-settings');
  await page.locator('.tools button').nth(2).click();
  await page.waitForFunction(() => /Guardado/.test(document.querySelector('footer')!.textContent!));
  const m = manifest(), after = readFiles(dir);
  check(m.name === 'Isla Ñandú 2' && m.start.x === 5 && m.start.y === 4, `saving writes the changes (${m.name}, ${m.start.x}, ${m.start.y})`);
  check(Object.keys(before).every(f => f === 'tenfold.json' || before[f] === after[f]), 'saving leaves every other file byte for byte the same');
  check(!fs.readdirSync(dir).some(f => f.endsWith('.tmp')), 'no temporary files are left');

  // Un número fuera de rango no llega al proyecto.
  const wide = page.locator('[data-field="width"] input');
  await wide.fill('5'); await wide.blur();
  check(Number(await wide.inputValue()) >= 320, `an impossible width is corrected (${await wide.inputValue()})`);
  await page.click('button[aria-label="Deshacer"]');

  // Jugar, con un cambio que todavía no se guardó.
  await name.fill('Sin guardar');
  const [game] = await Promise.all([app.waitForEvent('window'), page.locator('.tools button.primary').click()]);
  const gameErrors: string[] = [];
  game.on('pageerror', e => gameErrors.push(String(e)));
  await game.waitForFunction(() => (window as any).tenfold?.ui()?.kit, null, { timeout: 20000 });
  check(await game.title() === 'Sin guardar' && manifest().name === 'Isla Ñandú 2', 'Play uses what is on screen, saved or not');
  await game.waitForTimeout(500); await game.keyboard.press('Enter');
  await game.waitForFunction(() => !!(window as any).tenfold.map(), null, { timeout: 10000 });
  await game.waitForTimeout(800); await shot(game, '04-play');
  check(await game.evaluate(() => (window as any).tenfold.save().x) === 5, 'the game starts where the editor says');
  check(!/error/.test((await page.locator('footer').textContent())!), `playing reports no errors (${await page.locator('footer').textContent()})`);
  const open = await game.evaluate(async () => {
    const tries = ['tenfold-editor://app/', 'tenfold-editor://app/assets-of-project/tiles/starter.png', 'file:///etc/hosts', 'tenfold-game://play/project/assets/..%2f..%2ftenfold.json', 'tenfold-game://play/..%2f..%2fpackage.json', 'tenfold-game://play/project/tenfold.json'], got: string[] = [];
    for (const u of tries) { try { const r = await fetch(u); if (r.ok) got.push(u); } catch { /* cerrado, como tiene que ser */ } }
    return { got, node: typeof (window as any).require !== 'undefined' || typeof (window as any).process !== 'undefined', bridge: 'editor' in window };
  });
  check(!open.got.length && !open.node && !open.bridge, `the game can’t reach the editor, Node or the disk ${open.got.join(' ')}`);
  check(!gameErrors.length, `the game runs without errors ${gameErrors.join(' | ')}`);
  await game.close();
  const seen = errors.length;
  const leaks = await page.evaluate(async () => { const got: string[] = []; for (const u of ['/assets-of-project/..%2ftenfold.json', '/..%2fmain.cjs']) { const r = await fetch(u); if (r.ok) got.push(u); } return got; });
  await page.waitForTimeout(100);
  // Los 404 de estos dos intentos son lo que se espera.
  errors.splice(seen);
  check(!leaks.length, `the editor only serves the project’s own files ${leaks.join(' ')}`);
  check(await page.evaluate(() => (window as any).editor.save({ write: { '../fuera.json': '{}' }, remove: [] }).then(() => false, () => true)) && !fs.existsSync(path.join(pick, 'fuera.json')), 'nothing is written outside the project folder');

  // Alguien cambia un archivo por fuera, con trabajo sin guardar de este lado.
  fs.writeFileSync(path.join(dir, 'tenfold.json'), JSON.stringify({ ...manifest(), author: 'Afuera' }, null, 2));
  await page.waitForSelector('.banner'); await shot(page, '05-outside');
  await page.locator('.tools button').nth(2).click();
  await page.waitForSelector('dialog .files'); await shot(page, '06-conflict');
  check(manifest().author === 'Afuera', 'saving does not overwrite a change made outside');
  await page.locator('dialog .actions button').nth(1).click();
  await page.waitForFunction(() => document.querySelector('.scope')!.textContent === 'Isla Ñandú 2');
  check(await page.locator('[data-field="author"] input').inputValue() === 'Afuera', 'the version on disk can be read again');
  fs.writeFileSync(path.join(dir, 'tenfold.json'), JSON.stringify({ ...manifest(), author: 'Otra vez' }, null, 2));
  await page.waitForFunction(() => document.querySelector<HTMLInputElement>('[data-field="author"] input')!.value === 'Otra vez', null, { timeout: 5000 });
  check(true, 'with nothing pending, a change made outside is read by itself');
  await page.waitForTimeout(3200);

  // Se corta la luz con trabajo sin guardar.
  await name.fill('Rescatado'); await page.waitForTimeout(2600);
  await kill(app);
  check(!errors.length, `no errors in the editor ${errors.join(' | ')}`);
  const again = await launch('work');
  await again.page.locator('.recent').first().click();
  await again.page.waitForSelector('.banner'); await shot(again.page, '07-recovery');
  await again.page.locator('.banner button').first().click();
  check(await again.page.locator('.scope').textContent() === 'Rescatado' && !(await again.page.locator('.tools button').nth(2).isDisabled()), 'unsaved work comes back after a crash');
  await kill(again.app);
}

async function looking() {
  const { app, page, errors, pick } = await launch('look', 'en');
  fs.mkdirSync(path.join(pick, 'nada'));
  await create(page, 'Example Village', true);
  await page.waitForTimeout(600);
  for (const mode of ['light', 'dark'] as const) {
    await theme(page, mode);
    for (const [i, name] of [[0, 'overview'], [1, 'maps'], [3, 'battle'], [10, 'settings']] as const) { await page.locator('nav button').nth(i).click(); await page.waitForTimeout(350); await shot(page, `${mode}-${name}`); }
  }
  await theme(page, 'light');
  await page.locator('.tabs button').nth(1).click(); await page.locator('summary').first().click(); await shot(page, 'light-options');
  await page.locator('.tabs button').nth(2).click(); await shot(page, 'light-editor');
  await page.locator('.search').click(); await page.keyboard.type('slime'); await page.waitForTimeout(200); await shot(page, 'light-search');
  check(await page.locator('.palette li').count() > 2, 'the search finds what the project has');
  await page.fill('.palette > input', 'autosave'); await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  check(await page.evaluate(() => document.activeElement?.closest('[data-field]')?.getAttribute('data-field')) === 'autosave', 'the search takes you to a setting');
  // Un problema se ve al momento y lleva a su lugar.
  await page.locator('[data-field="party"] .chip button').click();
  await page.waitForFunction(() => /1 error/.test(document.querySelector('footer')!.textContent!));
  await page.locator('footer button').click(); await page.waitForTimeout(150); await shot(page, 'light-problems');
  check(await page.locator('.problems li').count() === 1, 'a problem shows up as soon as it exists');
  await page.click('button[aria-label="Undo"]');
  await page.waitForFunction(() => /No problems/.test(document.querySelector('footer')!.textContent!));
  await page.locator('.brand button').first().click(); await page.waitForTimeout(150); await shot(page, 'light-menu'); await page.keyboard.press('Escape');
  await page.locator('footer button').click();
  // La aldea dentro de la app: la cinemática y un combate, con las mismas protecciones que tendrá quien la juegue.
  const [game] = await Promise.all([app.waitForEvent('window'), page.locator('.tools button.primary').click()]);
  await game.waitForFunction(() => (window as any).tenfold?.ui()?.kit, null, { timeout: 20000 });
  await game.waitForTimeout(500); await game.keyboard.press('Enter'); await game.waitForTimeout(700); await game.keyboard.press('Enter');
  await game.waitForFunction(() => { const m = (window as any).tenfold.map(); return m && !m.busy; }, null, { timeout: 10000 });
  await game.evaluate(() => { void (window as any).tenfold.playCutaway('rock'); });
  await game.waitForFunction(() => (window as any).tenfold.cutaway() > 1.6, null, { timeout: 10000 }); await shot(game, 'play-cutaway');
  await game.waitForFunction(() => (window as any).tenfold.cutaway() === null, null, { timeout: 15000 });
  await game.waitForTimeout(500);
  await game.evaluate(() => { void (window as any).tenfold.fight('slimes'); });
  await game.waitForTimeout(1800); await shot(game, 'play-battle');
  for (let i = 0; i < 150 && await game.evaluate(() => !!(window as any).tenfold.map()?.busy); i++) { await game.keyboard.press('Enter'); await game.waitForTimeout(120); }
  const fought = await game.evaluate(() => { const t = (window as any).tenfold; return JSON.stringify({ busy: !!t.map()?.busy, foes: t.save().foes }); });
  check(/^{"busy":false,.*"slime"/.test(fought), `the village plays inside the app, cinematic and battle included ${fought}`);
  await game.close();
  check(/No problems/.test((await page.locator('footer').textContent())!), 'the village reports no errors while playing');
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(960, 600); });
  await page.locator('nav button').first().click(); await page.waitForTimeout(400); await shot(page, 'small-overview');
  await page.locator('nav button').last().click(); await page.waitForTimeout(300); await shot(page, 'small-settings');
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('main')!.scrollWidth <= document.querySelector('main')!.clientWidth), 'everything fits in the smallest window');
  check(!errors.length, `no errors while looking around ${errors.join(' | ')}`);
  await kill(app);
}

try { await Promise.all([working(), looking()]); } catch (e) { console.error(e); failures.push('error'); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
process.exit(failures.length ? 1 : 0);
