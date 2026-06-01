import { app, BrowserWindow, session, ipcMain } from 'electron';
import path from 'node:path';
import started from 'electron-squirrel-startup';
import { fetchWeather, fetchVlr } from './dataServices';

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (started) {
  app.quit();
}

// Content-Security-Policy. Applied only in packaged builds: the Vite dev server
// needs inline scripts + a websocket for HMR/Fast-Refresh, so a strict CSP would
// break the design-iteration loop. PHASE 2: tighten as the real surface settles.
const applyProductionCSP = () => {
  if (!app.isPackaged) return;
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:;",
        ],
      },
    });
  });
};

const createWindow = () => {
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 940,
    minHeight: 640,
    backgroundColor: '#16181d', // matches the renderer BG so there is no white flash
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      // ---- SECURITY BASELINE (day one) ----
      contextIsolation: true, // renderer + preload run in isolated worlds
      nodeIntegration: false, // no Node globals in the renderer
      sandbox: true, // renderer runs in an OS sandbox
      // OS access is funnelled exclusively through the typed contextBridge in
      // preload.ts (window.dashboardAPI). The renderer never touches Node/Electron.
    },
  });

  // Avoid a blank/white flash: reveal only once the first paint is ready.
  mainWindow.once('ready-to-show', () => mainWindow.show());

  // and load the index.html of the app.
  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
    );
  }

  // DevTools open during the design phase; remove or gate behind a flag later.
  mainWindow.webContents.openDevTools({ mode: 'detach' });
};

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Module-data IPC handlers (the real network fetches live in the main process).
// These back window.dashboardAPI.getWeather / getVlr via the preload bridge.
ipcMain.handle('dashboard:getWeather', (_e, query?: string) => fetchWeather(query));
ipcMain.handle('dashboard:getVlr', () => fetchVlr());

// Some APIs can only be used after this event occurs.
app.on('ready', () => {
  applyProductionCSP();
  createWindow();
});

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  // On OS X it's common to re-create a window in the app when the
  // dock icon is clicked and there are no other windows open.
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

// ===> ELECTRON HOOK <===  PHASE 2: register ipcMain.handle(...) here for each
// DashboardAPI method (launch / openURL / focus / process watcher / pickExe /
// pickIcon / loadState / saveState) and back them with the real OS modules.
// For the design phase there is intentionally no OS code in the main process.
