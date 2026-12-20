// Agents: SVG map of the synx-* subagents + a glass editor panel. Data comes from main/agents.js (agents:*, skills:*).
const NS = 'http://www.w3.org/2000/svg';
const DEPTS = {
  create: { label: 'Create', color: '#ff7ab6', angle: -135 },
  build: { label: 'Build', color: '#6ea8ff', angle: -45 },
  grow: { label: 'Grow', color: '#5de0a0', angle: 45 },
  run: { label: 'Run', color: '#ffc66e', angle: 135 },
};
// 24px stroke glyph paths per role
const G = {
  chief: 'M12 3l2.6 5.4 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.2l1-5.8L3.5 9.3l5.9-.9z',
  'clip-editor': 'M4 6h16v12H4zM9 6v12M15 6v12M4 10h5M15 14h5',
  'roblox-scripter': 'M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 6l-3 12',
  'roblox-builder': 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5',
  'ui-designer': 'M4 5h16v14H4zM4 9h16M8 13h4v3H8z',
  'thumbnail-artist': 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01',
  'trend-scout': 'M3 17l6-6 4 4 8-8M15 7h6v6',
  'social-poster': 'M21 4L3 11l7 2.5L12.5 21zM10 13.5L21 4',
  analyst: 'M5 20V10M12 20V4M19 20v-7',
  finance: 'M12 3v18M16.5 7.5c-.8-1.4-2.4-2-4.5-2-2.7 0-4 1.2-4 2.8 0 4 9 1.8 9 6 0 1.7-1.6 2.9-4.5 2.9-2.2 0-3.9-.8-4.8-2.2',
  researcher: 'M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4',
  writer: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  'code-reviewer': 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 12l2 2 4-4',
  devops: 'M6 3v12M6 15a3 3 0 106 0 3 3 0 10-6 0M18 9a3 3 0 10-6 0 3 3 0 106 0M15 12c0 3-3 3-6 3',
  scheduler: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 14h2',
  _: 'M12 3l8 4.5v9L12 21l-8-4.5v-9z',
};
const el = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  parent?.append(n);
  return n;
};
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const short = (n) => n.replace(/^synx-/, '');
const EX = 680, EY = 420; // exec-team ellipse radii (world units)
const pol = (deg, r) => [Math.cos((deg * Math.PI) / 180) * r, Math.sin((deg * Math.PI) / 180) * r];
const curve = (a, b, bend = 0.18) => {
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1];
  return `M${a[0]},${a[1]} Q${mx - dy * bend},${my + dx * bend} ${b[0]},${b[1]}`;
};

export default {
  id: 'agents', title: 'Agents', group: 'operate', hotkey: '4',
  icon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2.5"/><circle cx="5" cy="6" r="1.8"/><circle cx="19" cy="6" r="1.8"/><circle cx="12" cy="20" r="1.8"/><path d="M6.5 7.2l3.4 3.4M17.5 7.2l-3.4 3.4M12 14.5v3.7"/></svg>',

  mount(root, ctx) {
    if (!document.querySelector('link[data-css="agents"]')) {
      const l = document.createElement('link');
      l.rel = 'stylesheet'; l.href = './css/agents.css'; l.dataset.css = 'agents';
      document.head.append(l);
    }
    root.innerHTML = `
      <div class="ag-wrap">
        <header class="page-head ag-head">
          <div><div class="eyebrow">Know</div><h1>Agents</h1><p id="ag-count"></p></div>
          <span class="spacer"></span>
          <div class="toolbar ag-tools"><div class="seg" id="ag-view"><button class="on" data-v="map">Map</button><button data-v="cards">Cards</button></div>
          <button class="btn" id="ag-workflows">Workflows</button>
          <button class="btn" id="ag-fit">Fit</button>
          <button class="btn primary" id="ag-new">New agent</button></div>
        </header>
        <div class="ag-stage section"><div class="ag-scrim"></div><svg class="ag-svg"></svg><div class="ag-legend" id="ag-legend"></div><div class="ag-cards tiles" id="ag-cards" hidden></div></div>
        <aside class="ag-panel" hidden></aside>
      </div>`;
    const svg = root.querySelector('.ag-svg');
    const panel = root.querySelector('.ag-panel');
    const stage = root.querySelector('.ag-stage');

    let agents = [], allSkills = [], selected = null, running = new Set();
    let view = { x: 0, y: 0, k: 1 };
    const nodes = new Map(); // name -> <g>
    let world;

    const apply = () => world?.setAttribute('transform', `translate(${view.x},${view.y}) scale(${view.k})`);
    const fit = () => {
      // keep the map clear of the header (top 84px), the talk pill (bottom 96px) and an open side panel
      const r = stage.getBoundingClientRect();
      const w = r.width - (panel.hidden ? 0 : 400), top = 40, hgt = r.height - top - 8;
      view.k = Math.max(0.3, Math.min(w / (EX * 2 + 140), hgt / (EY * 2 + 100), 1.3)) || 1;
      view.x = w / 2; view.y = top + hgt / 2; apply();
    };

    // ---- layout ----
    function layout() {
      const pos = new Map();
      const mine = agents.filter((a) => a.editable);
      const chief = mine.find((a) => a.name === 'synx-chief');
      if (chief) pos.set(chief.name, [0, 0]);
      const hubs = {};
      for (const [d, m] of Object.entries(DEPTS)) {
        hubs[d] = pol(m.angle, 225);
        const list = mine.filter((a) => a !== chief && a.department === d);
        const out = m.angle; // fan the cluster outward from the hub
        list.forEach((a, i) => {
          const spread = Math.min(150, 50 * list.length);
          const ang = out + (list.length === 1 ? 0 : -spread / 2 + (spread / (list.length - 1)) * i);
          const [x, y] = pol(ang, 150);
          pos.set(a.name, [hubs[d][0] + x, hubs[d][1] + y]);
        });
      }
      const exec = agents.filter((a) => !a.editable);
      // exec team on a wide ellipse: the stage is landscape, so this keeps the map large enough to read
      exec.forEach((a, i) => { const [x, y] = pol(-90 + (360 / exec.length) * i, 1); pos.set(a.name, [x * EX, y * EY]); });
      return { pos, hubs, chief, mine, exec };
    }

    function draw() {
      svg.innerHTML = '';
      nodes.clear();
      const defs = el('defs', {}, svg);
      defs.innerHTML = `<filter id="agglow" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="9" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
        <radialGradient id="agcore"><stop offset="0" stop-color="#fff" stop-opacity=".30"/><stop offset="1" stop-color="#fff" stop-opacity=".04"/></radialGradient>`;
      world = el('g', {}, svg);
      const { pos, hubs, chief, mine, exec } = layout();
      const links = el('g', { class: 'ag-links' }, world);
      const rings = el('g', {}, world);
      el('circle', { r: 225, class: 'ag-orbit' }, rings);
      el('ellipse', { rx: EX, ry: EY, class: 'ag-orbit faint' }, rings);

      for (const [d, m] of Object.entries(DEPTS)) {
        const hp = hubs[d];
        if (chief) el('path', { d: curve([0, 0], hp, 0.12), class: 'ag-link strong', stroke: m.color }, links);
        for (const a of mine.filter((x) => x !== chief && x.department === d)) {
          const p = pos.get(a.name);
          el('path', { d: curve(hp, p, 0.2), class: 'ag-link', stroke: m.color, 'data-for': a.name }, links);
        }
        const g = el('g', { class: 'ag-hub', transform: `translate(${hp[0]},${hp[1]})` }, world);
        el('circle', { r: 17, stroke: m.color }, g);
        el('circle', { r: 5, fill: m.color }, g);
        const t = el('text', { y: -26, 'text-anchor': 'middle', fill: m.color }, g);
        t.textContent = m.label.toUpperCase();
      }
      for (const a of exec) {
        el('path', { d: curve([0, 0], pos.get(a.name), 0.05), class: 'ag-link exec' }, links);
      }
      for (const a of [...exec, ...mine]) addNode(a, pos.get(a.name), a === chief);
      apply();
      markRunning();
      drawCards();
    }

    function addNode(a, [x, y], isChief) {
      const m = DEPTS[a.department];
      const color = isChief ? '#ffffff' : (m?.color || '#c9d1e0');
      const r = isChief ? 46 : a.editable ? 32 : 19;
      const g = el('g', { class: `ag-node${a.editable ? '' : ' exec'}${selected === a.name ? ' sel' : ''}`, transform: `translate(${x},${y})`, 'data-name': a.name }, world);
      el('circle', { r: r + 12, class: 'ag-halo', fill: color }, g);
      if (isChief) { el('circle', { r: r + 14, class: 'ag-ring', stroke: '#fff' }, g); el('circle', { r: r + 26, class: 'ag-ring dash', stroke: '#fff' }, g); }
      el('circle', { r, class: 'ag-disc', stroke: color }, g);
      el('circle', { r, fill: 'url(#agcore)' }, g);
      const s = r * 0.9 / 12, key = short(a.name);
      el('path', { d: G[key] || G._, class: 'ag-glyph', stroke: color, transform: `translate(${-12 * s},${-12 * s}) scale(${s})`, 'stroke-width': 1.6 / s }, g);
      const t = el('text', { y: r + 17, 'text-anchor': 'middle', class: 'ag-label' }, g);
      t.textContent = a.editable ? a.title : a.name;
      const mt = el('g', { class: 'ag-model', transform: `translate(0,${r + 36})` }, g);
      const w = a.model.length * 6.4 + 18;
      el('rect', { x: -w / 2, y: -9, width: w, height: 18, rx: 9 }, mt);
      el('text', { y: 3.5, 'text-anchor': 'middle' }, mt).textContent = a.model;
      g.addEventListener('click', (e) => { e.stopPropagation(); select(a.name); });
      nodes.set(a.name, g);
    }

    const toHub = (a) => ctx.openApp('hub', { addAgent: a.name });
    const toTerm = (a, cwd) => ctx.openTerminal({ tool: 'claude', cwd: cwd || undefined, args: ['--agent', a.name], title: a.title || a.name });
    function drawCards() {
      const box = root.querySelector('#ag-cards');
      box.innerHTML = '';
      for (const a of [...agents.filter((x) => x.editable), ...agents.filter((x) => !x.editable)]) {
        const c = DEPTS[a.department]?.color || '#c9d1e0', sk = a.skills || [];
        const card = h(`<div class="card hoverable ag-card${running.has(a.name) ? ' live' : ''}" style="--c:${c}" data-name="${esc(a.name)}">
          <div class="ag-ch"><div class="ag-badge"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${G[short(a.name)] || G._}"/></svg></div>
            <div class="meta"><b class="ellipsis">${esc(a.title || a.name)}</b><small class="ellipsis">${esc(a.name)}</small></div><i class="dot live ag-livedot"></i></div>
          <p class="ag-role">${esc(a.description || 'No description yet.')}</p>
          <div class="ag-tags"><span class="chip accent">${esc(a.model)}</span><span class="chip">${esc(DEPTS[a.department]?.label || 'Exec team')}</span>${sk.slice(0, 2).map((x) => `<span class="chip">${esc(x)}</span>`).join('')}${sk.length > 2 ? `<span class="chip">+${sk.length - 2}</span>` : ''}</div>
          <div class="ag-cact"><button class="btn sm" data-act="hub">Add to Hub room</button><button class="btn sm ghost" data-act="term">Open in terminal</button></div></div>`);
        card.onclick = () => select(a.name);
        card.querySelector('[data-act=hub]').onclick = (e) => { e.stopPropagation(); toHub(a); };
        card.querySelector('[data-act=term]').onclick = (e) => { e.stopPropagation(); toTerm(a); };
        box.append(card);
      }
    }
    function setView(v) {
      root.querySelectorAll('#ag-view button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
      stage.dataset.view = v;
      root.querySelector('#ag-cards').hidden = v !== 'cards';
      svg.style.display = root.querySelector('#ag-legend').style.display = v === 'cards' ? 'none' : '';
      if (v === 'map') fit();
    }
    root.querySelectorAll('#ag-view button').forEach((b) => { b.onclick = () => setView(b.dataset.v); });

    function markRunning() {
      root.querySelectorAll('.ag-card').forEach((c) => c.classList.toggle('live', running.has(c.dataset.name)));
      for (const [n, g] of nodes) g.classList.toggle('live', running.has(n));
      root.querySelector('#ag-count').textContent =
        `${agents.filter((a) => a.editable).length} synx agents · ${agents.filter((a) => !a.editable).length} exec-team agents (read-only)` +
        (running.size ? ` · ${running.size} running` : '');
    }

    // ---- panel ----
    function select(name) {
      selected = name;
      nodes.forEach((g, n) => g.classList.toggle('sel', n === name));
      const a = agents.find((x) => x.name === name);
      if (a) openPanel(a);
    }

    function openPanel(a, isNew = false) {
      const wasHidden = panel.hidden;
      panel.hidden = false; stage.classList.add('has-panel');
      if (wasHidden) fit(); // re-center the map in the space left of the panel
      const ro = !a.editable;
      const picked = new Set(a.skills);
      panel.innerHTML = `
        <div class="ag-phead">
          <div class="ag-badge" style="--c:${DEPTS[a.department]?.color || '#c9d1e0'}"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${G[short(a.name)] || G._}"/></svg></div>
          <div class="ag-ptitle">${isNew ? `<div class="ag-namebox"><span>synx-</span><input id="f-name" placeholder="agent-name" spellcheck="false"></div>` : `<b>${esc(a.title || a.name)}</b><code>${esc(a.name)}</code>`}
            <span class="ag-live-pill" ${running.has(a.name) ? '' : 'hidden'}>running</span></div>
          <button class="ag-x" id="f-close" title="Close">&times;</button>
        </div>
        <div class="ag-acts"><button class="btn accent" id="f-hub" ${isNew ? 'disabled' : ''}>Add to Hub room</button><button class="btn" id="f-term" ${isNew ? 'disabled' : ''}>Open in terminal</button></div>
        ${ro ? '<div class="ag-ro well">Part of your exec team. Shown read-only here.</div>' : ''}
        <label>When to use it<textarea id="f-desc" rows="3" ${ro ? 'disabled' : ''}>${esc(a.description)}</textarea></label>
        <div class="ag-row">
          <label>Model<select id="f-model" ${ro ? 'disabled' : ''}>${['opus', 'sonnet', 'haiku'].map((m) => `<option ${a.model === m ? 'selected' : ''}>${m}</option>`).join('')}${['opus', 'sonnet', 'haiku'].includes(a.model) ? '' : `<option selected>${esc(a.model)}</option>`}</select></label>
          <label>Department<select id="f-dept" ${ro ? 'disabled' : ''}>${Object.entries(DEPTS).map(([k, v]) => `<option value="${k}" ${a.department === k ? 'selected' : ''}>${v.label}</option>`).join('')}${DEPTS[a.department] ? '' : '<option selected>Exec team</option>'}</select></label>
        </div>
        <div class="ag-skills"><div class="ag-lbl">Skills <span id="f-count"></span></div>
          ${ro ? '' : '<input id="f-sq" class="ag-search" placeholder="Search skills..." spellcheck="false">'}
          <div class="chip ag-chips" id="f-chips"></div></div>
        <label class="grow">System prompt<textarea id="f-prompt" ${ro ? 'disabled' : ''} spellcheck="false" placeholder="You are ... Rules: ...">${esc(a.prompt)}</textarea></label>
        <div class="ag-foot">
          ${ro ? '' : '<button class="btn primary" id="f-save">Save</button>'}
          <select id="f-ws" class="ag-ws" title="Workspace" ${isNew ? 'disabled' : ''}><option value="">Open in workspace...</option></select>
        </div>`;
      const q = (id) => panel.querySelector(id);
      const chips = q('#f-chips');
      const renderChips = () => {
        const term = (q('#f-sq')?.value || '').toLowerCase();
        const list = allSkills.filter((s) => picked.has(s.name) || !ro).filter((s) => !term || s.name.includes(term) || s.description.toLowerCase().includes(term));
        // skills the agent lists that don't exist locally still show, so nothing is silently dropped
        for (const n of picked) if (!allSkills.some((s) => s.name === n)) list.push({ name: n, description: 'not found in ~/.claude/skills' });
        list.sort((x, y) => (picked.has(y.name) - picked.has(x.name)) || x.name.localeCompare(y.name));
        chips.innerHTML = '';
        for (const s of list) {
          const c = h(`<button class="chip ag-chip${picked.has(s.name) ? ' on' : ''}" title="${esc(s.description)}">${esc(s.name)}</button>`);
          if (!ro) c.onclick = () => { picked.has(s.name) ? picked.delete(s.name) : picked.add(s.name); renderChips(); };
          chips.append(c);
        }
        q('#f-count').textContent = `(${picked.size})`;
      };
      renderChips();
      q('#f-sq')?.addEventListener('input', renderChips);
      q('#f-close').onclick = () => { panel.hidden = true; selected = null; nodes.forEach((g) => g.classList.remove('sel')); stage.classList.remove('has-panel'); fit(); };
      ctx.workspaces().then((ws) => {
        const sel = q('#f-ws');
        for (const w of ws || []) sel.append(new Option(w.name, w.path));
      }).catch(() => {});
      q('#f-hub').onclick = () => toHub(a);
      q('#f-term').onclick = () => toTerm(a);
      q('#f-ws').onchange = (e) => { if (e.target.value) { toTerm(a, e.target.value); e.target.value = ''; } };
      const saveBtn = q('#f-save');
      if (saveBtn) saveBtn.onclick = async () => {
        const fields = { description: q('#f-desc').value.trim(), model: q('#f-model').value, department: q('#f-dept').value, skills: [...picked], prompt: q('#f-prompt').value };
        try {
          if (isNew) {
            const name = `synx-${q('#f-name').value.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '')}`;
            await window.os.invoke('agents:create', name, fields);
            ctx.toast(`Created ${name}`, 'ok');
            await load(); select(name);
          } else {
            await window.os.invoke('agents:save', a.name, fields);
            ctx.toast(`Saved ${a.name}`, 'ok');
            await load(); select(a.name);
          }
        } catch (e) { ctx.toast(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), 'error'); }
      };
    }

    function newAgent() {
      selected = null; nodes.forEach((g) => g.classList.remove('sel'));
      openPanel({ name: 'synx-new', title: 'New agent', description: '', model: 'sonnet', department: 'create', skills: [], prompt: '', editable: true }, true);
    }

    async function load() {
      try {
        [agents, allSkills] = await Promise.all([window.os.invoke('agents:list'), window.os.invoke('skills:list').catch(() => [])]);
      } catch (e) {
        stage.append(h(`<div class="ag-empty">Could not load agents: ${esc(e.message || e)}</div>`));
        return;
      }
      draw();
    }

    // ---- pan / zoom ----
    let drag = null;
    svg.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('.ag-node')) return; // capturing here would retarget the node's click to the svg
      drag = { x: e.clientX - view.x, y: e.clientY - view.y, moved: false }; svg.setPointerCapture(e.pointerId); svg.classList.add('grab'); });
    svg.addEventListener('pointermove', (e) => { if (!drag) return; view.x = e.clientX - drag.x; view.y = e.clientY - drag.y; drag.moved = true; apply(); });
    svg.addEventListener('pointerup', () => { drag = null; svg.classList.remove('grab'); });
    svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = svg.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
      const k = Math.min(3, Math.max(0.3, view.k * Math.exp(-e.deltaY * 0.0015)));
      view.x = mx - ((mx - view.x) / view.k) * k; view.y = my - ((my - view.y) / view.k) * k; view.k = k; apply();
    }, { passive: false });
    root.querySelector('#ag-fit').onclick = fit;
    root.querySelector('#ag-workflows').onclick = () => ctx.openApp('workflows');
    root.querySelector('#ag-new').onclick = newAgent;

    root.querySelector('#ag-legend').innerHTML = Object.values(DEPTS).map((d) => `<span><i style="background:${d.color}"></i>${d.label}</span>`).join('') + '<span><i class="dim"></i>Exec team</span><span><i class="pulse"></i>Running</span>';

    // a live session started with `--agent <name>` lights its node. The Terminal's 'sessions' event carries no args,
    // so take them from the main process (pty:list holds only live PTYs, from Terminal and Canvas alike).
    let seq = 0;
    const refreshRunning = async (list) => {
      const my = ++seq;
      const live = await window.os.invoke('pty:list').catch(() => []);
      if (my !== seq) return;
      running = new Set();
      for (const s of [...(list || []), ...(live || [])]) {
        if (s.running === false) continue;
        const a = s.args || [];
        const i = a.indexOf('--agent');
        if (i >= 0 && a[i + 1]) running.add(a[i + 1]);
      }
      markRunning();
      if (!panel.hidden && selected) panel.querySelector('.ag-live-pill')?.toggleAttribute('hidden', !running.has(selected));
    };
    const off = ctx.on('sessions', refreshRunning);
    // Canvas terminals and a not-yet-mounted Terminal publish nothing, so also check on show
    const offShown = ctx.on('app:shown', (id) => { if (id === 'agents') { refreshRunning([]); ctx.emit('sessions:request'); } });

    load().then(() => { fit(); refreshRunning([]); ctx.emit('sessions:request'); });
    // Re-centre when the window is resized (not on app switches, which only hide/show at the same size).
    let lastW = 0, lastH = 0;
    const ro = new ResizeObserver(() => {
      const { width: w, height: h } = stage.getBoundingClientRect();
      if (!w || !h || (w === lastW && h === lastH)) return;
      if (lastW) fit();
      lastW = w; lastH = h;
    });
    ro.observe(stage);
    return () => { off?.(); offShown?.(); ro.disconnect(); };
  },
};
