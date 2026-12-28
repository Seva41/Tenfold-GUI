# Exporting a game

**Export** (Ctrl or Cmd + E) turns the open project into something other people can play. It exports what is on screen, saved
or not, and never writes inside the project.

| Target | What you get | Made on |
| --- | --- | --- |
| Web | A folder with `index.html`, for itch.io or any static host. About 600 KB plus your images and audio. | macOS, Windows |
| Windows | A folder with an `.exe`, for 64-bit Windows 10 and 11. About 160 MB zipped. | macOS, Windows |
| Mac with Apple Silicon | An `.app` for M1 or later. About 120 MB zipped. | macOS |
| Mac with Intel | An `.app` for older Macs. About 130 MB zipped. | macOS |

Desktop apps carry [Electron](https://www.electronjs.org). The editor downloads it from GitHub the first time you export for
each system, checks it against the checksum it shipped with, and keeps it for the next time.

You choose a folder, and the editor creates `<name> <version>` inside it:

```
My Game 1.0/
  web/                          windows/                        mac-apple-silicon/
  My Game-1.0-web.zip           My Game-1.0-windows.zip         My Game-1.0-mac-apple-silicon.zip
```

Exporting the same version again replaces those folders and zips. A folder that no export made is never touched: the new one
gets another name.

## Before publishing

- **Identifier** (Settings, Game, Advanced): saved games are stored under it. Changing the game's name later keeps everyone's
  saves; changing the identifier loses them.
- **Icon** and **version**: at the top of the export window. A square image works best. Small pixel art is scaled up sharp.
- **Problems**: the window warns you if the project has errors.
- The debug menu (F9) only exists when you play from the editor.

## Web

A page with modules doesn't open by double-clicking `index.html`; use **Try it in the browser** when the export finishes.

On itch.io, create a project of the kind *HTML*, upload the `-web.zip` as it is, tick *This file will be played in the
browser*, and set the size of your game's screen. Saves live in each player's browser.

## Desktop

The game runs sandboxed, without Node, and can only read its own files. F11 or
Alt+Enter toggles fullscreen, and closing the window with unsaved progress asks first. Saves are in
`%APPDATA%\Tenfold Games\<identifier>` on Windows and `~/Library/Application Support/Tenfold Games/<identifier>` on macOS.

### The warning on first launch

The exported apps have no developer signature, so the system warns whoever downloads them:

- **Windows** shows "Windows protected your PC". *More info*, then *Run anyway*.
- **macOS** says it can't verify the app. Open *System Settings, Privacy & Security* and choose *Open Anyway*.

To avoid it, sign the exported app with your own certificate: `signtool` on Windows; `codesign` and `notarytool` on macOS,
with an Apple Developer account. Signing is the last step, after exporting.

## Plugins

Plugins are compiled into the export. If one doesn't compile, the export stops and shows the file and line. Play and the
exported app apply the same content security policy, which blocks other sites, inline code and `eval`: a plugin that needs
them fails while you test it, not after you publish.

## Licenses

Each export includes `licenses.txt` with the licenses of Tenfold Engine and Phaser. Keep it with the game. Electron adds its own
to the desktop apps.
