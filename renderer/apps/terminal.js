// Terminal: a tiled multi-AI workspace. A binary split tree of panes, each a real PTY running Claude Code, Codex,
// Antigravity or PowerShell (renderer/lib/term.js), side by side and resizable on one screen.
import { createTerminal } from '../lib/term.js';
import { avatar, ICONS } from '../shell.js';

const svg = (d, w = 14) => `<svg viewBox="0 0 24 24" width="${w}" height="${w}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const TOOLS = {
  claude: { name: 'Claude Code', note: 'Claude Pro / Max' },
  codex: { name: 'Codex', note: 'ChatGPT sign-in' },
  agy: { name: 'Antigravity', note: 'Google sign-in' },
  shell: { name: 'PowerShell', note: 'Local shell' },
};
const ORDER = ['claude', 'codex', 'agy', 'shell'];
const av = (tool, size = 'sm') => avatar(tool, `${size} tm-av`); // the shared AI avatar (DESIGN.md)
const I = {
  app: ICONS.terminal,
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  send: svg('<path d="M21 3 3 10.5l7.2 2.9L13 21z"/><path d="m10.2 13.4 4.6-4.6"/>'),
  splitR: svg('<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M12 4.5v15"/>'),
  splitD: svg('<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M3.5 12h17"/>'),
  max: svg('<path d="M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5"/>'),
  restore: svg('<path d="M19 10h-5V5M5 14h5v5M14 10l6-6M10 14l-6 6"/>'),
  close: svg('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>'),
};
const box = (d) => svg(`<rect x="3.5" y="4.5" width="17" height="15" rx="2"/>${d}`, 16);
// Layout presets: slot count and the tree they build from pane keys.
const L = (key) => ({ key });
const PRESETS = {
  1: { title: 'One pane', icon: box(''), build: (k) => L(k[0]) },
  2: { title: 'Two columns', icon: box('<path d="M12 4.5v15"/>'), build: (k) => ({ dir: 'row', ratio: 0.5, a: L(k[0]), b: L(k[1]) }) },
  3: { title: 'Three columns', icon: box('<path d="M9.2 4.5v15M14.8 4.5v15"/>'), build: (k) => ({ dir: 'row', ratio: 1 / 3, a: L(k[0]), b: { dir: 'row', ratio: 0.5, a: L(k[1]), b: L(k[2]) } }) },
  4: { title: '2 x 2 grid', icon: box('<path d="M12 4.5v15M3.5 12h17"/>'), build: (k) => ({ dir: 'col', ratio: 0.5, a: { dir: 'row', ratio: 0.5, a: L(k[0]), b: L(k[1]) }, b: { dir: 'row', ratio: 0.5, a: L(k[2]), b: L(k[3]) } }) },
};
const GAP = 3; // half the gap between panes, px
const MIN = { row: 220, col: 120 }; // smallest pane width / height, px

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const base = (p) => String(p || '').split(/[\\/]/).filter(Boolean).pop() || p || '~';
const tidy = (p) => { const h = window.os?.home || ''; return h && String(p).toLowerCase().startsWith(h.toLowerCase()) ? '~' + String(p).slice(h.length) : p; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Tree: a leaf is { key }, a split is { dir: 'row' (side by side) | 'col' (stacked), ratio, a, b }.
const isLeaf = (n) => n && 'key' in n;
const leaves = (n, out = []) => { if (n) { if (isLeaf(n)) out.push(n.key); else { leaves(n.a, out); leaves(n.b, out); } } return out; };
const swap = (n, target, repl) => (n === target ? repl : isLeaf(n) ? n : ((n.a = swap(n.a, target, repl)), (n.b = swap(n.b, target, repl)), n));
const leafOf = (key, n) => (!n ? null : isLeaf(n) ? (n.key === key ? n : null) : leafOf(key, n.a) || leafOf(key, n.b));
const parentOf = (leaf, n) => (!n || isLeaf(n) ? null : n.a === leaf || n.b === leaf ? n : parentOf(leaf, n.a) || parentOf(leaf, n.b));
// Smallest px a subtree can take along a split direction.
const minSize = (n, dir) => (isLeaf(n) ? MIN[dir] : n.dir === dir ? minSize(n.a, dir) + minSize(n.b, dir) : Math.max(minSize(n.a, dir), minSize(n.b, dir)));
const span = (n, dir) => (isLeaf(n) || n.dir !== dir ? 1 : span(n.a, dir) + span(n.b, dir));
function equalize(n) { if (isLeaf(n)) return; const a = span(n.a, n.dir), b = span(n.b, n.dir); n.ratio = a / (a + b); equalize(n.a); equalize(n.b); }

// Selected text, or the last n lines of the buffer (wrapped rows joined back into one line).
function lastLines(term, n) {
  const b = term.buffer.active, out = [];
  for (let i = Math.max(0, b.length - n * 6); i < b.length; i++) {
    const l = b.getLine(i);
    if (!l) continue;
    const s = l.translateToString(true);
    if (l.isWrapped && out.length) out[out.length - 1] += s; else out.push(s);
  }
  while (out.length && !out.at(-1).trim()) out.pop();
  return out.slice(-n).join('\n');
}

export default {
  id: 'terminal', title: 'Terminal', icon: I.app, group: 'build', hotkey: '2',

  mount(el, ctx, params) {
    if (!document.querySelector('link[data-css="terminal"]')) {
      document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="css/terminal.css" data-css="terminal">');
    }
    const toolBtns = (cls) => ORDER.map((t) => `<button data-tool="${t}" class="${cls} b-${t}">${av(t, 'lg')}<b>${TOOLS[t].name}</b><small>${TOOLS[t].note}</small></button>`).join('');
    el.innerHTML = `
      <div class="tm">
        <div class="tm-bar toolbar">
          <button class="btn tm-add" title="New pane (splits the focused one)">${I.plus}<span>New pane</span></button>
          <div class="seg tm-presets" role="group" aria-label="Layout">${Object.entries(PRESETS).map(([id, p]) => `<button data-preset="${id}" title="${p.title}">${p.icon}</button>`).join('')}</div>
          <span class="sep"></span>
          <div class="tm-chips"></div>
          <span class="tm-count"></span>
        </div>
        <!-- outside the toolbar: its backdrop-filter would stop this menu's blur from seeing the panes -->
        <div class="tm-menu" hidden>
          <label class="tm-menu-ws"><span>Folder</span><select class="tm-ws tm-ws-global"></select></label>
          ${ORDER.map((t) => `<button data-new="${t}">${av(t)}<span><b>${TOOLS[t].name}</b><small>${TOOLS[t].note}</small></span></button>`).join('')}
        </div>
        <div class="tm-stage"><div class="tm-tiles"></div></div>
        <div class="tm-empty" hidden>
          <section class="section tm-empty-card">
            <div class="eyebrow">Terminal</div>
            <h2 class="tm-empty-title">Run your AIs side by side</h2>
            <div class="tm-empty-sub">in <select class="tm-ws tm-ws-global"></select></div>
            <div class="tm-big">${toolBtns('tm-start')}</div>
            <div class="tm-quick">
              <button class="btn" data-set="claude,codex" data-preset="2">${PRESETS[2].icon}<span>Claude + Codex</span></button>
              <button class="btn" data-set="claude,codex,agy,shell" data-preset="4">${PRESETS[4].icon}<span>All four, 2 x 2</span></button>
              <button class="btn accent tm-restore" hidden>${I.restore}<span>Restore last layout</span><small></small></button>
            </div>
            <p class="tm-empty-note">Each AI signs in with your own subscription the first time. No API keys. AI output is mirrored to the Brain so the others can read it.</p>
            <div class="tm-empty-keys"><kbd>Ctrl</kbd><kbd>Shift</kbd><kbd>D</kbd> split right &middot; <kbd>E</kbd> split down &middot; <kbd>W</kbd> close &middot; <kbd>Enter</kbd> maximize &middot; <kbd>Alt</kbd>+arrows move focus</div>
          </section>
        </div>
        <div class="tm-pop" hidden></div>
      </div>`;
    const $ = (s) => el.querySelector(s);
    const root = $('.tm'), stage = $('.tm-stage'), tiles = $('.tm-tiles'), empty = $('.tm-empty');
    const menu = $('.tm-menu'), pop = $('.tm-pop'), chips = $('.tm-chips');

    const panes = new Map(); // key -> { key, kind: 'term'|'pick', tool, cwd, label, title, startedAt, running, el, t }
    let tree = null, rects = new Map(), focusKey = null, zoomKey = null, nextKey = 1, alive = true;
    let cwd = window.os?.home || '';
    let wsList = [{ name: 'Home', path: cwd }];
    let saved = null, saveT = 0;

    // ---------- folders ----------
    function fillSelect(sel, value) {
      const list = value && !wsList.some((w) => w.path === value) ? [...wsList, { name: base(value), path: value }] : wsList;
      sel.innerHTML = list.map((w) => `<option value="${esc(w.path)}">${esc(w.name)}</option>`).join('');
      sel.value = value;
    }
    async function loadWorkspaces() {
      const savedCwd = await ctx.settings.get('terminal.cwd', '').catch(() => '');
      let list = [];
      try { list = await ctx.workspaces(); } catch { /* workspaces area not ready */ }
      const home = window.os?.home || '';
      wsList = [{ name: 'Home', path: home }, ...(list || []).filter((w) => w?.path && w.path !== home)];
      if (savedCwd && wsList.some((w) => w.path === savedCwd)) cwd = savedCwd;
      if (!alive) return;
      el.querySelectorAll('.tm-ws-global').forEach((s) => fillSelect(s, cwd));
      for (const p of panes.values()) if (p.kind === 'pick') fillSelect(p.el.querySelector('.tm-ws'), p.cwd);
    }
    el.addEventListener('change', (e) => {
      const s = e.target.closest('.tm-ws');
      if (!s) return;
      if (s.classList.contains('tm-ws-global')) {
        cwd = s.value;
        el.querySelectorAll('.tm-ws-global').forEach((o) => (o.value = cwd));
        ctx.settings.set('terminal.cwd', cwd).catch(() => {});
      } else {
        const p = panes.get(Number(s.closest('.tm-pane')?.dataset.key));
        if (p) { p.cwd = s.value; save(); }
      }
    });

    // ---------- sessions list for Home / Hub / Agents ----------
    const terms = () => [...panes.values()].filter((p) => p.kind === 'term');
    const publish = () => ctx.emit('sessions', terms().map((p) => ({ id: p.t.id, key: p.key, tool: p.tool, cwd: p.cwd, title: p.title || p.label, startedAt: p.startedAt, running: p.running, logId: p.t.logId || null })));

    // ---------- layout persistence (tools + folders, never processes) ----------
    const ser = (n) => {
      if (!isLeaf(n)) return { dir: n.dir, ratio: Math.round(n.ratio * 1e4) / 1e4, a: ser(n.a), b: ser(n.b) };
      const p = panes.get(n.key);
      return { tool: p?.kind === 'term' ? p.tool : null, cwd: p?.cwd || '' };
    };
    function save() {
      if (!tree) return; // closing everything keeps the last layout for "Restore last layout"
      clearTimeout(saveT);
      saveT = setTimeout(() => { saved = { tree: ser(tree), at: Date.now() }; ctx.settings.set('terminal.layout', saved).catch(() => {}); }, 400);
    }
    function build(d, depth = 0) {
      if (!d || typeof d !== 'object' || depth > 12) return null;
      if (d.a || d.b) {
        const a = build(d.a, depth + 1), b = build(d.b, depth + 1);
        if (!a || !b) return a || b;
        return { dir: d.dir === 'col' ? 'col' : 'row', ratio: clamp(+d.ratio || 0.5, 0.05, 0.95), a, b };
      }
      const p = makePane();
      if (TOOLS[d.tool]) setTerm(p, { tool: d.tool, cwd: d.cwd }); else setPick(p, d.cwd || cwd);
      return L(p.key);
    }
    const describe = (d, out = []) => { if (d?.a || d?.b) { describe(d.a, out); describe(d.b, out); } else if (d) out.push(TOOLS[d.tool]?.name || 'empty slot'); return out; };

    // ---------- panes ----------
    function makePane() {
      const key = nextKey++;
      const pe = document.createElement('div');
      pe.className = 'tm-pane';
      pe.dataset.key = key;
      tiles.append(pe);
      const p = { key, kind: 'pick', tool: null, cwd, label: 'New pane', title: '', startedAt: 0, running: false, el: pe, t: null };
      panes.set(key, p);
      return p;
    }
    const acts = (p) => `<div class="tm-acts">
        ${p.kind === 'term' ? `<button data-act="send" class="btn sm tm-send" title="Send the selection (or the last 40 lines) to another pane or a Hub room">${I.send}<span>Send</span></button>` : ''}
        <button data-act="split-row" class="btn ghost icon sm" title="Split right (Ctrl+Shift+D)">${I.splitR}</button>
        <button data-act="split-col" class="btn ghost icon sm" title="Split down (Ctrl+Shift+E)">${I.splitD}</button>
        <button data-act="max" class="btn ghost icon sm" title="Maximize (Ctrl+Shift+Enter)">${I.max}</button>
        <button data-act="close" class="btn ghost icon sm" title="Close pane (Ctrl+Shift+W)">${I.close}</button>
      </div>`;
    function setPick(p, dir) {
      Object.assign(p, { kind: 'pick', tool: null, cwd: dir || cwd, label: 'New pane' });
      p.el.className = 'tm-pane tm-pickpane';
      p.el.innerHTML = `
        <div class="tm-head"><span class="tm-av tm-av-new">${I.plus}</span><b class="tm-name">New pane</b><span class="tm-grow"></span>${acts(p)}</div>
        <div class="tm-pick">
          <div class="tm-pick-title">Open in this pane</div>
          <label class="tm-pick-ws">Folder <select class="tm-ws"></select></label>
          <div class="tm-pick-row">${toolBtns('tm-pickbtn')}</div>
        </div>`;
      fillSelect(p.el.querySelector('.tm-ws'), p.cwd);
    }
    function setTerm(p, { tool, cwd: dir, args, title }) {
      Object.assign(p, { kind: 'term', tool, cwd: dir || cwd, label: title || TOOLS[tool].name, title: '', startedAt: Date.now(), running: true });
      p.el.className = `tm-pane tm-termpane b-${tool}`;
      p.el.innerHTML = `
        <div class="tm-head">
          ${av(tool)}
          <b class="tm-name" title="${esc(TOOLS[tool].name)}">${esc(p.label)}</b>
          <span class="tm-path" title="${esc(p.cwd)}">${esc(tidy(p.cwd))}</span>
          <span class="tm-ptitle"></span>
          <i class="dot live tm-dot" title="Running"></i>
          ${acts(p)}
        </div>
        <div class="tm-host"></div>`;
      const t = createTerminal(p.el.querySelector('.tm-host'), { tool, cwd: p.cwd, args, title });
      p.t = t;
      const dot = p.el.querySelector('.tm-dot');
      const setRun = (on) => { p.running = on; dot.classList.toggle('live', on); dot.classList.toggle('idle', !on); dot.title = on ? 'Running' : 'Exited (press Enter in the pane to restart)'; renderBar(); publish(); };
      t.onSpawn(() => { p.startedAt = Date.now(); setRun(true); });
      t.onExit(() => setRun(false));
      t.onTitle((s) => { p.title = s; p.el.querySelector('.tm-ptitle').textContent = s; publish(); });
      t.ready.then(() => { if (t.id == null && alive) setRun(false); else publish(); });
    }
    function placeNew(key) {
      if (!tree) { tree = L(key); return; }
      const r = tiles.getBoundingClientRect();
      const px = (k) => { const f = rects.get(k); return f ? { w: f.w * (r.width || 16), h: f.h * (r.height || 9) } : null; };
      const fits = (s) => s && (s.w >= 2 * MIN.row || s.h >= 2 * MIN.col);
      let target = rects.has(focusKey) ? focusKey : leaves(tree)[0];
      if (!fits(px(target))) { // too small to split: use the largest visible pane
        let best = 0;
        for (const k of rects.keys()) { const s = px(k); if (s && s.w * s.h > best) { best = s.w * s.h; target = k; } }
      }
      const s = px(target) || { w: 16, h: 9 };
      splitLeaf(target, s.w >= s.h * 1.25 ? 'row' : 'col', key);
    }
    function splitLeaf(key, dir, newKey) {
      const leaf = leafOf(key, tree);
      if (!leaf) return;
      tree = swap(tree, leaf, { dir, ratio: 0.5, a: leaf, b: L(newKey) });
    }
    // ctx.openTerminal / "+" menu: fill an empty slot if there is one, else split the focused pane.
    function open(opts = {}) {
      const tool = TOOLS[opts.tool] ? opts.tool : 'shell';
      const slot = [focusKey, ...leaves(tree)].find((k) => panes.get(k)?.kind === 'pick');
      let p = panes.get(slot);
      if (!p) { p = makePane(); placeNew(p.key); }
      setTerm(p, { tool, cwd: opts.cwd || cwd, args: opts.args, title: opts.title });
      zoomKey = null;
      setFocus(p.key);
      layout(); save(); publish();
      requestAnimationFrame(() => p.t?.focus());
      return p;
    }
    function split(key, dir) {
      const src = panes.get(key);
      if (!src || !leafOf(key, tree)) return;
      const p = makePane();
      setPick(p, src.cwd);
      zoomKey = null;
      splitLeaf(key, dir, p.key);
      setFocus(p.key, true);
      layout(); save();
    }
    function close(key) {
      const p = panes.get(key);
      if (!p) return;
      try { p.t?.dispose(); } catch (e) { console.warn(e); }
      p.el.remove();
      panes.delete(key);
      const leaf = leafOf(key, tree);
      if (leaf) {
        const par = parentOf(leaf, tree);
        tree = par ? swap(tree, par, par.a === leaf ? par.b : par.a) : null;
      }
      if (!tree) { const parked = terms()[0]; if (parked) tree = L(parked.key); }
      if (zoomKey === key) zoomKey = null;
      if (focusKey === key) focusKey = leaves(tree)[0] ?? null;
      layout(); save(); publish();
      if (focusKey != null) setFocus(focusKey, true);
    }
    // Closing a running pane ends its session (an AI mid-task), so that takes a second click or a second Ctrl+Shift+W.
    function requestClose(key) {
      const p = panes.get(key), xb = p?.el.querySelector('[data-act="close"]');
      if (!p || !p.running || !xb || xb.classList.contains('armed')) return close(key);
      xb.classList.add('armed');
      xb.title = 'Click again to end this session';
      clearTimeout(p.armT);
      p.armT = setTimeout(() => { xb.classList.remove('armed'); xb.title = 'Close pane (Ctrl+Shift+W)'; }, 2500);
    }
    function applyPreset(id) {
      const P = PRESETS[id];
      const n = Number(id);
      const visible = leaves(tree);
      const isTerm = (k) => panes.get(k)?.kind === 'term';
      const order = [...new Set([...(n === 1 && focusKey != null ? [focusKey] : []), ...visible.filter(isTerm), ...terms().map((p) => p.key), ...visible])];
      const keys = order.slice(0, n);
      for (const k of [...panes.keys()]) if (!keys.includes(k) && !isTerm(k)) { panes.get(k).el.remove(); panes.delete(k); } // drop unused empty slots
      while (keys.length < n) { const p = makePane(); setPick(p, panes.get(focusKey)?.cwd || cwd); keys.push(p.key); }
      tree = P.build(keys);
      zoomKey = null;
      if (!keys.includes(focusKey)) focusKey = keys[0];
      layout(); save(); publish();
      setFocus(focusKey, true);
    }
    function startSet(tools, presetId) {
      const keys = tools.map((t) => { const p = makePane(); setTerm(p, { tool: t, cwd }); return p.key; });
      tree = PRESETS[presetId].build(keys);
      focusKey = keys[0];
      layout(); save(); publish();
      setFocus(focusKey, true);
    }
    // Show a parked (running but not tiled) session in the focused slot; the one it replaces is parked.
    function showParked(key) {
      if (!tree) { tree = L(key); focusKey = key; layout(); return; }
      const target = leafOf(rects.has(focusKey) ? focusKey : leaves(tree)[0], tree);
      const old = panes.get(target.key);
      target.key = key;
      if (old?.kind === 'pick') { old.el.remove(); panes.delete(old.key); }
      zoomKey = null;
      setFocus(key, true);
      layout(); save();
    }

    // ---------- focus ----------
    function setFocus(key, focusInput = false) {
      if (!panes.has(key)) return;
      focusKey = key;
      for (const p of panes.values()) p.el.classList.toggle('focused', p.key === key && rects.size > 1);
      chips.querySelectorAll('.tm-chip').forEach((c) => c.classList.toggle('focus', Number(c.dataset.chip) === key));
      if (focusInput) {
        const p = panes.get(key);
        requestAnimationFrame(() => (p.t ? p.t.focus() : p.el.querySelector('.tm-pickbtn')?.focus()));
      }
    }
    function moveFocus(dir) {
      const f = rects.get(focusKey);
      if (!f) return false;
      const horiz = dir === 'Left' || dir === 'Right';
      let best = null, bestScore = Infinity;
      for (const [k, r] of rects) {
        if (k === focusKey) continue;
        const ok = dir === 'Left' ? r.x + r.w <= f.x + 1e-6 : dir === 'Right' ? r.x >= f.x + f.w - 1e-6 : dir === 'Up' ? r.y + r.h <= f.y + 1e-6 : r.y >= f.y + f.h - 1e-6;
        if (!ok) continue;
        const overlap = horiz ? Math.min(f.y + f.h, r.y + r.h) - Math.max(f.y, r.y) : Math.min(f.x + f.w, r.x + r.w) - Math.max(f.x, r.x);
        const main = horiz ? Math.abs(r.x + r.w / 2 - (f.x + f.w / 2)) : Math.abs(r.y + r.h / 2 - (f.y + f.h / 2));
        const cross = horiz ? Math.abs(r.y + r.h / 2 - (f.y + f.h / 2)) : Math.abs(r.x + r.w / 2 - (f.x + f.w / 2));
        const score = main + cross * 0.25 + (overlap > 1e-6 ? 0 : 10);
        if (score < bestScore) { bestScore = score; best = k; }
      }
      if (best != null) setFocus(best, true);
      return best != null;
    }

    // ---------- render ----------
    const pct = (v) => `${(v * 100).toFixed(4)}%`;
    function layout() {
      empty.hidden = !!tree;
      stage.hidden = !tree;
      tiles.querySelectorAll('.tm-div').forEach((d) => d.remove());
      rects = new Map();
      if (zoomKey != null && leafOf(zoomKey, tree)) rects.set(zoomKey, { x: 0, y: 0, w: 1, h: 1 });
      else { zoomKey = null; if (tree) walk(tree, 0, 0, 1, 1); }
      for (const p of panes.values()) {
        const r = rects.get(p.key);
        p.el.hidden = !r;
        if (r) {
          const s = p.el.style;
          s.left = `calc(${pct(r.x)} + ${GAP}px)`; s.top = `calc(${pct(r.y)} + ${GAP}px)`;
          s.width = `calc(${pct(r.w)} - ${2 * GAP}px)`; s.height = `calc(${pct(r.h)} - ${2 * GAP}px)`;
        }
        p.el.classList.toggle('focused', p.key === focusKey && rects.size > 1);
        const mx = p.el.querySelector('[data-act="max"]');
        if (mx) { const z = p.key === zoomKey; mx.innerHTML = z ? I.restore : I.max; mx.title = z ? 'Restore layout (Ctrl+Shift+Enter)' : 'Maximize (Ctrl+Shift+Enter)'; }
      }
      root.classList.toggle('tm-zoomed', zoomKey != null);
      renderBar();
      if (!tree) renderEmpty();
    }
    function walk(n, x, y, w, h) {
      if (isLeaf(n)) { rects.set(n.key, { x, y, w, h }); return; }
      const row = n.dir === 'row';
      const cut = row ? w * n.ratio : h * n.ratio;
      if (row) { walk(n.a, x, y, cut, h); walk(n.b, x + cut, y, w - cut, h); } else { walk(n.a, x, y, w, cut); walk(n.b, x, y + cut, w, h - cut); }
      const d = document.createElement('div');
      d.className = `tm-div ${row ? 'tm-div-row' : 'tm-div-col'}`;
      d.title = 'Drag to resize, double-click to make all panes equal';
      const s = d.style;
      if (row) { s.left = `calc(${pct(x + cut)} - ${GAP + 2}px)`; s.top = `calc(${pct(y)} + ${GAP}px)`; s.width = `${2 * GAP + 4}px`; s.height = `calc(${pct(h)} - ${2 * GAP}px)`; } else { s.top = `calc(${pct(y + cut)} - ${GAP + 2}px)`; s.left = `calc(${pct(x)} + ${GAP}px)`; s.height = `${2 * GAP + 4}px`; s.width = `calc(${pct(w)} - ${2 * GAP}px)`; }
      d.addEventListener('pointerdown', (e) => e.button === 0 && dragDivider(e, n, { x, y, w, h }));
      d.addEventListener('dblclick', () => { equalize(tree); layout(); save(); });
      tiles.append(d);
    }
    function dragDivider(e, n, b) {
      e.preventDefault();
      const r = tiles.getBoundingClientRect(), row = n.dir === 'row';
      const start = row ? r.left + b.x * r.width : r.top + b.y * r.height;
      const size = row ? b.w * r.width : b.h * r.height;
      const lo = minSize(n.a, n.dir) / size, hi = 1 - minSize(n.b, n.dir) / size;
      root.classList.add('tm-resizing', row ? 'tm-rs-row' : 'tm-rs-col');
      const mv = (ev) => { n.ratio = lo > hi ? 0.5 : clamp(((row ? ev.clientX : ev.clientY) - start) / size, lo, hi); layout(); };
      const up = () => {
        ['pointermove', 'pointerup', 'pointercancel', 'blur'].forEach((t, i) => window.removeEventListener(t, i ? up : mv));
        root.classList.remove('tm-resizing', 'tm-rs-row', 'tm-rs-col');
        save();
      };
      window.addEventListener('pointermove', mv);
      ['pointerup', 'pointercancel', 'blur'].forEach((t) => window.addEventListener(t, up));
    }
    function renderBar() {
      const list = terms();
      const tiled = (k) => !!leafOf(k, tree); // a maximized layout hides tiled panes without parking them
      chips.innerHTML = list.map((p) => `<button class="tm-chip b-${p.tool} ${tiled(p.key) ? 'on' : 'parked'} ${p.key === focusKey ? 'focus' : ''} ${p.running ? '' : 'dead'}" data-chip="${p.key}" title="${esc(p.title || p.label)}&#10;${esc(p.cwd)}${tiled(p.key) ? '' : '&#10;Not on screen: click to show it in the focused pane'}">
          ${av(p.tool)}<span class="tm-chip-label">${esc(p.label)}</span></button>`).join('');
      const live = list.filter((p) => p.running).length;
      const parked = list.filter((p) => !tiled(p.key)).length;
      $('.tm-count').textContent = list.length ? `${live} running${parked ? ` · ${parked} hidden` : ''}` : '';
    }
    function renderEmpty() {
      const btn = $('.tm-restore');
      const names = saved?.tree ? describe(saved.tree) : [];
      btn.hidden = !names.length;
      btn.querySelector('small').textContent = names.join(', ');
    }

    // ---------- relay: send text to another pane or a Hub room ----------
    let sendText = '', sendFrom = null;
    async function openSend(p, btn) {
      const sel = p.t?.term?.getSelection() || '';
      sendText = (sel || (p.t?.term ? lastLines(p.t.term, 40) : '')).replace(/\s+$/, '');
      sendFrom = p;
      if (!sendText.trim()) { ctx.toast('Nothing to send yet: select text in the pane first', 'info'); return; }
      const others = terms().filter((o) => o.key !== p.key && o.running);
      const lines = sendText.split('\n').length;
      pop.innerHTML = `
        <div class="tm-pop-head"><b>Send ${sel ? 'the selection' : lines === 1 ? 'the last line' : `the last ${lines} lines`}</b><small>${lines} line${lines === 1 ? '' : 's'} · ${sendText.length} chars</small></div>
        <pre class="tm-pop-preview">${esc(sendText.slice(-600))}</pre>
        <div class="tm-pop-sec">To a pane</div>
        ${others.length ? others.map((o) => `<button class="tm-pop-item" data-to-pane="${o.key}">${av(o.tool)}<span class="tm-pop-name">${esc(o.label)}</span><small>${esc(base(o.cwd))}</small></button>`).join('') : '<div class="tm-pop-none">No other running pane</div>'}
        <label class="tm-pop-check"><input type="checkbox" class="tm-enter"> and press Enter</label>
        <div class="tm-pop-sec">To a Hub room</div>
        <div class="tm-pop-rooms"><div class="tm-pop-none">Loading rooms…</div></div>
        <label class="tm-pop-check"><input type="checkbox" class="tm-run" checked> let the room's AIs reply</label>`;
      const rr = root.getBoundingClientRect(), br = btn.getBoundingClientRect();
      pop.style.left = `${clamp(br.right - rr.left - 320, 4, rr.width - 324)}px`;
      pop.style.top = `${br.bottom - rr.top + 6}px`;
      pop.style.maxHeight = `${Math.max(180, rr.bottom - br.bottom - 18)}px`;
      pop.hidden = false;
      const roomsEl = pop.querySelector('.tm-pop-rooms');
      let rooms;
      try { rooms = await window.os.invoke('hub:rooms'); } catch { rooms = null; }
      if (pop.hidden || sendFrom !== p) return;
      if (!Array.isArray(rooms)) roomsEl.innerHTML = '<div class="tm-pop-none">The Hub is not available yet</div>';
      else if (!rooms.length) roomsEl.innerHTML = '<div class="tm-pop-none">No rooms yet</div><button class="tm-pop-item" data-to-hub="new"><span class="tm-av tm-av-new">' + I.plus + '</span><span class="tm-pop-name">Open the Hub with this text</span></button>';
      else roomsEl.innerHTML = rooms.map((r) => `<button class="tm-pop-item" data-to-room="${esc(r.id)}"><span class="avatar sm user tm-av">#</span><span class="tm-pop-name">${esc(r.title || r.id)}</span><small>${esc((r.participants || []).map((x) => x.name || x.tool).join(', '))}</small></button>`).join('');
    }
    async function doSend(e) {
      const toPane = e.target.closest('[data-to-pane]'), toRoom = e.target.closest('[data-to-room]'), toHub = e.target.closest('[data-to-hub]');
      if (!toPane && !toRoom && !toHub) return false;
      const text = sendText, from = sendFrom;
      const enter = pop.querySelector('.tm-enter')?.checked, run = pop.querySelector('.tm-run')?.checked;
      pop.hidden = true;
      if (toPane) {
        const target = panes.get(Number(toPane.dataset.toPane));
        if (!target?.t?.term || target.t.id == null) { ctx.toast('That pane is not running', 'error'); return true; }
        target.t.term.paste(String(text).replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, (c) => (c === '\r' ? c : ''))); // bracketed paste when the CLI asks for it, so multi-line text arrives as one message
        if (enter) setTimeout(() => target.t.id != null && window.os.invoke('pty:write', target.t.id, '\r').catch(() => {}), 150);
        setFocus(target.key, true);
        ctx.toast(`Sent to ${target.label}`, 'ok');
      } else if (toRoom) {
        try {
          await window.os.invoke('hub:post', toRoom.dataset.toRoom, { text, from: `${TOOLS[from?.tool]?.name || 'Shell'} terminal`, run: !!run });
          ctx.toast(`Posted to the Hub room${run ? '; its AIs will reply' : ''}`, 'ok');
        } catch (err) { ctx.toast(`Could not post to the Hub: ${String(err?.message || err).replace(/^Error invoking remote method '[^']+': /, '')}`, 'error'); }
      } else ctx.openApp('hub', { prefill: text, cwd: from?.cwd });
      return true;
    }

    // ---------- events ----------
    tiles.addEventListener('pointerdown', (e) => { const pe = e.target.closest('.tm-pane'); if (pe) setFocus(Number(pe.dataset.key)); }, true);
    el.addEventListener('click', async (e) => {
      if (!e.target.closest('.tm-pop, [data-act="send"]')) pop.hidden = true;
      if (!e.target.closest('.tm-add, .tm-menu')) menu.hidden = true;
      if (e.target.closest('.tm-pop')) { await doSend(e); return; }
      const t = e.target;
      const nb = t.closest('[data-new]');
      if (nb) { menu.hidden = true; open({ tool: nb.dataset.new }); return; }
      if (t.closest('.tm-add')) { menu.hidden = !menu.hidden; if (!menu.hidden) loadWorkspaces(); return; }
      const set = t.closest('[data-set]');
      if (set) { startSet(set.dataset.set.split(','), set.dataset.preset); return; }
      const pre = t.closest('[data-preset]');
      if (pre) { applyPreset(pre.dataset.preset); return; } // on an empty Terminal this lays out empty slots to pick tools in
      if (t.closest('.tm-restore')) { if (saved?.tree && !tree) { tree = build(saved.tree); focusKey = leaves(tree)[0] ?? null; layout(); publish(); setFocus(focusKey, true); } return; }
      const chip = t.closest('[data-chip]');
      if (chip) {
        reveal(Number(chip.dataset.chip));
        return;
      }
      const start = t.closest('.tm-start');
      if (start) { open({ tool: start.dataset.tool }); return; }
      const pe = t.closest('.tm-pane');
      if (!pe) return;
      const p = panes.get(Number(pe.dataset.key));
      const pick = t.closest('.tm-pickbtn');
      if (pick && p?.kind === 'pick') { setTerm(p, { tool: pick.dataset.tool, cwd: p.cwd }); layout(); save(); publish(); setFocus(p.key, true); return; }
      const act = t.closest('[data-act]')?.dataset.act;
      if (!act || !p) return;
      if (act === 'send') { if (!pop.hidden && sendFrom === p) pop.hidden = true; else openSend(p, t.closest('[data-act]')); }
      else if (act === 'split-row' || act === 'split-col') split(p.key, act.slice(6));
      else if (act === 'max') { zoomKey = zoomKey === p.key ? null : p.key; layout(); setFocus(p.key, true); }
      else if (act === 'close') requestClose(p.key);
    });
    pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') pop.hidden = true; });
    chips.addEventListener('wheel', (e) => { if (!e.deltaX) { chips.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
    chips.addEventListener('auxclick', (e) => { const c = e.target.closest('[data-chip]'); if (e.button === 1 && c) close(Number(c.dataset.chip)); });

    const onKey = (e) => {
      if (el.hidden || e.type !== 'keydown') return;
      if (e.key === 'Escape' && (!pop.hidden || !menu.hidden)) { pop.hidden = true; menu.hidden = true; return; }
      let done = true;
      if (e.ctrlKey && e.shiftKey && !e.altKey) {
        if (e.code === 'KeyT') open({ tool: 'shell' });
        else if (e.code === 'KeyD' && focusKey != null) split(focusKey, 'row');
        else if (e.code === 'KeyE' && focusKey != null) split(focusKey, 'col');
        else if (e.code === 'KeyW' && focusKey != null) requestClose(focusKey);
        else if (e.code === 'Enter' && focusKey != null && tree && !isLeaf(tree)) { zoomKey = zoomKey === focusKey ? null : focusKey; layout(); setFocus(focusKey, true); }
        else done = false;
      } else if (e.altKey && !e.ctrlKey && !e.shiftKey && /^Arrow/.test(e.key) && rects.size > 1) done = moveFocus(e.key.slice(5));
      else done = false;
      if (done) { e.preventDefault(); e.stopPropagation(); } // keep the shortcut away from the focused CLI
    };
    window.addEventListener('keydown', onKey, true);

    function reveal(k) {
      if (!leafOf(k, tree)) showParked(k);
      else { if (zoomKey != null && zoomKey !== k) { zoomKey = k; layout(); } setFocus(k, true); } // maximized: the chips act as tabs
    }
    function onParams(p) {
      if (p?.section === 'grid') startSet(['claude', 'codex', 'agy', 'shell'], '4'); // SYNX_APP=terminal:grid
      else if (p?.tool) open(p);
      else if (p?.focus != null) { // Home: { focus: session id }
        const hit = terms().find((o) => String(o.t?.id) === String(p.focus));
        if (hit) reveal(hit.key); else ctx.toast('That terminal is no longer open', 'info');
      }
    }
    const offs = [
      ctx.on('terminal:open', (opts) => open(opts || {})),
      ctx.on('terminal:params', onParams),
      ctx.on('sessions:request', publish),
      ctx.on('app:shown', (id) => id === 'terminal' && layout()),
    ];

    loadWorkspaces();
    layout();
    ctx.settings.get('terminal.layout', null).catch(() => null).then((s) => { if (alive && s?.tree) { saved = s; if (!tree) renderEmpty(); } });
    onParams(params);

    return () => {
      alive = false;
      clearTimeout(saveT);
      offs.forEach((off) => off?.());
      window.removeEventListener('keydown', onKey, true);
      for (const p of panes.values()) try { p.t?.dispose(); } catch { /* already gone */ }
      panes.clear();
      publish();
    };
  },
};
