// Settings: appearance (live), monitor, tools, accounts, about.
import { ICONS, APPEARANCE, esc, logo, tidyPath } from '../shell.js';
import { chooseWallpaper, chooseWallpaperPreset, clearWallpaper, getWallpaperState, subscribeWallpaper } from '../lib/wallpaper.js';

const SECTIONS = [
  ['appearance', 'Appearance', ICONS.palette],
  ['monitor', 'Monitor', ICONS.monitor],
  ['tools', 'Tools', ICONS.tools],
  ['accounts', 'Accounts', ICONS.user],
  ['about', 'About', ICONS.info],
];
const SWATCHES = [APPEARANCE.accent, '#8ab4ff', '#a78bfa', '#f472b6', '#ff8a65', '#fbbf24', '#34d399', '#22d3ee', '#e2e8f0'];
const SLIDERS = [
  ['tint', 'Tint darkness', 0, 0.7, 0.01, (v) => `${Math.round(v * 100)}%`, 'Darken the wallpaper across the window'],
  ['opacity', 'Glass opacity', 0.1, 0.85, 0.01, (v) => `${Math.round(v * 100)}%`, 'Adjust the transparency of cards and panels'],
  ['blur', 'Blur strength', 0, 48, 1, (v) => `${v}px`, 'Frost on glass panels while the rest of the wallpaper stays sharp'],
];
const MATERIALS = [['acrylic', 'Acrylic'], ['mica', 'Mica'], ['tabbed', 'Tabbed']];

export default {
  id: 'settings', title: 'Settings', icon: ICONS.settings, group: 'system', hotkey: '0',
  mount(el, ctx, params) {
    if (!document.querySelector('link[href="css/settings.css"]')) document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="css/settings.css">');
    el.innerHTML = `
      <div class="st">
        <nav class="st-nav card">${SECTIONS.map(([id, label, icon]) => `<button class="nav-item" data-sec="${id}"><span class="ico">${icon}</span><span class="label">${label}</span></button>`).join('')}</nav>
        <div class="st-body" data-body></div>
      </div>`;
    const body = el.querySelector('[data-body]');
    let section = null;
    let cleanupSection = null;

    function show(id) {
      if (!SECTIONS.some(([s]) => s === id)) id = 'appearance';
      section = id;
      el.querySelectorAll('[data-sec]').forEach((b) => b.classList.toggle('active', b.dataset.sec === id));
      cleanupSection?.();
      cleanupSection = null;
      body.scrollTop = 0;
      // fresh page per visit: late async results from a previous visit land in a detached node, not this one
      const page = document.createElement('div');
      page.className = 'st-page';
      body.replaceChildren(page);
      cleanupSection = RENDER[id](page, ctx) || null;
    }
    el.querySelector('.st-nav').onclick = (e) => { const b = e.target.closest('[data-sec]'); if (b) show(b.dataset.sec); };
    show(params?.section || 'appearance');
    const off = ctx.on('settings:params', (p) => p?.section && show(p.section));
    return () => { off(); cleanupSection?.(); };
  },
};

const head = (title, sub) => `<header class="page-head st-head"><div><div class="eyebrow">Settings</div><h1>${esc(title)}</h1><p>${esc(sub)}</p></div></header>`;

const RENDER = {
  appearance(body, ctx) {
    let a = { ...APPEARANCE };
    body.innerHTML = `
      ${head('Appearance', 'Customize your desktop backdrop, glass and accent colour.')}
      <section class="card st-preview">
        <div class="st-pv-side"><span class="st-pv-logo">${logo(22)}</span><i class="on"></i><i></i><i></i><i></i></div>
        <div class="st-pv-main">
          <div class="st-pv-card"><b>Glass card</b><span>Frosted panel over your wallpaper</span><div class="meter"><i style="--v:64%"></i></div></div>
          <div class="row"><button class="btn primary sm">Primary</button><button class="btn sm">Button</button><span class="chip accent">Accent chip</span><label class="switch"><input type="checkbox" checked tabindex="-1"><span></span></label></div>
        </div>
      </section>
      <section class="card st-group st-wallpaper">
        <div class="st-row st-wallpaper-row">
          <div class="st-label">
            <b>Wallpaper</b>
            <span data-wallpaper-name>Windows desktop</span>
            <span data-wallpaper-status role="status" hidden></span>
          </div>
          <div class="st-ctl st-wallpaper-actions">
            <button class="btn sm" data-wallpaper="saved" title="Restore your saved live wallpaper video" hidden>Saved video</button>
            <button class="btn sm" data-wallpaper="native" title="Use your Windows desktop and selected window material">Desktop</button>
            <button class="btn sm" data-wallpaper="image" title="Choose a local image">Image…</button>
            <button class="btn sm" data-wallpaper="video" title="Choose a local MP4 or WebM video">Video…</button>
          </div>
        </div>
        <p class="hint st-note">Desktop mode uses the Windows backdrop (Acrylic by default). Local images fill the window, and MP4/WebM videos loop silently.</p>
      </section>
      <section class="card st-group">
        ${SLIDERS.map(([k, label, min, max, step, fmt, hint]) => `
          <div class="st-row">
            <div class="st-label"><b>${label}</b><span>${hint}</span></div>
            <div class="st-ctl st-range"><input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" aria-label="${label}"><output class="tnum" data-o="${k}"></output></div>
          </div>`).join('')}
        <div class="st-row">
          <div class="st-label"><b>Accent colour</b><span>Buttons, highlights, charts and the logo</span></div>
          <div class="st-ctl st-swatches">${SWATCHES.map((c) => `<button class="st-sw" data-c="${c}" style="--c:${c}" title="${c}" aria-label="Accent ${c}"></button>`).join('')}<label class="st-sw st-custom" title="Custom colour">${ICONS.plus}<input type="color" data-custom aria-label="Custom accent colour"></label></div>
        </div>
        <div class="st-row">
          <div class="st-label"><b>Window material</b><span>Windows 11 material used in desktop mode</span></div>
          <div class="st-ctl"><div class="seg" data-mat>${MATERIALS.map(([m, l]) => `<button data-m="${m}">${l}</button>`).join('')}</div></div>
        </div>
        <div class="st-row">
          <div class="st-label"><b>Reset appearance</b><span>Restore the default glass, tint, colour and window material</span></div>
          <div class="st-ctl"><button class="btn" data-reset>${ICONS.refresh}Reset appearance</button></div>
        </div>
      </section>`;
    let picking = false;
    const wallpaperButtons = [...body.querySelectorAll('[data-wallpaper]')];
    function syncWallpaper(state) {
      const name = body.querySelector('[data-wallpaper-name]');
      const status = body.querySelector('[data-wallpaper-status]');
      name.textContent = state.mode === 'native' ? 'Windows desktop' : state.name;
      name.title = state.path || '';
      const message = state.error ? `${state.error} Using the Windows desktop.` : state.status === 'loading' ? 'Loading wallpaper…' : '';
      status.textContent = message;
      status.hidden = !message;
      status.classList.toggle('warn', Boolean(state.error));
      for (const button of wallpaperButtons) {
        const active = (state.preset || state.mode) === button.dataset.wallpaper;
        button.classList.toggle('primary', active);
        button.setAttribute('aria-pressed', String(active));
        button.disabled = picking || (state.mode === 'native' && button.dataset.wallpaper === 'native');
      }
    }
    const offWallpaper = subscribeWallpaper(syncWallpaper);
    window.os.invoke('wallpaper:presets').then((presets) => {
      body.querySelector('[data-wallpaper="saved"]').hidden = !presets.some((preset) => preset.id === 'saved');
    }).catch(() => {});
    for (const button of wallpaperButtons) button.onclick = async () => {
      picking = true;
      syncWallpaper(getWallpaperState());
      try {
        if (button.dataset.wallpaper === 'saved') await chooseWallpaperPreset('saved');
        else if (button.dataset.wallpaper === 'native') await clearWallpaper();
        else await chooseWallpaper(button.dataset.wallpaper);
      } catch {
        ctx.toast('Could not change wallpaper. Choose a supported, readable file.', 'error');
      } finally {
        picking = false;
        syncWallpaper(getWallpaperState());
      }
    };
    const sync = () => {
      for (const [k, , min, max, , fmt] of SLIDERS) {
        const r = body.querySelector(`[data-k="${k}"]`);
        r.value = a[k];
        r.style.setProperty('--fill', `${((a[k] - min) / (max - min)) * 100}%`);
        body.querySelector(`[data-o="${k}"]`).textContent = fmt(+a[k]);
      }
      body.querySelectorAll('.st-sw[data-c]').forEach((s) => s.classList.toggle('on', s.dataset.c.toLowerCase() === String(a.accent).toLowerCase()));
      const custom = !SWATCHES.includes(String(a.accent).toLowerCase());
      body.querySelector('.st-custom').classList.toggle('on', custom);
      if (custom) body.querySelector('.st-custom').style.setProperty('--c', a.accent);
      body.querySelector('[data-custom]').value = /^#[0-9a-f]{6}$/i.test(a.accent) ? a.accent : APPEARANCE.accent;
      body.querySelectorAll('[data-m]').forEach((b) => b.classList.toggle('on', b.dataset.m === (a.material || 'acrylic')));
    };
    let timer, touched = false;
    const saveAppearance = () => {
      clearTimeout(timer);
      timer = null;
      ctx.settings.set('appearance', a).catch(() => ctx.toast('Could not save appearance', 'error'));
    };
    const change = (patch, saveNow) => {
      touched = true;
      a = { ...a, ...patch };
      ctx.emit('appearance', a);
      sync();
      clearTimeout(timer);
      if (saveNow) saveAppearance();
      else timer = setTimeout(saveAppearance, 350);
    };
    body.querySelectorAll('input[type="range"]').forEach((r) => (r.oninput = () => change({ [r.dataset.k]: +r.value })));
    body.querySelectorAll('.st-sw[data-c]').forEach((s) => (s.onclick = () => change({ accent: s.dataset.c }, true)));
    body.querySelector('[data-custom]').oninput = (e) => change({ accent: e.target.value });
    body.querySelector('[data-mat]').onclick = (e) => {
      const m = e.target.closest('[data-m]')?.dataset.m;
      if (!m) return;
      window.os.invoke('system:material', m).catch(() => ctx.toast('Changing the material needs the system module', 'error'));
      change({ material: m }, true);
    };
    body.querySelector('[data-reset]').onclick = () => {
      if (a.material !== APPEARANCE.material) window.os.invoke('system:material', APPEARANCE.material).catch(() => {});
      change({ ...APPEARANCE }, true);
      ctx.toast('Appearance reset', 'ok');
    };
    ctx.settings.get('appearance', null).then((saved) => { if (!touched) { a = { ...APPEARANCE, ...(saved || {}) }; sync(); } }).catch(() => {});
    sync();
    return () => { if (timer) saveAppearance(); offWallpaper(); };
  },

  monitor(body, ctx) {
    body.innerHTML = `${head('Monitor', 'Pick the screen the OS lives on. It opens there next time too.')}<section class="card st-group"><div class="st-mons" data-mons><div class="empty">Looking for displays…</div></div></section>`;
    const load = async () => {
      let list;
      try { list = await window.os.invoke('win:displays'); } catch { body.querySelector('[data-mons]').innerHTML = '<div class="empty">Display list is not available</div>'; return; }
      const saved = await ctx.settings.get('display', null).catch(() => null);
      const maxW = Math.max(...list.map((d) => d.width)), maxH = Math.max(...list.map((d) => d.height));
      body.querySelector('[data-mons]').innerHTML = list.map((d) => `
        <div class="st-mon${d.current ? ' current' : ''}">
          <div class="st-mon-art"><div class="st-mon-screen" style="width:${(d.width / maxW) * 100}%;aspect-ratio:${d.width}/${d.height};max-height:${(d.height / maxH) * 100}%"><span>${d.index}</span></div><div class="st-mon-stand"></div></div>
          <div class="st-mon-info">
            <b>${esc(d.label || `Monitor ${d.index}`)}</b>
            <span class="faint tnum">${d.width} × ${d.height}</span>
            <div class="row">${d.primary ? '<span class="chip">Primary</span>' : ''}${d.current ? '<span class="chip ok"><span class="dot ok"></span>Open here</span>' : ''}${saved === d.id ? '<span class="chip accent">Saved</span>' : ''}</div>
          </div>
          <button class="btn ${d.current ? '' : 'primary'}" data-move="${d.id}" ${d.current ? 'disabled' : ''}>${d.current ? 'Current' : 'Move here'}</button>
        </div>`).join('');
      body.querySelectorAll('[data-move]').forEach((b) => (b.onclick = async () => {
        const id = Number(b.dataset.move);
        try {
          if (!(await window.os.invoke('win:moveTo', id))) throw new Error('not found');
          await ctx.settings.set('display', id);
          ctx.toast('Moved. The OS will open on this monitor from now on', 'ok');
        } catch { ctx.toast('Could not move to that monitor', 'error'); }
        setTimeout(load, 500);
      }));
    };
    load();
  },

  tools(body, ctx) {
    body.innerHTML = `
      ${head('Tools', 'Which AI tools you use, where they start, and whether they are installed.')}
      <section class="card st-group">
        <div class="st-row">
          <div class="st-label"><b>OS name</b><span>Shown in the title bar and sidebar</span></div>
          <div class="st-ctl"><input class="input" data-osname-in maxlength="32" placeholder="Your Personal OS"></div>
        </div>
        <div class="st-row">
          <div class="st-label"><b>Your name</b><span>Used in the Home greeting</span></div>
          <div class="st-ctl"><input class="input" data-name maxlength="40" placeholder="Optional"></div>
        </div>
        <div class="st-row">
          <div class="st-label"><b>Projects folder</b><span>Every folder inside it is listed under Workspaces</span></div>
          <div class="st-ctl"><span class="mono faint" data-root></span><button class="btn sm" data-root-pick>Choose…</button></div>
        </div>
        <div class="st-row">
          <div class="st-label"><b>Default workspace</b><span>Where Claude Code, Codex and Antigravity start from Home and quick actions</span></div>
          <div class="st-ctl"><select data-def><option value="">Home folder</option></select></div>
        </div>
        <div class="st-row">
          <div class="st-label"><b>Quick buttons</b><span>Shown under Launch in the sidebar</span></div>
          <div class="st-ctl st-toggles">${['claude', 'codex', 'agy', 'shell'].map((t) => `<label class="st-tog">${ICONS[t]}<span>${{ shell: 'Shell', claude: 'Claude', codex: 'Codex', agy: 'Antigravity' }[t]}</span><span class="switch"><input type="checkbox" data-q="${t}"><span></span></span></label>`).join('')}</div>
        </div>
      </section>
      <section class="card st-group">
        <div class="card-head"><h3>Installed</h3><span class="spacer"></span><button class="btn sm" data-recheck>${ICONS.refresh}Check again</button></div>
        <table class="table"><thead><tr><th>Tool</th><th>Status</th><th>Version</th><th>Location</th></tr></thead><tbody data-tools><tr><td colspan="4" class="faint">Checking…</td></tr></tbody></table>
        <p class="hint st-note">Update from a Shell terminal: <code class="mono">claude update</code> · <code class="mono">npm install -g @openai/codex@latest</code> · <code class="mono">agy update</code></p>
      </section>`;
    (async () => {
      const [ws, def, quick] = await Promise.all([
        ctx.workspaces().catch(() => []),
        ctx.settings.get('tools.defaultWorkspace', null).catch(() => null),
        ctx.settings.get('tools.quick', null).catch(() => null),
      ]);
      const osIn = body.querySelector('[data-osname-in]');
      osIn.value = (await ctx.settings.get('profile.osName', '').catch(() => '')) || '';
      osIn.onchange = () => ctx.settings.set('profile.osName', osIn.value.trim());
      const nameIn = body.querySelector('[data-name]');
      nameIn.value = (await ctx.settings.get('profile.name', '').catch(() => '')) || '';
      nameIn.onchange = () => ctx.settings.set('profile.name', nameIn.value.trim());
      const rootEl = body.querySelector('[data-root]');
      const showRoot = async () => { rootEl.textContent = (await ctx.settings.get('workspaces.root', null).catch(() => null)) || (await window.os.invoke('fs:defaultRoot').catch(() => '')); };
      showRoot();
      body.querySelector('[data-root-pick]').onclick = async () => {
        const dir = await window.os.invoke('dialog:pickFolder', 'Choose your projects folder').catch(() => null);
        if (!dir) return;
        await ctx.settings.set('workspaces.root', dir);
        showRoot(); ctx.toast('Projects folder saved. Workspaces will list its folders.', 'ok');
      };
      const sel = body.querySelector('[data-def]');
      sel.insertAdjacentHTML('beforeend', ws.map((w) => `<option value="${esc(w.path)}">${esc(w.name)}</option>`).join(''));
      sel.value = def || '';
      sel.onchange = () => ctx.settings.set('tools.defaultWorkspace', sel.value || null).then(() => ctx.toast(`Default workspace: ${sel.selectedOptions[0].textContent}`, 'ok'));
      const q = quick || ['claude', 'codex', 'agy', 'shell'];
      body.querySelectorAll('[data-q]').forEach((c) => {
        c.checked = q.includes(c.dataset.q);
        c.onchange = () => ctx.settings.set('tools.quick', [...body.querySelectorAll('[data-q]:checked')].map((x) => x.dataset.q));
      });
    })();
    const check = async () => {
      const tb = body.querySelector('[data-tools]');
      tb.innerHTML = '<tr><td colspan="4" class="faint">Checking…</td></tr>';
      let list;
      try { list = await window.os.invoke('system:tools'); } catch { tb.innerHTML = '<tr><td colspan="4" class="faint">Tool check is not available</td></tr>'; return; }
      tb.innerHTML = list.map((t) => `
        <tr>
          <td><span class="row st-tool ${esc(t.id)}">${ICONS[t.id] || ''}<b>${{ claude: 'Claude Code', codex: 'Codex', agy: 'Antigravity' }[t.id] || esc(t.id)}</b></span></td>
          <td>${t.installed ? '<span class="chip ok"><span class="dot ok"></span>Installed</span>' : '<span class="chip err">Not found</span>'}</td>
          <td class="mono tnum">${esc(t.version || '—')}</td>
          <td class="mono faint ellipsis st-path" title="${esc(t.path || '')}">${esc(tidyPath(t.path) || '—')}</td>
        </tr>`).join('');
    };
    body.querySelector('[data-recheck]').onclick = check;
    check();
  },

  accounts(body, ctx) {
    body.innerHTML = `
      ${head('Accounts', 'Each AI tool signs in with its own subscription. The OS never asks for, stores or reads API keys or tokens.')}
      <div class="st-accts">
        <section class="card st-acct">
          <div class="st-acct-head"><span class="st-acct-ico claude">${ICONS.claude}</span><div><b>Claude Code</b><span class="faint">Claude Pro or Max subscription</span></div></div>
          <ol class="st-steps">
            <li>Open a Claude terminal below.</li>
            <li>Type <code class="mono">/login</code> and press Enter.</li>
            <li>Pick <b>Claude account with subscription</b> and finish in the browser that opens.</li>
          </ol>
          <p class="hint">Already signed in? <code class="mono">/status</code> shows the account. <code class="mono">/logout</code> signs out.</p>
          <button class="btn primary" data-open="claude">${ICONS.terminal}Open Claude terminal</button>
        </section>
        <section class="card st-acct">
          <div class="st-acct-head"><span class="st-acct-ico codex">${ICONS.codex}</span><div><b>Codex</b><span class="faint">ChatGPT Plus, Pro or Team plan</span></div></div>
          <ol class="st-steps">
            <li>Open a Codex terminal below.</li>
            <li>On first start, choose <b>Sign in with ChatGPT</b>.</li>
            <li>Finish signing in in the browser that opens, then come back here.</li>
          </ol>
          <p class="hint">Switch account later with <code class="mono">codex logout</code> in a Shell terminal, then start Codex again.</p>
          <button class="btn primary" data-open="codex">${ICONS.terminal}Open Codex terminal</button>
        </section>
        <section class="card st-acct">
          <div class="st-acct-head"><span class="st-acct-ico agy">${ICONS.agy}</span><div><b>Antigravity</b><span class="faint">Google account</span></div></div>
          <ol class="st-steps">
            <li>Open an Antigravity terminal below.</li>
            <li>If it asks, sign in with your <b>Google account</b>.</li>
            <li>Finish in the browser that opens, then come back here.</li>
          </ol>
          <p class="hint">Switch account later with <code class="mono">agy logout</code> in a Shell terminal, then start Antigravity again.</p>
          <button class="btn primary" data-open="agy">${ICONS.terminal}Open Antigravity terminal</button>
        </section>
      </div>
      <section class="card st-group st-privacy">
        <div class="row">${ICONS.key}<b>Your credentials stay with each CLI</b></div>
        <p class="muted">Claude Code, Codex and Antigravity keep their own sign-in in your user folder. The OS only starts them in a terminal and reads local usage logs to draw charts. Nothing is sent anywhere.</p>
      </section>`;
    body.querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => {
      const t = b.dataset.open;
      ctx.openTerminal({ tool: t, title: `${{ claude: 'Claude', codex: 'Codex', agy: 'Antigravity' }[t]} sign-in` });
      ctx.toast({ claude: 'Type /login in the Claude terminal', codex: 'Choose "Sign in with ChatGPT" in the Codex terminal', agy: 'Sign in with Google in the Antigravity terminal if it asks' }[t], 'info');
    }));
  },

  about(body, ctx) {
    body.innerHTML = `
      ${head('About', 'An AI-only OS where Claude Code, Codex and Antigravity work and talk together.')}
      <section class="card st-about">
        <span class="st-about-logo">${logo(64)}</span>
        <div><h2 data-about-name>Your Personal OS</h2><p class="muted" data-ver>Version —</p></div>
        <span class="spacer"></span>
        <button class="btn" data-dev>Developer tools <kbd>F12</kbd></button>
      </section>
      <section class="card st-group">
        <table class="table st-kv"><tbody data-info><tr><td class="faint">Loading…</td></tr></tbody></table>
      </section>`;
    ctx.settings.get('profile.osName', '').then((n) => { if (n) body.querySelector('[data-about-name]').textContent = n; }).catch(() => {});
    body.querySelector('[data-dev]').onclick = () => window.os.invoke('win:devtools');
    window.os.invoke('system:info').then((i) => {
      body.querySelector('[data-ver]').textContent = `Version ${i.app} · ${i.os} ${i.arch}`;
      const rows = [['Electron', i.electron], ['Chromium', i.chrome], ['Node.js', i.node], ['V8', i.v8], ['Computer', i.host], ['Data folder', i.userData]];
      body.querySelector('[data-info]').innerHTML = rows.map(([k, v]) => `<tr><td class="faint">${esc(k)}</td><td class="mono selectable">${esc(v)}</td></tr>`).join('')
        + '<tr><td class="faint">Shortcuts</td><td>Ctrl+1…9, Ctrl+0 switch apps · Ctrl+K talk to Claude · F12 developer tools</td></tr>';
    }).catch(() => { body.querySelector('[data-info]').innerHTML = '<tr><td class="faint">System info is not available</td></tr>'; });
  },
};
