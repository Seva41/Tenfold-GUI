/**
 * What a Tenfold Studio plugin can use. The editor writes this file next to your plugins so your code editor can help you;
 * it is overwritten on every play, so don't change it.
 *
 * Plugins may also `import` from `phaser` and from any engine module (`tenfold-engine/ui/kit`, `tenfold-engine/map/grid`…):
 * they get the very same copies the game runs on. Install both packages if you want their types.
 */

export type Fields = Record<string, any>;
/** Where a command runs. */
export interface CommandContext {
  /** The saved game: `flags`, `vars`, `items`, `gold`, `party`… */
  state: any;
  /** What events can do: `say`, `choice`, `transfer`, `route`, `battle`, `wait`… */
  host: any;
  /** Map and event that ran the command. */
  map: number;
  event: number;
}
type AnyClass = abstract new (...args: any[]) => any;
type Extend = (change: (Base: any) => AnyClass) => void;

export interface PluginApi {
  /** The folder name of the plugin. */
  readonly id: string;
  /** The values of the settings declared in `plugin.json`. */
  readonly settings: Record<string, any>;
  /** The whole project: characters, maps, items… */
  readonly project: any;
  /** The game being played. It changes when another save is loaded, so read it each time. */
  readonly save: any;

  /** Says what a command declared in `plugin.json` does. Return `true` to end the event. */
  command(name: string, run: (fields: Fields, ctx: CommandContext) => Promise<boolean | void> | boolean | void): void;

  /** Shows a dialogue and waits for it. */
  say(text: string, who?: string): Promise<void>;
  /** Asks, and returns the index of the answer. */
  choice(options: string[], cancel?: number): Promise<number>;
  /** A short notice that doesn't stop the game. */
  toast(text: string): void;
  /** Plays a sound effect by name. */
  sound(name: string): void;
  /** Runs a list of event commands. */
  run(commands: any[], map?: number, event?: number): Promise<boolean>;
  /** The address of a file inside `assets/`, to load it in a scene. */
  asset(path: string): string;
  /** The map on screen (a `GridMapScene`), or null. */
  map(): any;
  /** The interface scene, with its `kit`. */
  ui(): any;

  /** Extend a scene: `api.extendMap(Base => class extends Base { … })`. Plugins apply in order. */
  extendMap: Extend;
  extendBattle: Extend;
  extendUi: Extend;
  extendTitle: Extend;
  extendCutaway: Extend;
  /** Adds an entry to the main menu, above options and saving. Pass a function if the label changes. */
  addMenuEntry(label: string | (() => string), run: () => Promise<void> | void): void;
  /** Adds a scene of your own to the game. */
  addScene(make: () => any): void;
  /** Runs once, when the game has started. */
  onStart(run: (game: any) => void): void;
}
