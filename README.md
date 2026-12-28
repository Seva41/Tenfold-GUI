# Tenfold GUI

A visual editor for [Tenfold Engine](https://github.com/Seva41/tenfold) games: maps, characters, turn-based battles and
story, without writing code. A desktop app for macOS and Windows.

> **Status: phase 3 of 6.** You can build a game from scratch: tilesets, maps, events, characters, items and battles, and
> balance it with a simulator. Interface, sound, cinematics and plugins show what a project contains; their editors arrive in
> the next phase (see [Roadmap](#roadmap)).

## Run it

Needs Node 22 or later.

```sh
npm install
npm run build     # the player and the app
npm start         # opens the editor
```

`npm run dev` opens the app with hot reload for the interface.

## What you can edit

**Maps.** Four modes over the same canvas (keys `1` to `4`):

| Mode | What it does |
| --- | --- |
| Events | Click a tile to place an event from a template (person, sign, chest, door, shopkeeper, companion, boss, bed, pushable block, pressure plate) or a blank one. Drag to move it, copy and paste it into any map or project. |
| Paint | Layers with pencil (`B`), rectangle (`R`), fill (`G`) and eraser (`E`). Right-click takes a tile from the map. |
| Passage | Where you can walk, by whole tiles or one side at a time. Painted tiles already bring their own passage. |
| Zones | Regions for random battles and ice, counters to talk over, and tall grass. |

`P` and a click start the game on any tile. The wheel moves the view; with Ctrl or Cmd it zooms.

**Events** have pages with conditions, a graphic, a trigger and a list of commands that covers the engine's whole event
language. Routes can be drawn on the map, and dialogue shows a preview with its colors and buttons. In the command list,
the arrows move, Alt with the arrows reorders, and copy, cut, paste and Delete work as usual.

**Tilesets** say what each tile does once, and every map that uses it is updated, except tiles changed by hand on a map.
Automatic brushes take a 47-piece template of 10 × 5 tiles.

**Story** holds common events, and lists every switch and variable with the places that use it. Renaming one updates them all.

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

**Importing from Tiled** reads `.tmx` and `.json` maps (embedded or external tilesets, any encoding except Zstandard,
infinite maps, layer groups), with their images. If a `.meta.json` or `.events.json` in the engine's format sits beside
the map, it comes along. Whatever can't be brought is listed at the end.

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

## Security

Games run in their own window and session, sandboxed, without Node and without any bridge to the editor. The interface asks
the main process for files, and the main process only reads and writes inside the open project folder. Project code never
runs in the editor's process.

## Checks

| Command | What it does |
| --- | --- |
| `npm run check` | Types and unit tests. |
| `npm run check:player` | Plays the example village from start to finish in Chromium, at several resolutions, and compares a seeded battle with the engine's own example. |
| `npm run check:editor` | Drives the real app: builds a small game from scratch and plays it, edits, simulates and plays battle data, plus undo, save, outside changes, crash recovery and isolation. Run `npm run build` first. |

The two browser checks leave screenshots in `player-shots/` and `editor-shots/`. They need `npx playwright install chromium`.

## Roadmap

1. **Base and player** (done)
2. **Maps and events, Tiled importer** (done)
3. **Data and battle, balance simulator** (done)
4. Interface, sound, cinematics, localization, plugins
5. Export for web, Windows and macOS; installers
6. Migration of an existing game
