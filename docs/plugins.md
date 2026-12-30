# Plugins

For what no form covers, a project can carry its own TypeScript in `plugins/<id>/`:

- `plugin.json` declares commands and settings. They show up in the event editor like any other, without running code.
- `main.ts` says what they do, and can extend any engine scene.

```ts
import type { PluginApi } from '../plugin';

export default function setup(api: PluginApi) {
  api.command('greet', async c => { await api.say(`Hello, ${c.who}!`); });
  api.extendMap(Base => class extends Base { /* … */ });
  api.addMenuEntry('Field notes', async () => { await api.say('Nothing yet.'); });
}
```

A text field with `"multiline": true` gets a larger box. The whole API is in
[`plugin-api.d.ts`](../packages/player/src/plugin-api.d.ts), which is copied into the project as `plugins/plugin.d.ts`.

Write it in the app or in your own code editor: the app compiles it and points to the line of any error. A plugin can import
its own files, `phaser` and `tenfold-engine/…`, and nothing else. Previews don't load plugins.
