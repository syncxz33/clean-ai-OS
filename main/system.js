// System IPC: live CPU/RAM stats, app/runtime info, installed AI CLI versions, folder details, window material.
const os = require('os');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

// CPU busy fraction between two os.cpus() snapshots (0..1).
function cpuBusy(prev, next) {
  let idle = 0, total = 0;
  next.forEach((c, i) => {
    const p = prev[i];
    if (!p) return;
    for (const k of Object.keys(c.times)) total += c.times[k] - p.times[k];
    idle += c.times.idle - p.times.idle;
  });
  return total > 0 ? Math.min(1, Math.max(0, 1 - idle / total)) : 0;
}

// First "x.y.z" in a CLI's --version output.
function parseVersion(out) {
  const m = String(out || '').match(/\d+\.\d+\.\d+[\w.-]*/);
  return m ? m[0] : null;
}

// Branch name from the text of .git/HEAD (detached head -> short sha).
function gitBranch(head) {
  const s = String(head || '').trim();
  const m = s.match(/^ref:\s*refs\/heads\/(.+)$/);
  return m ? m[1] : s ? s.slice(0, 7) : null;
}

const MARKERS = [['package.json', 'node'], ['pyproject.toml', 'python'], ['requirements.txt', 'python'], ['Cargo.toml', 'rust'],
  ['go.mod', 'go'], ['default.project.json', 'roblox'], ['CLAUDE.md', 'claude'], ['AGENTS.md', 'agents'], ['index.html', 'web']];

function pathInfo(p) {
  const out = { path: p, exists: false, mtime: 0, entries: 0, git: null, kinds: [] };
  try {
    const st = fs.statSync(p);
    out.exists = true;
    out.mtime = st.mtimeMs;
    if (!st.isDirectory()) return out;
    const names = fs.readdirSync(p);
    out.entries = names.length;
    // Newest direct child counts as "last modified": editing a file inside doesn't bump the folder's own mtime.
    for (const n of names.slice(0, 400)) {
      try { out.mtime = Math.max(out.mtime, fs.statSync(path.join(p, n)).mtimeMs); } catch { /* locked file */ }
    }
    if (names.includes('.git')) {
      try { out.git = gitBranch(fs.readFileSync(path.join(p, '.git', 'HEAD'), 'utf8')); } catch { out.git = '?'; }
    }
    out.kinds = [...new Set(MARKERS.filter(([f]) => names.includes(f)).map(([, k]) => k))];
  } catch { /* missing or denied */ }
  return out;
}

const TOOLS = { claude: 'claude', codex: 'codex', agy: 'agy' };

// Same env the terminals get: API keys stripped so a version probe can never see or pass them on.
const { childEnv } = require('./pty.js');

function run(file, args) {
  return new Promise((resolve) => {
    execFile(file, args, { timeout: 15000, windowsHide: true, env: childEnv(), cwd: os.tmpdir() }, (err, stdout, stderr) => resolve({ err, out: `${stdout}${stderr}` }));
  });
}

// `where` also lists npm's extensionless sh shim, which Windows can't run; show the runnable one.
function pickPath(whereOut) {
  const hits = String(whereOut || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  return hits.find((p) => /\.(exe|cmd|bat|com)$/i.test(p)) || hits[0] || null;
}

// npm CLIs are .cmd shims on Windows, so go through cmd.exe; the tool name comes from the fixed TOOLS map, never user input.
async function toolInfo(id) {
  const cmd = process.env.ComSpec || 'cmd.exe';
  const [ver, where] = await Promise.all([run(cmd, ['/d', '/c', TOOLS[id], '--version']), run('where.exe', [TOOLS[id]])]);
  const version = ver.err ? null : parseVersion(ver.out);
  return { id, installed: !!version, version, path: where.err ? null : pickPath(where.out) };
}

exports.cpuBusy = cpuBusy;
exports.parseVersion = parseVersion;
exports.gitBranch = gitBranch;
exports.pathInfo = pathInfo;
exports.pickPath = pickPath;

exports.register = ({ ipcMain, app, getWindow }) => {
  let prev = os.cpus();
  let busy = 0;
  const started = Date.now();

  ipcMain.handle('system:stats', () => {
    const next = os.cpus();
    if (next.length === prev.length) {
      const b = cpuBusy(prev, next);
      // Two calls within a few ms give a meaningless sample; keep the last real one.
      if (next.reduce((s, c, i) => s + c.times.idle - prev[i].times.idle, 0) > 0) busy = b;
    }
    prev = next;
    return {
      cpu: busy, cores: next.length, cpuModel: (next[0]?.model || '').replace(/\s+/g, ' ').trim(),
      memUsed: os.totalmem() - os.freemem(), memTotal: os.totalmem(),
      uptime: os.uptime(), appUptime: (Date.now() - started) / 1000,
      host: os.hostname(), user: os.userInfo().username, release: os.release(), arch: os.arch(),
    };
  });

  ipcMain.handle('system:info', () => ({
    app: app.getVersion(), name: app.getName(),
    electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node, v8: process.versions.v8,
    userData: app.getPath('userData'), os: `${os.version?.() || os.type()} (${os.release()})`, arch: os.arch(), host: os.hostname(),
  }));

  ipcMain.handle('system:tools', () => Promise.all(Object.keys(TOOLS).map(toolInfo)));

  ipcMain.handle('system:pathInfo', (_e, paths) =>
    (Array.isArray(paths) ? paths : []).slice(0, 200).map((p) => pathInfo(String(p))));

  ipcMain.handle('system:material', (_e, m) => {
    if (!['acrylic', 'mica', 'tabbed', 'none'].includes(m)) return false;
    getWindow()?.setBackgroundMaterial(m);
    return true;
  });
};
