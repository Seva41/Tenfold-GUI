# Changelog

While Tenfold Studio is at 0.x, minor versions may change how something works. Projects made with an older version are updated
when you open them.

## 0.3.0

**Tenfold Engine splash screen**

- Every game now starts with the Tenfold Engine logo, before your own splash screens. It can't be hidden, changed or skipped, so
  the *Engine logo* setting is gone. Previews, test battles and *Play from here* don't show it.
- An exported game checks its files when it opens, and doesn't start if they were edited by hand. Make changes in the editor and
  export again. See [Exporting a game](docs/exporting.md#changing-an-exported-game).
- The app checks its own player before playing or exporting.

**License**

- Tenfold Studio now has [its own license](LICENSE) instead of MIT. It's still free, also for commercial games, and your games are
  yours. The main condition is that they keep the splash screen. Versions up to 0.2.0 are still available under MIT.

**Projects**

- The project format is now version 2. Projects from older versions are updated when you open them. Once saved, they can't be
  opened in 0.2.0 or earlier.

## 0.2.0

**AI agents**

- Claude Code, Codex, Cursor and other agents can connect to a project, with the editor open or closed. They read and change it,
  simulate battles, walk the story, play it, take screenshots and save. See the [guide](docs/agents.md).
- It's off until you turn it on in *Settings → Editor*. Each change is a step you can undo, and one that adds an error is rejected.
  Writing plugins needs a separate permission.

## 0.1.1

The first release with installers. It has everything in [0.1.0](https://github.com/Seva41/Tenfold-Studio/blob/main/CHANGELOG.md#010),
which was never published, plus these changes.

**Your work**

- A copy of unsaved work is kept until you decide what to do with it. Opening the project, saving or a change made outside no
  longer replaces it, and if there's more than one, they're offered one at a time.
- Rendering a song never overwrites imported music, or the file of a song that was renamed.
- If a screen fails, the rest of the editor stays open. If the whole window fails, it reloads and offers your unsaved work.
- A project with a damaged file isn't opened. The message says which file and which part of it is wrong.
- Changing the size of a map also moves its cinematics when tiles are added on the left or at the top.
- On macOS, Cmd+Q quits the app after asking about unsaved changes.

**Safety**

- A game can't open web pages, download files or read the clipboard.
- When a Tiled map uses files from another folder, the editor asks before copying them. It never loads them from the network.
- The *Try in browser* server only answers to its own address.
- Electron 45.8.3.

**Speed**

- Saving, checking for problems and keeping a copy only look at the maps that changed, so big projects no longer pause.
- The map isn't drawn again when the pointer moves, and painting only draws the tiles that changed.
- Previews no longer use more memory each time you visit a screen, and very long strokes stay fast.
- Map pictures in *Overview* and cinematics are drawn at the size they're shown, so they use much less memory and huge maps aren't
  left blank.
- Images and sounds that haven't been used for a while are released, and all of them are when you close the project.
- Opening the problems, saving or searching no longer redraws the whole window.
- Packages installed inside a plugin's folder (`node_modules`) no longer slow the editor down.

**Other changes**

- Exports only include the images and sounds the game uses. With plugins on, they include everything in `assets/`.
- *Check for updates* in the menu and in *Settings*. The editor never checks by itself.
- *Play* says when it's waiting for a song.
- The player can't walk around while the opening text is on screen.
- More than eight enemies of the same kind get a letter each.
- An invalid pattern in the sound aliases shows up as a problem, and no longer stops the game.

## 0.1.0

The first version, not published on its own. It supports all of Tenfold Engine 0.16.0.

- **Projects**: start from scratch or from the example village. Projects are saved as readable JSON, with undo, crash recovery and
  a warning when a file changes outside the editor.
- **Maps**: layers, automatic brushes, passage for each side of a tile, regions, ambience, weather and an importer for Tiled maps.
- **Events**: templates, pages with conditions, all of the engine's commands, routes drawn on the map and common events.
- **Database**: characters, items, equipment slots, skills, enemies with phases, troops, statuses, elements and rules, with
  charts for formulas.
- **Battle simulator**: run thousands of battles in the background, or play a battle against any troop.
- **Interface**: looks, menus, title, splash screens, tutorials, credits and the engine's texts, with a live preview.
- **Sound**: music, sound effects, zones and a composer.
- **Cinematics**: scenes over a map, edited on a timeline.
- **Story test**: goes through the game automatically and reports the maps and events it couldn't reach.
- **Plugins**: commands, menu entries and scenes written in TypeScript and compiled in the app.
- **Export**: web, Windows and macOS.
- **Languages and themes**: English and Spanish, light and dark.
