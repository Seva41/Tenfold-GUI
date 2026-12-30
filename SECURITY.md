# Security Policy

## Supported versions

While Tenfold Studio is at 0.x, only the latest version receives fixes. Exported games include the versions of the engine and
Electron they were made with, so you need to export them again to get a fix.

## Reporting a vulnerability

Please don't open a public issue. Report it privately through
[GitHub's private vulnerability reporting](https://github.com/Seva41/Tenfold-Studio/security/advisories/new), with the
affected version, how to reproduce it and its impact.

You can expect a first answer within a week. Once a fix is released, the advisory is published with credit to the reporter,
unless you prefer otherwise.

## Security-sensitive areas

People may open projects made by someone else, so opening and playing one has to be safe. These are the main areas to check:

- **Files.** The main process only reads and writes inside the open project and the export folder
  (`apps/editor/electron/project-fs.ts`, `exporter.ts`).
- **The game's window.** Games and previews run sandboxed, in their own session, without Node and without a bridge to the
  editor. They can't open pages, download files or use the clipboard (`protocol.ts`, `main.ts`).
- **Plugins.** The editor compiles a project's code but never runs it in its own process (`plugins.ts`).
- **Imports.** Tiled maps, images and audio may also come from someone else. A map can only bring files from outside its folder if
  the user agrees (`imports.ts`).
- **Exported apps.** They use the engine's desktop template. Problems there belong in
  [Tenfold Engine](https://github.com/Seva41/tenfold/security/policy).
