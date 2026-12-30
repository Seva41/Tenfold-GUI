# Plugins

Plugins let you add features to a game in TypeScript. Each one has its own folder in the project, `plugins/<id>/`, with two files:

- `plugin.json` declares the plugin's commands and settings. The editor reads this file to show the commands in the event editor,
  without running any code.
- `main.ts` contains the code for those commands. It can also extend the engine's scenes.

```ts
import type { PluginApi } from '../plugin';

export default function setup(api: PluginApi) {
  api.command('greet', async c => { await api.say(`Hello, ${c.who}!`); });
  api.extendMap(Base => class extends Base { /* … */ });
  api.addMenuEntry('Field notes', async () => { await api.say('Nothing yet.'); });
}
```

Add `"multiline": true` to a text field to give it a larger box. The full API is in
[`plugin-api.d.ts`](../packages/player/src/plugin-api.d.ts), which is copied into the project as `plugins/plugin.d.ts`.

You can write plugins in the app or in your own code editor. The app compiles them and shows the line of any error. A plugin can
only import its own files, `phaser` and `tenfold-engine/…`. Previews don't load plugins, and a
game loads them after the Tenfold Engine splash screen. The editor doesn't look inside
`node_modules`, so you can install type definitions or tools there.
