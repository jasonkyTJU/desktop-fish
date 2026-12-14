import { contextBridge, ipcRenderer } from 'electron';
import type { AppConfig } from '../renderer/persistence/config.js';
import type { DesktopApi, WindowCommand } from '../shared/desktop-api.js';

const api: DesktopApi = {
  loadConfig: () => ipcRenderer.invoke('config:load'),
  saveConfig: (config: AppConfig) => ipcRenderer.invoke('config:save', config),
  flushConfig: () => ipcRenderer.invoke('config:flush'),
  window: (command: WindowCommand) => ipcRenderer.invoke('window:command', command),
  setAlwaysOnTop: (enabled: boolean) => ipcRenderer.invoke('window:always-on-top', enabled),
  resizeWindow: (width: number, height: number) => ipcRenderer.invoke('window:resize', width, height),
  moveWindow: (deltaX: number, deltaY: number) => ipcRenderer.send('window:move', deltaX, deltaY),
  onVisibilityChange: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, hidden: boolean) => callback(hidden);
    ipcRenderer.on('window:visibility', listener);
    return () => ipcRenderer.removeListener('window:visibility', listener);
  },
  onConfigNotice: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, message: string) => callback(message);
    ipcRenderer.on('config:notice', listener);
    return () => ipcRenderer.removeListener('config:notice', listener);
  },
};

contextBridge.exposeInMainWorld('desktop', api);
