# How the editor works

## Folders

| Folder | What it holds |
| --- | --- |
| `packages/core` | The project format, field descriptors, formulas, validation, references and migrations. No DOM, no Phaser. |
| `packages/player` | The generic player: reads a project and runs it on the engine's scenes. |
| `apps/editor` | The Electron app: main process (`electron/`) and interface (`src/`). |
| `templates/village` | The example village, generated from the engine's example by `tools/make-templates.ts`. |

## The player

Play, previews and exported games all run the same build of `packages/player`, which uses the engine's scenes.

## Descriptors

Every command, condition, effect and field of the engine is described once in `packages/core/src/descriptors`. The editor uses
those descriptors for its forms, validation, search, lists of uses and renaming.

The descriptors are checked against the engine's types. If a new engine version adds something, the editor won't compile until
it is described. `tests/coverage.test.ts` also fails if a whole module is missing.

## Security

Games run in a sandbox, in their own window and session, without Node or any bridge to the editor. The interface asks the main
process for files, and the main process only reads and writes inside the open project folder and the export folder you choose.
Project code never runs in the editor's process. Plugins are compiled there, but they run inside the game window.

## Checks

| Command | What it does |
| --- | --- |
| `npm run check` | Types and unit tests. |
| `npm run check:player` | Plays the example village from start to finish in Chromium, at several resolutions, and compares a seeded battle with the engine's own example. |
| `npm run check:export` | Exports the village from the editor for every target this system can make, then plays the web build in Chromium and the desktop app in its window. The first run downloads Electron for each system. It can also check a packaged editor, as explained in [Building the installers](releasing.md). |
| `npm run check:editor` | Uses the app to build a small game from scratch and play it. It covers battle data, the simulator, the composer, cinematics, plugins, undo, saving, outside changes, crash recovery, damaged projects and isolation. Run `npm run build` first. |

The two browser checks leave screenshots in `player-shots/` and `editor-shots/`. They need `npx playwright install chromium`.

To update the screenshots in the README and this guide, run `npx tsx tools/readme-shots.ts`.
