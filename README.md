<p align="center">
  <img src="docs/images/logo.png" alt="Tenfold Studio logo: a pointer made of folded paper" width="128" height="128">
</p>

<h1 align="center">Tenfold Studio</h1>

<p align="center">
  <strong>A visual editor for 2D turn-based RPGs, for macOS and Windows.</strong><br>
  Maps, events, characters, battles, menus, music and cinematics without writing code,<br>
  played on the real <a href="https://github.com/Seva41/tenfold">Tenfold Engine</a> and exported to web, Windows and macOS.
</p>

<p align="center">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-2f6feb"></a>
  <a href="https://github.com/Seva41/Tenfold-Studio/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Seva41/Tenfold-Studio/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://www.npmjs.com/package/tenfold-engine"><img alt="Tenfold Engine 0.16" src="https://img.shields.io/badge/Tenfold_Engine-0.16-e8803a"></a>
  <img alt="macOS and Windows" src="https://img.shields.io/badge/macOS_%C2%B7_Windows-555555">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white">
  <img alt="Electron" src="https://img.shields.io/badge/Electron-45-47848f?logo=electron&logoColor=white">
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#getting-started">Getting started</a> ·
  <a href="#your-first-game">Your first game</a> ·
  <a href="docs/README.md">Guide</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#development">Development</a> ·
  <a href="#contributing">Contributing</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/maps-dark.png">
  <img alt="The editor with the example village open and the elder's event beside the map" src="docs/images/maps-light.png">
</picture>

---

Tenfold Studio covers everything the engine offers and keeps it approachable: common fields first, the rest under *Advanced*,
and a search that reaches anything. What you see while you edit is the engine itself, not an imitation.

> [!NOTE]
> Tenfold Studio is under active development (0.x) and has no public release yet: for now you run it from source, or
> [build an installer](docs/releasing.md). Changes are in the [CHANGELOG](CHANGELOG.md).
>
> The editor is in English and Spanish. Source comments are in Spanish.

## Features

**Maps and events**
- Layers, automatic brushes, passage by tile side, regions for random battles, ice, ambience and weather.
- Events from templates (chest, door, shopkeeper, companion, boss…) with pages, conditions and the engine's whole command
  language. Routes are drawn on the map.
- Play from any tile. Import maps from Tiled.

**Characters and battles**
- Characters, items, equipment slots, skills, enemies with phases, troops, statuses and elements.
- Formulas instead of code (`20 + level * 15`), with their curve drawn beside them.
- A simulator that fights thousands of battles in the background, and a button to play any of them for real.

<table>
  <tr>
    <td width="50%"><img alt="The battle simulator: wins, rounds, wins by level and what each member did" src="docs/images/simulator.png"></td>
    <td width="50%"><img alt="A battle against a boss, played on the engine" src="docs/images/battle.png"></td>
  </tr>
  <tr>
    <td align="center"><em>A thousand battles against a boss</em></td>
    <td align="center"><em>The same fight, played</em></td>
  </tr>
</table>

**Interface, sound and cinematics**
- Five starting looks, menus, title, splash screens, tutorials, credits and every text the engine shows, edited beside the
  running game.
- Music by zone, effects, and a composer with chords, piano roll, bass, drums and a mixer.
- Cinematics on a timeline: smoke, rocks, shockwaves, your own pixel drawings, jumps, shakes and sounds.

<table>
  <tr>
    <td width="50%"><img alt="Choosing a look for the game, with the real game as a preview" src="docs/images/interface.png"></td>
    <td width="50%"><img alt="A cinematic of a rock breaking, on its timeline" src="docs/images/cinematics.png"></td>
  </tr>
  <tr>
    <td align="center"><em>The game's look, beside the game</em></td>
    <td align="center"><em>A cinematic on its timeline</em></td>
  </tr>
</table>

**Room to grow**
- Undo for everything, and renaming an id updates every place that uses it.
- A problems panel that takes you to each broken reference, and a check that plays the story on its own to find what can't
  be reached.
- Projects are folders of readable JSON that work well with git.
- [Plugins](docs/plugins.md) in TypeScript for what no form covers: your own commands, menu entries and scenes.
- [Export](docs/exporting.md) to web (ready for itch.io), Windows and macOS.

## Getting started

Needs [Node](https://nodejs.org) 22 or later.

```bash
git clone https://github.com/Seva41/Tenfold-Studio.git
cd Tenfold-Studio
npm install
npm run build   # the player and the app
npm start       # opens the editor
```

`npm run dist` makes the installer for your system: see [Building the installers](docs/releasing.md).

## Your first game

1. Open **Example village** and press **Play** (Cmd + P, or F5 on Windows). It is a short, complete game to take apart.
2. In **Maps**, click an empty tile and choose a template, such as a person or a chest. Change what it says or gives.
3. Press `P` and click a tile to start the game right there.
4. In **Battle**, open *Troops*, pick **Slime King** and press **Simulate**. Change its health in *Enemies* and compare.
5. Press **Export** (Cmd/Ctrl + E) and choose *Web*. Your game is ready to share.

Lost something? Cmd/Ctrl + K finds any map, event, character or setting. The rest is in the [guide](docs/README.md).

## How it works

| Folder | What it holds |
| --- | --- |
| `packages/core` | The project format, field descriptors, formulas, validation and references. No DOM, no Phaser. |
| `packages/player` | The player that runs a project on the engine's scenes. |
| `apps/editor` | The Electron app: main process and interface. |
| `templates/village` | The example village. |

- **One player for everything.** Play, previews and exported games run the same code, so there are no surprises after
  exporting.
- **Descriptors, not hand-written forms.** Each thing the engine offers is described once, and its form, validation and
  search come from there. If a new engine version adds something, the editor doesn't compile until it has a place.
- **Games stay in their box.** They run sandboxed, without Node and without access to the editor. A project's code never
  runs in the editor's process.

More in [How the editor works](docs/architecture.md) and [The project folder](docs/project-format.md).

## Development

```bash
npm run dev            # the app, with hot reload for the interface
npm run check          # types and unit tests
npm run check:player   # plays the example village in Chromium
npm run check:editor   # drives the real app: builds a game, edits, plays, undoes
npm run check:export   # exports the village and plays the result
```

The last three need `npm run build` and `npx playwright install chromium`. GitHub Actions runs the types, the unit tests and
the player's check on every push; the Windows and macOS apps are built and tested on demand and for each tag.

## Contributing

Issues and pull requests are welcome, in English or Spanish. See [CONTRIBUTING.md](CONTRIBUTING.md) for the setup, the checks
and the ground rules, and the [Code of Conduct](CODE_OF_CONDUCT.md). To report a vulnerability, follow the
[Security Policy](SECURITY.md).

## License

[MIT](LICENSE) © 2026 Sebastian Dinator
