// El puente entre la interfaz y el proceso principal: solo estas funciones, nada de Node ni de Electron.
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { EditorApi } from './api';

const ask = (channel: string) => (...args: unknown[]) => ipcRenderer.invoke(channel, ...args);
const on = (channel: string) => (fn: (v: never) => void) => {
  const h = (_: IpcRendererEvent, v: unknown) => { fn(v as never); };
  ipcRenderer.on(channel, h);
  return () => { ipcRenderer.off(channel, h); };
};
contextBridge.exposeInMainWorld('editor', {
  platform: process.platform,
  open: ask('open'), openRecent: ask('openRecent'), reload: ask('reload'), create: ask('create'), close: ask('close'), save: ask('save'), recovery: ask('recovery'), dropRecovery: ask('dropRecovery'),
  recents: ask('recents'), forgetRecent: ask('forgetRecent'), play: ask('play'), preview: ask('preview'), writeSong: ask('writeSong'),
  pluginFiles: ask('pluginFiles'), createPlugin: ask('createPlugin'), importPlugin: ask('importPlugin'), writePlugin: ask('writePlugin'), checkPlugin: ask('checkPlugin'), removePlugin: ask('removePlugin'), revealPlugin: ask('revealPlugin'),
  importFiles: ask('importFiles'), importTiled: ask('importTiled'), exportGame: ask('exportGame'), cancelExport: ask('cancelExport'), revealExport: ask('revealExport'), tryWeb: ask('tryWeb'), reveal: ask('reveal'), status: ask('status'), quit: ask('quit'), checkUpdates: ask('checkUpdates'),
  agent: ask('agent'), setAgent: ask('setAgent'), newAgentKey: ask('newAgentKey'), copyAgent: ask('copyAgent'), agentReply: ask('agentReply'), agentPlay: ask('agentPlay'), guides: ask('guides'), onAgent: on('agent-status'), onAgentAsk: on('agent-ask'),
  onCommand: on('command'), onOutside: on('outside'), onPlayError: on('play-error'), onExport: on('export'),
} as unknown as EditorApi);
