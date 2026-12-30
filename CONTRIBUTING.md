# Contributing to Tenfold Studio

Bug reports, ideas and pull requests are welcome, in English or Spanish.

If you need something the engine doesn't have, such as a new battle rule or event command, propose it in
[Tenfold Engine](https://github.com/Seva41/tenfold) first.

## Setup

You need Node 22 or later, on macOS or Windows.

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
npm run check:editor   # builds and plays a game in the app
npm run check:agent    # does the same as an AI agent would
npm run check:export   # exports the village and plays the result
```

CI runs `check` and `check:player` on every push. The Windows and macOS apps are only tested when the workflow is started by hand
or a tag is pushed. See [Building the installers](docs/releasing.md).

## Ground rules

- Add new fields, commands and effects in `packages/core/src/descriptors`. The editor builds their forms, validation, search and
  references from there, so don't write forms by hand.
- `packages/core` has to run in Node, so it can't use the DOM or Phaser.
- Don't patch the engine from this repository. If you need a hook, propose it in the engine.
- Opening and saving a project without changes must leave every file identical, byte by byte. If a change breaks old projects,
  raise `FORMAT_VERSION` and add a step in `migrate.ts`.
- Make every change to a project through `change` or `put` in `apps/editor/src/lib`, so that it can be undone.
- Never run a project's code in the editor's process.
- Write all visible text in Spanish and English with `l('es', 'en')`.
- Documentation is in English and source comments are in Spanish. If you don't write Spanish, use English and we'll sort it out
  in review.
- Don't name real games in comments, tests or data. Games made with the editor may be private.
- Every game starts with the Tenfold Engine splash screen. Don't add a setting, command or plugin hook that removes, changes or
  skips it.

## Pull requests

1. Fork the repository and create a branch from `main`.
2. Keep the change focused, and describe what it does and how you tested it. Add a screenshot if it changes the interface.
3. If the change affects people who use the editor, add it to `CHANGELOG.md` and update the matching page in `docs/`.

## License

This project uses the [Tenfold Studio License](LICENSE). By opening a pull request, you agree that your contribution is distributed
under that license, and that the copyright holder can also offer it under other terms, such as a commercial license.
