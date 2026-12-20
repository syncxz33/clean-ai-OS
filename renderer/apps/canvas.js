// Canvas: an infinite board of glass cards (Claude / Codex / Antigravity / Shell terminals and notes).
// Zoom moves and resizes the cards instead of CSS-scaling them, so xterm text stays crisp and measures right.
import { avatar } from '../shell.js';

const GRID = 8, MINW = 240, MINH = 160, ZMIN = 0.25, ZMAX = 2, HEAD = 34;
const snap = (v) => Math.round(v / GRID) * GRID;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const baseName = (p) => String(p || '').split(/[\\/]/).filter(Boolean).pop() || String(p || '');
const isTyping = (a) => a && (/^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName) || a.isContentEditable);

const KINDS = {
  claude: { label: 'Claude Code', tool: 'claude', w: 640, h: 440, sub: 'Anthropic CLI, your subscription' },
  codex: { label: 'Codex', tool: 'codex', w: 640, h: 440, sub: 'OpenAI CLI, your ChatGPT plan' },
  agy: { label: 'Antigravity', tool: 'agy', w: 640, h: 440, sub: 'Google CLI, your Google sign-in' },
  shell: { label: 'Shell', tool: 'shell', w: 560, h: 360, sub: 'PowerShell in the workspace' },
  note: { label: 'Note', w: 320, h: 280, sub: 'Plain text, saved as you type' },
};

// ../lib/term.js is written by the Terminal area; load it once and degrade if it is missing.
let termLib;
const loadTerm = () => (termLib ??= import('../lib/term.js').catch((e) => { console.warn('canvas: term.js unavailable:', e.message); return null; }));

// AI cards wear the shared avatar (DESIGN.md); notes keep their amber dot.
const mark = (type) => (KINDS[type].tool ? avatar(KINDS[type].tool, 'sm cv-av') : `<span class="cv-dot cv-${type}"></span>`);

const ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="8" height="7" rx="1.5"/><rect x="13" y="3" width="8" height="11" rx="1.5"/><rect x="3" y="12" width="8" height="9" rx="1.5"/><rect x="13" y="16" width="8" height="5" rx="1.5"/></svg>';

export default {
  id: 'canvas', title: 'Canvas', icon: ICON, group: 'build', hotkey: '5',
  mount(el, ctx) {
    if (!document.querySelector('link[data-css="canvas"]')) {
      const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'css/canvas.css' });
      l.dataset.css = 'canvas';
      document.head.append(l);
    }
    el.innerHTML = `
      <div class="cv">
        <div class="cv-board"><div class="cv-cards"></div>
          <div class="cv-empty" hidden><b>Empty board</b><span>Add a Claude, Codex, Antigravity, Shell or Note card from the toolbar.</span></div>
        </div>
        <div class="cv-bar">
          <span class="cv-title">Canvas <i>·</i> <span class="cv-count">0 cards</span></span>
          <span class="cv-sep"></span>
          <div class="cv-addwrap">
            <button class="cv-btn cv-add" title="Add card"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>Add card</button>
          </div>
          <span class="cv-sep"></span>
          <button class="cv-btn cv-ib" data-z="-1" title="Zoom out">−</button>
          <input class="cv-zoom" type="range" min="${ZMIN * 100}" max="${ZMAX * 100}" step="5" value="100" title="Zoom (Ctrl+wheel)">
          <button class="cv-btn cv-ib" data-z="1" title="Zoom in">+</button>
          <span class="cv-zpct">100%</span>
          <span class="cv-sep"></span>
          <button class="cv-btn cv-fit" title="Fit all cards in view"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>Fit</button>
          <button class="cv-btn cv-tidy" title="Arrange cards in a grid"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/></svg>Tidy</button>
        </div>
        <div class="cv-menu" hidden><!-- outside the pill: the pill's blur would make a nested blur see nothing -->
          <label class="cv-wsl">Workspace<select class="cv-ws"></select></label>
          ${Object.entries(KINDS).map(([k, v]) => `<button data-kind="${k}">${mark(k)}<span><b>${v.label}</b><small>${v.sub}</small></span></button>`).join('')}
        </div>
        <div class="cv-hint" title="Pan: drag the background, Space+drag or middle-drag. Zoom: Ctrl+wheel or the slider. Cards snap to an 8px grid.">Drag to pan &nbsp;·&nbsp; Ctrl+wheel to zoom</div>
      </div>`;

    const root = el.querySelector('.cv'), board = el.querySelector('.cv-board'), layer = el.querySelector('.cv-cards');
    const zoomIn = el.querySelector('.cv-zoom'), zpct = el.querySelector('.cv-zpct'), menu = el.querySelector('.cv-menu'), wsSel = el.querySelector('.cv-ws');
    const view = { x: 0, y: 0, z: 1 };
    const cards = new Map(); // id -> { data, el, term }
    let topZ = 1, saveT, fitT, spaceDown = false, alive = true, loaded = false, autoFit = false, lastCwd = window.os?.home || '';

    const save = () => {
      if (!loaded) return;
      clearTimeout(saveT);
      saveT = setTimeout(() => ctx.settings.set('canvas.layout', { view: { ...view }, cards: [...cards.values()].map((c) => c.data) })
        .catch((e) => console.warn('canvas: save failed', e)), 350);
    };
    const refitSoon = () => { clearTimeout(fitT); fitT = setTimeout(() => cards.forEach((c) => { try { c.term?.fit?.(); } catch { /* terminal gone */ } }), 160); };

    function place(c) {
      const d = c.data, s = c.el.style;
      s.left = `${Math.round(d.x * view.z + view.x)}px`;
      s.top = `${Math.round(d.y * view.z + view.y)}px`;
      s.width = `${Math.round(d.w * view.z)}px`;
      // The card fills exactly its board rectangle (so tidy/snap gaps never overlap when zoomed out); the header keeps its 34px.
      s.height = `${Math.max(HEAD + 4, Math.round(d.h * view.z))}px`;
    }
    function applyView() {
      cards.forEach(place);
      const g = 32 * view.z;
      board.style.backgroundSize = `${g}px ${g}px`;
      board.style.backgroundPosition = `${view.x}px ${view.y}px`;
      root.style.setProperty('--z', view.z);
      zoomIn.value = Math.round(view.z * 100);
      zpct.textContent = `${Math.round(view.z * 100)}%`;
    }
    function setZoom(z, cx, cy) { // keeps the board point under (cx, cy) still
      z = clamp(z, ZMIN, ZMAX);
      const r = board.getBoundingClientRect();
      cx ??= r.width / 2; cy ??= r.height / 2;
      view.x = cx - ((cx - view.x) * z) / view.z;
      view.y = cy - ((cy - view.y) * z) / view.z;
      view.z = z;
      applyView(); refitSoon(); save();
    }
    function updateCount() {
      const n = cards.size;
      el.querySelector('.cv-count').textContent = `${n} card${n === 1 ? '' : 's'}`;
      el.querySelector('.cv-empty').hidden = n > 0;
    }
    function front(c) {
      if (c.data.z !== topZ) { c.data.z = ++topZ; c.el.style.zIndex = topZ; save(); }
      layer.querySelectorAll('.cv-front').forEach((x) => x !== c.el && x.classList.remove('cv-front'));
      c.el.classList.add('cv-front');
    }

    async function startTerm(c, body) {
      const k = KINDS[c.data.type];
      body.innerHTML = `<div class="cv-off"><span class="cv-spin"></span>Starting ${k.label}…</div>`;
      const lib = await loadTerm();
      if (!alive || !cards.has(c.data.id)) return;
      try {
        if (!lib?.createTerminal) throw new Error('terminal engine (lib/term.js) is not installed');
        body.innerHTML = '';
        const t = await lib.createTerminal(body, { tool: k.tool, cwd: c.data.cwd, args: [] });
        if (!alive || !cards.has(c.data.id)) return t?.dispose?.();
        c.term = t;
        requestAnimationFrame(() => { try { t.fit?.(); } catch { /* not laid out yet */ } });
      } catch (e) {
        body.innerHTML = `<div class="cv-off"><b>${esc(k.label)} could not start</b><span>${esc(e.message || e)}</span><code>${esc(c.data.cwd)}</code><button class="cv-btn cv-retry">Retry</button></div>`;
        body.querySelector('.cv-retry').onclick = () => { termLib = undefined; startTerm(c, body); };
      }
    }

    function addCard(d, autostart = true) {
      const k = KINDS[d.type];
      if (!k) return null;
      if (!d.id || cards.has(d.id)) d.id = crypto.randomUUID(); // a hand-edited layout may repeat ids
      d.w = Math.max(MINW, snap(+d.w || k.w)); d.h = Math.max(MINH, snap(+d.h || k.h));
      d.x = snap(+d.x || 0); d.y = snap(+d.y || 0);
      const isNote = d.type === 'note';
      const card = document.createElement('div');
      card.className = `cv-card cv-k-${d.type}`;
      card.dataset.id = d.id;
      card.innerHTML = `<header class="cv-head">${mark(d.type)}<span class="cv-name">${esc(k.label)}</span>${
        !isNote && d.cwd ? `<span class="cv-cwd" title="${esc(d.cwd)}">${esc(baseName(d.cwd))}</span>` : ''}<span class="cv-grow"></span>${
        isNote ? '' : '<button class="cv-ic" data-act="pop" title="Open in the Terminal app"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M14 4h6v6M20 4l-8 8M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg></button>'
      }<button class="cv-ic cv-x" data-act="close" title="Close card"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></header><div class="cv-body"></div><div class="cv-grip" title="Resize"></div>`;
      const c = { data: d, el: card, term: null };
      cards.set(d.id, c);
      topZ = Math.max(topZ, d.z || 0);
      d.z ||= ++topZ;
      card.style.zIndex = d.z;
      layer.append(card);
      place(c);
      const body = card.querySelector('.cv-body');
      if (isNote) {
        const ta = Object.assign(document.createElement('textarea'), { value: d.text || '', placeholder: 'Write a note…', spellcheck: false });
        ta.oninput = () => { d.text = ta.value; save(); };
        body.append(ta);
      } else if (autostart) startTerm(c, body);
      else { // restored cards wait for a click, so opening synxmzOS never starts AIs by itself
        body.innerHTML = `<div class="cv-off"><b>${esc(k.label)}</b><code>${esc(d.cwd || '')}</code><button class="cv-btn cv-retry">Start</button></div>`;
        body.querySelector('.cv-retry').onclick = () => startTerm(c, body);
      }
      // Closing ends a live session or drops note text for good, so those need a second click.
      const xb = card.querySelector('[data-act="close"]');
      let armT;
      xb.onclick = () => {
        if (!(c.term || (isNote && d.text?.trim())) || xb.classList.contains('cv-armed')) return removeCard(c);
        xb.classList.add('cv-armed'); xb.title = isNote ? 'Click again to delete this note' : 'Click again to end this session';
        clearTimeout(armT);
        armT = setTimeout(() => { xb.classList.remove('cv-armed'); xb.title = 'Close card'; }, 2500);
      };
      card.querySelector('[data-act="pop"]')?.addEventListener('click', () => ctx.openTerminal({ tool: k.tool, cwd: d.cwd, title: `${k.label} · ${baseName(d.cwd)}` }));
      updateCount();
      return c;
    }
    function removeCard(c) {
      try { c.term?.dispose?.(); } catch (e) { console.warn(e); }
      c.el.remove();
      cards.delete(c.data.id);
      updateCount(); save();
    }
    function newCard(type) {
      const k = KINDS[type], r = board.getBoundingClientRect();
      const d = { type, w: k.w, h: k.h, x: snap((r.width / 2 - view.x) / view.z - k.w / 2), y: snap((r.height / 2 - view.y) / view.z - k.h / 2) };
      if (type === 'note') d.text = ''; else d.cwd = lastCwd;
      const taken = new Set([...cards.values()].map((c) => `${c.data.x},${c.data.y}`));
      while (taken.has(`${d.x},${d.y}`)) { d.x += 32; d.y += 32; } // cascade instead of stacking exactly
      const c = addCard(d);
      front(c); save();
      if (type === 'note') c.el.querySelector('textarea').focus();
    }

    function fitAll() {
      const r = board.getBoundingClientRect();
      const list = [...cards.values()].map((c) => c.data);
      if (!r.width) return;
      if (!list.length) { Object.assign(view, { x: r.width / 2, y: r.height / 2, z: 1 }); applyView(); return save(); }
      const x0 = Math.min(...list.map((d) => d.x)), y0 = Math.min(...list.map((d) => d.y));
      const x1 = Math.max(...list.map((d) => d.x + d.w)), y1 = Math.max(...list.map((d) => d.y + d.h));
      const pad = 40, topPad = 76, botPad = 96; // clear the toolbar and the shell's bottom bar
      const z = clamp(Math.min((r.width - 2 * pad) / (x1 - x0), (r.height - topPad - botPad) / (y1 - y0)), ZMIN, 1);
      view.z = z;
      view.x = (r.width - (x1 - x0) * z) / 2 - x0 * z;
      view.y = topPad + (r.height - topPad - botPad - (y1 - y0) * z) / 2 - y0 * z;
      applyView(); refitSoon(); save();
    }
    function tidy() {
      const list = [...cards.values()].map((c) => c.data).sort((a, b) => a.y - b.y || a.x - b.x);
      const cols = Math.ceil(Math.sqrt(list.length)), gap = 24;
      let y = 0;
      for (let i = 0; i < list.length; i += cols) {
        const row = list.slice(i, i + cols);
        let x = 0;
        for (const d of row) { d.x = x; d.y = y; x += d.w + gap; }
        y += Math.max(...row.map((d) => d.h)) + gap;
      }
      fitAll();
    }

    // One pointer handler (capture phase, so middle/space pans work even over terminals).
    function drag(e, move, end) {
      e.preventDefault();
      const sx = e.clientX, sy = e.clientY;
      root.classList.add('cv-dragging');
      const mv = (ev) => move(ev.clientX - sx, ev.clientY - sy);
      const up = () => {
        window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); window.removeEventListener('blur', up);
        root.classList.remove('cv-dragging'); end?.(); save();
      };
      window.addEventListener('pointermove', mv);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
      window.addEventListener('blur', up); // released outside the window

    }
    root.addEventListener('pointerdown', (e) => {
      if (!e.target.closest('.cv-addwrap, .cv-menu')) menu.hidden = true;
      if (e.target.closest('.cv-bar, .cv-menu')) return;
      const cardEl = e.target.closest('.cv-card'), c = cardEl && cards.get(cardEl.dataset.id);
      if (c) front(c);
      if (e.button === 1 || (e.button === 0 && (spaceDown || !cardEl))) {
        if (!cardEl) document.activeElement?.blur?.();
        e.stopPropagation();
        const ox = view.x, oy = view.y;
        root.classList.add('cv-panning');
        return drag(e, (dx, dy) => { view.x = ox + dx; view.y = oy + dy; applyView(); }, () => root.classList.remove('cv-panning'));
      }
      if (e.button !== 0 || !c || e.target.closest('button')) return;
      const d = c.data, ox = d.x, oy = d.y, ow = d.w, oh = d.h;
      if (e.target.closest('.cv-grip')) {
        drag(e, (dx, dy) => { d.w = Math.max(MINW, snap(ow + dx / view.z)); d.h = Math.max(MINH, snap(oh + dy / view.z)); place(c); }, refitSoon);
      } else if (e.target.closest('.cv-head')) {
        drag(e, (dx, dy) => { d.x = snap(ox + dx / view.z); d.y = snap(oy + dy / view.z); place(c); });
      }
    }, true);
    root.addEventListener('mousedown', (e) => e.button === 1 && e.preventDefault(), true); // no Windows autoscroll
    root.addEventListener('wheel', (e) => {
      if (e.ctrlKey) { // also over the toolbar, so Chromium never page-zooms the whole OS
        e.preventDefault(); e.stopPropagation();
        const r = board.getBoundingClientRect();
        return setZoom(view.z * Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
      }
      if (e.target.closest('.cv-card, .cv-bar, .cv-menu')) return; // terminals and notes scroll themselves
      e.preventDefault();
      const horiz = e.shiftKey && !e.deltaX;
      view.x -= horiz ? e.deltaY : e.deltaX;
      view.y -= horiz ? 0 : e.deltaY;
      applyView(); save();
    }, { capture: true, passive: false });

    const setSpace = (v) => { spaceDown = v; root.classList.toggle('cv-space', v); };
    const onKey = (e) => {
      if (e.type === 'keyup' && e.code === 'Space') return setSpace(false); // always release, even if focus moved
      if (el.hidden) return;
      if (e.key === 'Escape' && !menu.hidden) { menu.hidden = true; return; }
      if (e.code !== 'Space' || isTyping(document.activeElement)) return;
      e.preventDefault();
      setSpace(true);
    };
    const onBlur = () => setSpace(false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    window.addEventListener('blur', onBlur);

    // Toolbar
    zoomIn.oninput = () => setZoom(zoomIn.value / 100);
    el.querySelectorAll('[data-z]').forEach((b) => (b.onclick = () => setZoom(Math.round((view.z + 0.1 * b.dataset.z) * 20) / 20)));
    el.querySelector('.cv-fit').onclick = fitAll;
    el.querySelector('.cv-tidy').onclick = tidy;
    el.querySelector('.cv-add').onclick = async () => {
      menu.hidden = !menu.hidden;
      if (menu.hidden) return;
      const a = el.querySelector('.cv-add').getBoundingClientRect(), rr = root.getBoundingClientRect();
      menu.style.left = `${a.left - rr.left - 8}px`;
      menu.style.top = `${a.bottom - rr.top + 12}px`;
      const ws = await ctx.workspaces().catch(() => []);
      const opts = [{ name: 'Home', path: window.os?.home || '' }, ...ws];
      if (lastCwd && !opts.some((w) => w.path === lastCwd)) opts.push({ name: baseName(lastCwd), path: lastCwd });
      wsSel.innerHTML = opts.map((w) => `<option value="${esc(w.path)}"${w.path === lastCwd ? ' selected' : ''}>${esc(w.name)}</option>`).join('');
    };
    wsSel.onchange = () => { lastCwd = wsSel.value; };
    menu.querySelectorAll('[data-kind]').forEach((b) => (b.onclick = () => { menu.hidden = true; newCard(b.dataset.kind); }));

    const offShown = ctx.on('app:shown', (id) => id === 'canvas' && refitSoon());

    // Restore the saved board, or start with Claude and Codex side by side.
    ctx.settings.get('canvas.layout', null).catch(() => null).then((saved) => {
      if (!alive) return;
      if (saved && Array.isArray(saved.cards)) {
        const v = saved.view || {};
        Object.assign(view, { x: +v.x || 0, y: +v.y || 0, z: clamp(+v.z || 1, ZMIN, ZMAX) });
        saved.cards.forEach((d) => addCard({ ...d }, false));
        lastCwd = saved.cards.find((d) => d.cwd)?.cwd || lastCwd;
        applyView();
        loaded = true;
        autoFit = !saved.view;
      } else {
        const home = window.os?.home || '';
        addCard({ type: 'claude', cwd: home, x: 0, y: 0 }, false);
        addCard({ type: 'codex', cwd: home, x: 664, y: 0 }, false);
        loaded = true;
        autoFit = true;
      }
      updateCount();
      if (autoFit && board.clientHeight > 200) fitAll();
    });
    // Fit once the board has its real size (the stylesheet loads async, the window maximizes after load,
    // the app may mount hidden). Until the user touches the view, keep refitting; after that, keep the centre still.
    let bw = 0, bh = 0;
    const ro = new ResizeObserver(() => {
      const w = board.clientWidth, h = board.clientHeight;
      if (!w || !h) return;
      if (autoFit && h > 200) fitAll();
      else if (bw && bh) { view.x += (w - bw) / 2; view.y += (h - bh) / 2; applyView(); }
      bw = w; bh = h;
    });
    ro.observe(board);
    root.addEventListener('pointerdown', () => { autoFit = false; }, true);
    root.addEventListener('wheel', () => { autoFit = false; }, true);
    applyView(); updateCount();

    return () => {
      alive = false;
      clearTimeout(fitT);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', onBlur);
      offShown();
      ro.disconnect();
      cards.forEach((c) => { try { c.term?.dispose?.(); } catch { /* already gone */ } });
    };
  },
};
