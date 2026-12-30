// Lo que las herramientas de un agente necesitan de quien las corre. Hay dos: la interfaz del editor, con el proyecto que está
// en pantalla, y la carpeta de un proyecto cuando el editor no la tiene abierta. Sin DOM ni Electron.
//
// Lo que lee un agente (descripciones, respuestas y errores) va en inglés, sin traducir: no lo ve quien usa el editor.
import type { L, Project, Setup, StartPoint, Trial, TrialResult } from '@tenfold-studio/core';
import type { StoryReport } from '@tenfold-studio/core/story';

/** Un error que el agente puede corregir. */
export class AgentError extends Error {}

/** `note`: algo más que decirle al agente; si no se guardó, qué hacer. */
export interface SaveOutcome { ok: boolean; /** Archivos que cambiaron por fuera: no se guardó nada. */ conflicts: string[]; note?: string }

/** Lo que se le pide a la ventana del juego. */
export type PlayAsk =
  | { do: 'start'; from?: StartPoint; trial?: Trial; setup?: Setup }
  | { do: 'act'; keys: string[]; until?: PlayUntil; repeat?: boolean; timeout?: number }
  | { do: 'state' } | { do: 'shot'; width?: number } | { do: 'stop' };
export type PlayUntil = 'free' | 'text' | 'choice' | 'battle' | 'map';
export interface PlayAnswer { text: string; image?: { data: string; mimeType: string } }

/** Lo que vuelve de una herramienta. `error`: no se pudo, y el texto dice por qué. */
export interface Reply { text: string; image?: { data: string; mimeType: string }; error?: true }
export type Run = (tool: string, args: Record<string, unknown>, client: string) => Promise<Reply>;

export interface AgentHost {
  /** `studio`: el editor abierto. `folder`: la carpeta sola. */
  readonly kind: 'studio' | 'folder';
  project(): Project;
  assets(): ReadonlySet<string>;
  /** Aplica un cambio que ya se probó: un solo paso de deshacer. */
  change(label: L, recipe: (p: Project) => void): void;
  dirty(): boolean;
  save(): Promise<SaveOutcome>;
  /** Deshace o rehace un paso. Devuelve cuál fue, o `null` si no había. */
  undo(): L | null;
  redo(): L | null;
  /** Qué tiene abierto quien usa el editor. */
  looking?(): string[];
  simulate(trial: Trial, fights: number, levels: readonly number[]): Promise<{ result: TrialResult; levels: [level: number, win: number][] }>;
  story(maxSteps: number): Promise<StoryReport>;
  play?(ask: PlayAsk): Promise<PlayAnswer>;
  /** Quien usa el editor permitió escribir código de plugins. */
  canWritePlugins(): boolean;
  pluginFiles(id: string): Promise<Record<string, string>>;
  createPlugin(id: string, files: Record<string, string>): Promise<void>;
  /** Escribe un archivo y lo compila. Devuelve los errores. */
  writePlugin(id: string, file: string, text: string): Promise<string[]>;
  checkPlugin(id: string): Promise<string[]>;
  /** Las guías: `engine/<archivo>` y `studio/<archivo>`. */
  docs(): Promise<Record<string, string>>;
}
