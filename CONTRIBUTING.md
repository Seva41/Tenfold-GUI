# Contributing to Tenfold Studio

Thanks for your interest! Bug reports, ideas and pull requests are welcome. Issues and pull requests can be written in
English or Spanish.

If what you need is missing from the engine itself (a new battle rule, a new event command), start in
[Tenfold Engine](https://github.com/Seva41/tenfold): the editor covers whatever the engine offers.

## Setup

Needs Node 22 or later, on macOS or Windows.

```bash
git clone https://github.com/Seva41/Tenfold-Studio.git
cd Tenfold-Studio
npm install
npx playwright install chromium   # once, for the browser checks
npm run dev                       # the editor, with hot reload for the interface
```

The repository uses SHA-256 object names, so cloning it needs Git 2.29 or later.

## Checks

```bash
npm run check          # types and unit tests
npm run build          # needed before the next three
npm run check:player   # plays the example village in headless Chromium
npm run check:editor   # drives the real app
npm run check:export   # exports the village and plays the result
```

CI runs the first and the player's check on every push. The apps for Windows and macOS are tested by hand or with a tag; see
[Building the installers](docs/releasing.md).

## Ground rules

- **Describe, don't hand-write.** A new field, command or effect goes in `packages/core/src/descriptors`. Its form,
  validation, search and references come from there.
- **`packages/core` has no DOM and no Phaser.** It must keep running in Node.
- **The engine isn't patched from here.** If a hook is missing, propose it in the engine.
- **Projects are readable and stable.** Opening and saving without changes leaves every file identical, byte by byte. A change
  that breaks old projects raises `FORMAT_VERSION` and adds a step in `migrate.ts`.
- **Everything can be undone.** Every change to a project goes through `change` or `put` in `apps/editor/src/lib`.
- **A project's code never runs in the editor's process.**
- **Two languages.** Every visible text is written in Spanish and English with `l('es', 'en')`.
- **Language.** Documentation is in English. Source comments are in Spanish; please follow that in the files you touch, or
  write in English and we'll sort it out in review.
- **No real games.** Comments, tests and data don't name a particular game: the ones made with the editor may be private.

## Pull requests

1. Fork the repository and create a branch from `main`.
2. Keep the change focused; describe what it does and how you tested it. Add a screenshot if it changes the interface.
3. Record what changes for whoever uses the editor in `CHANGELOG.md`, and in the matching page of `docs/`.
