import React, { useState, useRef, useEffect, useCallback } from "react";
import { motion, AnimatePresence, animate, useMotionValue, type PanInfo } from "framer-motion";
import {
  Plus, Settings, Play, X, Zap, Grid3x3, Trash2, Move, ChevronRight,
  Gamepad2, Briefcase, Layers, Link2, Music, Globe, Box, Terminal, Palette,
  Code, Folder, MessageSquare, Cpu, Keyboard, ShoppingBag, Video,
  Headphones, PenTool, Activity, Clock, CloudSun, Trophy, LayoutGrid,
  Sun, Moon, Cloud, CloudRain, CloudSnow, CloudDrizzle, CloudLightning, CloudFog, RefreshCw,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type {
  AppItem, Mode, Sequence, SequenceStep, StepType, PersistedState,
  DashboardModule, ModuleKind, ModuleLayout, WeatherData, VlrData,
} from "./types";

/*
==================================================================================
 UNIFIED DASHBOARD — RENDERER  (dark / Cloud9-blue theme)
 ---------------------------------------------------------------------------------
 A customizable grid dashboard: the main canvas hosts draggable/resizable MODULES
 (clock, weather, VLR/VCT live score, app-launcher, …). New module kinds with real
 functionality get added over time. App launchers still live in the system (data +
 Settings → Apps + launch funnel) and can appear on the grid via the App Launcher
 module — they're just no longer the whole display. The circular MODES remain.

 INLINE STYLES are kept throughout (no Tailwind) so the design stays pixel-identical
 and reads cleanly alongside framer-motion's JS-value animations.

 OS-level launches / process detection / window focus — and, later, module data
 fetching (weather/VLR) — are SIMULATED via the makeOS() funnel below. Search for
 ===> ELECTRON HOOK <===  for every point that wires to real calls in phase 2
 (through window.dashboardAPI / the main process).
==================================================================================
*/

const C9 = "#00b3ff", BG = "#16181d", PANEL = "#1d2027", PANEL2 = "#23272f", BORDER = "#2c313b", TEXT = "#e7e9ee", MUTED = "#8b919e", GRID = 22;
const ICONS: Record<string, LucideIcon> = { Box, Music, Globe, Terminal, Palette, Code, Folder, Gamepad2, Briefcase, Layers, Zap, MessageSquare, Cpu, Keyboard, ShoppingBag, Video, Headphones, PenTool, Activity, Clock };
const iconList: string[] = Object.keys(ICONS);
const iconFor = (k: string): LucideIcon => ICONS[k] || Box;

const mk = (id: string, name: string, iconKey: string, color: string, tags: string[]): AppItem => ({ id, name, exePath: "C:/Program Files/" + name + "/" + name + ".exe", iconKey, color, tags, layout: {} });
const seedApps: AppItem[] = [
  mk("fusion", "Fusion 360", "Box", "#f57c44", ["cad", "work"]),
  mk("vscode", "VS Code", "Code", "#3b9dff", ["dev", "work"]),
  mk("prusa", "PrusaSlicer", "Layers", "#e9a23b", ["cad", "work"]),
  mk("blender", "Blender", "PenTool", "#ff8a3d", ["3d", "work"]),
  mk("figma", "Figma", "Palette", "#a060ff", ["design", "work"]),
  mk("notion", "Notion", "Folder", "#cfd3da", ["work", "notes"]),
  mk("obsidian", "Obsidian", "Folder", "#9b6dff", ["notes", "work"]),
  mk("terminal", "Windows Terminal", "Terminal", "#4cc9c0", ["dev"]),
  mk("chrome", "Google Chrome", "Globe", "#5fb868", ["web"]),
  mk("discord", "Discord", "MessageSquare", "#5865f2", ["comms", "game"]),
  mk("spotify", "Spotify", "Music", "#1db954", ["media"]),
  mk("applemusic", "Apple Music", "Music", "#fc5b6b", ["media"]),
  mk("obs", "OBS Studio", "Video", "#3aa0a0", ["media", "stream"]),
  mk("valorant", "Valorant", "Gamepad2", "#ff5364", ["game", "fps"]),
  mk("cs2", "Counter-Strike 2", "Gamepad2", "#e9a23b", ["game", "fps"]),
  mk("league", "League of Legends", "Gamepad2", "#1a92c9", ["game", "moba"]),
  mk("minecraft", "Minecraft", "Box", "#5fae5f", ["game", "sandbox"]),
  mk("eldenring", "Elden Ring", "Gamepad2", "#c8a14a", ["game", "rpg"]),
  mk("logig", "Logitech G HUB", "Headphones", "#00b3ff", ["hardware", "game"]),
  mk("wooting", "Wootility", "Keyboard", "#ff6a3d", ["hardware", "game"]),
  mk("nvidia", "NVIDIA App", "Cpu", "#76b900", ["hardware"]),
  mk("steam", "Steam", "ShoppingBag", "#5a9fd4", ["store", "game"]),
  mk("epic", "Epic Games", "ShoppingBag", "#cfd3da", ["store", "game"]),
  mk("riot", "Riot Client", "ShoppingBag", "#ff5364", ["store", "game"]),
];
// Apps no longer tile the main canvas (modules do). They keep an (empty) layout
// map for the App Launcher module / Settings, and remain fully launchable.

// Mode "portals" sit in a column to the right of the seed modules so the default
// layout is uncluttered. They're freely draggable in Arrange mode (cx/cy are the
// top-left of the portal on the canvas).
const seedModes: Mode[] = [
  { id: "game", name: "Game Mode", icon: "Gamepad2", color: "#ff5364", tags: ["game", "fps", "store", "hardware"], pinned: [], cx: 946, cy: 88 },
  { id: "work", name: "Work Mode", icon: "Briefcase", color: C9, tags: ["work", "cad", "dev", "design"], pinned: [], cx: 946, cy: 286 },
  { id: "create", name: "Create Mode", icon: "PenTool", color: "#a060ff", tags: ["3d", "design", "media"], pinned: [], cx: 946, cy: 484 },
];

const seedSequences: Sequence[] = [
  { id: "val-session", name: "Valorant Session", color: "#ff5364", iconKey: "Gamepad2", steps: [
    { type: "launch", payload: "valorant" }, { type: "delay", payload: 1500 },
    { type: "launch", payload: "chrome" }, { type: "url", payload: "https://tracker.gg/valorant" },
    { type: "launch", payload: "applemusic" } ] },
  { id: "stream-setup", name: "Stream Setup", color: "#3aa0a0", iconKey: "Video", steps: [
    { type: "launch", payload: "obs" }, { type: "launch", payload: "discord" }, { type: "launch", payload: "spotify" } ] },
];

const snap = (v: number): number => Math.round(v / GRID) * GRID;

// --- Motion tuning (tweak freely) -------------------------------------------
// TILE_SPRING drives a module's snap-to-grid settle on drop and its resize.
// Higher stiffness = snappier; higher damping = less overshoot/bounce.
const TILE_SPRING = { type: "spring", stiffness: 600, damping: 38, mass: 0.9 } as const;
// HOVER/PRESS feel — quick and light.
const TILE_HOVER_SPRING = { type: "spring", stiffness: 500, damping: 30 } as const;
// MODE_SPRING drives the shared-element morph of a mode icon between its spot on
// the dashboard and the centered hero (and back).
const MODE_SPRING = { type: "spring", stiffness: 300, damping: 30 } as const;

// --- Module kinds -----------------------------------------------------------
// Metadata per module kind: label, icon, accent color, and default/min sizes
// (all multiples of GRID = 22 so they sit cleanly on the grid).
interface ModuleKindMeta { label: string; icon: LucideIcon; color: string; defaultW: number; defaultH: number; minW: number; minH: number; }
const MODULE_META: Record<ModuleKind, ModuleKindMeta> = {
  clock:       { label: "Clock",        icon: Clock,      color: C9,        defaultW: 176, defaultH: 132, minW: 154, minH: 110 },
  weather:     { label: "Weather",      icon: CloudSun,   color: "#5fb0ff", defaultW: 242, defaultH: 198, minW: 198, minH: 154 },
  vlr:         { label: "VLR Score",    icon: Trophy,     color: "#ff5364", defaultW: 308, defaultH: 220, minW: 242, minH: 176 },
  appLauncher: { label: "App Launcher", icon: LayoutGrid, color: "#a060ff", defaultW: 462, defaultH: 286, minW: 242, minH: 154 },
};
const moduleKindList: ModuleKind[] = Object.keys(MODULE_META) as ModuleKind[];

const seedModuleList: DashboardModule[] = [
  { id: "clock1",   kind: "clock",       name: "Clock",    color: MODULE_META.clock.color,       layout: { dashboard: { x: 44,  y: 44,  w: 176, h: 132 } } },
  { id: "weather1", kind: "weather",     name: "Weather",  color: MODULE_META.weather.color,     layout: { dashboard: { x: 242, y: 44,  w: 242, h: 198 } } },
  { id: "vlr1",     kind: "vlr",         name: "VCT Live", color: MODULE_META.vlr.color,         layout: { dashboard: { x: 506, y: 44,  w: 308, h: 220 } } },
  { id: "apps1",    kind: "appLauncher", name: "Apps",     color: MODULE_META.appLauncher.color, layout: { dashboard: { x: 44,  y: 286, w: 462, h: 286 } } },
];

/*
==================================================================================
 OS STUBS — PHASE 2 WIRING POINTS (do NOT implement during the design phase)
 ---------------------------------------------------------------------------------
 Every OS-dependent capability is funnelled through this single object. During the
 DESIGN phase these just fire a toast via the injected `notify` callback so the UI
 is fully exercisable without any real OS access.

 PHASE 2 (Electron): replace each method's body with a call to the typed bridge
 window.dashboardAPI (preload.ts), which forwards to the main process. The UI code
 never changes — only the bodies below.

   os.launch(app)            -> window.dashboardAPI.launch(app.exePath)
   os.openURL(url)           -> window.dashboardAPI.openURL(url)
   os.focus(app)             -> window.dashboardAPI.focus(app.processName || app.name)
   os.startWatcher(onStart)  -> window.dashboardAPI.onProcessStarted(cb)
   os.pickExe()              -> window.dashboardAPI.pickExe()
   os.pickIcon()             -> window.dashboardAPI.pickIcon()
   os.loadState()/saveState  -> window.dashboardAPI.loadState()/saveState()
==================================================================================
*/
interface OS {
  launch: (app: AppItem) => Promise<void>;
  openURL: (url: string) => Promise<void>;
  focus: (app: AppItem) => Promise<void>;
  startWatcher: (onStart: (appId: string) => void) => () => void;
  pickExe: () => Promise<string | null>;
  pickIcon: () => Promise<string | null>;
  loadState: () => PersistedState | null;
  saveState: (state: PersistedState) => void;
}

const makeOS = (notify: (message: string) => void): OS => ({
  launch: (app) => { notify("Launching " + app.name + "…"); return Promise.resolve(); },           // ===> ELECTRON HOOK <===
  openURL: (url) => { notify("Opening " + url); return Promise.resolve(); },                        // ===> ELECTRON HOOK <===
  focus: (app) => { notify("Focusing " + app.name); return Promise.resolve(); },                   // ===> ELECTRON HOOK <===
  startWatcher: (_onStart) => { /* design phase: no-op. */ return () => {}; },                      // ===> ELECTRON HOOK <===
  pickExe: () => Promise.resolve(null),                                                             // ===> ELECTRON HOOK <===
  pickIcon: () => Promise.resolve(null),                                                            // ===> ELECTRON HOOK <===
  loadState: () => null,                                                                            // ===> ELECTRON HOOK <===
  saveState: (_state) => { /* design phase: no-op (state lives in React). */ },                     // ===> ELECTRON HOOK <===
});

// shared style helpers
const sInput: React.CSSProperties = { width: "100%", padding: "6px 10px", background: PANEL2, borderRadius: 8, outline: "none", fontSize: 13, color: TEXT, border: "1px solid " + BORDER };

export default function UnifiedDashboard() {
  const [apps, setApps] = useState<AppItem[]>(seedApps);
  const [modes, setModes] = useState<Mode[]>(seedModes);
  const [sequences, setSequences] = useState<Sequence[]>(seedSequences);
  const [modules, setModules] = useState<DashboardModule[]>(seedModuleList);
  const [surface, setSurface] = useState<string>("dashboard");
  const [activeMode, setActiveMode] = useState<Mode | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(null), 2600); };
  // Single OS interface. Design phase: stubs that just notify(). Phase 2: real IPC.
  const os = useRef<OS>(makeOS((m) => flash(m))).current;

  const persistState = useCallback(() => { os.saveState({ apps, modes, sequences, modules }); }, [apps, modes, sequences, modules, os]); // ===> ELECTRON HOOK <===
  useEffect(() => { persistState(); }, [apps, modes, sequences, modules, persistState]);

  const appById = (id: string): AppItem | undefined => apps.find((a) => a.id === id);

  const launchApp = (app: AppItem) => { os.launch(app); };
  const openURL = (url: string) => os.openURL(url);
  const focusWindow = (app: AppItem) => os.focus(app);

  // PHASE 2: process watcher hook kept wired for future use. Tag-based context
  // surfacing ("related apps" highlighting) was removed for now — re-add the
  // surfacing behavior in this callback when we bring that feature back.
  useEffect(() => {
    const stop = os.startWatcher((_appId) => { /* context surfacing removed for now */ }); // ===> ELECTRON HOOK <===
    return stop;
  }, []); // eslint-disable-line

  const runSequence = async (seq: Sequence) => {
    flash('Running "' + seq.name + '"');
    for (const step of seq.steps) {
      if (step.type === "launch") { const a = appById(step.payload); if (a) launchApp(a); }
      else if (step.type === "url") openURL(step.payload);
      else if (step.type === "focus") { const a = appById(step.payload); if (a) focusWindow(a); }
      else if (step.type === "delay") await new Promise((r) => setTimeout(r, Math.min(step.payload, 1200)));
    }
  };

  const openMode = (mode: Mode) => { setActiveMode(mode); setSurface(mode.id); };
  const exitMode = () => { setActiveMode(null); setSurface("dashboard"); };
  const modeApps = (mode: Mode): AppItem[] => apps.filter((a) => a.tags.some((t) => mode.tags.includes(t)) || (mode.pinned || []).includes(a.id));

  // Module placement on the current surface (falls back to its dashboard layout).
  const moduleLayoutOf = (m: DashboardModule): ModuleLayout => m.layout[surface] || m.layout.dashboard || { x: 44, y: 44, w: 220, h: 176 };
  // Commit a module's new position / size after a framer-motion drag (snap handled in ModuleCard).
  const commitModulePos = (m: DashboardModule, x: number, y: number) => {
    setModules((prev) => prev.map((it) => it.id === m.id ? { ...it, layout: { ...it.layout, [surface]: { ...moduleLayoutOf(it), x, y } } } : it));
  };
  const commitModuleSize = (m: DashboardModule, w: number, h: number) => {
    setModules((prev) => prev.map((it) => it.id === m.id ? { ...it, layout: { ...it.layout, [surface]: { ...moduleLayoutOf(it), w, h } } } : it));
  };
  // Commit a mode portal's new dashboard position after a framer-motion drag.
  const commitModePos = (mode: Mode, cx: number, cy: number) => {
    setModes((prev) => prev.map((m) => m.id === mode.id ? { ...m, cx, cy } : m));
  };

  return (
    <div style={{ fontFamily: "ui-sans-serif, system-ui, sans-serif", background: BG, color: TEXT, width: "100%", height: "100%", position: "relative", overflow: "hidden", userSelect: "none" }}>

      {/* CANVAS (dashboard) — full-window; no top bar (desktop-overlay aesthetic) */}
      {!activeMode && (
        <div style={{ position: "absolute", inset: 0, overflow: "auto" }}>
          <div style={{ position: "relative", width: 2400, height: 1600, backgroundImage: editMode ? "radial-gradient(" + BORDER + " 1px, transparent 1px)" : "none", backgroundSize: GRID + "px " + GRID + "px", backgroundPosition: (-GRID / 2) + "px " + (-GRID / 2) + "px" }}>

            {modules.map((m) => (
              <ModuleCard key={m.id} module={m} lay={moduleLayoutOf(m)} editMode={editMode} onCommitPos={commitModulePos} onCommitSize={commitModuleSize}>
                <ModuleBody module={m} apps={apps} sequences={sequences} onLaunch={launchApp} onRunSeq={runSequence} />
              </ModuleCard>
            ))}
            {!modules.length && (
              <div style={{ position: "absolute", top: 120, left: 0, right: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 8, color: MUTED, pointerEvents: "none" }}>
                <LayoutGrid size={40} color={BORDER} />
                <span style={{ fontSize: 15, fontWeight: 600 }}>No modules yet</span>
                <span style={{ fontSize: 13 }}>Open Settings → Modules to add one.</span>
              </div>
            )}

            {modes.map((m) => (
              <ModePortal key={m.id} mode={m} editMode={editMode} onCommit={commitModePos} onOpen={openMode} />
            ))}
          </div>
        </div>
      )}

      {/* ARRANGE HINT — floats bottom-center while in edit mode */}
      {editMode && !activeMode && (
        <span style={{ position: "absolute", bottom: 26, left: "50%", transform: "translateX(-50%)", fontSize: 11, padding: "5px 10px", borderRadius: 999, background: PANEL2, border: "1px solid " + BORDER, color: MUTED, zIndex: 25 }}>Arrange · drag · Shift = free · drag corner to resize</span>
      )}

      {/* MODE ENVIRONMENT — a window-filling layer; the hero icon morphs from/to
          the dashboard portal via a shared layoutId, and click it to go back. */}
      <AnimatePresence>
        {activeMode && (
          <ModeEnvironment key={activeMode.id} mode={activeMode} apps={modeApps(activeMode)} onLaunch={launchApp} onExit={exitMode} />
        )}
      </AnimatePresence>

      {/* CORNER BUTTONS */}
      {!activeMode && (
        <>
          <button onClick={() => setEditMode((v) => !v)} title="Arrange" style={{ position: "absolute", bottom: 20, left: 20, width: 44, height: 44, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 30, background: editMode ? C9 : PANEL, border: "1px solid " + BORDER, color: editMode ? "#06121a" : MUTED, cursor: "pointer" }}><Move size={18} /></button>
          <button onClick={() => setSettingsOpen(true)} title="Settings" style={{ position: "absolute", bottom: 20, right: 20, width: 44, height: 44, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 30, background: PANEL, border: "1px solid " + BORDER, color: MUTED, cursor: "pointer" }}><Settings size={19} /></button>
        </>
      )}

      {settingsOpen && <SettingsPanel apps={apps} setApps={setApps} modes={modes} setModes={setModes} sequences={sequences} setSequences={setSequences} modules={modules} setModules={setModules} close={() => setSettingsOpen(false)} />}

      {toast && (
        <div style={{ position: "absolute", bottom: 20, left: "50%", transform: "translateX(-50%)", padding: "10px 16px", borderRadius: 12, fontSize: 14, display: "flex", alignItems: "center", gap: 8, zIndex: 40, background: PANEL, border: "1px solid " + BORDER, boxShadow: "0 8px 24px -8px #000" }}>
          <Zap size={13} color={C9} />{toast}
        </div>
      )}
    </div>
  );
}

/* ===========================================================================
 MODULE CARD — a draggable + resizable grid widget. Reuses the framer-motion
 spring-drag pattern: position lives in motion values (drag writes the transform
 directly), React state holds the persisted snapped value. Resize is a manual
 pointer-capture handle (bottom-right) so the card grows under the cursor.
 The body content is passed in as children (kind-specific component).
 =========================================================================== */
interface ModuleCardProps {
  module: DashboardModule;
  lay: ModuleLayout;
  editMode: boolean;
  onCommitPos: (m: DashboardModule, x: number, y: number) => void;
  onCommitSize: (m: DashboardModule, w: number, h: number) => void;
  children: React.ReactNode;
}
function ModuleCard({ module, lay, editMode, onCommitPos, onCommitSize, children }: ModuleCardProps) {
  const meta = MODULE_META[module.kind];
  const [dragging, setDragging] = useState(false);
  const [resizing, setResizing] = useState(false);
  const x = useMotionValue(lay.x);
  const y = useMotionValue(lay.y);
  const w = useMotionValue(lay.w);
  const h = useMotionValue(lay.h);
  useEffect(() => { if (!dragging) animate(x, lay.x, TILE_SPRING); }, [lay.x]); // eslint-disable-line
  useEffect(() => { if (!dragging) animate(y, lay.y, TILE_SPRING); }, [lay.y]); // eslint-disable-line
  useEffect(() => { if (!resizing) animate(w, lay.w, TILE_SPRING); }, [lay.w]); // eslint-disable-line
  useEffect(() => { if (!resizing) animate(h, lay.h, TILE_SPRING); }, [lay.h]); // eslint-disable-line

  const handleDragEnd = (e: MouseEvent | TouchEvent | PointerEvent, _info: PanInfo) => {
    setDragging(false);
    const free = "shiftKey" in e && (e as PointerEvent).shiftKey; // Shift = drop free (no snap)
    const nx = Math.max(0, free ? x.get() : snap(x.get()));
    const ny = Math.max(0, free ? y.get() : snap(y.get()));
    animate(x, nx, TILE_SPRING);
    animate(y, ny, TILE_SPRING);
    onCommitPos(module, nx, ny);
  };

  // Resize handle uses NATIVE pointer listeners (not React/framer). This lets us
  // stopPropagation so the event never reaches the parent's framer drag — otherwise
  // the card would translate while resizing. Only w/h change; x/y (top-left) is the
  // fixed anchor, so the card grows down-and-right from where it sits.
  const handleRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = handleRef.current;
    if (!el || !editMode) return;
    let origin: { sx: number; sy: number; sw: number; sh: number } | null = null;
    const onDown = (e: PointerEvent) => {
      e.stopPropagation(); e.preventDefault();
      setResizing(true);
      origin = { sx: e.clientX, sy: e.clientY, sw: w.get(), sh: h.get() };
      try { el.setPointerCapture(e.pointerId); } catch { /* synthetic/edge pointers */ }
    };
    const onMoveEv = (e: PointerEvent) => {
      if (!origin) return;
      w.set(Math.max(meta.minW, origin.sw + (e.clientX - origin.sx)));
      h.set(Math.max(meta.minH, origin.sh + (e.clientY - origin.sy)));
    };
    const onUp = (e: PointerEvent) => {
      if (!origin) return;
      origin = null; setResizing(false);
      const nw = Math.max(meta.minW, e.shiftKey ? w.get() : snap(w.get()));
      const nh = Math.max(meta.minH, e.shiftKey ? h.get() : snap(h.get()));
      animate(w, nw, TILE_SPRING);
      animate(h, nh, TILE_SPRING);
      onCommitSize(module, nw, nh);
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMoveEv);
    el.addEventListener("pointerup", onUp);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMoveEv);
      el.removeEventListener("pointerup", onUp);
    };
  }, [editMode, meta.minW, meta.minH, module, onCommitSize, w, h]);

  const restShadow = "0 2px 10px -6px #0009";
  const dragShadow = "0 26px 52px -16px #000d";

  return (
    <motion.div
      drag={editMode}
      dragMomentum={false}
      dragElastic={0.06}
      onDragStart={() => setDragging(true)}
      onDragEnd={handleDragEnd}
      animate={{ boxShadow: dragging ? dragShadow : restShadow }}
      transition={TILE_HOVER_SPRING}
      style={{ position: "absolute", top: 0, left: 0, x, y, width: w, height: h, borderRadius: 14, background: PANEL, border: "1px solid " + BORDER, cursor: editMode ? (dragging ? "grabbing" : "grab") : "default", zIndex: dragging || resizing ? 50 : 1, overflow: "hidden", touchAction: "none", display: "flex", flexDirection: "column" }}
    >
      <div style={{ height: 3, background: module.color, opacity: 0.9, flexShrink: 0 }} />
      <div style={{ flex: 1, minHeight: 0, position: "relative", display: "flex", flexDirection: "column", pointerEvents: editMode ? "none" : "auto" }}>
        {children}
      </div>
      {editMode && (
        <div
          ref={handleRef}
          title="Drag to resize"
          style={{ position: "absolute", right: 1, bottom: 1, width: 18, height: 18, display: "flex", alignItems: "flex-end", justifyContent: "flex-end", padding: 3, cursor: "nwse-resize", zIndex: 2, touchAction: "none" }}
        >
          <svg width="11" height="11" viewBox="0 0 11 11"><path d="M10 4 L4 10 M10 8 L8 10" stroke={MUTED} strokeWidth="1.4" fill="none" strokeLinecap="round" /></svg>
        </div>
      )}
    </motion.div>
  );
}

/* --- Module body dispatcher + the individual module bodies ----------------- */
function ModuleBody({ module, apps, sequences, onLaunch, onRunSeq }: { module: DashboardModule; apps: AppItem[]; sequences: Sequence[]; onLaunch: (a: AppItem) => void; onRunSeq: (s: Sequence) => void }) {
  if (module.kind === "clock") return <ClockModule config={module.config} />;
  if (module.kind === "weather") return <WeatherModule config={module.config} color={module.color} />;
  if (module.kind === "vlr") return <VlrModule config={module.config} />;
  if (module.kind === "appLauncher") return <AppLauncherModule apps={apps} sequences={sequences} onLaunch={onLaunch} onRunSeq={onRunSeq} />;
  return null;
}

// Generic data hook for modules backed by the bridge. `load` reads window.dashboardAPI
// at call time, runs on mount, and re-runs every intervalMs. Exposes a manual refresh.
function useBridgeData<T>(load: () => Promise<T>, intervalMs: number) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async () => {
    setLoading(true);
    try { const d = await load(); setData(d); setError(null); }
    catch (e) { setError(e instanceof Error ? e.message : "Failed to load"); }
    finally { setLoading(false); }
  }, [load]);
  useEffect(() => {
    let alive = true;
    run();
    if (!intervalMs) return;
    const t = setInterval(() => { if (alive) run(); }, intervalMs);
    return () => { alive = false; clearInterval(t); };
  }, [run, intervalMs]);
  return { data, loading, error, refresh: run };
}

// Refresh icon button (spins while loading), top-right of data modules.
function RefreshButton({ loading, onClick }: { loading: boolean; onClick: () => void }) {
  return (
    <button onClick={(e) => { e.stopPropagation(); onClick(); }} title="Refresh" style={{ position: "absolute", top: 5, right: 6, width: 22, height: 22, display: "flex", alignItems: "center", justifyContent: "center", background: "none", border: "none", color: MUTED, cursor: "pointer", padding: 0, zIndex: 1 }}>
      <motion.span animate={loading ? { rotate: 360 } : { rotate: 0 }} transition={loading ? { repeat: Infinity, ease: "linear", duration: 0.9 } : { duration: 0.2 }} style={{ display: "flex" }}><RefreshCw size={13} /></motion.span>
    </button>
  );
}

// Map a WMO weather code to a label + icon.
function wmo(code: number, isDay: boolean): { label: string; Icon: LucideIcon } {
  if (code === 0) return { label: "Clear", Icon: isDay ? Sun : Moon };
  if (code <= 2) return { label: "Partly cloudy", Icon: CloudSun };
  if (code === 3) return { label: "Overcast", Icon: Cloud };
  if (code <= 48) return { label: "Fog", Icon: CloudFog };
  if (code <= 57) return { label: "Drizzle", Icon: CloudDrizzle };
  if (code <= 67) return { label: "Rain", Icon: CloudRain };
  if (code <= 77) return { label: "Snow", Icon: CloudSnow };
  if (code <= 82) return { label: "Showers", Icon: CloudRain };
  if (code <= 86) return { label: "Snow showers", Icon: CloudSnow };
  return { label: "Thunderstorm", Icon: CloudLightning };
}
const dow = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString([], { weekday: "short" });
const initials = (name: string) => name.split(/\s+/).map((w) => w[0]).join("").slice(0, 3).toUpperCase();

function ClockModule({ config }: { config?: Record<string, string> }) {
  // Self-ticking so only this module re-renders each second (not the whole dashboard).
  const [now, setNow] = useState<Date>(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  const hour12 = config?.format !== "24"; // default 12-hour
  const time = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12 });
  const date = now.toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" });
  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4, padding: 12 }}>
      <span style={{ fontSize: 30, fontWeight: 700, letterSpacing: 1, color: TEXT, fontVariantNumeric: "tabular-nums" }}>{time}</span>
      <span style={{ fontSize: 12, color: MUTED }}>{date}</span>
    </div>
  );
}

function WeatherModule({ config, color }: { config?: Record<string, string>; color: string }) {
  const loc = (config?.location || "").trim();
  const load = useCallback(async (): Promise<WeatherData> => {
    if (!window.dashboardAPI) throw new Error("Open in the app for live weather");
    return window.dashboardAPI.getWeather(loc);
  }, [loc]);
  const { data, loading, error, refresh } = useBridgeData<WeatherData>(load, 15 * 60 * 1000);

  const wrap: React.CSSProperties = { flex: 1, display: "flex", flexDirection: "column", padding: 14, gap: 8, position: "relative" };
  if (!data && loading) return <div style={{ ...wrap, alignItems: "center", justifyContent: "center", color: MUTED, fontSize: 12 }}>Loading weather…</div>;
  if (!data) return (
    <div style={{ ...wrap, alignItems: "center", justifyContent: "center", gap: 6, color: MUTED, fontSize: 12, textAlign: "center" }}>
      <RefreshButton loading={loading} onClick={refresh} />
      <CloudFog size={26} /><span>{error || "No weather"}</span>
    </div>
  );
  const cur = wmo(data.code, data.isDay);
  const CurIcon = cur.Icon;
  const days = data.days.slice(1, 5); // next days (today's hi/lo is already in the header)
  return (
    <div style={wrap}>
      <RefreshButton loading={loading} onClick={refresh} />
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", paddingRight: 22 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 12, color: MUTED, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 140 }}>{data.location}</div>
          <div style={{ fontSize: 34, fontWeight: 700, color: TEXT, lineHeight: 1.1 }}>{data.tempF}°</div>
          <div style={{ fontSize: 11, color: MUTED }}>{cur.label} · H{data.hiF}° L{data.loF}°</div>
        </div>
        <CurIcon size={42} color={color} />
      </div>
      <div style={{ display: "flex", gap: 6, marginTop: "auto" }}>
        {days.map((d) => { const DI = wmo(d.code, true).Icon; return (
          <div key={d.date} style={{ flex: 1, textAlign: "center", background: PANEL2, borderRadius: 8, padding: "6px 0", display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
            <div style={{ fontSize: 10, color: MUTED }}>{dow(d.date)}</div>
            <DI size={14} style={{ color: MUTED }} />
            <div style={{ fontSize: 11, color: TEXT, fontWeight: 600 }}>{d.hiF}°<span style={{ color: MUTED, fontWeight: 400 }}>/{d.loF}°</span></div>
          </div>
        ); })}
      </div>
    </div>
  );
}

function VlrTeam({ name, color }: { name: string; color: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, flex: 1, minWidth: 0 }}>
      <span style={{ width: 36, height: 36, borderRadius: "50%", background: color + "33", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 11, color }}>{initials(name)}</span>
      <span style={{ fontSize: 11, color: TEXT, fontWeight: 600, maxWidth: 84, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textAlign: "center" }}>{name}</span>
    </div>
  );
}
function VlrModule({ config }: { config?: Record<string, string> }) {
  const load = useCallback(async (): Promise<VlrData> => {
    if (!window.dashboardAPI) throw new Error("Open in the app for live scores");
    return window.dashboardAPI.getVlr();
  }, []);
  const { data, loading, error, refresh } = useBridgeData<VlrData>(load, 45 * 1000);
  const filter = (config?.event || "").trim().toLowerCase();
  const liveAll = data?.live ?? [];
  const live = filter ? liveAll.filter((m) => m.event.toLowerCase().includes(filter)) : liveAll;
  const isLive = live.length > 0;
  const match = live[0] || (data?.upcoming ?? [])[0];

  const wrap: React.CSSProperties = { flex: 1, display: "flex", flexDirection: "column", padding: 14, gap: 8, position: "relative" };
  if (!data && loading) return <div style={{ ...wrap, alignItems: "center", justifyContent: "center", color: MUTED, fontSize: 12 }}>Loading scores…</div>;
  if (!match) return (
    <div style={{ ...wrap, alignItems: "center", justifyContent: "center", gap: 6, color: MUTED, fontSize: 12, textAlign: "center" }}>
      <RefreshButton loading={loading} onClick={refresh} />
      <Trophy size={24} /><span>{error || (filter ? "No matches for filter" : "No live matches")}</span>
    </div>
  );
  return (
    <div style={wrap}>
      <RefreshButton loading={loading} onClick={refresh} />
      <div style={{ display: "flex", alignItems: "center", gap: 6, paddingRight: 22 }}>
        {isLive
          ? <span style={{ fontSize: 8, fontWeight: 700, letterSpacing: 1, color: "#fff", background: "#ff5364", padding: "2px 6px", borderRadius: 4 }}>LIVE</span>
          : <span style={{ fontSize: 8, fontWeight: 700, letterSpacing: 1, color: MUTED, background: PANEL2, padding: "2px 6px", borderRadius: 4 }}>NEXT</span>}
        <span style={{ fontSize: 11, color: MUTED, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{match.event || "Valorant"}</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: "auto", marginBottom: "auto", gap: 8 }}>
        <VlrTeam name={match.team1} color="#ff5364" />
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 26, color: TEXT, fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>
          {isLive
            ? <><span>{match.score1 || "0"}</span><span style={{ fontSize: 13, color: MUTED }}>:</span><span>{match.score2 || "0"}</span></>
            : <span style={{ fontSize: 14, color: MUTED, fontWeight: 600 }}>{match.eta || "soon"}</span>}
        </div>
        <VlrTeam name={match.team2} color="#5fb868" />
      </div>
      <div style={{ textAlign: "center", fontSize: 11, color: MUTED, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {[match.map, match.series].filter(Boolean).join(" · ") || (isLive ? "Live now" : "Upcoming")}
        {isLive && live.length > 1 ? `  ·  +${live.length - 1} more` : ""}
      </div>
    </div>
  );
}

function AppLauncherModule({ apps, sequences, onLaunch, onRunSeq }: { apps: AppItem[]; sequences: Sequence[]; onLaunch: (a: AppItem) => void; onRunSeq: (s: Sequence) => void }) {
  const tileBtn: React.CSSProperties = { width: 60, display: "flex", flexDirection: "column", alignItems: "center", gap: 4, background: "none", border: "none", cursor: "pointer", padding: 0 };
  const label: React.CSSProperties = { fontSize: 10, color: MUTED, textAlign: "center", maxWidth: 60, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
  const swatch = (color: string): React.CSSProperties => ({ position: "relative", width: 46, height: 46, borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center", background: color + "22" });
  return (
    <div style={{ flex: 1, overflow: "auto", padding: 12 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignContent: "flex-start" }}>
        {apps.map((app) => {
          const Ic = iconFor(app.iconKey);
          return (
            <button key={app.id} onClick={() => onLaunch(app)} title={app.name} style={tileBtn}>
              <span style={swatch(app.color)}><Ic size={22} style={{ color: app.color }} /></span>
              <span style={label}>{app.name}</span>
            </button>
          );
        })}
        {/* Sequences live here too — marked with a small play badge. */}
        {sequences.map((s) => {
          const Ic = iconFor(s.iconKey || "Zap");
          return (
            <button key={s.id} onClick={() => onRunSeq(s)} title={s.name + " — sequence"} style={tileBtn}>
              <span style={swatch(s.color)}>
                <Ic size={22} style={{ color: s.color }} />
                <span style={{ position: "absolute", right: -3, bottom: -3, width: 16, height: 16, borderRadius: "50%", background: s.color, display: "flex", alignItems: "center", justifyContent: "center", border: "2px solid " + PANEL }}><Play size={7} color="#fff" /></span>
              </span>
              <span style={label}>{s.name}</span>
            </button>
          );
        })}
        {!apps.length && !sequences.length && <span style={{ fontSize: 12, color: MUTED }}>Nothing yet — add apps or sequences in Settings.</span>}
      </div>
    </div>
  );
}

/* ===========================================================================
 MODE PORTAL — a draggable mode "icon" on the dashboard. Uses framer-motion drag
 (gated to Arrange mode) and carries a shared layoutId on its circle so it morphs
 to/from the centered hero in ModeEnvironment. layoutId is dropped while dragging
 so the drag stays snappy (no layout-animation lag), and position snaps instantly
 on release to avoid fighting the layout animation.
 =========================================================================== */
interface ModePortalProps {
  mode: Mode;
  editMode: boolean;
  onCommit: (mode: Mode, cx: number, cy: number) => void;
  onOpen: (mode: Mode) => void;
}
function ModePortal({ mode, editMode, onCommit, onOpen }: ModePortalProps) {
  const Ic = iconFor(mode.icon);
  const [dragging, setDragging] = useState(false);
  const x = useMotionValue(mode.cx);
  const y = useMotionValue(mode.cy);
  useEffect(() => { if (!dragging) x.set(mode.cx); }, [mode.cx]); // eslint-disable-line
  useEffect(() => { if (!dragging) y.set(mode.cy); }, [mode.cy]); // eslint-disable-line

  const onDragEnd = (e: MouseEvent | TouchEvent | PointerEvent, _info: PanInfo) => {
    const free = "shiftKey" in e && (e as PointerEvent).shiftKey;
    const nx = Math.max(0, free ? x.get() : snap(x.get()));
    const ny = Math.max(0, free ? y.get() : snap(y.get()));
    x.set(nx); y.set(ny);       // instant snap (keeps the layoutId morph clean)
    onCommit(mode, nx, ny);
    setDragging(false);
  };

  return (
    <motion.div
      drag={editMode}
      dragMomentum={false}
      dragElastic={0.06}
      onDragStart={() => setDragging(true)}
      onDragEnd={onDragEnd}
      onClick={() => { if (!editMode && !dragging) onOpen(mode); }}
      style={{ position: "absolute", top: 0, left: 0, x, y, display: "flex", flexDirection: "column", alignItems: "center", gap: 8, cursor: editMode ? (dragging ? "grabbing" : "grab") : "pointer", touchAction: "none", zIndex: dragging ? 50 : 1 }}
    >
      <motion.span
        layoutId={dragging ? undefined : "mode-" + mode.id}
        whileHover={editMode ? undefined : { scale: 1.06 }}
        whileTap={editMode ? undefined : { scale: 0.95 }}
        transition={MODE_SPRING}
        style={{ width: 84, height: 84, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", background: "radial-gradient(circle at 30% 30%, " + mode.color + ", " + mode.color + "aa)", boxShadow: "0 8px 30px -6px " + mode.color + "88" }}
      ><Ic size={34} color="#fff" /></motion.span>
      <span style={{ fontSize: 13, fontWeight: 600, padding: "2px 8px", borderRadius: 999, background: PANEL, border: "1px solid " + BORDER, color: TEXT }}>{mode.name}</span>
    </motion.div>
  );
}

interface ModeEnvironmentProps {
  mode: Mode;
  apps: AppItem[];
  onLaunch: (app: AppItem) => void;
  onExit: () => void;
}
function ModeEnvironment({ mode, apps, onLaunch, onExit }: ModeEnvironmentProps) {
  const Ic = iconFor(mode.icon);
  // Each content row fades + lifts in slightly after the hero — a quick stagger.
  const rise = (delay: number) => ({ initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { delay, type: "spring" as const, stiffness: 320, damping: 30 } });
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      style={{ position: "absolute", inset: 0, zIndex: 10, overflow: "auto", display: "flex", flexDirection: "column", alignItems: "center", paddingTop: 72, background: BG }}
    >
      {/* soft color wash behind the hero */}
      <div style={{ position: "absolute", top: 24, left: "50%", transform: "translateX(-50%)", width: 520, height: 320, background: "radial-gradient(circle at 50% 0%, " + mode.color + "26, transparent 70%)", pointerEvents: "none" }} />
      <motion.span
        layoutId={"mode-" + mode.id}
        onClick={onExit}
        whileHover={{ scale: 1.04 }}
        whileTap={{ scale: 0.97 }}
        transition={MODE_SPRING}
        title="Click to go back"
        style={{ width: 120, height: 120, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", background: "radial-gradient(circle at 30% 30%, " + mode.color + ", " + mode.color + "aa)", boxShadow: "0 12px 50px -8px " + mode.color + "aa" }}
      ><Ic size={50} color="#fff" /></motion.span>
      <motion.h2 {...rise(0.1)} style={{ marginTop: 16, fontSize: 24, fontWeight: 600 }}>{mode.name}</motion.h2>
      <motion.span {...rise(0.16)} style={{ fontSize: 12, color: MUTED, marginTop: 4 }}>Click the icon to go back</motion.span>
      <motion.div {...rise(0.22)} style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 16, marginTop: 32, maxWidth: 760 }}>
        {apps.map((app) => {
          const Ic2 = iconFor(app.iconKey);
          return (
            <motion.button key={app.id} onClick={() => onLaunch(app)} whileHover={{ y: -3 }} whileTap={{ scale: 0.95 }} transition={TILE_HOVER_SPRING} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, width: 96, background: "none", border: "none", cursor: "pointer" }}>
              <span style={{ width: 72, height: 72, borderRadius: 16, display: "flex", alignItems: "center", justifyContent: "center", background: PANEL, border: "1px solid " + BORDER, boxShadow: "0 4px 16px -6px #0008" }}><Ic2 size={30} style={{ color: app.color }} /></span>
              <span style={{ fontSize: 12, textAlign: "center", color: MUTED }}>{app.name}</span>
            </motion.button>
          );
        })}
        {!apps.length && <span style={{ color: MUTED, fontSize: 14, marginTop: 24 }}>No apps tagged for this mode yet.</span>}
      </motion.div>
    </motion.div>
  );
}

interface SettingsPanelProps {
  apps: AppItem[];
  setApps: React.Dispatch<React.SetStateAction<AppItem[]>>;
  modes: Mode[];
  setModes: React.Dispatch<React.SetStateAction<Mode[]>>;
  sequences: Sequence[];
  setSequences: React.Dispatch<React.SetStateAction<Sequence[]>>;
  modules: DashboardModule[];
  setModules: React.Dispatch<React.SetStateAction<DashboardModule[]>>;
  close: () => void;
}
function SettingsPanel({ apps, setApps, modes, setModes, sequences, setSequences, modules, setModules, close }: SettingsPanelProps) {
  const [tab, setTab] = useState<"modules" | "apps" | "modes" | "seq">("modules");
  const COLORS = [C9, "#ff5364", "#5fb868", "#a060ff", "#e9a23b", "#3aa0a0", "#fc5b6b", "#76b900", "#cfd3da"];

  const addModule = () => setModules((p) => { const meta = MODULE_META.clock; return [...p, { id: "mod" + Date.now(), kind: "clock", name: meta.label, color: meta.color, layout: { dashboard: { x: 44, y: 44, w: meta.defaultW, h: meta.defaultH } }, config: {} }]; });
  const updModule = (id: string, patch: Partial<DashboardModule>) => setModules((p) => p.map((m) => m.id === id ? { ...m, ...patch } : m));
  const delModule = (id: string) => setModules((p) => p.filter((m) => m.id !== id));
  const setModuleKind = (id: string, kind: ModuleKind) => setModules((p) => p.map((m) => {
    if (m.id !== id) return m;
    const meta = MODULE_META[kind];
    const dash = m.layout.dashboard || { x: 44, y: 44, w: meta.defaultW, h: meta.defaultH };
    return { ...m, kind, color: meta.color, layout: { ...m.layout, dashboard: { ...dash, w: meta.defaultW, h: meta.defaultH } } };
  }));
  const updModuleConfig = (id: string, key: string, val: string) => setModules((p) => p.map((m) => m.id === id ? { ...m, config: { ...(m.config || {}), [key]: val } } : m));

  const addApp = () => setApps((p) => [...p, { id: "app" + Date.now(), name: "New App", exePath: "C:/path/to/app.exe", iconKey: "Box", color: COLORS[p.length % COLORS.length], tags: [], layout: { dashboard: { x: 44, y: 44, size: 1 } } }]);
  const updApp = (id: string, patch: Partial<AppItem>) => setApps((p) => p.map((a) => a.id === id ? { ...a, ...patch } : a));
  const delApp = (id: string) => setApps((p) => p.filter((a) => a.id !== id));
  const addTag = (id: string, raw: string) => { const t = raw.trim().toLowerCase(); if (!t) return; setApps((p) => p.map((a) => a.id === id && !a.tags.includes(t) ? { ...a, tags: [...a.tags, t] } : a)); };
  const rmTag = (id: string, t: string) => setApps((p) => p.map((a) => a.id === id ? { ...a, tags: a.tags.filter((x) => x !== t) } : a));

  const addMode = () => setModes((p) => [...p, { id: "mode" + Date.now(), name: "New Mode", icon: "Layers", color: COLORS[p.length % COLORS.length], tags: [], pinned: [], cx: 44, cy: 44 }]);
  const updMode = (id: string, patch: Partial<Mode>) => setModes((p) => p.map((m) => m.id === id ? { ...m, ...patch } : m));
  const delMode = (id: string) => setModes((p) => p.filter((m) => m.id !== id));

  const addSeq = () => setSequences((p) => [...p, { id: "seq" + Date.now(), name: "New Sequence", color: COLORS[p.length % COLORS.length], iconKey: "Zap", steps: [] }]);
  const updSeq = (id: string, patch: Partial<Sequence>) => setSequences((p) => p.map((s) => s.id === id ? { ...s, ...patch } : s));
  const delSeq = (id: string) => setSequences((p) => p.filter((s) => s.id !== id));
  const addStep = (id: string, step: SequenceStep) => setSequences((p) => p.map((s) => s.id === id ? { ...s, steps: [...s.steps, step] } : s));
  const rmStep = (id: string, i: number) => setSequences((p) => p.map((s) => s.id === id ? { ...s, steps: s.steps.filter((_, x) => x !== i) } : s));
  const moveStep = (id: string, i: number, dir: number) => setSequences((p) => p.map((s) => { if (s.id !== id) return s; const arr = [...s.steps]; const j = i + dir; if (j < 0 || j >= arr.length) return s; const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp; return { ...s, steps: arr }; }));

  const tabBtn = (active: boolean): React.CSSProperties => ({ display: "flex", alignItems: "center", gap: 6, padding: "6px 12px", borderRadius: 10, fontSize: 14, border: "none", cursor: "pointer", background: active ? PANEL : "transparent", color: active ? TEXT : MUTED });
  const card: React.CSSProperties = { borderRadius: 12, padding: 16, background: PANEL, border: "1px solid " + BORDER, marginBottom: 12 };
  const iconBtn: React.CSSProperties = { background: "none", border: "none", color: MUTED, cursor: "pointer" };

  const tabs: Array<[typeof tab, string, LucideIcon]> = [["modules", "Modules", LayoutGrid], ["apps", "Apps", Grid3x3], ["modes", "Modes", Layers], ["seq", "Sequences", Link2]];

  return (
    <div onClick={close} style={{ position: "absolute", inset: 0, display: "flex", justifyContent: "flex-end", zIndex: 50, background: "#0009" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: 580, height: "100%", display: "flex", flexDirection: "column", background: BG, borderLeft: "1px solid " + BORDER }}>
        <div style={{ height: 56, padding: "0 20px", display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid " + BORDER }}>
          <h2 style={{ fontSize: 18, fontWeight: 500, display: "flex", alignItems: "center", gap: 8 }}><Settings size={18} color={C9} />Settings</h2>
          <button onClick={close} style={{ ...iconBtn, color: TEXT }}><X size={18} /></button>
        </div>
        <div style={{ padding: "16px 20px 0", display: "flex", gap: 4 }}>
          {tabs.map(([k, l, Ic]) => (
            <button key={k} onClick={() => setTab(k)} style={tabBtn(tab === k)}><Ic size={14} />{l}</button>
          ))}
        </div>
        <div style={{ flex: 1, overflow: "auto", padding: "16px 20px" }}>
          {tab === "modules" && (
            <>
              {modules.map((m) => {
                const meta = MODULE_META[m.kind];
                const Ic = meta.icon;
                return (
                  <div key={m.id} style={card}>
                    <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
                      <div style={{ width: 40, height: 40, borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", background: m.color + "22", flexShrink: 0 }}><Ic size={20} style={{ color: m.color }} /></div>
                      <input value={m.name} onChange={(e) => updModule(m.id, { name: e.target.value })} style={{ flex: 1, fontWeight: 600, background: "transparent", outline: "none", border: "none", color: TEXT, fontSize: 15 }} />
                      <button onClick={() => delModule(m.id)} style={iconBtn}><Trash2 size={16} /></button>
                    </div>
                    <div style={{ display: "flex", gap: 16 }}>
                      <Field label="Type"><select value={m.kind} onChange={(e) => setModuleKind(m.id, e.target.value as ModuleKind)} style={sInput}>{moduleKindList.map((k) => <option key={k} value={k} style={{ background: PANEL }}>{MODULE_META[k].label}</option>)}</select></Field>
                      <Field label="Accent color"><div style={{ display: "flex", flexWrap: "wrap", gap: 6, paddingTop: 4 }}>{COLORS.map((c) => <button key={c} onClick={() => updModule(m.id, { color: c })} style={{ width: 20, height: 20, borderRadius: "50%", background: c, border: "none", cursor: "pointer", outline: m.color === c ? "2px solid " + TEXT : "none", outlineOffset: 1 }} />)}</div></Field>
                    </div>
                    {m.kind === "weather" && <div style={{ marginTop: 12 }}><Field label="Location — leave blank to auto-detect (IP)"><input value={m.config?.location || ""} placeholder="Auto · or e.g. Amarillo, TX" onChange={(e) => updModuleConfig(m.id, "location", e.target.value)} style={sInput} /></Field></div>}
                    {m.kind === "vlr" && <div style={{ marginTop: 12 }}><Field label="Event filter — blank = all live matches"><input value={m.config?.event || ""} placeholder="e.g. VCT, Champions, Masters" onChange={(e) => updModuleConfig(m.id, "event", e.target.value)} style={sInput} /></Field></div>}
                    {m.kind === "clock" && <div style={{ marginTop: 12 }}><Field label="Time format"><select value={m.config?.format || "12"} onChange={(e) => updModuleConfig(m.id, "format", e.target.value)} style={sInput}><option value="12" style={{ background: PANEL }}>12-hour</option><option value="24" style={{ background: PANEL }}>24-hour</option></select></Field></div>}
                    {m.kind === "appLauncher" && <div style={{ marginTop: 12, fontSize: 12, color: MUTED }}>Shows all apps from the Apps tab — click an icon to launch.</div>}
                  </div>
                );
              })}
              <AddBtn onClick={addModule}>Add module</AddBtn>
            </>
          )}
          {tab === "apps" && (
            <>
              {apps.map((app) => {
                const Ic = iconFor(app.iconKey);
                return (
                  <div key={app.id} style={card}>
                    <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
                      <div style={{ width: 40, height: 40, borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", background: app.color + "22", flexShrink: 0 }}><Ic size={20} style={{ color: app.color }} /></div>
                      <input value={app.name} onChange={(e) => updApp(app.id, { name: e.target.value })} style={{ flex: 1, fontWeight: 600, background: "transparent", outline: "none", border: "none", color: TEXT, fontSize: 15 }} />
                      <button onClick={() => delApp(app.id)} style={iconBtn}><Trash2 size={16} /></button>
                    </div>
                    <Field label="Executable path"><input value={app.exePath} onChange={(e) => updApp(app.id, { exePath: e.target.value })} style={sInput} /></Field>
                    <div style={{ display: "flex", gap: 16, marginTop: 12 }}>
                      <Field label="Icon"><select value={app.iconKey} onChange={(e) => updApp(app.id, { iconKey: e.target.value })} style={sInput}>{iconList.map((k) => <option key={k} value={k} style={{ background: PANEL }}>{k}</option>)}</select></Field>
                      <Field label="Color"><div style={{ display: "flex", flexWrap: "wrap", gap: 6, paddingTop: 4 }}>{COLORS.map((c) => <button key={c} onClick={() => updApp(app.id, { color: c })} style={{ width: 20, height: 20, borderRadius: "50%", background: c, border: "none", cursor: "pointer", outline: app.color === c ? "2px solid " + TEXT : "none", outlineOffset: 1 }} />)}</div></Field>
                    </div>
                    <div style={{ marginTop: 12 }}>
                      <Field label="Tags — drive mode membership">
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                          {app.tags.map((t) => <span key={t} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, padding: "4px 8px", borderRadius: 999, background: PANEL2 }}>{t}<button onClick={() => rmTag(app.id, t)} style={iconBtn}><X size={10} /></button></span>)}
                          <input placeholder="+ tag" onKeyDown={(e) => { if (e.key === "Enter") { const el = e.target as HTMLInputElement; addTag(app.id, el.value); el.value = ""; } }} style={{ fontSize: 12, padding: "4px 8px", width: 80, borderRadius: 999, outline: "none", background: PANEL2, color: TEXT, border: "none" }} />
                        </div>
                      </Field>
                    </div>
                  </div>
                );
              })}
              <AddBtn onClick={addApp}>Add app</AddBtn>
            </>
          )}
          {tab === "modes" && (
            <>
              {modes.map((m) => {
                const Ic = iconFor(m.icon);
                return (
                  <div key={m.id} style={card}>
                    <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
                      <div style={{ width: 40, height: 40, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", background: "radial-gradient(circle at 30% 30%, " + m.color + ", " + m.color + "aa)", flexShrink: 0 }}><Ic size={20} color="#fff" /></div>
                      <input value={m.name} onChange={(e) => updMode(m.id, { name: e.target.value })} style={{ flex: 1, fontWeight: 600, background: "transparent", outline: "none", border: "none", color: TEXT, fontSize: 15 }} />
                      <button onClick={() => delMode(m.id)} style={iconBtn}><Trash2 size={16} /></button>
                    </div>
                    <div style={{ display: "flex", gap: 16 }}>
                      <Field label="Icon"><select value={m.icon} onChange={(e) => updMode(m.id, { icon: e.target.value })} style={sInput}>{iconList.map((k) => <option key={k} style={{ background: PANEL }}>{k}</option>)}</select></Field>
                      <Field label="Color"><div style={{ display: "flex", flexWrap: "wrap", gap: 6, paddingTop: 4 }}>{COLORS.map((c) => <button key={c} onClick={() => updMode(m.id, { color: c })} style={{ width: 20, height: 20, borderRadius: "50%", background: c, border: "none", cursor: "pointer", outline: m.color === c ? "2px solid " + TEXT : "none", outlineOffset: 1 }} />)}</div></Field>
                    </div>
                    <div style={{ marginTop: 12 }}><Field label="Show apps with these tags (comma-separated)"><input value={m.tags.join(", ")} onChange={(e) => updMode(m.id, { tags: e.target.value.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean) })} style={sInput} /></Field></div>
                  </div>
                );
              })}
              <AddBtn onClick={addMode}>Add mode</AddBtn>
            </>
          )}
          {tab === "seq" && (
            <>
              {sequences.map((s) => {
                const SeqIc = iconFor(s.iconKey || "Zap");
                return (
                <div key={s.id} style={card}>
                  <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
                    <div style={{ position: "relative", width: 40, height: 40, borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", background: s.color + "22", flexShrink: 0 }}>
                      <SeqIc size={20} style={{ color: s.color }} />
                      <span style={{ position: "absolute", right: -3, bottom: -3, width: 16, height: 16, borderRadius: "50%", background: s.color, display: "flex", alignItems: "center", justifyContent: "center", border: "2px solid " + PANEL }}><Play size={7} color="#fff" /></span>
                    </div>
                    <input value={s.name} onChange={(e) => updSeq(s.id, { name: e.target.value })} style={{ flex: 1, fontWeight: 600, background: "transparent", outline: "none", border: "none", color: TEXT, fontSize: 15 }} />
                    <button onClick={() => delSeq(s.id)} style={iconBtn}><Trash2 size={16} /></button>
                  </div>
                  <div style={{ display: "flex", gap: 16, marginBottom: 12 }}>
                    <Field label="Icon"><select value={s.iconKey || "Zap"} onChange={(e) => updSeq(s.id, { iconKey: e.target.value })} style={sInput}>{iconList.map((k) => <option key={k} value={k} style={{ background: PANEL }}>{k}</option>)}</select></Field>
                    <Field label="Color"><div style={{ display: "flex", flexWrap: "wrap", gap: 6, paddingTop: 4 }}>{COLORS.map((c) => <button key={c} onClick={() => updSeq(s.id, { color: c })} style={{ width: 20, height: 20, borderRadius: "50%", background: c, border: "none", cursor: "pointer", outline: s.color === c ? "2px solid " + TEXT : "none", outlineOffset: 1 }} />)}</div></Field>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {s.steps.map((step, i) => (
                      <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, borderRadius: 8, padding: "6px 12px", background: PANEL2 }}>
                        <span style={{ color: MUTED, width: 16 }}>{i + 1}</span>
                        <StepLabel step={step} apps={apps} />
                        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 4 }}>
                          <button onClick={() => moveStep(s.id, i, -1)} disabled={i === 0} style={{ ...iconBtn, opacity: i === 0 ? 0.3 : 1 }}>↑</button>
                          <button onClick={() => moveStep(s.id, i, 1)} disabled={i === s.steps.length - 1} style={{ ...iconBtn, opacity: i === s.steps.length - 1 ? 0.3 : 1 }}>↓</button>
                          <button onClick={() => rmStep(s.id, i)} style={iconBtn}><X size={13} /></button>
                        </div>
                      </div>
                    ))}
                    {!s.steps.length && <span style={{ fontSize: 12, color: MUTED }}>No steps yet — add one below.</span>}
                  </div>
                  <div style={{ marginTop: 12 }}><StepAdder apps={apps} onAdd={(step) => addStep(s.id, step)} /></div>
                </div>
                );
              })}
              <AddBtn onClick={addSeq}>Add sequence</AddBtn>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function StepLabel({ step, apps }: { step: SequenceStep; apps: AppItem[] }) {
  const name = (id: string): string => { const a = apps.find((x) => x.id === id); return a ? a.name : id; };
  const s: React.CSSProperties = { display: "flex", alignItems: "center", gap: 4 };
  if (step.type === "launch") return <span style={s}><Box size={12} />Launch <b style={{ fontWeight: 600 }}>{name(step.payload)}</b></span>;
  if (step.type === "url") return <span style={s}><Globe size={12} />Open <b style={{ fontWeight: 600, maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{step.payload}</b></span>;
  if (step.type === "focus") return <span style={s}><ChevronRight size={12} />Focus <b style={{ fontWeight: 600 }}>{name(step.payload)}</b></span>;
  if (step.type === "delay") return <span style={{ ...s, color: MUTED }}>Wait {step.payload}ms</span>;
  return null;
}

function StepAdder({ apps, onAdd }: { apps: AppItem[]; onAdd: (step: SequenceStep) => void }) {
  const [type, setType] = useState<StepType>("launch");
  const [val, setVal] = useState("");
  const submit = () => {
    if (type === "delay") { onAdd({ type: "delay", payload: Number(val) || 1000 }); setVal(""); }
    else if (val) { onAdd({ type, payload: val }); setVal(""); }
  };
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "center", paddingTop: 4 }}>
      <select value={type} onChange={(e) => { setType(e.target.value as StepType); setVal(""); }} style={{ ...sInput, width: 110 }}>
        <option value="launch" style={{ background: PANEL }}>Launch</option>
        <option value="url" style={{ background: PANEL }}>Open URL</option>
        <option value="focus" style={{ background: PANEL }}>Focus</option>
        <option value="delay" style={{ background: PANEL }}>Delay</option>
      </select>
      {type === "launch" || type === "focus" ? (
        <select value={val} onChange={(e) => setVal(e.target.value)} style={sInput}><option value="" style={{ background: PANEL }}>Select app…</option>{apps.map((a) => <option key={a.id} value={a.id} style={{ background: PANEL }}>{a.name}</option>)}</select>
      ) : (
        <input value={val} onChange={(e) => setVal(e.target.value)} placeholder={type === "url" ? "https://…" : "milliseconds"} style={sInput} />
      )}
      <button onClick={submit} style={{ padding: "6px 12px", borderRadius: 8, fontSize: 14, flexShrink: 0, fontWeight: 600, background: C9, color: "#06121a", border: "none", cursor: "pointer" }}>Add</button>
    </div>
  );
}

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (<label style={{ display: "block", flex: 1 }}><span style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: 1, display: "block", marginBottom: 4, color: MUTED }}>{label}</span>{children}</label>);
const AddBtn = ({ onClick, children }: { onClick: () => void; children: React.ReactNode }) => (<button onClick={onClick} style={{ width: "100%", padding: "12px 0", borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, fontSize: 14, border: "1px dashed " + BORDER, color: MUTED, background: "none", cursor: "pointer" }}><Plus size={16} />{children}</button>);
