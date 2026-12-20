// Real PTYs for the Terminal app: PowerShell and the official `claude` / `codex` / `agy` CLIs signed in with the user's own subscription.
// Every AI session's output is mirrored as plain text to brain/terminals/<logId>.log so the other AIs can read it.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

// Keys that would make the CLIs bill an API account instead of the user's subscription sign-in.
const API_KEY_VARS = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY'];
const TOOLS = ['claude', 'codex', 'agy', 'shell'];
const AI = new Set(['claude', 'codex', 'agy']);
const LOG_MAX = 200 * 1024; // chars of plain text kept per log (the tail)
const LOG_KEEP = 30; // newest logs kept in brain/terminals

const HINTS = {
  claude: 'Install Claude Code:  irm https://claude.ai/install.ps1 | iex   then sign in with /login (Claude Pro/Max).',
  codex: 'Install Codex:  npm install -g @openai/codex   then choose "Sign in with ChatGPT".',
  agy: 'Install Antigravity from https://antigravity.google  then sign in with your Google account.',
  shell: 'PowerShell was not found on PATH.',
};
const NAMES = { claude: 'Claude', codex: 'Codex', agy: 'Antigravity', shell: 'Shell' };

function childEnv(env = process.env) {
  const out = { ...env, TERM: 'xterm-256color', COLORTERM: 'truecolor' };
  // Windows env keys are case-insensitive, so match any casing.
  for (const k of Object.keys(out)) if (API_KEY_VARS.includes(k.toUpperCase())) delete out[k];
  return out;
}

// First runnable match from `where.exe` (it also lists the extensionless sh shim npm installs, which Windows can't run).
function which(name) {
  try {
    const hits = execFileSync('where.exe', [name], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).split(/\r?\n/).filter(Boolean);
    return hits.find((p) => /\.(exe|cmd|bat|com)$/i.test(p)) || null;
  } catch { return null; }
}
const existing = (p) => (fs.existsSync(p) ? p : null);

function resolveTool(tool) {
  if (tool === 'shell') return which('pwsh') || which('powershell') || path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  if (tool === 'claude') return which('claude') || existing(path.join(os.homedir(), '.local', 'bin', 'claude.exe'));
  if (tool === 'codex') return which('codex');
  if (tool === 'agy') return which('agy') || existing(path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'agy', 'bin', 'agy.exe'));
  return null;
}

// shortcut: args are wrapped in quotes with embedded quotes dropped and line breaks flattened (cmd.exe ends the
// command at a newline); fine for flags/prompts, upgrade if args ever need literal quotes or %.
const q = (a) => `"${String(a).replace(/"/g, '').replace(/[\r\n]+/g, ' ')}"`;

// -> [file, args] for node-pty. .cmd/.bat shims must go through cmd.exe; args as a raw string so cmd's /s quoting rule holds.
function spawnArgs(resolved, args = []) {
  if (/\.(cmd|bat)$/i.test(resolved)) {
    return [process.env.ComSpec || 'cmd.exe', `/d /s /c "${[resolved, ...args].map(q).join(' ')}"`];
  }
  if (/powershell\.exe$|pwsh\.exe$/i.test(resolved) && !args.length) return [resolved, ['-NoLogo']];
  return [resolved, args.map(String)];
}

function safeCwd(cwd) {
  try { if (cwd && fs.statSync(cwd).isDirectory()) return cwd; } catch { /* fall through */ }
  return os.homedir();
}

// ---------- plain-text mirror ----------
// One complete escape sequence at the start of a string: CSI, OSC (BEL or ST), DCS/APC/PM/SOS strings, charset, 2-byte.
const ESC_SEQ = /^\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[P_^X][^\x1b]*\x1b\\|[()*+][0-~]|[ -/]*[0-9:;<=>?@A-OQ-WYZ\\`a-~])/;
const ESC_ALL = new RegExp(ESC_SEQ.source.slice(1), 'g');
// shortcut: strips escapes and treats cursor moves as line breaks instead of emulating a screen, so full-screen
// redraws (the CLIs' input box, spinners) leave some repeated lines; use @xterm/headless if the logs need to be exact.
function plain(raw) {
  return raw
    .replace(/\x1b\[\d*(?:;\d*)?[HfABEF]/g, '\n') // cursor positioning starts a new line of visible text
    .replace(/\x1b\[\d*[CG]/g, ' ')
    .replace(ESC_ALL, '')
    .replace(/\r+\n/g, '\n').replace(/\r/g, '\n')
    .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n');
}
// Splits raw output into [complete, carry] so an escape sequence cut between two chunks is stripped whole next time.
function splitTail(raw) {
  const i = raw.lastIndexOf('\x1b');
  if (i < 0 || raw.length - i > 256 || ESC_SEQ.test(raw.slice(i))) return [raw, ''];
  return [raw.slice(0, i), raw.slice(i)];
}
// Keeps the last `max` chars, cut at a line start.
function tail(text, max = LOG_MAX) {
  if (text.length <= max) return text;
  const cut = text.slice(-max);
  const nl = cut.indexOf('\n');
  return nl >= 0 && nl < 4096 ? cut.slice(nl + 1) : cut;
}
// Deletes all but the `keep` newest *.log files in dir; returns the removed names.
function pruneLogs(dir, keep = LOG_KEEP) {
  let files;
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.log')); } catch { return []; }
  const dated = files.map((f) => { try { return [f, fs.statSync(path.join(dir, f)).mtimeMs]; } catch { return [f, 0]; } });
  const old = dated.sort((a, b) => b[1] - a[1]).slice(keep).map(([f]) => f);
  for (const f of old) try { fs.unlinkSync(path.join(dir, f)); } catch { /* in use or gone */ }
  return old;
}

function register({ ipcMain, app, send, getWindow }) {
  const pty = require('@lydell/node-pty');
  let brain = null;
  try { brain = require('./brain'); brain.ensure(); } catch (e) { console.error('[pty] brain unavailable, terminal logs off:', e.message); }
  const sessions = new Map(); // id -> { proc, info, log }
  const pending = new Map(); // id -> buffered output not yet sent
  let nextId = 1;
  let timer = null;

  const flush = () => {
    timer = null;
    for (const [id, chunk] of pending) send('pty:data', id, chunk);
    pending.clear();
  };

  // Log mirror: raw output collects in log.raw and is stripped + written at most every 1.5 s.
  function writeLog(log, final) {
    clearTimeout(log.timer);
    log.timer = null;
    if (log.closed) return;
    if (final) log.closed = true; // output after a kill must not rewrite the log without its "[session ended]" line
    const [done, carry] = final ? [log.raw, ''] : splitTail(log.raw);
    log.raw = carry;
    log.text = tail(brain.redact ? brain.redact(log.text + plain(done)) : log.text + plain(done)); // whole text, so a secret split across chunks is still caught
    const body = `${log.head}${log.text}${final ? `\n[session ended ${new Date().toISOString()}${final === true ? '' : `, ${final}`}]\n` : ''}`;
    fs.promises.writeFile(log.file, body).then(() => { if (final || !log.told) { log.told = true; brain.notify?.(); } }).catch(() => { /* brain folder gone: skip this write */ });
  }
  function startLog(info) {
    if (!brain || !AI.has(info.tool)) return null;
    try {
      const logId = `${info.tool}-${Date.now().toString(36)}-${info.id}`;
      const log = { file: brain.fileFor('terminal', logId), raw: '', text: '', timer: null,
        head: `# ${NAMES[info.tool]} terminal\n# folder: ${info.cwd}\n# started: ${new Date(info.startedAt).toISOString()}\n# Plain-text mirror of the session (last ~200 KB), written by Your Personal OS.\n\n` };
      info.logId = logId;
      pruneLogs(path.dirname(log.file), LOG_KEEP - 1);
      return log;
    } catch (e) { console.error('[pty] log start failed:', e.message); return null; }
  }

  // A reload or renderer crash drops every view, so its PTYs would run on unseen. The window does not exist yet
  // when register() runs, so hook its webContents on the first spawn.
  let hooked = false;
  const killAll = () => {
    for (const s of sessions.values()) { if (s.log) writeLog(s.log, 'closed'); try { s.proc.kill(); } catch { /* already gone */ } }
    sessions.clear();
  };

  ipcMain.handle('pty:spawn', (e, opts = {}) => {
    if (!hooked && e?.sender) { hooked = true; e.sender.on('did-navigate', killAll); e.sender.on('render-process-gone', killAll); }
    const tool = TOOLS.includes(opts.tool) ? opts.tool : 'shell';
    const resolved = resolveTool(tool);
    if (!resolved) return { error: 'not-installed', tool, hint: HINTS[tool] };
    const cwd = safeCwd(opts.cwd);
    const args = Array.isArray(opts.args) ? opts.args : [];
    const [file, argv] = spawnArgs(resolved, args);
    let proc;
    try {
      proc = pty.spawn(file, argv, {
        name: 'xterm-256color', cwd, env: childEnv(),
        cols: Math.max(2, opts.cols | 0 || 100), rows: Math.max(2, opts.rows | 0 || 30),
      });
    } catch (err) {
      return { error: 'spawn-failed', tool, hint: String(err.message || err) };
    }
    const id = nextId++;
    const title = opts.title || `${NAMES[tool]} · ${path.basename(cwd) || cwd}`;
    const info = { id, tool, cwd, args, title, startedAt: Date.now() };
    const log = startLog(info);
    sessions.set(id, { proc, info, log });
    proc.onData((d) => {
      if (!sessions.has(id)) return; // killed: drop the last bytes instead of sending them to a view that is gone
      pending.set(id, (pending.get(id) || '') + d);
      if (!timer) timer = setTimeout(flush, 16);
      if (log) { log.raw += d; log.timer ??= setTimeout(() => writeLog(log), 1500); }
    });
    proc.onExit(({ exitCode }) => {
      if (!sessions.has(id)) return; // killed: pty:kill / killAll already closed the log
      if (log) writeLog(log, `exit code ${exitCode}`);
      sessions.delete(id);
      flush(); // last output before the exit notice
      send('pty:exit', id, exitCode);
    });
    return { id, title, logId: info.logId || null };
  });

  ipcMain.handle('pty:write', (_e, id, data) => { sessions.get(id)?.proc.write(String(data)); });
  ipcMain.handle('pty:resize', (_e, id, cols, rows) => {
    if (cols > 1 && rows > 1) try { sessions.get(id)?.proc.resize(cols | 0, rows | 0); } catch { /* exited */ }
  });
  ipcMain.handle('pty:kill', (_e, id) => {
    const s = sessions.get(id);
    if (!s) return false;
    sessions.delete(id);
    if (s.log) writeLog(s.log, 'closed');
    try { s.proc.kill(); } catch { /* already gone */ }
    return true;
  });
  ipcMain.handle('pty:list', () => [...sessions.values()].map((s) => s.info));

  app.on('will-quit', killAll);
}

module.exports = { register, childEnv, resolveTool, spawnArgs, safeCwd, plain, splitTail, tail, pruneLogs };
