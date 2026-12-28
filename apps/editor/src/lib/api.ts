import type { EditorApi } from '../../electron/api';
/** El puente con el proceso principal (electron/preload.ts). */
export const api = (window as unknown as { editor: EditorApi }).editor;
