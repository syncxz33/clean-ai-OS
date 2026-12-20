// Files IPC: workspaces list, directory listing, open/reveal, quick places.
const fs = require('fs');
const path = require('path');
const os = require('os');

// Projects folder scanned for workspaces; the user picks another one in Settings > Tools.
const DEFAULT_ROOT = path.join(os.homedir(), 'Projects');
// Windows' legacy compatibility junctions (hidden+system in Explorer; listing them is access-denied).
const LEGACY = new Set(['application data', 'cookies', 'local settings', 'my documents', 'nethood', 'printhood', 'recent', 'sendto', 'start menu', 'templates', 'my music', 'my pictures', 'my videos']);
const SYS_FILE = /^(ntuser\.|desktop\.ini$|thumbs\.db$|\$recycle\.bin$|system volume information$)/i;

// Async so a huge folder never stalls the main process (terminal output flows through it too).
async function listDir(dir) {
  const entries = await fs.promises.readdir(dir, { withFileTypes: true });
  const out = await Promise.all(entries.map(async (e) => {
    const p = path.join(dir, e.name);
    const ext = path.extname(e.name).slice(1).toLowerCase();
    const hidden = e.name.startsWith('.') || SYS_FILE.test(e.name) || (e.isSymbolicLink() && LEGACY.has(e.name.toLowerCase()));
    try {
      const st = await fs.promises.stat(p);
      const isDir = st.isDirectory();
      return { name: e.name, path: p, dir: isDir, size: isDir ? 0 : st.size, mtime: st.mtimeMs, ext: isDir ? '' : ext, hidden };
    } catch { return { name: e.name, path: p, dir: e.isDirectory(), size: 0, mtime: 0, ext, hidden, denied: true }; }
  }));
  return out.sort((a, b) => (b.dir - a.dir) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
}

async function workspaces(root = DEFAULT_ROOT) {
  try {
    return (await listDir(root)).filter((e) => e.dir && !e.hidden && !e.denied)
      .sort((a, b) => b.mtime - a.mtime).map(({ name, path }) => ({ name, path }));
  } catch { return []; }
}

function quick() {
  const h = os.homedir();
  return [['Home', h], ['Desktop', 'Desktop'], ['Documents', 'Documents'], ['Downloads', 'Downloads'], ['Videos', 'Videos'], ['Pictures', 'Pictures']]
    .map(([name, p]) => ({ name, path: path.isAbsolute(p) ? p : path.join(h, p) })).filter((q) => fs.existsSync(q.path));
}

// Renderer sends plain strings; refuse anything else or relative paths (openPath would resolve them against the app's cwd).
const abs = (p) => { if (typeof p !== 'string' || !path.isAbsolute(p)) throw new Error('expected an absolute path'); return path.normalize(p); };

exports.listDir = listDir;
exports.workspaces = workspaces;
exports.quick = quick;
exports.abs = abs;
exports.register = ({ ipcMain }) => {
  const { shell } = require('electron');
  ipcMain.handle('fs:workspaces', (_e, root) => workspaces(root ? abs(root) : DEFAULT_ROOT));
  ipcMain.handle('fs:defaultRoot', () => DEFAULT_ROOT);
  ipcMain.handle('fs:list', (_e, dir) => listDir(abs(dir)));
  ipcMain.handle('fs:open', (_e, p) => shell.openPath(abs(p))); // '' on success, else Windows' error text
  ipcMain.handle('fs:reveal', (_e, p) => { shell.showItemInFolder(abs(p)); return true; });
  ipcMain.handle('fs:quick', () => quick());
};
