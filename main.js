// synxmzOS main process: one frameless acrylic window; every file in main/ registers its own IPC handlers.
const { app, BrowserWindow, ipcMain, screen, protocol } = require('electron');
const path = require('path');
const fs = require('fs');

const { SCHEME: wallpaperScheme } = require('./main/wallpaper');
protocol.registerSchemesAsPrivileged([{ scheme: wallpaperScheme, privileges: { standard: true, secure: true, stream: true } }]);

let win;

function send(channel, ...args) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args);
}

// Which monitor the OS lives on: saved choice (settings.display = display id), else the 2nd monitor, else primary.
function pickDisplay() {
  const all = screen.getAllDisplays();
  let saved = null;
  try { saved = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'store.json'), 'utf8'))['settings.display']; } catch { /* first run */ }
  const primary = screen.getPrimaryDisplay();
  return all.find((d) => d.id === saved) || all.find((d) => d.id !== primary.id) || primary;
}

function boundsOn(display) {
  const { workArea: w } = display;
  return {
    x: w.x + 20, y: w.y + 20,
    width: Math.min(1600, w.width - 40), height: Math.min(980, w.height - 40),
  };
}

function createWindow() {
  const display = pickDisplay();
  win = new BrowserWindow({
    ...boundsOn(display),
    minWidth: 980, minHeight: 620,
    frame: false,
    backgroundColor: '#00000000',
    backgroundMaterial: 'acrylic', // Windows 11 blur of whatever is behind: the Wallpaper Engine desktop
    title: 'synxmzOS',
    icon: path.join(__dirname, 'renderer', 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'), { query: { app: process.env.SYNX_APP || 'home' } });
  // Dev self-check: SYNX_SHOT=out.png [SYNX_APP=usage] npm start -> saves a screenshot of that app and quits.
  if (process.env.SYNX_SHOT) {
    win.webContents.on('console-message', (e) => e.level !== 'info' && e.level !== 'debug' && console.log('[renderer]', e.message));
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      fs.writeFileSync(process.env.SYNX_SHOT, (await win.webContents.capturePage()).toPNG());
      app.quit();
    }, Number(process.env.SYNX_WAIT || 4000)));
  }
  if (display.workArea.width <= 1920) win.maximize(); // fill a 1080p second monitor
  win.on('maximize', () => send('win:state', { maximized: true }));
  win.on('unmaximize', () => send('win:state', { maximized: false }));
}

ipcMain.handle('win:min', () => win.minimize());
ipcMain.handle('win:max', () => (win.isMaximized() ? win.unmaximize() : win.maximize()));
ipcMain.handle('win:close', () => win.close());
ipcMain.handle('win:devtools', () => win.webContents.toggleDevTools());
ipcMain.handle('win:displays', () => {
  const primary = screen.getPrimaryDisplay().id;
  const current = screen.getDisplayMatching(win.getBounds()).id;
  return screen.getAllDisplays().map((d, i) => ({
    id: d.id, index: i + 1, primary: d.id === primary, current: d.id === current,
    width: d.size.width, height: d.size.height, label: d.label || `Monitor ${i + 1}`,
  }));
});
// Moves the window; the renderer saves the choice as settings.display so it opens there next time.
ipcMain.handle('win:moveTo', (_e, id) => {
  const d = screen.getAllDisplays().find((x) => x.id === id);
  if (!d) return false;
  const wasMax = win.isMaximized();
  if (wasMax) win.unmaximize();
  win.setBounds(boundsOn(d));
  if (wasMax || d.workArea.width <= 1920) win.maximize();
  return true;
});

app.whenReady().then(() => {
  const ctx = { ipcMain, app, send, getWindow: () => win };
  for (const f of fs.readdirSync(path.join(__dirname, 'main')).filter((f) => f.endsWith('.js'))) {
    try {
      const module = require(path.join(__dirname, 'main', f));
      if (typeof module.register === 'function') module.register(ctx);
    } catch (e) {
      console.error(`[synxmzOS] failed to load main/${f}:`, e);
    }
  }
  createWindow();
});

app.on('window-all-closed', () => app.quit());
