// Lo que se puede probar de una exportación sin descargar nada: nombres, íconos, zips y la carpeta web. Las apps de escritorio
// las arma y abre `tools/check-export.ts`.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterAll, describe, expect, it } from 'vitest';
import { DEFAULT_TEXT } from 'tenfold-engine/desktop/main.cjs';
import { bundleId, DESKTOP_TEXT, readSeal, sha256, fileName, gamePage, makeBundle, numericVersion, windowSize } from '@tenfold-studio/core';
import { exportFolder, exportGame, TEMP, tidyExport, type ExportJob, type ExportProgress } from '../apps/editor/electron/export';
import { ICON_SIZES, icns, ico, type IconSet } from '../apps/editor/electron/icons';
import { zipFolder } from '../apps/editor/electron/zip';
import { assetsOf, readFiles, TEMPLATE, village } from './util';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tenfold-exp-')));
afterAll(() => { fs.rmSync(tmp, { recursive: true, force: true }); });
const png = (n: number) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, n & 255, n >> 8]), icons = Object.fromEntries(ICON_SIZES.map(s => [s, png(s)])) as unknown as IconSet;

/** Lee un zip por su índice, como lo hace cualquier programa. */
function unzip(file: string): Record<string, Buffer> {
  const b = fs.readFileSync(file), end = b.length - 22, out: Record<string, Buffer> = {};
  expect(b.readUInt32LE(end)).toBe(0x06054b50);
  let at = b.readUInt32LE(end + 16);
  for (let n = b.readUInt16LE(end + 10); n > 0; n--) {
    expect(b.readUInt32LE(at)).toBe(0x02014b50);
    const method = b.readUInt16LE(at + 10), crc = b.readUInt32LE(at + 16), size = b.readUInt32LE(at + 20), len = b.readUInt16LE(at + 28), start = b.readUInt32LE(at + 42), name = b.toString('utf8', at + 46, at + 46 + len);
    expect(b.readUInt32LE(start)).toBe(0x04034b50);
    const from = start + 30 + b.readUInt16LE(start + 26), body = b.subarray(from, from + size), raw = method ? zlib.inflateRawSync(body) : body;
    expect(zlib.crc32(raw)).toBe(crc);
    out[name] = raw; at += 46 + len;
  }
  return out;
}

describe('nombres para cada sistema', () => {
  it('un nombre de juego siempre sirve de nombre de archivo', () => {
    expect(fileName('Isla: Ñandú')).toBe('Isla - Ñandú');
    expect(fileName('  a/b\\c  ')).toBe('a - b - c');
    expect(fileName('¿Quién? <1> "x"*')).toBe('¿Quién 1 x');
    expect(fileName('...')).toBe('Game'); expect(fileName('')).toBe('Game'); expect(fileName('../../etc')).toBe('etc');
    expect(fileName('CON')).toBe('CON game'); expect(fileName('x'.repeat(200)).length).toBe(60);
    expect(fileName('fin.')).toBe('fin');
  });
  it('la versión pasa a tres números', () => {
    expect([numericVersion('0.8'), numericVersion('v2 beta'), numericVersion('1.2.3.4'), numericVersion('final'), numericVersion('0'), numericVersion('1.99999')]).toEqual(['0.8.0', '2.0.0', '1.2.3', '1.0.0', '1.0.0', '1.65535.0']);
  });
  it('el identificador solo lleva lo que macOS acepta', () => { expect(bundleId('Mi juego_2')).toBe('games.tenfold.mi-juego-2'); expect(bundleId('ñ')).toBe('games.tenfold.game'); });
  it('la ventana crece por enteros', () => { expect(windowSize({ width: 320, height: 180 })).toEqual({ width: 960, height: 540 }); expect(windowSize({ width: 1280, height: 720 })).toEqual({ width: 1280, height: 720 }); });
  it('la página lleva el nombre sin poder romperse con él', () => {
    const html = gamePage('<html lang="en"><title>Tenfold</title>', { name: '</title><script>$& "x"', language: 'es' });
    expect(html).toContain('<html lang="es">'); expect(html).toContain('<title>&lt;/title&gt;&lt;script&gt;$&amp; &quot;x&quot;</title>'); expect(html).not.toContain('<script>');
  });
  it('los avisos de escritorio están en los dos idiomas, y son todos los del motor', () => { for (const t of [DESKTOP_TEXT.es, DESKTOP_TEXT.en]) expect(Object.keys(t).sort()).toEqual(Object.keys(DEFAULT_TEXT).sort()); });
});

describe('archivos', () => {
  it('.ico y .icns llevan cada tamaño donde dicen', () => {
    const a = ico(icons), n = a.readUInt16LE(4);
    expect(n).toBe(6);
    for (let i = 0; i < n; i++) { const at = 6 + 16 * i, s = a[at] || 256; expect(a.subarray(a.readUInt32LE(at + 12), a.readUInt32LE(at + 12) + a.readUInt32LE(at + 8))).toEqual(Buffer.from(png(s))); }
    const b = icns(icons);
    expect(b.toString('latin1', 0, 4)).toBe('icns'); expect(b.readUInt32BE(4)).toBe(b.length);
    const types: string[] = [];
    for (let at = 8; at < b.length; at += b.readUInt32BE(at + 4)) types.push(b.toString('latin1', at, at + 4));
    expect(types).toContain('ic10'); expect(new Set(types).size).toBe(8);
    // macOS dibuja basura con un PNG en estos dos.
    expect(types).not.toContain('icp4'); expect(types).not.toContain('icp5');
  });
  it('el zip guarda cada archivo entero, con nombres en cualquier idioma', async () => {
    const dir = path.join(tmp, 'zip'), out = path.join(tmp, 'a.zip'), noise = Buffer.from(Array.from({ length: 5000 }, (_, i) => (i * 7919) % 251));
    fs.mkdirSync(path.join(dir, 'sub/ñ'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'a.txt'), 'hola '.repeat(1000)); fs.writeFileSync(path.join(dir, 'sub/ñ/日本.bin'), noise); fs.writeFileSync(path.join(dir, 'vacío'), '');
    await zipFolder(dir, out, 'Juego');
    const got = unzip(out);
    expect(Object.keys(got).sort()).toEqual(['Juego/a.txt', 'Juego/sub/ñ/日本.bin', 'Juego/vacío'].sort());
    expect(got['Juego/a.txt'].toString()).toBe('hola '.repeat(1000)); expect(got['Juego/sub/ñ/日本.bin']).toEqual(noise);
    expect(fs.statSync(out).size).toBeLessThan(6000); expect(fs.existsSync(`${out}.tmp`)).toBe(false);
  });
});

describe('exportar para la web', () => {
  const root = path.join(tmp, 'proyecto'), player = path.join(tmp, 'player'), parent = path.join(tmp, 'salida'), licenses = path.join(tmp, 'licenses.txt');
  fs.cpSync(TEMPLATE, root, { recursive: true }); fs.mkdirSync(path.join(player, 'assets'), { recursive: true }); fs.mkdirSync(parent);
  fs.writeFileSync(path.join(player, 'index.html'), '<html lang="en"><title>Tenfold</title>'); fs.writeFileSync(path.join(player, 'assets/index.js'), '1'); fs.writeFileSync(licenses, 'MIT');
  fs.writeFileSync(path.join(root, 'assets/.DS_Store'), 'x');
  const job = (o: Partial<ExportJob> = {}): ExportJob => ({ root, bundle: makeBundle(village()), icons, targets: ['web'], zip: true, lang: 'es', parent, player, desktop: '', licenses, electron: { version: '', checksums: {} }, ...o });

  it('deja la carpeta y su zip, y nada a medias', async () => {
    const before = readFiles(root), steps: ExportProgress[] = [], r = await exportGame(job(), p => steps.push(p));
    expect(path.basename(r.dir)).toBe('Example Village 0.8');
    expect(fs.readdirSync(r.dir).filter(f => !f.startsWith('.')).sort()).toEqual(['Example Village-0.8-web.zip', 'web']);
    expect(fs.existsSync(path.join(r.dir, TEMP))).toBe(false);
    expect(steps[0].dir).toBe(r.dir); expect(steps.at(-1)).toEqual({ target: 'web', step: 'done' });
    // En la raíz del zip está la página, como lo piden los sitios de juegos.
    const files = unzip(path.join(r.dir, r.made[0].zip!));
    expect(Object.keys(files)).toEqual(expect.arrayContaining(['index.html', 'icon.png', 'licenses.txt', 'project/bundle.json', 'assets/index.js']));
    const own = (list: string[]) => list.filter(f => !f.endsWith('/') && !f.includes('.DS_Store')).sort();
    expect(own(Object.keys(files).filter(f => f.startsWith('project/assets/')).map(f => f.slice(15)))).toEqual(own([...assetsOf(root)].filter(f => fs.statSync(path.join(root, 'assets', f)).isFile()))); expect(Object.keys(files).some(f => f.includes('.DS_Store'))).toBe(false);
    expect(files['index.html'].toString()).toContain('<title>Example Village</title>'); expect(JSON.parse(files['project/bundle.json'].toString()).dev).toBeUndefined();
    expect(readFiles(root)).toEqual(before);
    // El sello lleva el código y el proyecto, con la huella de lo que quedó escrito; no la página ni los dibujos.
    const seal = readSeal(files['seal.json'].toString())!;
    expect(Object.keys(seal).sort()).toEqual(['assets/index.js', 'project/bundle.json']);
    for (const [f, hash] of Object.entries(seal)) expect(sha256(files[f])).toBe(hash);
  });
  it('repetirla reemplaza la anterior, pero no una carpeta ajena con ese nombre', async () => {
    fs.writeFileSync(path.join(parent, 'Example Village 0.8/web/viejo.txt'), 'x');
    const r = await exportGame(job({ zip: false }), () => undefined);
    expect(fs.existsSync(path.join(r.dir, 'web/viejo.txt'))).toBe(false); expect(fs.existsSync(path.join(r.dir, 'web/index.html'))).toBe(true);
    fs.mkdirSync(path.join(parent, 'Mío')); fs.writeFileSync(path.join(parent, 'Mío/nota.txt'), 'x');
    const other = exportFolder(parent, 'Mío');
    expect(path.basename(other)).toBe('Mío (2)'); tidyExport(other); expect(fs.existsSync(other)).toBe(false); expect(fs.existsSync(path.join(parent, 'Mío/nota.txt'))).toBe(true);
  });
  it('no exporta dentro del proyecto', async () => { await expect(exportGame(job({ parent: path.join(root, 'assets') }), () => undefined)).rejects.toThrow('fuera del proyecto'); expect(fs.readdirSync(path.join(root, 'assets')).some(f => f.startsWith('Example'))).toBe(false); });
  it('un plugin que no compila detiene todo y dice dónde', async () => {
    fs.mkdirSync(path.join(root, 'plugins/roto'), { recursive: true }); fs.writeFileSync(path.join(root, 'plugins/roto/main.ts'), "import 'node:fs';\n");
    const p = village(); p.plugins = { roto: { id: 'roto', name: 'Roto', version: '1', main: 'main.ts', commands: {} } }; p.manifest.plugins = ['roto']; p.manifest.name = 'Roto';
    await expect(exportGame(job({ bundle: makeBundle(p) }), () => undefined)).rejects.toThrow(/roto\/main\.ts:1/);
    expect(fs.readdirSync(parent).some(f => f.startsWith('Roto'))).toBe(false);
  });
});
