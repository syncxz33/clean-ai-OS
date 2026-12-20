// Workspaces: every project folder (your projects folder + folders you add) with one-click Claude / Codex / Antigravity, a Hub room, or Explorer.
import { ICONS, avatar, esc, ago, hue, tidyPath } from '../shell.js';

const KIND_LABEL = { node: 'Node', python: 'Python', rust: 'Rust', go: 'Go', roblox: 'Roblox', claude: 'CLAUDE.md', agents: 'AGENTS.md', web: 'Web' };
const basename = (p) => String(p).replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p;

export default {
  id: 'workspaces', title: 'Workspaces', icon: ICONS.workspaces, group: 'operate', hotkey: '9',
  mount(el, ctx) {
    if (!document.querySelector('link[href="css/workspaces.css"]')) document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="css/workspaces.css">');
    el.innerHTML = `
      <div class="ws">
        <header class="page-head">
          <div><div class="eyebrow">Know</div><h1>Workspaces</h1><p data-sub>Loading…</p></div>
          <span class="spacer"></span>
          <label class="search">${ICONS.search}<input type="search" placeholder="Filter workspaces" data-q /></label>
          <div class="seg" data-sort><button data-s="recent" class="on">Recent</button><button data-s="name">Name</button></div>
          <button class="btn primary" data-add>${ICONS.plus}Add folder</button>
        </header>
        <div class="ws-grid" data-grid></div>
      </div>`;
    const $ = (s) => el.querySelector(s);
    let rows = [], extra = [], def = null, q = '', sort = 'recent';

    let rootPath = 'Projects';
    async function load() {
      let list = [];
      try { list = await ctx.workspaces(); } catch { /* fs area missing */ }
      extra = (await ctx.settings.get('workspaces.extra', []).catch(() => [])) || [];
      def = await ctx.settings.get('tools.defaultWorkspace', null).catch(() => null);
      rootPath = (await ctx.settings.get('workspaces.root', null).catch(() => null)) || (await window.os.invoke('fs:defaultRoot').catch(() => 'Projects'));
      let info = [];
      try { info = await window.os.invoke('system:pathInfo', list.map((w) => w.path)); } catch { /* optional details */ }
      const extraPaths = new Set(extra.map((w) => w.path.toLowerCase()));
      rows = list.map((w, i) => ({ ...w, ...(info[i] || { exists: true }), extra: extraPaths.has(w.path.toLowerCase()) }));
      render();
    }

    function render() {
      const scanned = rows.filter((r) => !r.extra).length;
      $('[data-sub]').textContent = `${scanned} in ${String(rootPath).split(/[\\/]/).filter(Boolean).pop()}${extra.length ? ` · ${extra.length} added` : ''}  ·  start Claude, Codex or Antigravity right in a project`;
      const list = rows
        .filter((r) => !q || r.name.toLowerCase().includes(q) || r.path.toLowerCase().includes(q))
        .sort(sort === 'name' ? (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }) : (a, b) => (b.mtime || 0) - (a.mtime || 0));
      const grid = $('[data-grid]');
      if (!list.length) {
        grid.innerHTML = `<div class="ws-empty empty"><div class="empty-ico">${ICONS.folder}</div><h3>${rows.length ? 'No match' : 'No workspaces yet'}</h3><p>${rows.length ? 'Nothing fits that filter.' : 'Add a project folder and your AIs can work in it.'}</p></div>`;
        return;
      }
      grid.innerHTML = list.map((w) => { const off = w.exists === false ? ' disabled' : ''; return `
        <article class="card ws-card${w.exists === false ? ' missing' : ''}" data-path="${esc(w.path)}">
          <div class="ws-top">
            <span class="ws-tile" style="--h:${hue(w.name)}">${esc(w.name[0]?.toUpperCase() || '?')}</span>
            <div class="ws-title">
              <b class="ellipsis" title="${esc(w.name)}">${esc(w.name)}</b>
              <span class="mono ellipsis faint" title="${esc(w.path)}">${esc(tidyPath(w.path))}</span>
            </div>
            ${w.extra ? `<button class="btn icon sm ghost danger" data-remove title="Remove from list (the folder is not deleted)" aria-label="Remove ${esc(w.name)}">${ICONS.x}</button>` : ''}
          </div>
          <div class="ws-chips">
            ${w.exists === false ? '<span class="chip err">Folder missing</span>' : `<span class="chip" title="${w.mtime ? esc(new Date(w.mtime).toLocaleString()) : ''}">${ICONS.clock}${esc(ago(w.mtime))}</span>`}
            ${w.git ? `<span class="chip accent">${ICONS.branch}${esc(w.git)}</span>` : ''}
            ${(w.kinds || []).map((k) => `<span class="chip">${esc(KIND_LABEL[k] || k)}</span>`).join('')}
            ${w.entries ? `<span class="chip">${w.entries} items</span>` : ''}
            ${w.extra ? '<span class="chip">Added</span>' : ''}
            ${def && def.toLowerCase() === w.path.toLowerCase() ? '<span class="chip ok">Default</span>' : ''}
          </div>
          <div class="ws-actions">
            <button class="btn sm ws-claude" data-tool="claude"${off}>${avatar('claude', 'sm')}Claude</button>
            <button class="btn sm ws-codex" data-tool="codex"${off}>${avatar('codex', 'sm')}Codex</button>
            <button class="btn sm ws-agy" data-tool="agy"${off}>${avatar('agy', 'sm')}Antigravity</button>
            <span class="spacer"></span>
            <button class="btn sm" data-room${off} title="New Hub room in this folder">${ICONS.hub}Room</button>
            <button class="btn sm icon ghost" data-files${off} title="Open in Explorer" aria-label="Open ${esc(w.name)} in Explorer">${ICONS.external}</button>
          </div>
        </article>`; }).join('');
    }

    $('[data-grid]').addEventListener('click', async (e) => {
      const card = e.target.closest('.ws-card');
      if (!card) return;
      const w = rows.find((r) => r.path === card.dataset.path);
      if (!w) return; // list reloaded under the click
      const tool = e.target.closest('[data-tool]')?.dataset.tool;
      if (tool) return ctx.openTerminal({ tool, cwd: w.path, title: w.name });
      if (e.target.closest('[data-room]')) return ctx.openApp('hub', { cwd: w.path });
      if (e.target.closest('[data-files]')) {
        const err = await window.os.invoke('fs:open', w.path).catch((x) => String(x.message || x));
        return err && ctx.toast(`Could not open ${w.name}: ${err}`, 'error');
      }
      if (e.target.closest('[data-remove]')) {
        const next = extra.filter((x) => x.path.toLowerCase() !== w.path.toLowerCase());
        try { await ctx.settings.set('workspaces.extra', next); } catch (x) { return ctx.toast(`Could not remove: ${x.message || x}`, 'error'); }
        ctx.toast(`Removed ${w.name} from Workspaces`, 'ok');
      }
    });

    $('[data-add]').onclick = async () => {
      let p;
      try { p = await window.os.invoke('dialog:pickFolder', 'Add a workspace folder'); } catch { return ctx.toast('Folder picker is not available', 'error'); }
      if (!p) return;
      if (rows.some((r) => r.path.toLowerCase() === p.toLowerCase())) return ctx.toast(`${basename(p)} is already in Workspaces`, 'info');
      try { await ctx.settings.set('workspaces.extra', [...extra, { name: basename(p), path: p }]); } catch (x) { return ctx.toast(`Could not add folder: ${x.message || x}`, 'error'); }
      ctx.toast(`Added ${basename(p)}`, 'ok');
    };
    $('[data-q]').oninput = (e) => { q = e.target.value.trim().toLowerCase(); render(); };
    $('[data-sort]').onclick = (e) => {
      const b = e.target.closest('[data-s]');
      if (!b) return;
      sort = b.dataset.s;
      el.querySelectorAll('[data-s]').forEach((x) => x.classList.toggle('on', x === b));
      render();
    };

    load();
    const offs = [
      ctx.on('settings', ({ key }) => (key === 'workspaces.extra' || key === 'workspaces.root' || key === 'tools.defaultWorkspace') && load()),
      ctx.on('app:shown', (id) => id === 'workspaces' && load()),
    ];
    return () => offs.forEach((f) => f());
  },
};
