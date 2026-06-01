import type { DashboardAPI } from './types';

declare global {
  interface Window {
    /** The typed OS bridge exposed by preload.ts via contextBridge. Present in the
     *  Electron renderer; undefined when the renderer runs outside Electron (e.g.
     *  a standalone dev server), so callers must guard. */
    dashboardAPI?: DashboardAPI;
  }
}

export {};
