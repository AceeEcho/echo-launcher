/*
==================================================================================
 SHARED TYPES — the single source of truth for the data model AND the OS bridge
 contract. Imported by the renderer (UI), the preload (contextBridge), and — in
 phase 2 — the main process. Keep this module dependency-free (no React, no
 Electron, no lucide) so every process can import it safely.
==================================================================================
*/

/** Key into the renderer's ICONS map. Loose `string` here so this module stays
 *  decoupled from lucide; the renderer resolves unknown keys to a fallback. */
export type IconKey = string;

/** Position + scale of a tile on a given surface (dashboard or a mode id). */
export interface TileLayout {
  x: number;
  y: number;
  size: number;
}

export interface AppItem {
  id: string;
  name: string;
  exePath: string;
  iconKey: IconKey;
  color: string;
  tags: string[];
  /** Per-surface layout. `layout.dashboard` is the home canvas; `layout[modeId]`
   *  overrides position inside a specific mode environment. */
  layout: Record<string, TileLayout>;
}

export interface Mode {
  id: string;
  name: string;
  icon: IconKey;
  color: string;
  tags: string[];
  pinned: string[];
  /** Position of the mode "portal" on the dashboard canvas (top-left, snapped). */
  cx: number;
  cy: number;
}

export type LaunchStep = { type: 'launch'; payload: string };
export type FocusStep = { type: 'focus'; payload: string };
export type UrlStep = { type: 'url'; payload: string };
export type DelayStep = { type: 'delay'; payload: number };
export type SequenceStep = LaunchStep | FocusStep | UrlStep | DelayStep;
export type StepType = SequenceStep['type'];

export interface Sequence {
  id: string;
  name: string;
  color: string;
  /** Icon shown when the sequence appears as a launcher tile. Defaults to "Zap". */
  iconKey?: IconKey;
  steps: SequenceStep[];
}

/* ---------------------------------------------------------------------------
 DASHBOARD MODULES — the customizable grid widgets that make up the main canvas.
 Each module has a `kind` (which content/component it renders) plus per-surface
 placement. New module kinds (with real data) get added over time; the framework
 here stays the same. Data fetching for kinds like weather/vlr funnels through a
 stub now and the typed bridge later — the module components stay OS-agnostic.
 --------------------------------------------------------------------------- */
export type ModuleKind = 'clock' | 'weather' | 'vlr' | 'appLauncher';

/** Placement + size of a module on a surface (in px; snapped to the grid). */
export interface ModuleLayout {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DashboardModule {
  id: string;
  kind: ModuleKind;
  name: string;
  color: string;
  /** Per-surface placement (dashboard or a mode id). */
  layout: Record<string, ModuleLayout>;
  /** Free-form per-kind config (e.g. weather location, clock format). */
  config?: Record<string, string>;
}

/** The full persisted document. Shaped as plain arrays so it can move from
 *  in-memory → electron-store → SQLite later without the renderer caring. */
export interface PersistedState {
  apps: AppItem[];
  modes: Mode[];
  sequences: Sequence[];
  modules: DashboardModule[];
}

/* ---------------------------------------------------------------------------
 MODULE DATA — shapes returned by the (real) data fetchers in the main process.
 --------------------------------------------------------------------------- */
export interface WeatherDay {
  date: string;   // ISO date
  hiF: number;
  loF: number;
  code: number;   // WMO weather code
}
export interface WeatherData {
  location: string;   // resolved, human-readable place name
  tempF: number;
  code: number;       // current WMO weather code
  isDay: boolean;
  humidity: number;
  hiF: number;        // today's high
  loF: number;        // today's low
  days: WeatherDay[]; // multi-day forecast (today first)
  updatedAt: number;  // epoch ms
}

export interface VlrMatch {
  team1: string;
  team2: string;
  score1: string;
  score2: string;
  event: string;
  series: string;
  map: string;
  eta: string;        // "LIVE" or a countdown like "2h 15m"
}
export interface VlrData {
  live: VlrMatch[];
  upcoming: VlrMatch[];
  updatedAt: number;
}

/*
 ---------------------------------------------------------------------------------
 DashboardAPI — the typed contextBridge contract exposed as `window.dashboardAPI`.
 The renderer is OS-agnostic: it only ever sees this interface, never knowing
 whether a stub or real IPC sits behind it.

 PHASE 2: the preload backs each method with ipcRenderer.invoke(...) and the main
 process implements the real OS work (spawn / shell.openExternal / window-manager
 / ps-list watcher / dialog / electron-store). The signatures below do not change.
 ---------------------------------------------------------------------------------
*/
export interface DashboardAPI {
  /** child_process.spawn(exePath, [], { detached: true }) */
  launch(exePath: string): Promise<void>;
  /** shell.openExternal(url) */
  openURL(url: string): Promise<void>;
  /** node-window-manager: find by process/title + bring to top */
  focus(target: string): Promise<void>;
  /** Subscribe to the process watcher (ps-list / WMI). Fires with a matched app
   *  id when a watched exe appears — even if launched outside the dashboard.
   *  Returns an unsubscribe function. */
  onProcessStarted(callback: (appId: string) => void): () => void;
  /** dialog.showOpenDialog for an .exe / .lnk; resolves the chosen path or null. */
  pickExe(): Promise<string | null>;
  /** Pick an image file or extract an .exe icon; resolves a path/data-url or null. */
  pickIcon(): Promise<string | null>;
  /** electron-store load; null when there is no saved document yet. */
  loadState(): Promise<PersistedState | null>;
  /** electron-store persist. */
  saveState(state: PersistedState): Promise<void>;

  /* --- Module data (implemented in main; real network) --- */
  /** Current conditions + forecast. `query` is an optional location string; when
   *  empty the main process auto-detects from the machine's public IP (falls back
   *  to Amarillo, TX). */
  getWeather(query?: string): Promise<WeatherData>;
  /** Live (and upcoming, when nothing is live) VCT/Valorant matches from VLR.gg. */
  getVlr(): Promise<VlrData>;
}
