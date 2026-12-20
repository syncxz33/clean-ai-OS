// Brain: the shared long-term memory of every AI. Browse, search, edit and map what Claude, Codex and Antigravity know.
import { ICONS, esc, ago, tidyPath, avatar as aiAvatar } from '../shell.js';
import { md } from '../lib/md.js';

const KINDS = { memory: 'Memory', room: 'Room', terminal: 'Terminal' };
const srcKey = (s) => { s = String(s || '').toLowerCase(); return s.includes('claude') ? 'claude' : s.includes('codex') ? 'codex' : /agy|antigrav/.test(s) ? 'agy' : s === 'room' || s === 'terminal' ? s : 'you'; };
const srcColor = (s) => ({ claude: 'var(--claude)', codex: 'var(--codex-mark)', agy: 'var(--agy)' })[srcKey(s)] || 'var(--accent)';
const avatar = (s, cls = 'sm') => {
  const k = srcKey(s);
  if (k === 'claude' || k === 'codex' || k === 'agy') return aiAvatar(k, cls);
  if (k === 'room' || k === 'terminal') return `<span class="avatar ${cls}" style="--c:${k === 'room' ? '#8f9bb3' : '#3a3f4a'}" title="${k}">${k === 'room' ? ICONS.hub : ICONS.terminal}</span>`;
  return `<span class="avatar user ${cls}" title="${esc(s)}">${esc(String(s || '?').trim()[0]?.toUpperCase() || '?')}</span>`;
};
const IC = {
  pin: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4h6l-1 5 3 3v1.5H7V12l3-3zM12 13.5V20"/></svg>',
  trash: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7M10.5 11v5M13.5 11v5"/></svg>',
  map: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="7" r="2.3"/><circle cx="18" cy="6" r="2.3"/><circle cx="12" cy="18" r="2.3"/><path d="M8 8l3 8M16 8l-3 8M8.3 6.8l7.4-.6"/></svg>',
  list: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M8 6.5h12M8 12h12M8 17.5h12M4 6.5h.01M4 12h.01M4 17.5h.01"/></svg>',
};

export default {
  id: 'brain', title: 'Brain', icon: ICONS.brain, group: 'operate', hotkey: '7',
  mount(el, ctx, params) {
    if (!document.querySelector('link[href="css/brain.css"]')) document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="css/brain.css">');
    el.innerHTML = `
      <div class="br">
        <header class="page-head br-head">
          <div><div class="eyebrow">Know</div><h1>Brain</h1><p>Shared memory every AI reads.</p></div>
          <span class="spacer"></span>
          <button class="btn primary" data-new>${ICONS.plus}New memory</button>
        </header>
        <div class="toolbar br-bar">
          <div class="br-stats" data-stats></div>
          <span class="spacer"></span>
          <div class="br-srcs" data-srcs></div>
          <span class="sep"></span>
          <div class="seg" data-view><button data-v="list" class="on">${IC.list}List</button><button data-v="map">${IC.map}Map</button></div>
          <button class="btn sm ghost" data-folder>${ICONS.folder}Open folder</button>
        </div>
        <div class="br-body">
          <nav class="glass br-rail" data-rail></nav>
          <section class="glass br-mid">
            <label class="search br-search">${ICONS.search}<input type="search" placeholder="Search everything the AIs know" data-q /></label>
            <div class="br-list" data-list></div>
            <div class="br-map well" data-map hidden><canvas data-cv></canvas><span class="br-maphint" data-hint></span></div>
          </section>
          <section class="glass br-detail" data-detail></section>
        </div>
      </div>`;
    const $ = (s) => el.querySelector(s);
    let all = [], shown = [], filter = 'all', q = '', view = 'list', sel = null, mode = 'read', dir = '';
    let searchTimer = 0, saveTimer = 0, dirty = null, confirmDel = false, seq = 0;

    const matches = (e) => filter === 'all' || (filter === 'pinned' ? e.pinned : filter.startsWith('tag:') ? e.tags.includes(filter.slice(4)) : e.kind === filter);

    async function load() {
      all = await window.os.invoke('brain:list').catch(() => []);
      if (!dir) dir = await window.os.invoke('brain:dir').catch(() => '');
      renderChrome();
      await runSearch();
    }

    async function runSearch() {
      const my = ++seq;
      const rows = q.trim() ? await window.os.invoke('brain:search', q, { limit: 120 }).catch(() => []) : all;
      if (my !== seq) return;
      shown = rows.filter(matches);
      renderList();
      if (view === 'map') drawMap(true);
    }

    function renderChrome() {
      const n = (k) => all.filter((e) => e.kind === k).length;
      $('[data-stats]').innerHTML = [['memory', 'memories'], ['room', 'room transcripts'], ['terminal', 'terminal logs']].map(([k, l]) => `<span class="chip br-stat"><b class="tnum">${n(k)}</b>${l}</span>`).join('');
      $('[data-folder]').title = dir ? tidyPath(dir) : '';
      const by = {};
      for (const e of all.filter((x) => x.kind === 'memory')) by[srcKey(e.source)] = (by[srcKey(e.source)] || 0) + 1;
      $('[data-srcs]').innerHTML = Object.entries(by).map(([s, c]) => `<span class="br-src" title="${c} written by ${esc(s)}">${avatar(s)}<i>${c}</i></span>`).join('');
      const tags = {};
      for (const e of all) for (const t of e.tags) tags[t] = (tags[t] || 0) + 1;
      const item = (id, label, count) => `<button class="br-f${filter === id ? ' on' : ''}" data-f="${esc(id)}"><span>${esc(label)}</span><i>${count}</i></button>`;
      $('[data-rail]').innerHTML = `<h4>Library</h4>
        ${item('all', 'All', all.length)}${item('pinned', 'Pinned', all.filter((e) => e.pinned).length)}${item('memory', 'Memories', n('memory'))}${item('room', 'Rooms', n('room'))}${item('terminal', 'Terminals', n('terminal'))}
        ${Object.keys(tags).length ? '<h4>Tags</h4>' : ''}${Object.entries(tags).sort((a, b) => b[1] - a[1]).map(([t, c]) => item(`tag:${t}`, `# ${t}`, c)).join('')}`;
    }

    function renderList() {
      const box = $('[data-list]');
      if (!all.length) {
        box.innerHTML = `<div class="empty br-empty"><div class="empty-ico">${ICONS.memory}</div><b>The brain is empty</b><span>AIs save memories by writing a line that starts with <code>REMEMBER:</code> in a Hub room. Everything lands in one plain-markdown folder that Claude, Codex and Antigravity can all read. You can also add one yourself.</span><button class="btn accent" data-new>${ICONS.plus}New memory</button></div>`;
        return;
      }
      if (!shown.length) { box.innerHTML = `<div class="empty"><div class="empty-ico">${ICONS.search}</div><span>Nothing matches${q ? ` “${esc(q)}”` : ' this filter'}.</span></div>`; return; }
      box.innerHTML = shown.map((e) => `
        <button class="br-row${e.ref === sel ? ' on' : ''}" data-ref="${esc(e.ref)}">
          ${avatar(e.kind === 'memory' ? e.source : e.kind)}
          <span class="br-rb">
            <span class="br-rt"><b>${esc(e.title)}</b>${e.pinned ? `<em title="Pinned">${IC.pin}</em>` : ''}<time>${ago(e.updated)}</time></span>
            <span class="br-rs">${esc((e.snippet || e.preview || '').replace(/^---[\s\S]*?---/, '').trim().replace(/[*#`>_]|^\s*-\s/gm, '').replace(/\s+/g, ' ').slice(0, 150))}</span>
            <span class="br-rg"><span class="chip">${KINDS[e.kind]}</span>${e.tags.slice(0, 4).map((t) => `<span class="chip accent">#${esc(t)}</span>`).join('')}</span>
          </span>
        </button>`).join('');
    }

    // ---------- detail ----------
    async function select(ref, edit = false) {
      await flush();
      sel = ref; mode = edit ? 'write' : 'read'; confirmDel = false;
      renderList();
      await renderDetail();
      if (view === 'map') drawMap();
    }

    async function renderDetail() {
      const box = $('[data-detail]');
      if (!sel) {
        box.innerHTML = `<div class="empty br-empty"><div class="empty-ico">${ICONS.search}</div><b>Pick something</b><span>Select a memory, room or terminal log to read it. Memories are editable and save as you type.</span></div>`;
        return;
      }
      let e;
      try { e = await window.os.invoke('brain:get', sel); } catch { sel = null; return renderDetail(); }
      if (e.ref !== sel) return;
      const isMem = e.kind === 'memory';
      const body = e.kind === 'terminal' ? `<pre class="br-log">${esc(e.body.slice(-30000))}</pre>` : `<div class="br-md">${md(e.body.length > 40000 ? '…\n' + e.body.slice(-40000) : e.body)}</div>`;
      box.innerHTML = `
        <div class="br-dh">
          ${avatar(isMem ? e.source : e.kind)}
          <div class="br-dt">
            ${isMem && mode === 'write' ? `<input class="br-title" data-title value="${esc(e.title)}" placeholder="Title" />` : `<h2>${esc(e.title)}</h2>`}
            <span class="mono">${KINDS[e.kind]} · ${esc(e.source)} · updated ${ago(e.updated)}</span>
          </div>
          ${isMem ? `<button class="btn icon sm${e.pinned ? ' accent' : ''}" data-pin title="${e.pinned ? 'Unpin' : 'Pin: every AI sees pinned memories'}">${IC.pin}</button>
            <div class="seg" data-mode><button data-m="read" class="${mode === 'read' ? 'on' : ''}">Read</button><button data-m="write" class="${mode === 'write' ? 'on' : ''}">Edit</button></div>` : ''}
        </div>
        ${isMem && mode === 'write' ? `<input class="br-tags" data-tags value="${esc(e.tags.join(', '))}" placeholder="tags, separated by commas" />
          <textarea class="br-ta" data-body placeholder="Write in markdown. Every AI in synxmzOS can read this.">${esc(e.body)}</textarea>
          <div class="br-save" data-saved>Saved</div>`
          : `${e.tags.length ? `<div class="br-rg br-dtags">${e.tags.map((t) => `<button class="chip accent" data-tag="${esc(t)}">#${esc(t)}</button>`).join('')}</div>` : ''}${body}`}
        <div class="br-actions">
          <button class="btn sm accent" data-ask>${ICONS.agents}Ask the AIs about this</button>
          <button class="btn sm" data-reveal>${ICONS.external}Show file</button>
          <span class="spacer"></span>
          ${isMem ? `<button class="btn sm danger" data-del>${IC.trash}${confirmDel ? 'Move to trash? Click again' : 'Delete'}</button>` : ''}
        </div>`;
      box._entry = e;
    }

    const collect = () => {
      const box = $('[data-detail]'), e = box._entry;
      if (!e || !box.querySelector('[data-body]')) return null;
      return { id: e.id, title: box.querySelector('[data-title]').value.trim() || 'Untitled', tags: box.querySelector('[data-tags]').value.split(',').map((t) => t.trim()).filter(Boolean), body: box.querySelector('[data-body]').value, source: e.source, pinned: e.pinned };
    };
    const queueSave = () => {
      dirty = true; const s = $('[data-saved]'); if (s) s.textContent = 'Saving…';
      clearTimeout(saveTimer); saveTimer = setTimeout(flush, 650);
    };
    async function flush() {
      clearTimeout(saveTimer);
      if (!dirty) return;
      dirty = false;
      const data = collect();
      if (!data) return;
      try { const saved = await window.os.invoke('brain:save', data); $('[data-detail]')._entry = saved; const s = $('[data-saved]'); if (s) s.textContent = 'Saved'; }
      catch (err) { ctx.toast(`Could not save: ${err.message || err}`, 'error'); }
    }

    // ---------- events ----------
    el.addEventListener('click', async (ev) => {
      const t = ev.target.closest('button'); if (!t) return;
      if (t.dataset.f) { filter = t.dataset.f; renderChrome(); runSearch(); }
      else if (t.dataset.ref) select(t.dataset.ref);
      else if (t.dataset.tag) { filter = `tag:${t.dataset.tag}`; renderChrome(); runSearch(); }
      else if (t.dataset.v) { view = t.dataset.v; setView(); }
      else if ('new' in t.dataset) {
        try { const e = await window.os.invoke('brain:save', { title: 'New memory', body: '', tags: [], source: 'you' }); filter = 'all'; q = ''; $('[data-q]').value = ''; await load(); select(e.ref, true); }
        catch (err) { ctx.toast(`Could not create: ${err.message || err}`, 'error'); }
      }
      else if ('folder' in t.dataset) window.os.invoke('fs:reveal', dir).catch(() => {});
      else if ('reveal' in t.dataset) window.os.invoke('fs:reveal', $('[data-detail]')._entry.path).catch(() => {});
      else if (t.dataset.m) { await flush(); mode = t.dataset.m; renderDetail(); }
      else if ('pin' in t.dataset) { await flush(); const e = $('[data-detail]')._entry; await window.os.invoke('brain:save', { id: e.id, title: e.title, tags: e.tags, body: e.body, source: e.source, pinned: !e.pinned }); }
      else if ('del' in t.dataset) {
        if (!confirmDel) { confirmDel = true; renderDetail(); setTimeout(() => { if (confirmDel) { confirmDel = false; renderDetail(); } }, 4000); return; }
        const ref = sel; dirty = false; sel = null; confirmDel = false;
        await window.os.invoke('brain:remove', ref).catch((err) => ctx.toast(String(err.message || err), 'error'));
        ctx.toast('Moved to the brain trash folder', 'ok'); renderDetail();
      }
      else if ('ask' in t.dataset) {
        await flush(); const e = $('[data-detail]')._entry;
        ctx.openApp('hub', { prefill: `Read ${e.ref} in the shared brain (${tidyPath(e.path)}) titled "${e.title}". What do you think, and what should we do next?` });
      }
    });
    el.addEventListener('input', (ev) => {
      if (ev.target.matches('[data-q]')) { q = ev.target.value; clearTimeout(searchTimer); searchTimer = setTimeout(runSearch, 160); }
      else if (ev.target.matches('[data-title],[data-tags],[data-body]')) queueSave();
    });

    function setView() {
      el.querySelectorAll('[data-v]').forEach((b) => b.classList.toggle('on', b.dataset.v === view));
      $('[data-list]').hidden = view === 'map'; $('[data-map]').hidden = view !== 'map';
      if (view === 'map') requestAnimationFrame(() => drawMap(true));
    }

    // ---------- map: memories linked by shared tags, force-directed ----------
    let nodes = [], links = [], raf = 0, hover = null, W = 0, H = 0;
    const cv = $('[data-cv]');
    const cx = cv.getContext('2d');
    function sizeMap() {
      const r = cv.parentElement.getBoundingClientRect(), d = devicePixelRatio || 1;
      W = Math.max(200, r.width); H = Math.max(200, r.height - 0);
      cv.width = W * d; cv.height = H * d; cv.style.width = `${W}px`; cv.style.height = `${H}px`; cx.setTransform(d, 0, 0, d, 0, 0);
    }
    function drawMap(rebuild) {
      if (view !== 'map') return;
      sizeMap();
      const mems = shown.filter((e) => e.kind === 'memory');
      if (rebuild || nodes.length !== mems.length) {
        const old = new Map(nodes.map((n) => [n.e.ref, n]));
        nodes = mems.map((e, i) => old.get(e.ref) ? Object.assign(old.get(e.ref), { e }) : { e, x: W / 2 + Math.cos(i) * 80 * (1 + i % 3), y: H / 2 + Math.sin(i) * 80 * (1 + i % 3), vx: 0, vy: 0 });
        links = [];
        for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
          const n = nodes[i].e.tags.filter((t) => nodes[j].e.tags.includes(t)).length;
          if (n) links.push([nodes[i], nodes[j], n]);
        }
        $('[data-hint]').textContent = nodes.length ? `${nodes.length} memories · ${links.length} links by shared tag · click a node` : '';
        let ticks = 0;
        cancelAnimationFrame(raf);
        const step = () => { simulate(); paint(); if (++ticks < 260 && view === 'map') raf = requestAnimationFrame(step); };
        step();
      } else paint();
    }
    function simulate() {
      for (const a of nodes) for (const b of nodes) {
        if (a === b) continue;
        let dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy || 1;
        const f = 2600 / d2, d = Math.sqrt(d2); a.vx += (dx / d) * f; a.vy += (dy / d) * f;
      }
      for (const [a, b, w] of links) {
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, f = (d - 110) * 0.012 * Math.min(2, w);
        a.vx += (dx / d) * f; a.vy += (dy / d) * f; b.vx -= (dx / d) * f; b.vy -= (dy / d) * f;
      }
      for (const n of nodes) {
        n.vx += (W / 2 - n.x) * 0.004; n.vy += (H / 2 - n.y) * 0.004;
        n.vx *= 0.82; n.vy *= 0.82; n.x = Math.min(W - 30, Math.max(30, n.x + n.vx)); n.y = Math.min(H - 30, Math.max(30, n.y + n.vy));
      }
    }
    const css = (v) => getComputedStyle(el).getPropertyValue(v).trim() || '#a7c6ed';
    function paint() {
      cx.clearRect(0, 0, W, H);
      cx.lineCap = 'round';
      for (const [a, b, w] of links) { cx.strokeStyle = `rgba(255,255,255,${0.1 + Math.min(3, w) * 0.07})`; cx.lineWidth = 1 + w * 0.4; cx.beginPath(); cx.moveTo(a.x, a.y); cx.lineTo(b.x, b.y); cx.stroke(); }
      const accent = css('--accent');
      cx.font = '11.5px "Segoe UI Variable Text", "Segoe UI", sans-serif'; cx.textAlign = 'center';
      for (const n of nodes) {
        const on = n.e.ref === sel, r = (n.e.pinned ? 9 : 6.5) + (on ? 2 : 0) + (n === hover ? 1.5 : 0);
        const raw = srcColor(n.e.source); let col = raw.startsWith('var(') ? css(raw.slice(4, -1)) : raw; if (!/^#[0-9a-f]{6}$/i.test(col)) col = accent;
        const g = cx.createRadialGradient(n.x, n.y, 0, n.x, n.y, r * 3.2); g.addColorStop(0, col + '55'); g.addColorStop(1, col + '00');
        cx.fillStyle = g; cx.beginPath(); cx.arc(n.x, n.y, r * 3.2, 0, 7); cx.fill();
        cx.fillStyle = col; cx.beginPath(); cx.arc(n.x, n.y, r, 0, 7); cx.fill();
        if (on) { cx.strokeStyle = '#fff'; cx.lineWidth = 2; cx.stroke(); }
        if (on || n === hover || nodes.length < 40) { cx.fillStyle = 'rgba(245,246,248,.92)'; cx.shadowColor = 'rgba(0,0,0,.8)'; cx.shadowBlur = 4; cx.fillText(n.e.title.slice(0, 28), n.x, n.y + r + 14); cx.shadowBlur = 0; }
      }
    }
    const pick = (ev) => { const r = cv.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top; return nodes.find((n) => Math.hypot(n.x - x, n.y - y) < 14) || null; };
    cv.addEventListener('mousemove', (ev) => { const h = pick(ev); if (h !== hover) { hover = h; cv.style.cursor = h ? 'pointer' : 'default'; paint(); } });
    cv.addEventListener('click', (ev) => { const n = pick(ev); if (n) select(n.e.ref); });
    const ro = new ResizeObserver(() => { if (view === 'map') { sizeMap(); paint(); } });
    ro.observe($('[data-map]'));

    const offChanged = window.os.on('brain:changed', () => { if (!dirty) load().then(() => { if (sel && !$('[data-detail]').querySelector('[data-body]:focus,[data-title]:focus,[data-tags]:focus')) renderDetail(); }); });
    const offParams = ctx.on('brain:params', (p) => { if (p?.ref) select(p.ref); });
    renderDetail();
    load();
    if (params?.ref) select(params.ref); // Home: open that memory on first mount too
    return () => { clearTimeout(searchTimer); flush(); cancelAnimationFrame(raf); ro.disconnect(); offChanged?.(); offParams?.(); };
  },
};
