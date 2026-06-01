// Preload — the ONLY bridge between the sandboxed renderer and the main process.
// It exposes a single typed object, `window.dashboardAPI`, via contextBridge.
//
// PHASE 1 (now): the methods are stubs that resolve to safe defaults so the
// secure pipeline + typed global exist from day one. The UI does not depend on
// them yet (the renderer's makeOS() funnel still uses local notify stubs).
//
// PHASE 2 (later): replace each body with `ipcRenderer.invoke('dashboard:...')`
// (and ipcRenderer.on for the watcher). The main process implements the real OS
// work. The DashboardAPI signatures — and therefore the renderer — never change.
//
// See the Electron docs on preload scripts:
// https://www.electronjs.org/docs/latest/tutorial/process-model#preload-scripts
import { contextBridge, ipcRenderer } from 'electron';
import type { DashboardAPI, PersistedState, WeatherData, VlrData } from './types';

const api: DashboardAPI = {
  launch: async (_exePath: string) => {
    /* ===> ELECTRON HOOK <===  ipcRenderer.invoke('dashboard:launch', exePath) */
  },
  openURL: async (_url: string) => {
    /* ===> ELECTRON HOOK <===  ipcRenderer.invoke('dashboard:openURL', url) */
  },
  focus: async (_target: string) => {
    /* ===> ELECTRON HOOK <===  ipcRenderer.invoke('dashboard:focus', target) */
  },
  onProcessStarted: (_callback: (appId: string) => void) => {
    /* ===> ELECTRON HOOK <===  ipcRenderer.on('dashboard:process-started', ...) */
    return () => {
      /* unsubscribe */
    };
  },
  pickExe: async (): Promise<string | null> => {
    /* ===> ELECTRON HOOK <===  ipcRenderer.invoke('dashboard:pickExe') */
    return null;
  },
  pickIcon: async (): Promise<string | null> => {
    /* ===> ELECTRON HOOK <===  ipcRenderer.invoke('dashboard:pickIcon') */
    return null;
  },
  loadState: async (): Promise<PersistedState | null> => {
    /* ===> ELECTRON HOOK <===  ipcRenderer.invoke('dashboard:loadState') */
    return null;
  },
  saveState: async (_state: PersistedState) => {
    /* ===> ELECTRON HOOK <===  ipcRenderer.invoke('dashboard:saveState', state) */
  },

  // --- Module data: real IPC to the main process (implemented now) ---
  getWeather: (query?: string): Promise<WeatherData> => ipcRenderer.invoke('dashboard:getWeather', query),
  getVlr: (): Promise<VlrData> => ipcRenderer.invoke('dashboard:getVlr'),
};

contextBridge.exposeInMainWorld('dashboardAPI', api);
