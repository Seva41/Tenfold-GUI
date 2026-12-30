# Exporting a game

**Export** (Cmd/Ctrl + E) turns the open project into a game other people can play. Unsaved changes are included, and nothing is
written inside the project.

Only the images and sounds the game uses are included. If the project has plugins turned on, everything in `assets/` is, because a
plugin can load files the editor doesn't know about.

| Target | What you get | Made on |
| --- | --- | --- |
| Web | A folder with `index.html`, for itch.io or any static host. About 600 KB plus your images and audio. | macOS, Windows |
| Windows | A folder with an `.exe`, for 64-bit Windows 10 and 11. About 160 MB zipped. | macOS, Windows |
| Mac with Apple Silicon | An `.app` for M1 or later. About 120 MB zipped. | macOS |
| Mac with Intel | An `.app` for older Macs. About 130 MB zipped. | macOS |

Desktop apps include [Electron](https://www.electronjs.org). The editor downloads it from GitHub the first time you export for
each system, verifies its checksum and keeps it for later exports.

After you choose a folder, the editor creates `<name> <version>` inside it:

```
My Game 1.0/
  web/                          windows/                        mac-apple-silicon/
  My Game-1.0-web.zip           My Game-1.0-windows.zip         My Game-1.0-mac-apple-silicon.zip
```

Exporting the same version again replaces those folders and zips. If a folder with that name already exists and wasn't created by
an export, the editor leaves it alone and uses another name.

## Before publishing

- Check the identifier in *Settings*, *Game*, *Advanced*. Saved games are stored under it, so players lose their saves if you
  change it later. Changing the game's name doesn't affect saves.
- Set the icon and version at the top of the export window. Use a square image for the icon. Small pixel art stays sharp when
  it's scaled up.
- Fix any errors. The export window warns you if the project has some.

The debug menu (F9) isn't included in exported games.

## Web

The game won't run if you double-click `index.html`, because browsers don't load modules from local files. Use **Try in browser**
when the export finishes.

On itch.io, create an *HTML* project, upload the `-web.zip` file, tick *This file will be played in the browser* and set the size
to match your game's screen. Saved games are stored in each player's browser.

## Desktop

The game runs in a sandbox, without Node, and can only read its own files. Players can press F11 or Alt + Enter to toggle
fullscreen. If they close the window with unsaved progress, the game asks them to confirm. Saved games are in
`%APPDATA%\Tenfold Games\<identifier>` on Windows and `~/Library/Application Support/Tenfold Games/<identifier>` on macOS.

### The warning on first launch

Exported apps aren't signed, so the system shows a warning to anyone who downloads them:

- Windows shows "Windows protected your PC". Players can choose *More info* and then *Run anyway*.
- macOS says it can't verify the app. Players can open *System Settings, Privacy & Security* and choose *Open Anyway*.

To avoid the warning, sign the app with your own certificate after exporting. Use `signtool` on Windows, or `codesign` and
`notarytool` on macOS, which requires an Apple Developer account.

## Plugins

Plugins are compiled as part of the export. If one doesn't compile, the export stops and shows the file and line. The content
security policy blocks other sites, inline code and `eval`. It's the same when you play from the editor, so you can find out
whether a plugin depends on any of them before you publish.

## Licenses

Each export includes a `licenses.txt` file with the licenses of Tenfold Engine and Phaser. Keep it with the game. Desktop apps
also include Electron's own licenses.
