# Tenfold GUI

A visual editor for [Tenfold Engine](https://github.com/Seva41/tenfold) games: maps, characters, turn-based battles and
story, without writing code. A desktop app for macOS and Windows.

> **Status: phase 1 of 6.** You can create, open, save and play projects, and edit the game settings. The other sections
> show what a project contains; their editors arrive in the next phases (see [Roadmap](#roadmap)).

## Run it

Needs Node 22 or later.

```sh
npm install
npm run build     # the player and the app
npm start         # opens the editor
```

`npm run dev` opens the app with hot reload for the interface.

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
| `npm run check:editor` | Drives the real app: create, edit, undo, save, play, outside changes, crash recovery, isolation. Run `npm run build` first. |

The two browser checks leave screenshots in `player-shots/` and `editor-shots/`. They need `npx playwright install chromium`.

## Roadmap

1. **Base and player** (done)
2. Maps and events, Tiled importer
3. Data and battle, balance simulator
4. Interface, sound, cinematics, localization, plugins
5. Export for web, Windows and macOS; installers
6. Migration of an existing game
