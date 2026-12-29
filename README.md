# Tenfold GUI

A visual editor for [Tenfold Engine](https://github.com/Seva41/tenfold) games: maps, characters, turn-based battles and
story, without writing code. A desktop app for macOS and Windows.

You can build a whole game (maps, events, characters, battles, menus, music, cinematics and plugins), play it, and export it
for web, Windows and macOS.

## Run it

Needs Node 22 or later.

```sh
npm install
npm run build     # the player and the app
npm start         # opens the editor
```

`npm run dev` opens the app with hot reload for the interface. `npm run dist` makes the installer for your system; see
[Building the installers](docs/releasing.md).

## What you can edit

**Maps.** Four modes over the same canvas (keys `1` to `4`):

| Mode | What it does |
| --- | --- |
| Events | Click a tile to place an event from a template (person, sign, chest, door, shopkeeper, companion, boss, bed, pushable block, pressure plate) or a blank one. Drag to move it, copy and paste it into any map or project. |
| Paint | Layers with pencil (`B`), rectangle (`R`), fill (`G`) and eraser (`E`). Right-click takes a tile from the map. |
| Passage | Where you can walk, by whole tiles or one side at a time. Painted tiles already bring their own passage. |
| Zones | Regions for random battles and ice, ambience (water, lava, leaves, butterflies…) with the map's weather, counters to talk over, and tall grass. |

`P` and a click start the game on any tile. The wheel moves the view; with Ctrl or Cmd it zooms.

**Events** have pages with conditions, a graphic, a trigger and a list of commands that covers the engine's whole event
language. Routes can be drawn on the map, and dialogue shows a preview with its colors and buttons. In the command list,
the arrows move, Alt with the arrows reorders, and copy, cut, paste and Delete work as usual.

**Tilesets** say what each tile does once, and every map that uses it is updated, except tiles changed by hand on a map.
Automatic brushes take a 47-piece template of 10 × 5 tiles.

**Story** holds common events, and lists every switch and variable with the places that use it. Renaming one updates them all.
*Try the story* plays the game on its own, without graphics and winning every battle, and reports how far it got, the maps it
never reached and the events that never ran.

**Characters** have stats that grow by level, skills to learn and starting equipment. *Levels* holds the experience curve,
and *Artwork* cuts characters, faces and icons out of your images.

**Items** are consumables, weapons, armor and accessories, plus any equipment slot of your own.

**Battle** covers the whole database:

| Tab | What it holds |
| --- | --- |
| Skills | Cost, target and effects, with a chart of what the skill does as its user levels up. |
| Enemies | Artwork, weaknesses, actions with their odds, phases, rewards, and their stats at any level. |
| Troops | Who fights together. Drag each enemy to its place on the battle screen. |
| Statuses, Elements, Rules | Everything the engine lets you tune. A changed value shows a button to restore it. |
| Screen | Positions, background and effects of the battle screen, with a preview. |
| Simulator | Fights hundreds or thousands of battles in the background: wins, rounds, health left, wins by level and what each member did. |

*Try the battle* plays any troop on the real engine, without reaching it in the game. Renaming an id updates every place that
uses it, and each entry lists those places.

**Interface** changes how the game looks and speaks, with the real game beside the form: five starting looks, colors and
panels, the main menu and its entries, title and splash screens, tutorials, credits, and all of the engine's own texts.

**Sound** brings in music and effects, sets what plays at each moment, and groups tracks into zones. Music can also be
composed here: sections with chords, a piano roll for the melody, bass, drums and a mixer. The song is saved as an `.ogg`
file with its exact loop.

**Cinematics** are short scenes over a map. Shapes (smoke, rocks, shockwaves, your own pixel drawings) and cues (jump, slide,
shake, sound) sit on a timeline; drag them in time, or click the scene to place them. Any value can be a formula.

**Settings** include the keys for each action, movement, autosave and the player's options.

**Importing from Tiled** reads `.tmx` and `.json` maps (embedded or external tilesets, any encoding except Zstandard,
infinite maps, layer groups), with their images. If a `.meta.json` or `.events.json` in the engine's format sits beside
the map, it comes along. Whatever can't be brought is listed at the end.

## Exporting

**Export** (Ctrl or Cmd + E) makes a version other people can play: a web folder ready for itch.io, a Windows app and Mac apps,
each with a `.zip` to upload. Mac apps can only be made on a Mac. [Exporting a game](docs/exporting.md) covers icons, saves,
itch.io and the warning unsigned apps show.

## How it works

| Folder | What it holds |
| --- | --- |
| `packages/core` | The project format, field descriptors, formulas, validation, references and migrations. No DOM, no Phaser. |
| `packages/player` | The generic player: reads a project and runs it on the engine's scenes. |
| `apps/editor` | The Electron app: main process (`electron/`) and interface (`src/`). |
| `templates/village` | The example village, generated from the engine's example by `tools/make-templates.ts`. |

**One player for everything.** Play, previews and exported games all run the same build of `packages/player`, so what you
see in the editor is the engine itself.

**Descriptors, not hand-written forms.** Every command, condition, effect and field of the engine is described once in
`packages/core/src/descriptors`. Forms, validation, search, "where is it used" and renaming come from there. The
descriptors are checked against the engine's types: if a new engine version adds something, the editor doesn't compile
until it has a place, and `tests/coverage.test.ts` fails if a whole module has none.

## A project

A folder of readable JSON that works well with git. Saving only writes the files whose content changed.

```
my-game/
  tenfold.json            name, version, screen, starting point, format version
  data/*.json             characters, skills, enemies, items, rules, theme, audio…
  maps/map1.json          standard Tiled JSON (it also opens in Tiled)
  maps/map1.meta.json     collision, regions, encounters, music
  maps/map1.events.json   events
  assets/                 images and audio
```

Values that would be code in a hand-written game are data here: curves are formulas (`20 + level * 15`, evaluated by a
small parser, never with `eval`) and messages are templates (`{name} gets up.`).

## Plugins

For what no form covers, a project can carry its own TypeScript in `plugins/<id>/`:

- `plugin.json` declares commands and settings. They show up in the event editor like any other, without running code.
- `main.ts` says what they do, and can extend any engine scene.

```ts
import type { PluginApi } from '../plugin';

export default function setup(api: PluginApi) {
  api.command('greet', async c => { await api.say(`Hello, ${c.who}!`); });
  api.extendMap(Base => class extends Base { /* … */ });
  api.addMenuEntry('Field notes', async () => { await api.say('Nothing yet.'); });
}
```

A text field with `"multiline": true` gets a larger box. The whole API is in
[`plugin-api.d.ts`](packages/player/src/plugin-api.d.ts), which is copied into the project as `plugins/plugin.d.ts`.

Write it in the app or in your own code editor: the app compiles it and points to the line of any error. A plugin can import
its own files, `phaser` and `tenfold-engine/…`, and nothing else. Previews don't load plugins.

### A game already written in code

Its maps come in through the Tiled importer. For the rest, a script can write the project's JSON straight from the game's own
data, since commands, skills, enemies and items use the engine's format, and what the game adds to the engine's scenes goes in
plugins.

## Security

Games run in their own window and session, sandboxed, without Node and without any bridge to the editor. The interface asks
the main process for files, and the main process only reads and writes inside the open project folder and the export folder you
choose. Project code never
runs in the editor's process: plugins are only compiled there, and run inside the game window.

## Checks

| Command | What it does |
| --- | --- |
| `npm run check` | Types and unit tests. |
| `npm run check:player` | Plays the example village from start to finish in Chromium, at several resolutions, and compares a seeded battle with the engine's own example. |
| `npm run check:export` | Exports the village from the real app for every target this system can make, then plays the web build in Chromium and the desktop app in its window. The first run downloads Electron for each system. Also takes a packaged editor: see [Building the installers](docs/releasing.md). |
| `npm run check:editor` | Drives the real app: builds a small game from scratch and plays it, edits, simulates and plays battle data, composes a song, builds a cinematic, writes a plugin and plays the result, plus undo, save, outside changes, crash recovery and isolation. Run `npm run build` first. |

The two browser checks leave screenshots in `player-shots/` and `editor-shots/`. They need `npx playwright install chromium`.
