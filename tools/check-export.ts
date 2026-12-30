// Exporta la aldea desde el editor de verdad y abre lo exportado: la web en Chromium y la app de este sistema en su ventana.
// Antes: `npm run build`. La primera vez descarga Electron para cada sistema.
// Uso: npx tsx tools/check-export.ts [carpeta de capturas] [ejecutable del editor instalado]
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { root } from '../tests/util';
import { endTree, removeTemp, SLOW } from './processes';

const out = process.argv[2] ?? path.join(root, 'editor-shots'), installed = process.argv[3] && !process.argv[3].startsWith('--') ? path.resolve(process.argv[3]) : undefined, MAC = process.platform === 'darwin', WIN = process.platform === 'win32';
fs.mkdirSync(out, { recursive: true });
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tenfold-export-'))), failures: string[] = [], open: ChildProcess[] = [];
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${msg}`); if (!ok) failures.push(msg); };
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const size = (f: string) => `${Math.round(fs.statSync(f).size / 1e6)} MB`;

/** Abre una app de Electron por el puerto de depuración de su página: así se puede probar también una empaquetada. */
async function start(exe: string, args: string[], name: string, env: Record<string, string> = {}): Promise<{ browser: Browser; page: Page; proc: ChildProcess; errors: string[] }> {
  const data = path.join(tmp, `${name}-data`), port = path.join(data, 'DevToolsActivePort');
  const proc = spawn(exe, [...args, `--user-data-dir=${data}`, '--remote-debugging-port=0', ...(process.env.CI ? ['--enable-unsafe-swiftshader'] : [])], { env: { ...process.env as Record<string, string>, ...env }, stdio: 'ignore' });
  open.push(proc);
  // Recién creado, Windows puede tenerlo ocupado o todavía vacío: se lee hasta que dé un número.
  let at = '';
  for (let i = 0; i < 150 * SLOW && !at; i++) { try { at = /^\d+/.exec(fs.readFileSync(port, 'utf8'))?.[0] ?? ''; } catch { /* todavía no */ } if (!at) await sleep(200); }
  if (!at) throw new Error(`${name}: la app no abrió su puerto de depuración`);
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${at}`), context = browser.contexts()[0], page = context.pages()[0] ?? await context.waitForEvent('page'), errors: string[] = [];
  page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.setDefaultTimeout(15000 * SLOW);
  return { browser, page, proc, errors };
}
/** Empieza una partida y da un paso: el juego exportado se puede jugar. */
async function playGame(page: Page, shot: string): Promise<string> {
  await page.waitForFunction(() => (window as any).tenfold?.ui()?.kit, null, { timeout: 40000 * SLOW }); await sleep(900);
  await page.screenshot({ path: path.join(out, `${shot}-title.png`) });
  for (let i = 0; i < 40 && !await page.evaluate(() => { const m = (window as any).tenfold.map(); return !!m && !m.busy; }); i++) { await page.keyboard.press('Enter', { delay: 40 }); await sleep(350); }
  await sleep(600);
  const before = await page.evaluate(() => (window as any).tenfold.save().x as number);
  await page.keyboard.press('ArrowRight', { delay: 260 }); await sleep(500);
  const after = await page.evaluate(() => (window as any).tenfold.save().x as number);
  await page.screenshot({ path: path.join(out, `${shot}-map.png`) });
  await page.keyboard.press('F9'); await sleep(200);
  // Cuántas casillas avanza depende de lo que tarde cada cuadro: en una máquina lenta son más.
  return after > before ? '' : `x ${before} → ${after}`;
}

/** Una copia de la web exportada con algo cambiado a mano, abierta como la vería quien juega. Devuelve lo que dice, o '' si partió. */
async function edited(web: string, name: string, edit: (dir: string) => void): Promise<string> {
  const dir = path.join(tmp, `web-${name}`); fs.cpSync(web, dir, { recursive: true }); edit(dir);
  const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json' };
  const server = http.createServer((q, r) => { const f = path.join(dir, decodeURIComponent(new URL(q.url!, 'http://x').pathname).replace(/\/$/, '/index.html')); if (!fs.existsSync(f)) { r.writeHead(404).end(); return; } r.writeHead(200, { 'content-type': types[path.extname(f)] ?? 'application/octet-stream' }).end(fs.readFileSync(f)); });
  await new Promise<void>(ok => { server.listen(0, '127.0.0.1', ok); });
  const chrome = await chromium.launch(), page = await chrome.newPage({ viewport: { width: 1152, height: 648 } });
  try {
    await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
    await page.waitForFunction(() => (window as any).tenfold?.ui()?.kit || document.querySelector('.problem'), null, { timeout: 30000 * SLOW });
    await page.screenshot({ path: path.join(out, `web-${name}.png`) });
    return await page.locator('.problem').count() ? await page.locator('.problem').textContent() ?? '?' : '';
  } finally { await chrome.close(); server.close(); server.closeAllConnections(); }
}

/** `quick`: solo que el editor abre y compila, sin exportar. */
const quick = process.argv.includes('--quick');
async function main() {
  const pick = path.join(tmp, 'games'); fs.mkdirSync(pick);
  const electron = createRequire(path.join(root, 'apps/editor/build.ts'))('electron') as unknown as string;
  const { browser, page, errors } = await start(installed ?? electron, installed ? ['--lang=en'] : [path.join(root, 'apps/editor'), '--lang=en'], 'editor', { TENFOLD_TEST: '1', TENFOLD_PICK: pick });
  await page.waitForSelector('main'); await page.evaluate(() => { localStorage.setItem('lang', 'en'); }); await page.reload(); await page.waitForSelector('main');
  await page.locator('.choice').nth(1).click(); await page.fill('#new-name', 'Isla: Ñandú'); await page.click('dialog button.primary'); await page.waitForSelector('.studio');
  const project = path.join(pick, 'isla-nandu');
  // Un plugin, para que esbuild y los módulos compartidos pasen también por la exportación.
  await page.evaluate(() => (window as any).editor.createPlugin('hola', { 'plugin.json': JSON.stringify({ id: 'hola', name: 'Hola', version: '1.0.0', main: 'main.ts', commands: {} }), 'main.ts': "import Phaser from 'phaser';\nimport { rand } from 'tenfold-engine/render/pixels';\nexport default (api: { id: string }) => { Object.assign(window, { hola: [api.id, Phaser.VERSION, typeof rand].join(' '), holaAt: performance.now() }); };\n" }));
  await page.waitForTimeout(500);
  const broken = await page.evaluate(() => (window as any).editor.checkPlugin('hola').catch((e: unknown) => [String(e)])) as string[]; check(!broken.length, `the editor compiles a plugin ${broken.join(' | ').slice(0, 300)}`);
  if (quick) return;
  const file = path.join(project, 'tenfold.json'), m = JSON.parse(fs.readFileSync(file, 'utf8')); fs.writeFileSync(file, JSON.stringify({ ...m, version: '0.8', author: 'Alguien', icon: undefined, plugins: ['hola'] }, null, 2)); await page.waitForTimeout(1200);

  await page.click('.to-export'); await page.waitForSelector('.export-targets'); await page.waitForTimeout(300); await page.screenshot({ path: path.join(out, 'export-1-choose.png') });
  const boxes = page.locator('.export-targets input'), want = MAC ? 4 : 2;
  check(await page.locator('.export-targets input:enabled').count() === want, `this system offers ${want} targets`);
  for (let i = 0; i < want; i++) await boxes.nth(i).check();
  // Cancelar a la mitad no deja nada.
  await page.click('dialog button.primary'); await page.waitForSelector('.export-list'); await page.waitForFunction(() => /[1-9]\d?%|Building|Compress/.test(document.querySelector('.export-list')!.textContent!), null, { timeout: 60000 * SLOW });
  await page.screenshot({ path: path.join(out, 'export-2-running.png') }); await page.locator('dialog .actions button').first().click(); await page.waitForFunction(() => document.querySelector('.export-targets')); if (await page.locator('.failed').count()) throw new Error(`export: ${await page.locator('.failed').textContent()}`);
  const folder = path.join(pick, 'Isla - Ñandú 0.8'), left = fs.existsSync(folder) ? fs.readdirSync(folder) : [];
  check(!left.some(f => f === '.tenfold-tmp' || /game\.zip/.test(f)), `cancelling leaves nothing half done (${left.join(', ')})`);
  const t0 = Date.now(); await page.click('dialog button.primary'); await page.waitForFunction(() => document.querySelector('.export-list .path') || document.querySelector('.failed'), null, { timeout: 400000 * SLOW });
  await page.screenshot({ path: path.join(out, 'export-3-done.png') });
  const failed = await page.locator('.failed').count() ? await page.locator('.failed').textContent() : ''; check(!failed, `the export finishes (${Math.round((Date.now() - t0) / 1000)} s) ${failed}`);
  if (failed) return;
  const names = fs.readdirSync(folder).filter(f => !f.startsWith('.')), zips = names.filter(f => f.endsWith('.zip'));
  check(names.length === want * 2 && zips.length === want, `a folder and a zip per target: ${zips.map(f => `${f} ${size(path.join(folder, f))}`).join(', ')}`);

  // El nombre exacto, letra por letra: macOS abre igual uno con la ñ descompuesta, pero Windows no.
  const inside = fs.readdirSync(path.join(folder, 'windows')); check(inside.includes('Isla - Ñandú.exe') && !inside.includes('game.exe'), `the Windows app is called like the game (${inside.filter(f => f.endsWith('.exe')).join(', ')})`);

  // La web, servida como lo hace «Probar en el navegador».
  const url = await page.evaluate(() => (window as any).editor.tryWeb()) as string, chrome = await chromium.launch(), web = await chrome.newPage({ viewport: { width: 1152, height: 648 } }), bad: string[] = [];
  web.on('pageerror', e => bad.push(String(e))); web.on('console', x => { if (x.type() === 'error') bad.push(x.text()); }); web.on('response', r => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`); });
  await web.goto(url); await web.waitForSelector('canvas'); await sleep(1000); const seen = { splash: await web.evaluate(() => !(window as any).tenfold) }; await web.screenshot({ path: path.join(out, 'web-splash.png') }); const wrong = await playGame(web, 'web');
  check(await web.title() === 'Isla: Ñandú' && !wrong, `the web build plays ${wrong}`);
  const facts = await web.evaluate(() => ({ hola: (window as any).hola, at: (window as any).holaAt as number, dev: !!(window as any).tenfold.session().bundle.dev }));
  check(/^hola 4\.\d.* function$/.test(facts.hola) && !facts.dev, `its plugin runs and the debug menu is off (${facts.hola})`);
  check(!bad.length, `the web build has no errors ${bad.join(' | ')}`); await chrome.close();
  // La presentación del motor sale entera antes de que corra nada del proyecto, y lo exportado no se edita a mano.
  check(seen.splash && facts.at > 2000, `the engine's splash comes before any plugin (${Math.round(facts.at)} ms)`);
  const site = path.join(folder, 'web'), js = (d: string) => path.join(d, 'assets', fs.readdirSync(path.join(d, 'assets')).find(f => /^index-.*\.js$/.test(f))!), json = (d: string, change: (b: any) => void) => { const f = path.join(d, 'project/bundle.json'), b = JSON.parse(fs.readFileSync(f, 'utf8')); change(b); fs.writeFileSync(f, JSON.stringify(b)); };
  const said = await Promise.all([
    edited(site, 'untouched', d => { fs.appendFileSync(path.join(d, 'index.html'), '<!-- a site added this -->'); }), edited(site, 'code', d => { fs.appendFileSync(js(d), '\n'); }), edited(site, 'logo', d => { fs.appendFileSync(path.join(d, 'assets', fs.readdirSync(path.join(d, 'assets')).find(f => f.startsWith('logo-'))!), 'x'); }),
    edited(site, 'project', d => { json(d, b => { b.from = { map: 1, x: 4, y: 9, dir: 'down' }; }); }), edited(site, 'plugin', d => { fs.appendFileSync(path.join(d, 'project/plugins/hola.js'), '\n'); }), edited(site, 'no-seal', d => { fs.rmSync(path.join(d, 'seal.json')); }),
  ]);
  check(!said[0], `a page with something added by the site still plays ${said[0]}`);
  for (const [i, what] of ['code', 'logo', 'project', 'plugin', 'seal'].entries()) check(/Tenfold Studio/.test(said[i + 1]), `with its ${what} edited, the game doesn't start (${said[i + 1].slice(0, 70)})`);
  const licenses = fs.readFileSync(path.join(folder, 'web/licenses.txt'), 'utf8'); check(/Tenfold Studio License/.test(licenses) && /Tenfold Engine/.test(licenses) && /Phaser/.test(licenses), 'the licenses go along');
  // El `tar` de Windows, no el de Git: ese toma `C:` por el nombre de otra máquina.
  if (WIN) execFileSync(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/tar.exe'), ['-tf', path.join(folder, zips.find(f => /web/.test(f))!)]); else for (const f of zips) execFileSync('unzip', ['-tqq', path.join(folder, f)]);
  check(true, 'the zips open with the system’s own tool');

  // La app de este sistema.
  const kind = MAC ? os.arch() === 'arm64' ? 'mac-apple-silicon' : 'mac-intel' : 'windows', exe = MAC ? path.join(folder, kind, 'Isla - Ñandú.app/Contents/MacOS/Isla - Ñandú') : path.join(folder, kind, 'Isla - Ñandú.exe');
  if (MAC || WIN) {
    if (MAC) { for (const k of ['mac-apple-silicon', 'mac-intel']) execFileSync('codesign', ['--verify', '--deep', '--strict', path.join(folder, k, 'Isla - Ñandú.app')]); check(true, 'both Mac apps have a valid ad-hoc signature'); }
    const game = await start(exe, [], 'game'), off = await playGame(game.page, 'app');
    check(game.page.url().startsWith('app://game/') && await game.page.evaluate(() => 'desktop' in window && typeof (window as any).require === 'undefined') && !off, `the desktop app plays, without Node ${off}`);
    check(/^hola /.test(await game.page.evaluate(() => (window as any).hola)) && !game.errors.length, `the plugin runs in the app, without errors ${game.errors.join(' | ')}`);
    // Con avances sin guardar, cerrar la ventana pregunta: la app sigue abierta aunque el juego tarde en contestar.
    const asked = await game.page.evaluate(async () => { let n = 0; const s = (window as any).tenfold.session(); n = s.dirty.clean() ? 0 : 1; return n; });
    check(asked === 1, 'progress since the last save counts as unsaved');
    const gone = new Promise(r => game.proc.once('exit', r));
    await game.page.evaluate(() => { setTimeout(() => { const t = Date.now(); while (Date.now() - t < 4000); }, 50); }); await sleep(200);
    // Así pide cerrar el sistema; cerrar desde la página se saltaría el aviso.
    if (WIN) execFileSync('taskkill', ['/PID', String(game.proc.pid)]); else game.proc.kill('SIGTERM');
    await sleep(3000); check(game.proc.exitCode === null, 'a game that takes long to answer is not closed without asking'); await sleep(3000);
    check(game.proc.exitCode === null && await game.page.evaluate(() => !!(window as any).tenfold.map()), 'closing the window with unsaved progress asks first');
    await game.page.evaluate(() => { (window as any).desktop.quit(); }).catch(() => undefined);
    check(await Promise.race([gone.then(() => true), sleep(8000 * SLOW).then(() => false)]), 'the game quits from its own menu');
    await game.browser.close().catch(() => undefined);
  }
  // Con la app instalada, un reproductor cambiado en el disco no juega ni exporta. Se deja como estaba.
  if (installed) {
    const own = path.join(MAC ? path.join(path.dirname(installed), '../Resources') : path.join(path.dirname(installed), 'resources'), 'player/assets'), target = path.join(own, fs.readdirSync(own).find(f => /^index-.*\.js$/.test(f))!), was = fs.readFileSync(target);
    try {
      fs.appendFileSync(target, '\n');
      const [played, made] = await page.evaluate(async () => { const e = (window as any).editor, b = JSON.stringify({ project: { manifest: { plugins: [], screen: { width: 960, height: 540 }, name: 'x' }, plugins: {} } }), icons = Object.fromEntries([16, 32, 48, 64, 128, 256, 512, 1024].map(n => [n, new Uint8Array(1)])); return (await Promise.allSettled([e.play(b), e.exportGame({ targets: ['web'], zip: false, bundle: b, icons })])).map(r => (r.status === 'rejected' ? String(r.reason) : '')); });
      check(/Tenfold Studio.s files|archivos de Tenfold Studio/.test(played) && /Tenfold Studio.s files|archivos de Tenfold Studio/.test(made), `with its player edited, the app neither plays nor exports (${played.slice(-90)} | ${made.slice(-90)})`);
    } finally { fs.writeFileSync(target, was); }
  }
  await page.locator('dialog .actions .primary').click(); check(!errors.length, `no errors in the editor ${errors.join(' | ')}`);
  await browser.close().catch(() => undefined);
}
try { await main(); } catch (e) { console.error(e); failures.push('error'); } finally {
  await Promise.all(open.map(endTree));
  await sleep(500);
  if (!process.env.KEEP) removeTemp(tmp); else console.log(tmp);
}
process.exit(failures.length ? 1 : 0);
