<p align="center">
  <img src="docs/images/logo.png" alt="Tenfold Studio logo: a pointer made of folded paper" width="128" height="128">
</p>

<h1 align="center">Tenfold Studio</h1>

<p align="center">
  <strong>A visual editor for 2D turn-based RPGs, for macOS and Windows.</strong><br>
  Make maps, events, characters, battles, menus, music and cinematics without writing code.<br>
  Games run on <a href="https://github.com/Seva41/tenfold">Tenfold Engine</a> and can be exported to web, Windows and macOS.
</p>

<p align="center">
  <a href="LICENSE"><img alt="Tenfold Studio License" src="https://img.shields.io/badge/license-Tenfold_Studio-2f6feb"></a>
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

Tenfold Studio is the editor for Tenfold Engine. Every engine feature can be set from the interface. The most common fields
come first and the rest are under *Advanced*. Previews run on the engine, so they look the same as the finished game.

> [!NOTE]
> Tenfold Studio is still in development (0.x), and minor versions may change how something works. Changes are listed in the
> [CHANGELOG](CHANGELOG.md).
>
> The editor is in English and Spanish. Source comments are in Spanish.

## Features

**Maps and events**
- Layers, automatic brushes, passage for each side of a tile, regions for random battles, ice, ambience and weather.
- Event templates (chest, door, shopkeeper, companion, boss and more), with pages, conditions and all of the engine's
  commands. You can draw movement routes on the map.
- Start playing from any tile, and import maps made in Tiled.

**Characters and battles**
- Characters, items, equipment slots, skills, enemies with phases, troops, statuses and elements.
- Formulas for stats, experience and damage (`20 + level * 15`), each with a chart of its curve.
- A simulator that runs thousands of battles in the background. You can also play any battle yourself.

<table>
  <tr>
    <td width="50%"><img alt="The battle simulator: wins, rounds, wins by level and what each member did" src="docs/images/simulator.png"></td>
    <td width="50%"><img alt="A battle against a boss, played on the engine" src="docs/images/battle.png"></td>
  </tr>
  <tr>
    <td align="center"><em>A thousand battles against a boss</em></td>
    <td align="center"><em>The same battle in the game</em></td>
  </tr>
</table>

**Interface, sound and cinematics**
- Five starting looks, plus settings for menus, title, splash screens, tutorials, credits and the engine's texts. The game
  runs next to the form as you edit.
- Music by zone, sound effects, and a composer with chords, piano roll, bass, drums and a mixer.
- A timeline for cinematics, with smoke, rocks, shockwaves, pixel drawings, jumps, shakes and sounds.

<table>
  <tr>
    <td width="50%"><img alt="Choosing a look for the game, with the real game as a preview" src="docs/images/interface.png"></td>
    <td width="50%"><img alt="A cinematic of a rock breaking, on its timeline" src="docs/images/cinematics.png"></td>
  </tr>
  <tr>
    <td align="center"><em>Choosing a look for the game</em></td>
    <td align="center"><em>A cinematic on its timeline</em></td>
  </tr>
</table>

**Projects**
- Changes can be undone, and renaming an id updates every place that uses it.
- A problems panel lists broken references and takes you to each one. A story test plays through the game automatically and
  reports the maps and events it couldn't reach.
- Each project is a folder of readable JSON files, which makes it easy to use with git.
- [AI agents](docs/agents.md) such as Claude Code, Codex or Cursor can connect to your project to edit it, simulate battles
  and play it. It's off until you turn it on.
- [Plugins](docs/plugins.md) in TypeScript can add commands, menu entries and scenes.
- Games can be [exported](docs/exporting.md) to web (including itch.io), Windows and macOS.

## Getting started

Download the installer for your system from [Releases](https://github.com/Seva41/Tenfold-Studio/releases):

| System | File |
| --- | --- |
| macOS, Apple silicon | `Tenfold-Studio-<version>-mac-arm64.dmg` |
| macOS, Intel | `Tenfold-Studio-<version>-mac-x64.dmg` |
| Windows | `Tenfold-Studio-<version>-win-x64.exe` |

The installers aren't signed yet, so the system shows a warning the first time you open the app. On Windows, choose *More info*
and then *Run anyway*. On macOS, open *System Settings, Privacy & Security* and choose *Open Anyway*.

### From source

You need [Node](https://nodejs.org) 22 or later.

```bash
git clone https://github.com/Seva41/Tenfold-Studio.git
cd Tenfold-Studio
npm install
npm run build   # the player and the app
npm start       # opens the editor
```

`npm run dist` makes the installer for your system. See [Building the installers](docs/releasing.md).

## Your first game

1. Open **Example village** and press **Play** (Cmd + P, or F5 on Windows). It's a short, complete game that you can change
   as you like.
2. In **Maps**, click an empty tile and choose a template, such as a person or a chest. Edit its text or the item it gives.
3. Press `P` and click a tile to start the game from there.
4. In **Battle**, open *Troops*, select **Slime King** and press **Simulate**. Then change its HP in *Enemies*, run the
   simulation again and compare the results.
5. Press **Export** (Cmd/Ctrl + E) and choose *Web* to get a version you can share.

Press Cmd/Ctrl + K to search for any map, event, character or setting. The [guide](docs/README.md) covers each part of the
editor.

## How it works

| Folder | What it holds |
| --- | --- |
| `packages/core` | The project format, field descriptors, formulas, validation and references. No DOM, no Phaser. |
| `packages/player` | The player that runs a project on the engine's scenes. |
| `packages/agent` | The tools an AI agent uses to work on a project. |
| `apps/editor` | The Electron app: main process and interface. |
| `templates/village` | The example village. |

Play, previews and exported games all run the same player, so an exported game behaves as it did in the editor.

The engine's commands, effects and settings are described once in `packages/core`. The editor builds its forms, validation
and search from those descriptions. They are checked against the engine's types, so the editor won't compile if a new engine
version adds something that isn't described yet.

Games run in a sandbox, without Node or access to the editor, and a project's code never runs in the editor's process.

[How the editor works](docs/architecture.md) and [The project folder](docs/project-format.md) explain this in more detail.

## Development

```bash
npm run dev            # the app, with hot reload for the interface
npm run check          # types and unit tests
npm run check:player   # plays the example village in Chromium
npm run check:editor   # drives the real app: builds a game, edits, plays, undoes
npm run check:agent    # connects a real agent to the app: edits, simulates, plays
npm run check:export   # exports the village and plays the result
```

The last three need `npm run build` and `npx playwright install chromium`. GitHub Actions runs the types, the unit tests and
the player's check on every push; the Windows and macOS apps are built and tested on demand and for each tag.

## Contributing

Issues and pull requests are welcome, in English or Spanish. See [CONTRIBUTING.md](CONTRIBUTING.md) for the setup, the checks
and the ground rules, and the [Code of Conduct](CODE_OF_CONDUCT.md). To report a vulnerability, follow the
[Security Policy](SECURITY.md).

## License

[Tenfold Studio License](LICENSE) © 2026 Sebastian Dinator

You can use the editor for free, change it, and sell the games you make with it. Your games are yours. The condition is that every
game starts with the Tenfold Engine splash screen, and it can't be removed without written permission.

Versions up to 0.2.0 were released under the MIT License. [Tenfold Engine](https://github.com/Seva41/tenfold) is still MIT.
