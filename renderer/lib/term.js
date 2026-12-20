// One xterm.js view wired to one main-process PTY (pty:* channels). Used by Terminal, Canvas and Agents.
// createTerminal(el, { tool, cwd, args, title }) -> { id, tool, logId, ready, term, dispose(), focus(), fit(), onExit(cb), onTitle(cb), onSpawn(cb) }

const THEME = {
  background: '#00000000',
  foreground: '#e8ebf3',
  cursor: '#9ec1ff', cursorAccent: '#0b0d14',
  selectionBackground: 'rgba(122,168,255,.32)',
  scrollbarSliderBackground: 'rgba(255,255,255,.12)', scrollbarSliderHoverBackground: 'rgba(255,255,255,.22)', scrollbarSliderActiveBackground: 'rgba(255,255,255,.3)',
  black: '#1b1e28', red: '#ff7a90', green: '#8fe3a5', yellow: '#f5d58a', blue: '#7aa8ff', magenta: '#c9a2ff', cyan: '#7fdfe6', white: '#d9dde8',
  brightBlack: '#6b7186', brightRed: '#ff9aab', brightGreen: '#aef0c0', brightYellow: '#ffe4a6', brightBlue: '#a3c4ff', brightMagenta: '#dcc0ff', brightCyan: '#a6eef2', brightWhite: '#ffffff',
};
const NAMES = { claude: 'Claude Code', codex: 'Codex', agy: 'Antigravity', shell: 'PowerShell' };

// One listener for all terminals; output that arrives before a view knows its id is held briefly.
const handlers = new Map(); // ptyId -> { data(chunk), exit(code) }
const early = new Map();
let wired = false;
function wire() {
  if (wired || !window.os) return;
  wired = true;
  window.os.on('pty:data', (id, chunk) => {
    const h = handlers.get(id);
    if (h) h.data(chunk);
    else if ((early.get(id) || '').length < 65536) early.set(id, (early.get(id) || '') + chunk);
  });
  window.os.on('pty:exit', (id, code) => { handlers.get(id)?.exit(code); early.delete(id); });
}

// Every live view refits on window resize and on a DPI change (moving the window to another monitor): neither
// changes the element's CSS size, so its ResizeObserver alone would miss them.
const live = new Set();
let refitT = 0;
function refitAll() { clearTimeout(refitT); refitT = setTimeout(() => live.forEach((f) => f()), 60); }
let dprQuery = null;
function watchDpr() {
  dprQuery?.removeEventListener('change', watchDpr);
  dprQuery = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
  dprQuery.addEventListener('change', watchDpr, { once: true });
  refitAll();
}
window.addEventListener('resize', refitAll);
watchDpr();

const dim = (s) => `\x1b[2m${s}\x1b[0m`;

export function createTerminal(el, opts = {}) {
  wire();
  const tool = opts.tool || 'shell';
  const term = new window.Terminal({
    allowTransparency: true,
    fontFamily: '"Cascadia Code", "Cascadia Mono", Consolas, monospace',
    fontSize: 13, lineHeight: 1.15,
    cursorBlink: true, cursorStyle: 'bar',
    scrollback: 8000,
    theme: THEME,
    allowProposedApi: true,
  });
  const fitAddon = new window.FitAddon.FitAddon();
  term.loadAddon(fitAddon);
  el.classList.add('synx-term');
  term.open(el);

  const exitCbs = new Set();
  const titleCbs = new Set();
  const spawnCbs = new Set();
  let state = 'starting'; // starting | running | exited | missing
  let disposed = false;
  const api = { id: null, tool, ready: null };

  const doFit = () => {
    if (disposed || !el.offsetWidth || !el.offsetHeight) return; // hidden tab: keep the old size
    try { fitAddon.fit(); } catch { /* not laid out yet */ }
  };

  async function spawn() {
    state = 'starting';
    doFit();
    let res;
    try {
      res = await window.os.invoke('pty:spawn', { tool, cwd: opts.cwd, args: opts.args, cols: term.cols, rows: term.rows, title: opts.title });
    } catch (e) {
      res = { error: 'unavailable', tool, hint: 'The terminal service is not running (pty:spawn missing).' };
    }
    if (disposed) { if (res?.id) window.os.invoke('pty:kill', res.id).catch(() => {}); return; }
    if (!res || res.error) {
      state = 'missing';
      const name = NAMES[tool] || tool;
      term.write(`\r\n  \x1b[38;2;255;178;120m●\x1b[0m  ${res?.error === 'not-installed' ? `${name} is not installed` : `Could not start ${name}`}\r\n\r\n`);
      if (res?.hint) term.write(`     ${res.hint}\r\n\r\n`);
      term.write(dim('     Press Enter to try again.\r\n'));
      return;
    }
    api.id = res.id;
    api.logId = res.logId || null;
    state = 'running';
    handlers.set(res.id, {
      data: (chunk) => term.write(chunk),
      exit: (code) => {
        handlers.delete(res.id);
        api.id = null;
        state = 'exited';
        term.write(`\x1b[0m\r\n\r\n${dim(`  Process exited${code ? ` with code ${code}` : ''} - press Enter to restart`)}\r\n`);
        exitCbs.forEach((cb) => cb(code));
      },
    });
    if (early.has(res.id)) { term.write(early.get(res.id)); early.delete(res.id); }
    window.os.invoke('pty:resize', res.id, term.cols, term.rows).catch(() => {});
    spawnCbs.forEach((cb) => cb(res));
  }

  term.onData((d) => {
    if (state === 'running') window.os.invoke('pty:write', api.id, d).catch(() => {});
    else if ((state === 'exited' || state === 'missing') && d === '\r') { term.reset(); spawn(); }
  });
  // Dragging a divider fits on every frame; the PTY (and the TUI's full redraw) only needs the size it settles on.
  let sizeT = 0;
  term.onResize(() => { clearTimeout(sizeT); sizeT = setTimeout(() => { if (state === 'running') window.os.invoke('pty:resize', api.id, term.cols, term.rows).catch(() => {}); }, 80); });
  // ConPTY announces the executable path as the first title; only pass on titles the tool sets itself.
  term.onTitleChange((t) => { if (!/^[a-z]:\\.*\.(exe|cmd|bat)$/i.test(t.trim())) titleCbs.forEach((cb) => cb(t)); });

  // Copy on select; Ctrl+Shift+C / Ctrl+Shift+V; right-click pastes (Windows Terminal habit).
  term.onSelectionChange(() => { const s = term.getSelection(); if (s) navigator.clipboard.writeText(s).catch(() => {}); });
  const paste = () => navigator.clipboard.readText().then((t) => t && term.paste(t)).catch(() => {});
  term.attachCustomKeyEventHandler((e) => {
    if (e.type !== 'keydown' || !e.ctrlKey || !e.shiftKey) return true;
    if (e.code === 'KeyC') { const s = term.getSelection(); if (s) navigator.clipboard.writeText(s).catch(() => {}); return false; }
    if (e.code === 'KeyV') { e.preventDefault(); paste(); return false; }
    return true;
  });
  const onContext = (e) => { e.preventDefault(); if (term.hasSelection()) term.clearSelection(); else paste(); };
  el.addEventListener('contextmenu', onContext);

  // Fit on the next frame, and once more after the size settles (a resize drag reports intermediate sizes).
  let raf = 0, settleT = 0;
  const fitSoon = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(doFit); clearTimeout(settleT); settleT = setTimeout(doFit, 150); };
  const ro = new ResizeObserver(fitSoon);
  ro.observe(el);
  live.add(fitSoon);

  api.ready = spawn();
  api.focus = () => term.focus();
  api.fit = doFit;
  api.term = term;
  api.onExit = (cb) => (exitCbs.add(cb), () => exitCbs.delete(cb));
  api.onTitle = (cb) => (titleCbs.add(cb), () => titleCbs.delete(cb));
  api.onSpawn = (cb) => (spawnCbs.add(cb), () => spawnCbs.delete(cb));
  api.dispose = () => {
    if (disposed) return;
    disposed = true;
    if (api.id != null) { handlers.delete(api.id); window.os.invoke('pty:kill', api.id).catch(() => {}); }
    ro.disconnect();
    live.delete(fitSoon);
    cancelAnimationFrame(raf); clearTimeout(settleT); clearTimeout(sizeT);
    el.removeEventListener('contextmenu', onContext);
    term.dispose();
    exitCbs.clear(); titleCbs.clear(); spawnCbs.clear();
  };
  return api;
}
