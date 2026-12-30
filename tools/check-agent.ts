// Un agente de verdad (el cliente oficial del protocolo) trabajando en la aldea: primero sobre la carpeta y después con el editor
// abierto, donde además juega. Revisa que nadie más pueda entrar. Antes: `npm run build`.
// Uso: npx tsx tools/check-agent.ts [carpeta de capturas] [ejecutable del editor instalado]
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { _electron, chromium } from 'playwright';
import { readFiles, root, TEMPLATE } from '../tests/util';
import { endTree, removeTemp, SLOW } from './processes';

const out = process.argv[2] ?? path.join(root, 'agent-shots');
fs.mkdirSync(out, { recursive: true });
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tenfold-agent-'))), data = path.join(tmp, 'data'), failures: string[] = [];
const check = (ok: boolean, msg: string, more = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${msg}${ok ? '' : `\n     ${more.replace(/\n/g, '\n     ')}`}`); if (!ok) failures.push(msg); };
const env = { ...process.env as Record<string, string>, TENFOLD_USER_DATA: data };
interface Said { text: string; error: boolean; image?: string }
interface Agent { call(name: string, args?: Record<string, unknown>): Promise<Said>; tools: string[]; close(): Promise<void> }

async function agent(transport: ConstructorParameters<typeof StdioClientTransport>[0] | URL, key = ''): Promise<Agent> {
  const c = new Client({ name: 'check', version: '1' });
  await c.connect(transport instanceof URL ? new StreamableHTTPClientTransport(transport, { requestInit: { headers: { authorization: `Bearer ${key}` } } }) : new StdioClientTransport(transport));
  return {
    tools: (await c.listTools()).tools.map(t => t.name), close: () => c.close(),
    call: async (name, args = {}) => { const r = await c.callTool({ name, arguments: args }, { timeout: 120_000 }) as { isError?: boolean; content: { type: string; text?: string; data?: string }[] }; return { text: r.content[0]?.text ?? '', error: !!r.isError, image: r.content.find(x => x.type === 'image')?.data }; },
  };
}
const terminal = (dir: string, ...more: string[]) => agent({ command: process.execPath, args: [path.join(root, 'apps/editor/dist/agent.cjs'), dir, ...more], env });

/** Lo que hace en los dos casos: un enemigo, un grupo y alguien que lo cuenta. */
const WORK = { label: 'Frogs', ops: [
  { op: 'create', doc: 'enemies', id: 'frog', name: 'Frog', value: { level: 0, mult: { hp: 1.2 }, actions: [{ skill: 'attack', weight: 1 }] } },
  { op: 'create', doc: 'troops', id: 'frogs', name: 'Two frogs', value: { members: [{ enemy: 'frog' }, { enemy: 'frog' }] } },
  { op: 'place', map: 1, x: 5, y: 9, template: 'person', name: 'Herald' },
] };
/** Los personajes de la plantilla caminan: este se queda donde lo van a buscar. */
const STAY = async (a: Agent) => { const found = /maps\/1\/events\/#\d+/.exec((await a.call('find', { text: 'Herald' })).text)?.[0]; return a.call('edit', { ops: [{ op: 'set', path: `${found}/pages/0/move`, value: 'fixed' }] }); };

async function folder() {
  const dir = path.join(tmp, 'alone'); fs.cpSync(TEMPLATE, dir, { recursive: true });
  const a = await terminal(dir), before = readFiles(dir);
  check(a.tools.length === 12, 'the terminal connection offers the 12 tools', a.tools.join());
  check((await a.call('overview')).text.includes('project folder'), 'without the editor it works on the folder');
  const made = await a.call('edit', WORK);
  check(!made.error && JSON.stringify(readFiles(dir)) === JSON.stringify(before), 'an edit stays unsaved', made.text);
  const sim = await a.call('simulate', { troops: ['frogs'], fights: 100 });
  check(/wins \d+% of 100/.test(sim.text), 'it simulates the new battle', sim.text);
  check((await a.call('play', { do: 'start' })).error, 'playing asks for the editor');
  const saved = await a.call('project', { do: 'save' }), after = readFiles(dir);
  check(saved.text.startsWith('Saved') && 'frog' in (JSON.parse(after['data/enemies.json']) as object), 'it saves', saved.text);
  await a.close();
}

async function studio() {
  const pick = path.join(tmp, 'studio'); fs.mkdirSync(pick);
  const app = await _electron.launch({ args: [path.join(root, 'apps/editor'), '--lang=en', ...(process.env.CI ? ['--enable-unsafe-swiftshader'] : [])], env: { ...env, TENFOLD_PICK: pick } });
  try {
    const page = await app.firstWindow({ timeout: 30_000 * SLOW }), errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.waitForSelector('main'); await page.evaluate(() => { localStorage.setItem('lang', 'en'); }); await page.reload(); await page.waitForSelector('main');
    await page.locator('.choice').nth(1).click(); await page.fill('#new-name', 'Frogs'); await page.click('dialog button.primary'); await page.waitForSelector('.studio');
    const dir = path.join(pick, fs.readdirSync(pick)[0]), live = path.join(data, 'agent-live.json');
    check(!fs.existsSync(live) && await page.locator('.agent-light').count() === 0, 'the connection starts off');

    await page.locator('nav button').last().click(); await page.locator('[role=tab]').last().click();
    const group = page.locator('.setting', { hasText: 'AI agents' });
    await group.locator('input').first().click(); await page.waitForSelector('.agent-light');
    await page.screenshot({ path: path.join(out, 'settings.png') });
    const { port, key } = JSON.parse(fs.readFileSync(live, 'utf8')) as { port: number; key: string }, url = new URL(`http://127.0.0.1:${port}/mcp`);
    if (process.platform !== 'win32') check([live, path.join(data, 'agents.json')].every(f => (fs.statSync(f).mode & 0o077) === 0), 'only this user can read the key');
    await group.getByRole('button', { name: 'Copy configuration' }).click(); await page.waitForTimeout(200);
    const copied = await app.evaluate(({ clipboard }) => clipboard.readText()), server = (JSON.parse(copied) as { mcpServers: Record<string, { command: string; args: string[] }> }).mcpServers['tenfold-studio'];
    check(!copied.includes(key) && server.command === 'node' && server.args[1] === dir, 'the copied configuration has the folder and not the key', copied);

    // Quien no tiene la clave, o llega desde una página web, no entra.
    const knock = (o: { headers?: Record<string, string>; url?: string; method?: string }) => new Promise<number>((done, fail) => {
      const body = '{"tool":"overview","args":{},"client":"x"}';
      http.request({ host: '127.0.0.1', port, path: o.url ?? '/call', method: o.method ?? 'POST', headers: { 'content-type': 'application/json', 'content-length': body.length, ...o.headers } }, r => { r.resume(); done(r.statusCode ?? 0); }).on('error', fail).end(body);
    });
    const auth = { authorization: `Bearer ${key}` };
    const knocks = await Promise.all([knock({}), knock({ headers: { authorization: 'Bearer nope' } }), knock({ headers: { ...auth, origin: 'https://example.invalid' } }), knock({ headers: { ...auth, origin: 'null' } }), knock({ headers: { ...auth, host: 'example.invalid' } }), knock({ headers: { ...auth, 'content-type': 'text/plain' } }), knock({ headers: auth, url: '/project.json' }), knock({ headers: auth, method: 'GET' }), knock({ headers: auth })]);
    check(knocks.join() === '401,401,403,403,403,415,404,405,200', 'only a local program with the key gets in', knocks.join());

    const a = await terminal(dir), b = await agent(url, key);
    const [seenA, seenB] = [await a.call('overview'), await b.call('overview')];
    check(seenA.text.includes('the open editor') && seenA.text === seenB.text && a.tools.join() === b.tools.join(), 'the terminal and the direct connection reach the same open project', `${seenA.text}\n---\n${seenB.text}`);
    const made = await a.call('edit', WORK);
    check(!made.error && (await b.call('read', { paths: ['enemies/frog'] })).text.includes('Frog'), 'what one agent changes, the other sees', made.text);
    check(await page.locator('.tools button[title^="Undo: Agent: Frogs"]').count() === 1, 'the change is a step the person can undo');
    check(!('frog' in (JSON.parse(readFiles(dir)['data/enemies.json']) as object)), 'and it isn’t on disk yet');
    const stay = await STAY(a); check(!stay.error, 'it finds the event by name and changes it', stay.text);
    const sim = await a.call('simulate', { troops: ['frogs'], fights: 100, compare: true }), story = await a.call('story');
    check(/By level:/.test(sim.text) && /steps/.test(story.text), 'it simulates and walks the story', `${sim.text}\n${story.text}`);
    check((await a.call('plugin', { do: 'create', id: 'fog' })).error, 'it can’t write plugins until the person allows it');
    check((await a.call('docs', { query: 'plugin' })).text.includes('studio/plugins'), 'it reads the guides');

    // Lo que hace la persona no lo deshace el agente, y no lo pisa sin haberlo leído.
    await page.locator('[role=tab]').first().click(); await a.call('read', { paths: ['manifest'] });
    await page.locator('.panel input[type=text], .panel input:not([type])').first().fill('Toads'); await page.waitForTimeout(300);
    const undo = await a.call('project', { do: 'undo' }), stale = await a.call('edit', { ops: [{ op: 'set', path: 'manifest/name', value: 'Mine' }] });
    check(undo.error && undo.text.includes('by the person'), 'it can’t undo what the person did', undo.text);
    check(stale.error && stale.text.includes('changed since'), 'it can’t overwrite what the person changed after it read it', stale.text);

    // Jugar: camina hasta el que puso, le habla y pelea.
    const [game, started] = await Promise.all([app.waitForEvent('window', { timeout: 30_000 * SLOW }), a.call('play', { do: 'start', map: 1, x: 3, y: 9, dir: 'right', setup: { flags: { Tested: true }, gold: 77, level: 3 } })]);
    check(started.text.includes('can walk') && /Money 77/.test(started.text) && started.text.includes('Tested') && started.text.includes('level 3'), 'it opens the game at a tile, with the state it asked for', started.text);
    const talk = await a.call('play', { do: 'act', keys: ['right*3', 'ok'], until: 'text' });
    check(talk.text.includes('A dialogue waits'), 'it walks up to someone and talks', talk.text);
    const pic = await a.call('play', { do: 'shot', width: 480 });
    fs.writeFileSync(path.join(out, 'agent-game.png'), Buffer.from(pic.image ?? '', 'base64'));
    check((pic.image?.length ?? 0) > 2000 && pic.text.startsWith('480x'), 'it takes a small picture', pic.text);
    const free = await a.call('play', { do: 'act', keys: ['ok'], until: 'free', repeat: true });
    check(free.text.includes('can walk'), 'it gets to the end of the dialogue', free.text);
    check(!!(await a.call('play', { do: 'act', keys: ['dance'] })).text.includes('Unknown key'), 'it says which keys exist');
    await a.call('play', { do: 'act', keys: ['cancel'], until: 'choice' }).then(r => { check(r.text.includes('A choice is open'), 'it reads the menu', r.text); });
    const fight = await a.call('play', { do: 'start', troops: ['frogs'], level: 2 });
    check(/The battle waits for an order[\s\S]*Frog[\s\S]*HP/.test(fight.text), 'it opens a battle', fight.text);
    const end = await a.call('play', { do: 'act', keys: ['ok'], until: 'choice', repeat: true, seconds: 60 });
    check(end.text.includes('A choice is open') && !end.text.includes('didn’t happen'), 'it fights to the end', end.text);
    check((await a.call('play', { do: 'stop' })).text === 'Closed' && game.isClosed(), 'it closes its window');

    const saved = await b.call('project', { do: 'save' });
    check(saved.text.startsWith('Saved') && 'frog' in (JSON.parse(readFiles(dir)['data/enemies.json']) as object), 'it saves', saved.text);
    await page.screenshot({ path: path.join(out, 'connected.png') });

    // Apagada, nadie entra; por la terminal se sigue sobre la carpeta.
    await page.locator('.agent-light button').last().click(); await page.waitForSelector('.agent-light', { state: 'detached' });
    check(!fs.existsSync(live) && await knock({ headers: auth }).then(() => false, () => true), 'turning it off closes the door');
    check((await a.call('overview')).text.includes('project folder'), 'the terminal connection goes back to the folder');
    check(!errors.length, 'no errors in the editor', errors.join('\n'));
    await a.close(); await b.close();
  } finally { await endTree(app.process()); }
}

/** El editor como queda instalado: `agent.cjs`, las guías y esbuild están donde `agent-path.ts` los busca. */
async function installed(exe: string) {
  const pick = path.join(tmp, 'installed'), resources = process.platform === 'darwin' ? path.resolve(exe, '../../Resources') : path.join(path.dirname(exe), 'resources'), script = path.join(resources, 'app.asar.unpacked/dist/agent.cjs');
  fs.mkdirSync(pick); fs.mkdirSync(data, { recursive: true });
  const proc = spawn(exe, ['--lang=en', `--user-data-dir=${data}`, '--remote-debugging-port=0'], { env: { ...process.env, TENFOLD_TEST: '1', TENFOLD_PICK: pick }, stdio: 'ignore' });
  try {
    let at = '';
    for (let i = 0; i < 150 * SLOW && !at; i++) { try { at = /^\d+/.exec(fs.readFileSync(path.join(data, 'DevToolsActivePort'), 'utf8'))?.[0] ?? ''; } catch { /* todavía no */ } if (!at) await new Promise(r => setTimeout(r, 200)); }
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${at}`), context = browser.contexts()[0], page = context.pages()[0] ?? await context.waitForEvent('page');
    await page.waitForSelector('main'); await page.evaluate(() => { localStorage.setItem('lang', 'en'); }); await page.reload(); await page.waitForSelector('main');
    await page.locator('.choice').nth(1).click(); await page.fill('#new-name', 'Frogs'); await page.click('dialog button.primary'); await page.waitForSelector('.studio');
    const dir = path.join(pick, fs.readdirSync(pick)[0]);
    const work = async (where: string) => {
      const a = await agent({ command: process.execPath, args: [script, dir, '--plugins'], env });
      check((await a.call('overview')).text.includes(where), `installed: it works on ${where}`);
      const plugin = await a.call('plugin', { do: 'create', id: where.includes('open') ? 'fog' : 'rain' }), docs = [await a.call('docs', { query: 'agent plugins' }), await a.call('docs', { query: 'createInterpreter' })];
      check(!plugin.error && plugin.text.includes('Compiles'), 'installed: it compiles a plugin', plugin.text);
      check(docs[0].text.startsWith('studio/') && docs[1].text.startsWith('engine/'), 'installed: it finds the guides', docs.map(d => d.text.slice(0, 80)).join('\n'));
      return a;
    };
    await (await work('project folder')).close();
    await page.locator('nav button').last().click(); await page.locator('[role=tab]').last().click();
    const group = page.locator('.setting', { hasText: 'AI agents' });
    await group.locator('input').first().click(); await page.waitForSelector('.agent-light'); await group.locator('input').nth(1).click(); await page.waitForTimeout(300);
    const a = await work('the open editor'), start = await a.call('play', { do: 'start' }), pic = await a.call('play', { do: 'shot', width: 480 });
    check(start.text.includes('can walk') && (pic.image?.length ?? 0) > 2000, 'installed: it plays and takes a picture', start.text);
    await a.close(); await browser.close();
  } finally { await endTree(proc); }
}

const exe = process.argv[3];
for (const run of exe ? [() => installed(path.resolve(exe))] : [folder, studio]) try { await run(); } catch (e) { console.error(e); failures.push('error'); }
removeTemp(tmp);
console.log(failures.length ? `\n${failures.length} fallos` : '\nTodo bien');
process.exit(failures.length ? 1 : 0);
