# Security Policy

## Supported versions

Tenfold Studio is in 0.x: only the latest version receives fixes. Exported games carry the engine and Electron they were made
with, so export them again to pick up a fix.

## Reporting a vulnerability

Please don't open a public issue. Report it privately through
[GitHub's private vulnerability reporting](https://github.com/Seva41/Tenfold-Studio/security/advisories/new), with the
affected version, how to reproduce it and its impact.

You can expect a first answer within a week. Once a fix is released, the advisory is published with credit to the reporter,
unless you prefer otherwise.

## Where it matters most

A project can come from someone else, so opening and playing one must be safe:

- **Files.** The main process only reads and writes inside the open project and the export folder
  (`apps/editor/electron/project-fs.ts`, `exporter.ts`).
- **The game's window.** Games and previews run sandboxed, in their own session, without Node and without a bridge to the
  editor (`protocol.ts`, `main.ts`).
- **Plugins.** The editor compiles a project's code but never runs it in its own process (`plugins.ts`).
- **Imports.** Tiled maps, images and audio may come from anyone, too.
- **Exported apps.** They use the engine's desktop template. Problems there belong in
  [Tenfold Engine](https://github.com/Seva41/tenfold/security/policy).
