# How the editor works

## Folders

| Folder | What it holds |
| --- | --- |
| `packages/core` | The project format, field descriptors, formulas, validation, references and migrations. No DOM, no Phaser. |
| `packages/player` | The generic player: reads a project and runs it on the engine's scenes. |
| `apps/editor` | The Electron app: main process (`electron/`) and interface (`src/`). |
| `templates/village` | The example village, generated from the engine's example by `tools/make-templates.ts`. |

## One player for everything

Play, previews and exported games all run the same build of `packages/player`, so what you
see in the editor is the engine itself.

## Descriptors, not hand-written forms

Every command, condition, effect and field of the engine is described once in
`packages/core/src/descriptors`. Forms, validation, search, "where is it used" and renaming come from there. The
descriptors are checked against the engine's types: if a new engine version adds something, the editor doesn't compile
until it has a place, and `tests/coverage.test.ts` fails if a whole module has none.

## Security

Games run in their own window and session, sandboxed, without Node and without any bridge to the editor. The interface asks
the main process for files, and the main process only reads and writes inside the open project folder and the export folder you
choose. Project code never runs in the editor's process: plugins are only compiled there, and run inside the game window.

## Checks

| Command | What it does |
| --- | --- |
| `npm run check` | Types and unit tests. |
| `npm run check:player` | Plays the example village from start to finish in Chromium, at several resolutions, and compares a seeded battle with the engine's own example. |
| `npm run check:export` | Exports the village from the real app for every target this system can make, then plays the web build in Chromium and the desktop app in its window. The first run downloads Electron for each system. Also takes a packaged editor: see [Building the installers](releasing.md). |
| `npm run check:editor` | Drives the real app: builds a small game from scratch and plays it, edits, simulates and plays battle data, composes a song, builds a cinematic, writes a plugin and plays the result, plus undo, save, outside changes, crash recovery and isolation. Run `npm run build` first. |

The two browser checks leave screenshots in `player-shots/` and `editor-shots/`. They need `npx playwright install chromium`.

The pictures in the README and in this guide are taken from the real app: `npx tsx tools/readme-shots.ts`.
