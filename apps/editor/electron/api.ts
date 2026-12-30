// Lo que la ventana del editor le puede pedir al proceso principal: el contrato que comparten `main`, `preload` y la interfaz.
import type { PlayAnswer, PlayAsk, Reply } from '@tenfold-studio/agent';
import type { ExportTarget, Files, ImportedMap, Lang } from '@tenfold-studio/core';
import type { ExportDone, ExportProgress } from './export';
import type { IconSet } from './icons';
import type { SaveRequest, SaveResult } from './project-fs';
import type { Copy } from './recovery';

export interface Opened { dir: string; files: Files; assets: string[]; /** Trabajo sin guardar de una vez anterior que se cerró mal. */ recovery: Copy | null }
export interface Recent { dir: string; name: string; at: number; exists: boolean }
/** Acciones del menú de la app que resuelve la interfaz. */
export type MenuCommand = 'new' | 'open' | 'example' | 'save' | 'undo' | 'redo' | 'play' | 'export' | 'search' | 'settings' | 'close-project' | 'save-and-close';
export type Template = 'starter' | 'village';

/** La conexión con agentes del proyecto abierto. `command`: el programa con que un agente se conecta; `url`: la dirección directa. */
export interface AgentStatus { on: boolean; plugins: boolean; last: { tool: string; at: number } | null; error: string; command: string[] | null; url: string }
export interface AgentAsk { id: number; tool: string; args: Record<string, unknown>; client: string }

export interface EditorApi {
  platform: string;
  /** Pregunta la carpeta y abre el proyecto que tenga. `null`: se canceló. */
  open(): Promise<Opened | null>;
  openRecent(dir: string): Promise<Opened | null>;
  /** Vuelve a leer del disco el proyecto abierto. */
  reload(): Promise<Opened>;
  create(o: { template: Template; name: string; lang: Lang }): Promise<Opened | null>;
  close(): Promise<void>;
  save(r: SaveRequest): Promise<SaveResult>;
  /** Guarda (o borra, con `null`) la copia de recuperación de esta vez. */
  recovery(files: Files | null): Promise<void>;
  /** Borra una copia de una vez anterior, ya recuperada o descartada. Devuelve la que sigue, si hay otra. */
  dropRecovery(id: string): Promise<Copy | null>;
  recents(): Promise<Recent[]>;
  forgetRecent(dir: string): Promise<Recent[]>;
  /** Abre el juego en su propia ventana, con lo que hay en pantalla aunque no esté guardado. Devuelve los errores de los plugins que no compilaron. */
  play(bundle: string): Promise<string[]>;
  /** Deja lista una vista previa en `tenfold-game://preview/<marco>/`. Con `null`, ese marco ya no se usa. */
  preview(slot: string, bundle: string | null): Promise<void>;
  /** Guarda la canción que dibujó el compositor en `assets/music/`: sobre `own`, su archivo anterior, o en uno nuevo. */
  writeSong(name: string, bytes: Uint8Array, own: string | null): Promise<{ path: string; assets: string[] }>;
  /** Los archivos de texto de un plugin. */
  pluginFiles(id: string): Promise<Record<string, string>>;
  createPlugin(id: string, files: Record<string, string>): Promise<void>;
  /** Pregunta por la carpeta de un plugin y lo copia al proyecto. Devuelve su id. */
  importPlugin(): Promise<string | null>;
  /** Escribe un archivo de un plugin y lo compila. Devuelve los errores. */
  writePlugin(id: string, file: string, text: string): Promise<string[]>;
  /** Compila un plugin sin correrlo. */
  checkPlugin(id: string): Promise<string[]>;
  /** Manda un plugin a la papelera del sistema. */
  removePlugin(id: string): Promise<void>;
  revealPlugin(id: string): Promise<void>;
  /** Pregunta por archivos y los copia a `assets/<to>`. `added`: sus rutas ahí; `assets`: la lista entera, ya con ellos. */
  importFiles(o: { kind: 'image' | 'audio'; to: string; many?: boolean }): Promise<{ added: string[]; assets: string[] } | null>;
  /** Pregunta por mapas de Tiled, copia sus imágenes y los devuelve listos para sumar al proyecto. */
  importTiled(): Promise<{ maps: ImportedMap[]; assets: string[] } | null>;
  /** Pregunta dónde y arma ahí el juego para cada destino. `null`: se canceló. Avisa cómo va por `onExport`. */
  exportGame(o: { targets: ExportTarget[]; zip: boolean; bundle: string; icons: IconSet }): Promise<ExportDone | null>;
  cancelExport(): Promise<void>;
  /** Muestra en el sistema lo último que se exportó. */
  revealExport(): Promise<void>;
  /** Abre en el navegador la última web exportada y devuelve su dirección. */
  tryWeb(): Promise<string>;
  reveal(): Promise<void>;
  /** Nombre, idioma y si hay cambios sin guardar: para el título, los menús y el aviso al cerrar. */
  status(s: { name: string | null; dirty: boolean; lang: Lang; theme: 'light' | 'dark' | 'system' }): Promise<void>;
  /** Cómo terminó «Guardar y cerrar»: si se guardó, cierra la ventana sin preguntar. */
  quit(saved: boolean): Promise<void>;
  /** Pregunta en GitHub si hay una versión nueva del editor y muestra la respuesta. Solo cuando alguien lo pide. */
  checkUpdates(): Promise<void>;
  agent(): Promise<AgentStatus>;
  /** Enciende o apaga la conexión de este proyecto, o el permiso de escribir plugins. */
  setAgent(v: { on?: boolean; plugins?: boolean }): Promise<AgentStatus>;
  newAgentKey(): Promise<AgentStatus>;
  /** Copia al portapapeles lo que se pega en la configuración del agente: el programa, o la dirección con su clave. */
  copyAgent(how: 'command' | 'http'): Promise<void>;
  /** La respuesta a un pedido que llegó por `onAgentAsk`. */
  agentReply(id: number, r: Reply): Promise<void>;
  /** Juega en la ventana de los agentes. `bundle`: lo que se juega, al empezar. */
  agentPlay(ask: PlayAsk, bundle: string | null): Promise<PlayAnswer>;
  /** Las guías del motor y del editor. */
  guides(): Promise<Record<string, string>>;
  onAgent(fn: (s: AgentStatus) => void): () => void;
  onAgentAsk(fn: (a: AgentAsk) => void): () => void;
  onCommand(fn: (c: MenuCommand) => void): () => void;
  /** Alguien cambió la carpeta por fuera: archivos del proyecto que cambiaron y la lista de `assets/`. */
  onOutside(fn: (e: { files: string[]; assets: string[] }) => void): () => void;
  onExport(fn: (p: ExportProgress) => void): () => void;
  /** Un error del juego mientras se prueba. */
  onPlayError(fn: (message: string) => void): () => void;
}
