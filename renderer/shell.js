// Shell: app registry, sidebar, routing, appearance, talk pill, and the ctx API every app receives (see CONTRACT.md).
import { initWallpaper } from './lib/wallpaper.js';

const APP_IDS = ['home', 'hub', 'terminal', 'canvas', 'workflows', 'brain', 'agents', 'usage', 'workspaces', 'settings'];

// ---------- shared helpers (my apps import these; other apps may too) ----------
const svg = (body, extra = '') => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" ${extra}>${body}</svg>`;

export const ICONS = {
  home: svg('<path d="M3.5 10.5 12 4l8.5 6.5"/><path d="M5.5 9v10.5h13V9"/><path d="M10 19.5v-5h4v5"/>'),
  workflows: svg('<rect x="3" y="4" width="7" height="6" rx="1.5"/><rect x="14" y="14" width="7" height="6" rx="1.5"/><path d="M6.5 10v4a3 3 0 0 0 3 3H14M11 14l3 3-3 3"/>'),
  terminal: svg('<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="m7 9.5 3 2.5-3 2.5M12.5 15H17"/>'),
  canvas: svg('<rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="10" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="16.5" width="7" height="4" rx="1.6"/>'),
  workspaces: svg('<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><path d="M3.5 10.5h17"/>'),
  agents: svg('<circle cx="12" cy="5.5" r="2.2"/><circle cx="5.5" cy="17.5" r="2.2"/><circle cx="18.5" cy="17.5" r="2.2"/><path d="M10.8 7.4 6.7 15.6M13.2 7.4l4.1 8.2M7.7 17.5h8.6"/>'),
  usage: svg('<path d="M4 20h16"/><path d="M7 16.5V11M12 16.5V6M17 16.5V8.5"/>'),
  files: svg('<path d="M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5z"/><path d="M14 3.5v5h5M9 13h6M9 16.5h4"/>'),
  notes: svg('<path d="M5 4.5h10l4 4v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-14a1 1 0 0 1 1-1z"/><path d="M8 10h8M8 13.5h8M8 17h5"/>'),
  launcher: svg('<rect x="4" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.8"/>'),
  settings: svg('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
  // tools and misc
  claude: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M12 2.5l1.6 6.1 6.2-2.4-4.3 5 5 3.9-6.3-.3-.9 6.7L12 15.8l-1.3 5.7-.9-6.7-6.3.3 5-3.9-4.3-5 6.2 2.4z"/></svg>',
  codex: svg('<path d="M12 2.8 20 7.4v9.2l-8 4.6-8-4.6V7.4z"/><path d="m9 10 2.5 2L9 14M13 14.5h2.5"/>'),
  agy: svg('<path d="M4.5 19.5 12 4.5l7.5 15"/><path d="M8.3 14h7.4"/>', 'stroke-width="2"'),
  shell: svg('<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="m7 9.5 3 2.5-3 2.5M12.5 15H17"/>'),
  hub: svg('<path d="M4 5.5h10.5A1.5 1.5 0 0 1 16 7v6a1.5 1.5 0 0 1-1.5 1.5H9l-3.5 3v-3H4A1.5 1.5 0 0 1 2.5 13V7A1.5 1.5 0 0 1 4 5.5z"/><path d="M19 9.5h.5A1.5 1.5 0 0 1 21 11v6a1.5 1.5 0 0 1-1.5 1.5h-1v3l-3.5-3H12"/>'),
  brain: svg('<path d="M12 5.5a3 3 0 0 0-5.6-1.4A3 3 0 0 0 4 9a3 3 0 0 0 .5 5.6A3.5 3.5 0 0 0 9 19.5a3 3 0 0 0 3-1.5V5.5z"/><path d="M12 5.5a3 3 0 0 1 5.6-1.4A3 3 0 0 1 20 9a3 3 0 0 1-.5 5.6 3.5 3.5 0 0 1-4.5 4.9 3 3 0 0 1-3-1.5"/>'),
  monitor: svg('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M9 20h6M12 16v4"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  folder: svg('<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>'),
  search: svg('<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>'),
  x: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  refresh: svg('<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 5v6h-6"/>'),
  branch: svg('<circle cx="6.5" cy="5.5" r="2"/><circle cx="6.5" cy="18.5" r="2"/><circle cx="17.5" cy="8.5" r="2"/><path d="M6.5 7.5v9M17.5 10.5c0 4-5 3-9.5 6.5"/>'),
  cpu: svg('<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9.5 9.5h5v5h-5zM9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/>'),
  memory: svg('<rect x="3" y="7" width="18" height="10" rx="1.5"/><path d="M7 10.5v3M11 10.5v3M15 10.5v3M6 17v2.5M18 17v2.5"/>'),
  clock: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
  arrow: svg('<path d="M5 12h13M13 6l6 6-6 6"/>'),
  external: svg('<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/>'),
  key: svg('<circle cx="8" cy="15" r="4"/><path d="m11 12 8.5-8.5M16 7l2.5 2.5M14 9l2 2"/>'),
  info: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8v.2"/>'),
  palette: svg('<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.3 0 1.8-.9 1.4-2-.5-1.3.3-2.5 1.7-2.5h2a3.4 3.4 0 0 0 3.4-3.4C20.5 7.3 16.7 3.5 12 3.5z"/><circle cx="7.8" cy="11" r="1.1"/><circle cx="10.5" cy="7.5" r="1.1"/><circle cx="15" cy="7.8" r="1.1"/>'),
  tools: svg('<path d="M14.5 6.5a3.5 3.5 0 0 0 4.6 4.6l-8.6 8.6a2 2 0 0 1-2.8-2.8z"/><path d="M14.5 6.5 17 4l3 3-2.5 2.5"/>'),
  user: svg('<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c1.2-3.6 4-5.3 7.5-5.3s6.3 1.7 7.5 5.3"/>'),
  note: svg('<path d="M5 4.5h10l4 4v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-14a1 1 0 0 1 1-1z"/><path d="M8 10h8M8 13.5h8M8 17h5"/>'),
};

// The AIs of the OS (CONTRACT v2). `avatar(tool)` renders the shared .avatar chip from DESIGN.md.
export const AI_TOOLS = {
  claude: { name: 'Claude', long: 'Claude Code' },
  codex: { name: 'Codex', long: 'Codex' },
  agy: { name: 'Agy', long: 'Antigravity' },
  shell: { name: 'Shell', long: 'PowerShell' },
};
export const avatar = (tool, cls = '') => `<span class="avatar ${AI_TOOLS[tool] ? tool : 'user'} ${cls}" title="${AI_TOOLS[tool]?.long || tool}">${ICONS[tool] || ''}</span>`;

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function ago(ms) {
  if (!ms) return '—';
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} d ago`;
  return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

// Stable colour per workspace name.
export function hue(name) {
  let h = 0;
  for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 360;
}

export const fmtTokens = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(Math.round(n || 0)));
export const fmtMoney = (n) => `$${(n || 0) >= 100 ? Math.round(n).toLocaleString() : (n || 0).toFixed(2)}`;
export const fmtBytes = (n) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : `${Math.round(n / 1024 ** 2)} MB`);
export const tidyPath = (p) => String(p || '').replace(window.os?.home || '\0', '~');

export function logo(size = 20) {
  const id = `lg${Math.random().toString(36).slice(2, 7)}`;
  return `<svg viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--accent)" stop-opacity=".7"/><stop offset="1" style="stop-color:var(--accent)" stop-opacity=".14"/></linearGradient></defs>
    <rect x="1" y="1" width="30" height="30" rx="8" fill="url(#${id})"/>
    <rect x="1.5" y="1.5" width="29" height="29" rx="7.5" fill="none" stroke="#fff" stroke-opacity=".44"/>
    <path d="M21.2 10.6c-1.1-1.4-2.9-2.3-5.1-2.3-2.9 0-4.9 1.5-4.9 3.7 0 4.9 10.6 2.8 10.6 8 0 2.3-2.1 3.9-5.4 3.9-2.4 0-4.5-.9-5.8-2.6" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/>
  </svg>`;
}

export const APPEARANCE = { tint: 0.08, blur: 5, opacity: 0.22, accent: '#a7c6ed', material: 'acrylic' };
const LEGACY_APPEARANCE = { tint: 0.3, blur: 24, opacity: 0.4, accent: '#8ab4ff', material: 'acrylic' };

// ---------- event bus + ctx ----------
const bus = new Map();
const on = (ev, cb) => { (bus.get(ev) || bus.set(ev, new Set()).get(ev)).add(cb); return () => bus.get(ev).delete(cb); };
const emit = (ev, data) => bus.get(ev)?.forEach((cb) => { try { cb(data); } catch (e) { console.error(e); } });

const apps = new Map();
const views = new Map(); // id -> { el, cleanup } : apps stay mounted so terminals keep running
let current = null;

const ctx = {
  on, emit,
  openApp,
  openTerminal(opts) { openApp('terminal'); emit('terminal:open', opts); },
  settings: {
    get: (key, fallback) => window.os.invoke('store:get', `settings.${key}`, fallback),
    set: async (key, value) => { await window.os.invoke('store:set', `settings.${key}`, value); emit('settings', { key, value }); },
  },
  toast(text, kind = 'info') {
    const t = document.createElement('div');
    t.className = `toast ${kind}`;
    t.textContent = text;
    document.getElementById('toasts').append(t);
    setTimeout(() => t.classList.add('out'), 3200);
    setTimeout(() => t.remove(), 3700);
  },
  async workspaces() {
    const extra = await ctx.settings.get('workspaces.extra', []);
    const root = await window.os.invoke('store:get', 'settings.workspaces.root', null).catch(() => null);
    const scanned = await window.os.invoke('fs:workspaces', root || null).catch(() => []);
    const seen = new Set(scanned.map((w) => w.path.toLowerCase()));
    return [...scanned, ...(extra || []).filter((w) => w?.path && !seen.has(w.path.toLowerCase()))];
  },
  // additions (not in CONTRACT.md, safe to ignore)
  icon: (id) => ICONS[id] || '',
  apps: () => [...apps.values()].map(({ id, title, group, hotkey }) => ({ id, title, group, hotkey, icon: apps.get(id).icon || ICONS[id] || '' })),
};

function openApp(id, params) {
  const app = apps.get(id);
  if (!app) return ctx.toast(`App "${id}" is not available`, 'error');
  if (current && views.get(current)) views.get(current).el.hidden = true;
  let v = views.get(id);
  if (!v) {
    const el = document.createElement('section');
    el.className = `app app-${id}`;
    document.getElementById('main').append(el);
    v = { el, cleanup: null };
    views.set(id, v);
    try { v.cleanup = app.mount(el, ctx, params) || null; } catch (e) {
      console.error(e);
      const box = document.createElement('div');
      box.className = 'app-error';
      box.textContent = `${app.title} failed to load: ${String(e?.message || e)}`;
      el.replaceChildren(box);
    }
  } else if (params) emit(`${id}:params`, params);
  v.el.hidden = false;
  current = id;
  document.body.dataset.app = id;
  document.getElementById('crumb').textContent = app.title;
  document.querySelectorAll('#sidebar [data-app]').forEach((b) => {
    const active = b.dataset.app === id;
    b.classList.toggle('active', active);
    if (active) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  emit('app:shown', id);
}

// ---------- appearance ----------
function applyAppearance(a) {
  const v = { ...APPEARANCE, ...(a || {}) };
  const r = document.documentElement.style;
  r.setProperty('--tint', v.tint);
  r.setProperty('--blur', `${v.blur}px`);
  r.setProperty('--glass-a', v.opacity);
  r.setProperty('--accent', v.accent);
}

// ---------- sidebar ----------
const el = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; };

let sessions = [];
let wsList = [];
const QUICK = ['claude', 'codex', 'agy', 'shell'];
let quickTools = QUICK;
const workflowStates = new Map();

function renderSidebar() {
  const nav = document.getElementById('sidebar');
  nav.replaceChildren();
  const scroll = el('div', 'sb-scroll');
  nav.append(scroll);

  for (const [g, label] of Object.entries({ build: 'AI', operate: 'Know', system: 'System' })) {
    const list = [...apps.values()].filter((a) => a.group === g);
    if (!list.length) continue;
    scroll.append(el('div', 'nav-group', esc(label)));
    for (const a of list) {
      const b = el('button', 'nav-item');
      b.dataset.app = a.id;
      b.title = a.hotkey ? `${a.title} (Ctrl+${a.hotkey})` : a.title;
      const badge = a.id === 'terminal' ? '<span class="badge" data-sessions hidden></span>' : a.id === 'workflows' ? '<span class="badge" data-workflow-count hidden></span>' : '';
      b.innerHTML = `<span class="ico">${a.icon || ICONS[a.id] || ICONS.launcher}</span><span class="label">${esc(a.title)}</span>${badge}${a.hotkey ? `<kbd>^${esc(a.hotkey)}</kbd>` : ''}`;
      b.onclick = () => openApp(a.id);
      b.classList.toggle('active', a.id === current);
      if (a.id === current) b.setAttribute('aria-current', 'page');
      scroll.append(b);
    }
  }

  scroll.append(el('div', 'nav-group', 'Launch'));
  const quick = el('div', 'sb-quick');
  for (const t of QUICK.filter((x) => quickTools.includes(x))) {
    const b = el('button', '', `${avatar(t, 'sm')}<span>${AI_TOOLS[t].name}</span>`);
    b.dataset.tool = t;
    b.title = `New ${AI_TOOLS[t].long} terminal`;
    b.onclick = () => ctx.openTerminal({ tool: t });
    quick.append(b);
  }
  quick.style.gridTemplateColumns = `repeat(${quick.children.length || 1}, 1fr)`;
  scroll.append(quick);

  const wsHead = el('div', 'nav-group', `<span>Workspaces</span><span class="ws-more" data-all>${wsList.length ? `All ${wsList.length}` : ''}</span>`);
  wsHead.querySelector('[data-all]').onclick = () => openApp('workspaces');
  scroll.append(wsHead);
  for (const w of wsList.slice(0, 8)) {
    const row = el('div', 'ws-item');
    row.title = `${w.path}\nClick: Claude here · +: Codex here`;
    row.tabIndex = 0;
    row.innerHTML = `<span class="ws-dot" style="background:hsl(${hue(w.name)} 70% 72%)">${esc(w.name[0]?.toUpperCase() || '?')}</span><span class="ws-name">${esc(w.name)}</span><button class="ws-codex" title="Codex in ${esc(w.name)}" aria-label="Codex in ${esc(w.name)}">+</button>`;
    row.onclick = () => ctx.openTerminal({ tool: 'claude', cwd: w.path, title: w.name });
    row.onkeydown = (e) => e.key === 'Enter' && e.target === row && row.click();
    row.querySelector('.ws-codex').onclick = (e) => { e.stopPropagation(); ctx.openTerminal({ tool: 'codex', cwd: w.path, title: w.name }); };
    scroll.append(row);
  }
  if (wsList.length > 8) {
    const more = el('div', 'ws-more', `${wsList.length - 8} more…`);
    more.onclick = () => openApp('workspaces');
    scroll.append(more);
  }
  if (!wsList.length) scroll.append(el('div', 'ws-more', 'No workspaces yet'));

  const foot = el('div', 'sb-foot');
  foot.innerHTML = `
    <div class="sb-usage" data-usage="claude" title="Claude Code today vs your busiest day this week"><span>Claude</span><div class="meter claude"><i></i></div><span class="val">—</span></div>
    <div class="sb-usage" data-usage="codex" title="Codex today vs your busiest day this week"><span>Codex</span><div class="meter codex"><i></i></div><span class="val">—</span></div>
    <div class="sb-monitor" title="Choose monitor">${ICONS.monitor}<span data-monitor>Monitor</span></div>`;
  foot.querySelectorAll('.sb-usage').forEach((u) => (u.onclick = () => openApp('usage')));
  foot.querySelector('.sb-monitor').onclick = () => openApp('settings', { section: 'monitor' });
  nav.append(foot);
  renderSessions();
  renderWorkflowBadge();
  refreshUsage(false);
  refreshMonitor();
}

function renderSessions() {
  const b = document.querySelector('#sidebar [data-sessions]');
  if (!b) return;
  const n = sessions.filter((s) => s.running !== false).length;
  b.textContent = n;
  b.hidden = !n;
}

function renderWorkflowBadge() {
  const badge = document.querySelector('#sidebar [data-workflow-count]');
  if (!badge) return;
  const active = [...workflowStates.values()].filter((status) => status === 'planning' || status === 'running').length;
  badge.textContent = active;
  badge.title = `${active} active workflow${active === 1 ? '' : 's'}`;
  badge.hidden = active === 0;
}

let usageCache = null;
async function refreshUsage(refetch = true) {
  if (refetch || !usageCache) {
    try { usageCache = await window.os.invoke('usage:summary', { range: '7d' }); } catch { usageCache = null; }
  }
  for (const tool of ['claude', 'codex']) {
    const row = document.querySelector(`#sidebar [data-usage="${tool}"]`);
    if (!row) continue;
    const days = usageCache?.days || [];
    const today = days[days.length - 1]?.[tool]?.tokens || 0;
    const peak = Math.max(1, ...days.map((d) => d[tool]?.tokens || 0));
    row.querySelector('i').style.setProperty('--v', `${usageCache ? Math.round((today / peak) * 100) : 0}%`);
    row.querySelector('.val').textContent = usageCache ? fmtTokens(today) : '—';
  }
}

async function refreshMonitor() {
  const label = document.querySelector('#sidebar [data-monitor]');
  if (!label) return;
  try {
    const list = await window.os.invoke('win:displays');
    const d = list.find((x) => x.current) || list[0];
    label.textContent = d ? `Monitor ${d.index} of ${list.length} · ${d.width}×${d.height}` : 'Monitor';
  } catch { label.textContent = 'Monitor'; }
}

async function refreshWorkspaces() {
  try { wsList = await ctx.workspaces(); } catch { wsList = []; }
  renderSidebar();
  fillTalkSelect();
}

// ---------- talk pill ----------
async function fillTalkSelect() {
  const sel = document.getElementById('talk-ws');
  const home = window.os?.home || '';
  const saved = (await ctx.settings.get('talk.cwd', null).catch(() => null)) || (await ctx.settings.get('tools.defaultWorkspace', null).catch(() => null)) || home;
  const opts = [{ name: 'Home', path: home }, ...wsList.filter((w) => w.path !== home)];
  sel.innerHTML = opts.map((w) => `<option value="${esc(w.path)}">${esc(w.name)}</option>`).join('');
  sel.value = opts.some((w) => w.path === saved) ? saved : home;
}

function setupTalk() {
  const form = document.getElementById('talk');
  const input = document.getElementById('talk-input');
  const sel = document.getElementById('talk-ws');
  const mode = document.getElementById('talk-mode');
  const MODES = {
    claude: { icon: ICONS.claude, ph: 'Talk to Claude…', aria: 'Prompt for Claude', send: 'Start Claude with this prompt' },
    hub: { icon: ICONS.hub, ph: 'Ask the AI room…', aria: 'Message for the Hub room', send: 'Open this in the Hub' },
    team: { icon: ICONS.workflows, ph: 'Delegate a goal…', aria: 'Goal for the AI team', send: 'Open this goal in Workflows' },
  };
  const updateMode = () => {
    const m = MODES[mode.value] || MODES.claude;
    form.dataset.mode = mode.value;
    form.querySelector('.talk-mark').innerHTML = m.icon;
    input.placeholder = m.ph;
    input.setAttribute('aria-label', m.aria);
    form.querySelector('.send').title = m.send;
  };
  let modeTouched = false;
  mode.onchange = () => {
    modeTouched = true;
    updateMode();
    ctx.settings.set('talk.mode', mode.value).catch(() => {});
  };
  ctx.settings.get('talk.mode', 'claude').then((saved) => {
    if (!modeTouched) { mode.value = MODES[saved] ? saved : 'claude'; updateMode(); }
  }).catch(() => {});
  updateMode();
  sel.onchange = () => ctx.settings.set('talk.cwd', sel.value).catch(() => {});
  form.onsubmit = (e) => {
    e.preventDefault();
    const prompt = input.value.trim();
    if (!prompt) return input.focus();
    if (mode.value === 'team') {
      ctx.openApp('workflows', { goal: prompt, cwd: sel.value || undefined });
    } else if (mode.value === 'hub') {
      ctx.openApp('hub', { prefill: prompt, cwd: sel.value || undefined });
    } else {
      // A leading space keeps a prompt like "-p hi" from being read as a claude flag.
      ctx.openTerminal({ tool: 'claude', args: [prompt.startsWith('-') ? ` ${prompt}` : prompt], cwd: sel.value || undefined, title: prompt.slice(0, 40) });
    }
    input.value = '';
    input.blur();
  };
  input.onkeydown = (e) => { if (e.key === 'Escape') input.blur(); };
}

// ---------- clock ----------
function tickClock() {
  document.getElementById('title-clock').textContent = new Date().toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

// ---------- boot ----------
async function boot() {
  // Appearance first so the first paint already has the user's tint and accent.
  let appearance = await ctx.settings.get('appearance', null).catch(() => null);
  if (appearance && Object.keys(appearance).length === Object.keys(LEGACY_APPEARANCE).length &&
      Object.entries(LEGACY_APPEARANCE).every(([key, value]) => appearance[key] === value)) {
    appearance = { ...APPEARANCE };
    await ctx.settings.set('appearance', appearance).catch(() => {});
  }
  applyAppearance(appearance);
  if (appearance?.material && appearance.material !== 'acrylic') window.os.invoke('system:material', appearance.material).catch(() => {});
  initWallpaper(ctx);
  quickTools = (await ctx.settings.get('tools.quick', null).catch(() => null)) || quickTools;
  document.querySelector('#titlebar .logo').innerHTML = logo(20);

  for (const id of APP_IDS) {
    try { apps.set(id, (await import(`./apps/${id}.js`)).default); } catch (e) { console.error(`app ${id}`, e); }
  }
  renderSidebar();
  setupTalk();
  document.querySelectorAll('[data-win]').forEach((b) => (b.onclick = () => window.os.invoke(`win:${b.dataset.win}`)));
  window.os.on?.('win:state', ({ maximized }) => {
    const b = document.querySelector('[data-win="max"]');
    b.innerHTML = maximized ? '&#xE923;' : '&#xE922;';
    b.title = maximized ? 'Restore' : 'Maximize';
    b.setAttribute('aria-label', b.title);
  });
  // Capture phase: a focused terminal (xterm) swallows Ctrl+2..8 as control codes, so app hotkeys must run first.
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && !e.shiftKey && !e.altKey) {
      if (e.key.toLowerCase() === 'k') {
        if (e.target.closest?.('.xterm')) return; // Ctrl+K stays a terminal key (kill line)
        e.preventDefault();
        if (getComputedStyle(document.getElementById('talk')).display === 'none') openApp('home');
        document.getElementById('talk-input').focus();
        return;
      }
      const a = [...apps.values()].find((x) => x.hotkey === e.key);
      if (a) { e.preventDefault(); e.stopPropagation(); openApp(a.id); }
    }
    if (e.key === 'F12') window.os.invoke('win:devtools');
  }, true);

  on('appearance', applyAppearance); // live preview from Settings, not saved
  on('sessions', (list) => { sessions = Array.isArray(list) ? list : []; renderSessions(); });
  const applyOsName = (name) => {
    const n = String(name || '').trim() || 'Your Personal OS';
    document.querySelector('[data-osname]').textContent = n;
    document.title = n;
  };
  ctx.settings.get('profile.osName', '').then(applyOsName).catch(() => {});
  on('settings', ({ key, value }) => {
    if (key === 'profile.osName') applyOsName(value);
    if (key === 'appearance') applyAppearance(value);
    if (key === 'workspaces.extra' || key === 'workspaces.root') refreshWorkspaces();
    if (key === 'tools.quick') { quickTools = value || []; renderSidebar(); }
    if (key === 'display') setTimeout(refreshMonitor, 400);
    if (key === 'tools.defaultWorkspace' || key === 'talk.cwd') fillTalkSelect();
  });
  window.os.on?.('usage:updated', () => refreshUsage(true));
  window.os.on?.('workflow:changed', (run) => {
    if (run?.id) { workflowStates.set(run.id, run.status); renderWorkflowBadge(); }
  });
  window.os.invoke('workflow:list').then((runs) => {
    for (const run of runs || []) if (!workflowStates.has(run.id)) workflowStates.set(run.id, run.status);
    renderWorkflowBadge();
  }).catch(() => {});

  tickClock();
  setInterval(tickClock, 10_000);
  // SYNX_APP=settings:monitor opens an app on a section (handy for screenshots)
  const [startId, section] = (new URLSearchParams(location.search).get('app') || 'home').split(':');
  openApp(apps.has(startId) ? startId : 'home', section ? { section } : undefined);
  refreshWorkspaces();
  emit('sessions:request');
}

window.synx = ctx; // for debugging in devtools
boot();
