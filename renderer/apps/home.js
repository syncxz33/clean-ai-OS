// Home: AI command centre. Ask box -> Hub, quick launch, rooms, live terminals, brain, usage, workspaces.
import { ICONS, esc, ago, hue, fmtTokens, avatar, AI_TOOLS, tidyPath } from '../shell.js';

const greeting = (h) => (h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening');
const AIS = ['claude', 'codex', 'agy'];
const nameOf = (t) => AI_TOOLS[t]?.long || AI_TOOLS[t]?.name || t;
const invoke = (ch, ...a) => window.os.invoke(ch, ...a);

export default {
  id: 'home', title: 'Home', icon: ICONS.home, group: 'build', hotkey: '1',
  mount(el, ctx) {
    if (!document.querySelector('link[href="css/home.css"]')) document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="css/home.css">');
    el.innerHTML = `
      <div class="hm">
        <section class="hm-hero">
          <div class="hm-hello">
            <div class="eyebrow" data-date></div>
            <h1 data-greet></h1>
            <div class="hm-clock tnum"><span data-hm></span><small data-sec></small></div>
          </div>
          <form class="hm-ask glass" data-ask>
            <div class="hm-ask-top">
              <span class="avatars">${AIS.map((t) => avatar(t, 'sm round')).join('')}</span>
              <b>Ask your AIs</b><span class="faint">They share one room and one Brain</span>
            </div>
            <textarea rows="2" placeholder="Describe a task. Claude, Codex and Antigravity will pick it up together…" data-q></textarea>
            <div class="row"><span class="faint hm-hint"><kbd>Enter</kbd> to send to the Hub</span><span class="spacer"></span><button class="btn primary" type="submit">Open in Hub ${ICONS.arrow}</button></div>
          </form>
          <div class="hm-status" data-status></div>
        </section>

        <div class="hm-launch">
          ${AIS.map((t) => `<button class="hm-tile ${t}" data-new="${t}">${avatar(t)}<span class="meta"><b>${esc(nameOf(t))}</b><small>New terminal</small></span></button>`).join('')}
          <button class="hm-tile hub" data-room><span class="avatar user">${ICONS.hub}</span><span class="meta"><b>New Hub room</b><small>All AIs together</small></span></button>
        </div>

        <div class="hm-grid">
          <section class="section hm-rooms">
            <header class="section-head"><h2>Hub rooms</h2><span class="chip" data-rcount>0</span><span class="spacer"></span><button class="btn sm ghost" data-open="hub">Open ${ICONS.arrow}</button></header>
            <div class="list" data-rooms></div>
          </section>
          <section class="section hm-sessions">
            <header class="section-head"><h2>Live terminals</h2><span class="chip" data-scount>0</span><span class="spacer"></span><button class="btn sm ghost" data-open="terminal">Open ${ICONS.arrow}</button></header>
            <div class="list" data-sessions></div>
          </section>
          <section class="section hm-brain">
            <header class="section-head"><h2>Recent memories</h2><span class="spacer"></span><button class="btn sm ghost" data-open="brain">Brain ${ICONS.arrow}</button></header>
            <div class="hm-mem" data-brain></div>
          </section>
          <section class="section hm-usage">
            <header class="section-head"><h2>Today</h2><span class="spacer"></span><button class="btn sm ghost" data-open="usage">Usage ${ICONS.arrow}</button></header>
            <div data-usage><div class="faint hm-more">Reading usage…</div></div>
          </section>
          <section class="section hm-ws">
            <header class="section-head"><h2>Recent workspaces</h2><span class="spacer"></span><button class="btn sm ghost" data-open="workspaces">All ${ICONS.arrow}</button></header>
            <div class="list" data-ws></div>
          </section>
        </div>
      </div>`;
    const $ = (s) => el.querySelector(s);
    const cwdDefault = () => ctx.settings.get('tools.defaultWorkspace', null).catch(() => null);

    let userName = '';
    const loadName = () => ctx.settings.get('profile.name', '').then((n) => { userName = n || ''; tick(); }).catch(() => {});
    loadName();
    const tick = () => {
      const d = new Date();
      $('[data-date]').textContent = d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
      $('[data-greet]').textContent = `${greeting(d.getHours())}${userName ? `, ${userName}` : ''}`;
      $('[data-hm]').textContent = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
      $('[data-sec]').textContent = String(d.getSeconds()).padStart(2, '0');
    };
    tick();

    // ask box
    const q = $('[data-q]');
    const send = () => { const text = q.value.trim(); ctx.openApp('hub', text ? { prefill: text } : undefined); q.value = ''; };
    $('[data-ask]').onsubmit = (e) => { e.preventDefault(); send(); };
    q.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } };

    // launch tiles
    el.querySelectorAll('[data-new]').forEach((b) => (b.onclick = async () => {
      const cwd = await cwdDefault();
      ctx.openTerminal({ tool: b.dataset.new, ...(cwd ? { cwd } : {}) });
    }));
    $('[data-room]').onclick = async () => { const cwd = await cwdDefault(); ctx.openApp('hub', cwd ? { cwd } : undefined); };
    el.querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => ctx.openApp(b.dataset.open)));

    let sessions = [], rooms = [], wsCount = 0;
    const status = () => {
      const live = sessions.filter((s) => s.running !== false).length;
      const busy = rooms.filter((r) => r.running).length;
      $('[data-status]').innerHTML = `
        <span class="chip ${live ? 'ok' : ''}"><span class="dot ${live ? 'live' : 'idle'}"></span>${live} terminal${live === 1 ? '' : 's'} live</span>
        <span class="chip ${busy ? 'accent' : ''}"><span class="dot ${busy ? 'busy' : 'idle'}"></span>${busy} room${busy === 1 ? '' : 's'} working</span>
        <span class="chip">${ICONS.workspaces}${wsCount} workspaces</span>`;
    };

    const emptyBox = (ico, title, text) => `<div class="empty"><div class="empty-ico">${ico}</div><h3>${esc(title)}</h3><p>${esc(text)}</p></div>`;

    // hub rooms
    const renderRooms = async () => {
      try { rooms = (await invoke('hub:rooms')) || []; } catch { rooms = null; }
      const box = $('[data-rooms]');
      if (!rooms) { rooms = []; box.innerHTML = emptyBox(ICONS.hub, 'Hub not available', 'Rooms appear here once the Hub is running.'); }
      else if (!rooms.length) box.innerHTML = emptyBox(ICONS.hub, 'No rooms yet', 'Ask your AIs above to start the first one.');
      else {
        box.innerHTML = rooms.slice(0, 5).map((r) => `
          <div class="list-item" data-id="${esc(r.id)}">
            <span class="avatars">${(r.participants || []).slice(0, 3).map((p) => avatar(p.tool, 'sm round')).join('')}</span>
            <span class="meta"><b>${esc(r.title || 'Room')}</b><small>${esc(r.last ? `${r.last.name}: ${r.last.text}` : 'No messages yet')}</small></span>
            <span class="trail">${r.running ? '<span class="dot busy" title="Working"></span>' : ''}<span class="faint tnum">${esc(ago(r.updated))}</span></span>
          </div>`).join('');
        box.querySelectorAll('.list-item').forEach((r) => (r.onclick = () => ctx.openApp('hub', { roomId: r.dataset.id })));
      }
      $('[data-rcount]').textContent = rooms.length;
      status();
    };

    // terminals
    const renderSessions = () => {
      const box = $('[data-sessions]');
      $('[data-scount]').textContent = sessions.length;
      if (!sessions.length) box.innerHTML = emptyBox(ICONS.terminal, 'No terminals open', 'Launch Claude, Codex or Antigravity above.');
      else {
        box.innerHTML = sessions.slice(0, 5).map((s) => `
          <div class="list-item" data-sid="${esc(s.id ?? s.key)}">
            ${avatar(s.tool, 'sm')}
            <span class="meta"><b>${esc(s.title || nameOf(s.tool))}</b><small>${esc(tidyPath(s.cwd))}</small></span>
            <span class="trail"><span class="faint tnum">${s.startedAt ? esc(ago(s.startedAt)) : ''}</span><span class="dot ${s.running !== false ? 'live' : 'idle'}"></span></span>
          </div>`).join('') + (sessions.length > 5 ? `<div class="faint hm-more">+${sessions.length - 5} more</div>` : '');
        box.querySelectorAll('.list-item').forEach((r) => (r.onclick = () => ctx.openApp('terminal', { focus: r.dataset.sid })));
      }
      status();
    };

    // brain
    const renderBrain = async () => {
      const box = $('[data-brain]');
      let list;
      try { list = await invoke('brain:list', { kinds: ['memory'] }); } catch { list = null; }
      if (!list) { box.innerHTML = emptyBox(ICONS.brain, 'Brain not available', 'Shared memories will show up here.'); return; }
      list = list.sort((a, b) => (+!!b.pinned - +!!a.pinned) || (b.updated || 0) - (a.updated || 0)).slice(0, 3);
      if (!list.length) { box.innerHTML = emptyBox(ICONS.brain, 'Nothing remembered yet', 'Every AI can read and add memories here.'); return; }
      box.innerHTML = list.map((m) => `
        <button class="hm-memory" data-ref="${esc(m.ref)}">
          <b class="ellipsis">${m.pinned ? '<span class="chip accent">Pinned</span> ' : ''}${esc(m.title)}</b>
          <p>${esc(String(m.preview || '').replace(/[#*_`>-]+/g, ' ').slice(0, 200))}</p>
          <small class="faint">${esc(m.source || 'you')} · ${esc(ago(m.updated))}</small>
        </button>`).join('');
      box.querySelectorAll('.hm-memory').forEach((b) => (b.onclick = () => ctx.openApp('brain', { ref: b.dataset.ref })));
    };

    // usage (today)
    const renderUsage = async () => {
      const box = $('[data-usage]');
      let u;
      try { u = await invoke('usage:summary', { range: '7d' }); } catch { box.innerHTML = emptyBox(ICONS.usage, 'Usage unavailable', 'Reading CLI logs failed.'); return; }
      const days = u.days || [];
      const today = days[days.length - 1] || {};
      const tools = AIS.filter((t) => t !== 'agy' || u.tools?.agy || today.agy);
      const max = Math.max(1, ...days.map((d) => tools.reduce((n, t) => n + (d[t]?.tokens || 0), 0)));
      box.innerHTML = `
        <div class="stats hm-stats">${tools.map((t) => `<div class="stat" data-tone="${t}"><span class="stat-label">${esc(nameOf(t))}</span><b class="stat-value">${fmtTokens(today[t]?.tokens || 0)}</b><span class="stat-sub">tokens today</span></div>`).join('')}</div>
        <div class="hm-bars">${days.map((d) => {
          const label = new Date(`${d.day}T12:00`).toLocaleDateString(undefined, { weekday: 'narrow' });
          return `<div class="hm-bar" title="${esc(d.day)}: ${tools.map((t) => `${nameOf(t)} ${fmtTokens(d[t]?.tokens || 0)}`).join(' · ')}"><div class="hm-bar-stack">${tools.map((t) => `<i class="${t}" style="height:${((d[t]?.tokens || 0) / max) * 100}%"></i>`).join('')}</div><small>${esc(label)}</small></div>`;
        }).join('')}</div>`;
    };

    // workspaces
    const renderWs = async () => {
      const box = $('[data-ws]');
      let list = [];
      try { list = await ctx.workspaces(); } catch { /* none */ }
      wsCount = list.length; status();
      if (!list.length) { box.innerHTML = emptyBox(ICONS.workspaces, 'No workspaces', 'Add a project folder in Workspaces.'); return; }
      let info = [];
      try { info = await invoke('system:pathInfo', list.map((w) => w.path)); } catch { /* optional */ }
      const rows = list.map((w, i) => ({ ...w, ...(info[i] || {}) })).sort((a, b) => (b.mtime || 0) - (a.mtime || 0)).slice(0, 4);
      box.innerHTML = rows.map((w) => `
        <div class="list-item hm-ws-row" data-path="${esc(w.path)}">
          <span class="ico hm-ws-ico" style="--h:${hue(w.name)}">${esc(w.name[0]?.toUpperCase() || '?')}</span>
          <span class="meta"><b>${esc(w.name)}</b><small>${esc(ago(w.mtime))}${w.git ? ` · ${esc(w.git)}` : ''}</small></span>
          <span class="hm-ws-go">${AIS.map((t) => `<button class="btn icon sm ghost" data-tool="${t}" title="${esc(nameOf(t))} here">${ICONS[t]}</button>`).join('')}</span>
        </div>`).join('');
      box.querySelectorAll('.hm-ws-row').forEach((r) => {
        const w = rows.find((x) => x.path === r.dataset.path);
        r.onclick = (e) => ctx.openTerminal({ tool: e.target.closest('[data-tool]')?.dataset.tool || 'claude', cwd: w.path, title: w.name });
      });
    };

    status(); renderSessions(); renderRooms(); renderBrain(); renderUsage(); renderWs();

    let visible = true;
    const timers = [setInterval(tick, 1000), setInterval(() => visible && renderRooms(), 15000), setInterval(() => visible && renderUsage(), 5 * 60 * 1000)];
    const offs = [
      ctx.on('sessions', (list) => { sessions = Array.isArray(list) ? list : []; renderSessions(); }),
      ctx.on('app:shown', (id) => { visible = id === 'home'; if (visible) { renderRooms(); renderBrain(); } }),
      ctx.on('settings', ({ key }) => { if (key === 'workspaces.extra') renderWs(); }),
      window.os.on?.('hub:changed', () => visible && renderRooms()),
      window.os.on?.('brain:changed', renderBrain),
      window.os.on?.('usage:updated', renderUsage),
    ];
    ctx.emit('sessions:request');
    return () => { timers.forEach(clearInterval); offs.forEach((f) => f?.()); };
  },
};
