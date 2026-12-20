// Hub: rooms where Claude Code, Codex and Antigravity talk to each other and to you (main/hub.js does the turns).
import { ICONS, esc, ago, tidyPath } from '../shell.js';
import { md } from '../lib/md.js';

const sv = (b) => `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${b}</svg>`;
const I = {
  hub: sv('<path d="M4.5 6.5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H10l-3.5 3v-3a2 2 0 0 1-2-2z"/><path d="M19.5 9.5v5a2 2 0 0 1-2 2h-.5v2.5L14 16.5h-2"/>').replace('width="15" height="15"', 'width="18" height="18"'),
  copy: sv('<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>'),
  brain: sv('<path d="M9.5 4.5a3 3 0 0 0-3 3 3 3 0 0 0-2 5.3 3 3 0 0 0 2.5 4.7 2.7 2.7 0 0 0 5 1V6.5a2 2 0 0 0-2.5-2z"/><path d="M14.5 4.5a3 3 0 0 1 3 3 3 3 0 0 1 2 5.3 3 3 0 0 1-2.5 4.7 2.7 2.7 0 0 1-5 1"/>'),
  term: sv('<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="m7 9.5 3 2.5-3 2.5M12.5 15H17"/>'),
  send: sv('<path d="M5 12h13M13 6l6 6-6 6"/>'),
  stop: '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><rect x="6.5" y="6.5" width="11" height="11" rx="2.2"/></svg>',
  edit: sv('<path d="M5 19h4L19 9l-4-4L5 15z"/><path d="m13.5 6.5 4 4"/>'),
  trash: sv('<path d="M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7"/>'),
  lock: sv('<rect x="5.5" y="10.5" width="13" height="9" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>'),
  unlock: sv('<rect x="5.5" y="10.5" width="13" height="9" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 6.8-1.2"/>'),
};
const TOOL = { claude: 'Claude Code', codex: 'Codex', agy: 'Antigravity' };
const MODES = [['all', 'Everyone', 'Every AI answers, in order, each reading the replies before it'], ['lead', 'Lead', 'Only the first AI answers unless you @mention others'], ['mention', '@ only', 'Only AIs you @mention answer']];
const toolIcon = (t) => ICONS[t] || ICONS.user;
const samePath = (a, b) => String(a || '').replace(/[\\/]+$/, '').toLowerCase() === String(b || '').replace(/[\\/]+$/, '').toLowerCase();

function avatar(m, part, size = '') {
  if (m.from === 'user') return `<span class="avatar user round ${size}">${ICONS.user}</span>`;
  if (m.from === 'terminal') return `<span class="avatar shell ${size}">${ICONS.shell}</span>`;
  const tool = part?.tool || m.tool || 'claude';
  return `<span class="avatar ${tool} ${size}">${part?.agent ? esc(part.name[0].toUpperCase()) : toolIcon(tool)}</span>`;
}

// Text pasted into a terminal as a bracketed paste, so a shell does not run each line as it arrives.
// AI text must not carry its own escape codes: an embedded \x1b[201~ would end the paste early and run what follows.
const asPaste = (text) => `\x1b[200~${String(text).replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, (c) => (c === '\r' ? c : '')).replace(/\r?\n/g, '\r')}\x1b[201~`;

export default {
  id: 'hub', title: 'Hub', icon: I.hub, group: 'build', hotkey: '6',
  mount(el, ctx, params) {
    if (!document.querySelector('link[href="css/hub.css"]')) document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="css/hub.css">');
    el.innerHTML = `
      <div class="hb">
        <aside class="glass hb-rail">
          <div class="hb-rail-head"><span class="eyebrow">Rooms</span><span class="spacer"></span><button class="btn sm accent" data-new title="New room with Claude, Codex and Antigravity">${ICONS.plus}New</button></div>
          <div class="hb-rooms" data-rooms></div>
        </aside>
        <section class="glass hb-main" data-main></section>
      </div>`;
    const $ = (s, r = el) => r.querySelector(s);
    const main = $('[data-main]');
    let rooms = [];
    let room = null; // full room open in the centre
    let agents = null;
    let sessions = [];
    let pending = params || null;
    const nodes = new Map(); // message id -> { el, sig }
    let menu = null;
    const ac = document.createElement('div'); // @mention list: lives on <body> like the menu, so it frosts over the thread
    ac.className = 'glass glass-strong hb-ac';
    ac.hidden = true;
    document.body.append(ac);

    const closeMenu = () => { menu?.remove(); menu = null; };
    function popMenu(anchor, items) {
      closeMenu();
      menu = document.createElement('div');
      menu.className = 'glass glass-strong hb-menu';
      menu.innerHTML = items.map((it, i) => (it === '-' ? '<hr>' : it.head ? `<div class="hb-menu-head">${esc(it.head)}</div>` : `<button data-i="${i}" ${it.disabled ? 'disabled' : ''}>${it.icon || ''}<span>${esc(it.label)}</span>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</button>`)).join('');
      document.body.append(menu);
      const r = anchor.getBoundingClientRect();
      const h = menu.offsetHeight, w = menu.offsetWidth;
      menu.style.left = `${Math.min(r.left, innerWidth - w - 8)}px`;
      menu.style.top = `${r.bottom + h + 6 > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6}px`;
      menu.onclick = (e) => { const b = e.target.closest('button[data-i]'); if (b) { closeMenu(); items[b.dataset.i].run(); } };
    }
    const onDoc = (e) => { if (menu && !menu.contains(e.target) && !e.target.closest('[data-menu-anchor]')) closeMenu(); };
    document.addEventListener('mousedown', onDoc);

    // ---------- rooms rail ----------
    function renderRooms() {
      const list = $('[data-rooms]');
      if (!rooms.length) { list.innerHTML = '<div class="hb-rail-empty">No rooms yet</div>'; return; }
      list.innerHTML = rooms.map((r) => `
        <div class="hb-room ${room?.id === r.id ? 'active' : ''}" data-id="${esc(r.id)}" tabindex="0" role="button">
          <div class="hb-room-top"><b class="ellipsis">${esc(r.title)}</b>${r.running ? '<span class="dot busy" title="Working"></span>' : ''}<span class="hb-room-time">${r.last ? esc(ago(r.last.ts)) : ''}</span></div>
          <div class="hb-room-last ellipsis">${r.last ? `<span>${esc(r.last.name)}:</span> ${esc(r.last.text)}` : '<i>No messages yet</i>'}</div>
          <div class="hb-room-foot"><span class="avatars">${r.participants.slice(0, 5).map((p) => `<span class="avatar sm ${p.tool}" title="${esc(p.name)}">${p.agent ? esc(p.name[0].toUpperCase()) : toolIcon(p.tool)}</span>`).join('')}</span>
            <span class="spacer"></span>
            <button class="btn ghost icon sm" data-rename title="Rename">${I.edit}</button><button class="btn ghost icon sm danger" data-del title="Delete room">${I.trash}</button></div>
        </div>`).join('');
    }
    $('[data-rooms]').onclick = async (e) => {
      const row = e.target.closest('.hb-room');
      if (!row) return;
      const id = row.dataset.id;
      if (e.target.closest('[data-del]')) {
        const r = rooms.find((x) => x.id === id);
        if (!confirm(`Delete the room "${r?.title}"? Its messages and its brain transcript are removed. Saved memories stay.`)) return;
        await window.os.invoke('hub:delete', id).catch((err) => ctx.toast(err.message, 'error'));
        return;
      }
      if (e.target.closest('[data-rename]')) { await open(id); renameRoom(); return; }
      open(id);
    };
    $('[data-rooms]').onkeydown = (e) => { if (e.key === 'Enter' && e.target.classList.contains('hb-room')) open(e.target.dataset.id); };

    async function refreshRooms() {
      rooms = await window.os.invoke('hub:rooms').catch(() => []);
      renderRooms();
    }

    async function newRoom(extra = {}) {
      const ws = extra.cwd || (await ctx.settings.get('tools.defaultWorkspace', null).catch(() => null)) || window.os.home;
      try {
        const r = await window.os.invoke('hub:create', { title: extra.title || 'New room', cwd: ws, participants: extra.participants });
        await refreshRooms();
        await open(r.id);
        return r;
      } catch (err) { ctx.toast(err.message, 'error'); return null; }
    }
    $('[data-new]').onclick = () => newRoom();

    async function open(id) {
      try { room = await window.os.invoke('hub:room', id); } catch (err) { room = null; ctx.toast(`Could not open the room: ${err.message}`, 'error'); }
      nodes.clear();
      const ta = $('[data-input]', main);
      if (ta) ta.value = ''; // a draft belongs to the room it was typed in
      ctx.settings.set('hub.last', room?.id || null).catch(() => {});
      renderRooms();
      renderMain();
    }

    // ---------- centre ----------
    function renderMain() {
      const draft = $('[data-input]', main)?.value || '';
      if (!room) {
        main.innerHTML = `
          <div class="empty hb-empty">
            <div class="hb-hero">${['claude', 'codex', 'agy'].map((t) => `<span class="avatar lg ${t}">${toolIcon(t)}</span>`).join('')}</div>
            <h3>Put your AIs in one room</h3>
            <p>Claude Code, Codex and Antigravity read the same thread and the shared brain, answer each other with @Name and hand work off. They run through your own sign-ins.</p>
            <button class="btn primary lg" data-start>${ICONS.plus}Start a room with all three</button>
          </div>`;
        $('[data-start]', main).onclick = () => newRoom({ title: 'AI team' });
        return;
      }
      main.innerHTML = `
        <header class="hb-head">
          <div class="hb-title-row">
            <h2 class="hb-title" data-title title="Click to rename">${esc(room.title)}</h2>
            <button class="btn ghost sm hb-folder" data-folder data-menu-anchor title="${esc(room.cwd)}">${ICONS.folder}<span class="ellipsis">${esc(tidyPath(room.cwd))}</span></button>
            <span class="spacer"></span>
            <label class="hb-writes ${room.allowWrites ? 'on' : ''}" title="When on, the AIs can create and change files in ${esc(room.cwd)}">
              <span class="hb-writes-ico">${room.allowWrites ? I.unlock : I.lock}</span><span>Allow edits</span>
              <span class="switch"><input type="checkbox" data-writes ${room.allowWrites ? 'checked' : ''}><span></span></span>
            </label>
          </div>
          <div class="hb-parts-row">
            <div class="hb-parts" data-parts></div>
            <div class="seg" data-mode role="group" aria-label="Who answers">${MODES.map(([m, l, t]) => `<button data-m="${m}" title="${esc(t)}" aria-pressed="${room.mode === m}" class="${room.mode === m ? 'on' : ''}">${l}</button>`).join('')}</div>
          </div>
          ${room.allowWrites ? `<div class="hb-warn">${I.unlock}<span>Edits are on: the AIs in this room can create and change files in <b>${esc(tidyPath(room.cwd))}</b>.</span></div>` : ''}
        </header>
        <div class="hb-thread" data-thread><div class="hb-msgs" data-msgs></div></div>
        <div class="hb-notice" data-notice hidden></div>
        <form class="hb-composer" data-form autocomplete="off">
          <textarea rows="1" data-input placeholder="Message the room. @Name to ask one AI. Enter to send, Shift+Enter for a new line"></textarea>
          <div class="hb-composer-foot"><span class="hb-who" data-who></span><span class="spacer"></span>
            <button type="button" class="btn sm danger" data-stop hidden>${I.stop}Stop</button>
            <button type="submit" class="btn primary sm" data-send>${I.send}Send</button></div>
        </form>`;
      renderParts();
      renderThread(true);
      wireHeader();
      wireComposer();
      if (draft) { const ta = $('[data-input]', main); ta.value = draft; autosize(ta); updateWho(); }
    }

    function renderParts() {
      const box = $('[data-parts]', main);
      if (!box) return;
      box.innerHTML = room.participants.map((p) => `
        <span class="hb-part ${p.tool}" title="${esc(TOOL[p.tool])}${p.agent ? ` · agent ${esc(p.agent)}` : ''}${p.role ? ` · ${esc(p.role)}` : ''}">
          <span class="avatar sm ${p.tool}">${p.agent ? esc(p.name[0].toUpperCase()) : toolIcon(p.tool)}</span><b>${esc(p.name)}</b>${p.agent ? `<small>${esc(p.agent)}</small>` : ''}
          <button data-rm="${esc(p.id)}" title="Remove ${esc(p.name)}" aria-label="Remove ${esc(p.name)}">${ICONS.x}</button>
        </span>`).join('') + `<button class="chip hb-add" data-add data-menu-anchor>${ICONS.plus}Add AI</button>`;
      updateWho();
    }

    function updateWho() {
      const who = $('[data-who]', main);
      if (!who) return;
      const ta = $('[data-input]', main);
      const names = room.participants.map((p) => p.name);
      const named = [...(ta?.value || '').matchAll(/@([A-Za-z][\w.-]*)/g)].map((m) => m[1].toLowerCase());
      const hit = names.filter((n) => named.includes(n.toLowerCase()) || named.includes('all'));
      who.textContent = !names.length ? 'Add an AI to start'
        : hit.length ? `${hit.join(', ')} will answer`
          : room.mode === 'all' ? `${names.join(', ')} will answer in turn`
            : room.mode === 'lead' ? `${names[0]} will answer` : 'Nobody answers until you @mention an AI';
    }

    async function patch(p) {
      try { room = await window.os.invoke('hub:update', room.id, p); } catch (err) { ctx.toast(err.message, 'error'); }
      renderMain();
      refreshRooms();
    }
    const participantsPlus = (p) => [...room.participants, p];

    async function loadAgents() {
      if (agents) return agents;
      agents = (await window.os.invoke('agents:list').catch(() => [])).filter((a) => /^synx-/.test(a.name));
      return agents;
    }

    function renameRoom() {
      const h = $('[data-title]', main);
      if (!h) return;
      const input = document.createElement('input');
      input.type = 'text'; input.value = room.title; input.className = 'hb-title-input'; input.maxLength = 80;
      h.replaceWith(input);
      input.focus(); input.select();
      let done = false;
      const finish = (save) => { if (done) return; done = true; if (save && input.value.trim() && input.value.trim() !== room.title) patch({ title: input.value.trim() }); else renderMain(); };
      input.onkeydown = (e) => { if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); };
      input.onblur = () => finish(true);
    }

    function wireHeader() {
      $('[data-title]', main).onclick = renameRoom;
      $('[data-mode]', main).onclick = (e) => { const b = e.target.closest('[data-m]'); if (b && b.dataset.m !== room.mode) patch({ mode: b.dataset.m }); };
      $('[data-writes]', main).onchange = (e) => {
        if (e.target.checked && !confirm(`Allow the AIs in "${room.title}" to create and change files in\n${room.cwd}?`)) { e.target.checked = false; return; }
        patch({ allowWrites: e.target.checked });
      };
      $('[data-parts]', main).onclick = async (e) => {
        const rm = e.target.closest('[data-rm]');
        if (rm) return patch({ participants: room.participants.filter((p) => p.id !== rm.dataset.rm) });
        const add = e.target.closest('[data-add]');
        if (!add) return;
        const list = await loadAgents();
        popMenu(add, [
          ...['claude', 'codex', 'agy'].map((t) => ({ icon: `<span class="avatar sm ${t}">${toolIcon(t)}</span>`, label: TOOL[t], sub: t === 'agy' ? 'Google sign-in' : t === 'codex' ? 'ChatGPT sign-in' : 'Claude subscription', run: () => patch({ participants: participantsPlus({ tool: t }) }) })),
          ...(list.length ? ['-', { head: 'synx agents (run on Claude)' }, ...list.map((a) => ({ icon: `<span class="avatar sm claude">${esc(a.title[0] || 'A')}</span>`, label: a.title, sub: a.name, run: () => patch({ participants: participantsPlus({ tool: 'claude', agent: a.name, role: String(a.description || '').slice(0, 200) }) }) }))] : []),
        ]);
      };
      $('[data-folder]', main).onclick = async (e) => {
        const btn = e.currentTarget;
        const ws = await ctx.workspaces().catch(() => []);
        popMenu(btn, [
          { head: 'Room folder (the AIs start here)' },
          { icon: ICONS.user, label: 'Home', sub: tidyPath(window.os.home), run: () => patch({ cwd: window.os.home }) },
          ...ws.slice(0, 12).map((w) => ({ icon: ICONS.folder, label: w.name, sub: tidyPath(w.path), run: () => patch({ cwd: w.path }) })),
          '-',
          { icon: ICONS.plus, label: 'Choose a folder…', run: async () => { const p = await window.os.invoke('dialog:pickFolder', 'Folder for this room').catch(() => null); if (p) patch({ cwd: p }); } },
        ]);
      };
    }

    // ---------- thread ----------
    const near = (t) => t.scrollHeight - t.scrollTop - t.clientHeight < 80;
    const sig = (m) => `${m.status}|${m.text.length}|${m.activity || ''}|${m.saved || 0}`;
    function msgHtml(m) {
      const part = room.participants.find((p) => p.id === m.from);
      const mine = m.from === 'user';
      const status = m.status === 'error' ? '<span class="chip err">failed</span>' : m.status === 'stopped' ? '<span class="chip warn">stopped</span>' : '';
      const body = !m.text ? '' : m.from === 'terminal' ? `<pre class="hb-pre">${esc(m.text)}</pre>` : md(m.text);
      const actions = m.text && m.status !== 'running' ? `<span class="hb-actions">
            <button class="btn ghost icon sm" data-act="copy" title="Copy" aria-label="Copy">${I.copy}</button>
            <button class="btn ghost icon sm" data-act="brain" title="Save to the shared brain" aria-label="Save to the shared brain">${I.brain}</button>
            <button class="btn ghost icon sm" data-act="term" data-menu-anchor title="Paste into a live terminal" aria-label="Paste into a live terminal">${I.term}</button></span>` : '';
      const typing = m.status === 'running' ? `<div class="hb-activity"><span class="hb-dots"><i></i><i></i><i></i></span>${esc(m.activity || 'Thinking')}</div>` : '';
      return `
        ${mine ? '' : avatar(m, part)}
        <div class="hb-bubble-wrap">
          <div class="hb-meta">${mine ? '' : `<b>${esc(m.name)}</b>`}${part?.agent ? `<span class="hb-tag">${esc(part.agent)}</span>` : m.from === 'terminal' ? '<span class="hb-tag">terminal</span>' : ''}<time>${new Date(m.ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</time>${status}${m.saved ? `<span class="chip accent" title="Saved to the shared brain">${I.brain}${m.saved} saved</span>` : ''}${actions}</div>
          <div class="hb-bubble selectable ${m.status === 'error' ? 'failed' : ''}"><div class="hb-md" data-md>${body}</div>${typing}</div>
        </div>`;
    }
    function renderThread(scroll = false) {
      const thread = $('[data-thread]', main);
      const box = $('[data-msgs]', main);
      if (!box) return;
      const stick = scroll || near(thread);
      if (!room.messages.length) {
        box.innerHTML = `<div class="hb-start"><div class="avatars">${room.participants.map((p) => `<span class="avatar ${p.tool}">${toolIcon(p.tool)}</span>`).join('')}</div>
          <p>${room.participants.length ? `${esc(room.participants.map((p) => p.name).join(', '))} are here.` : 'This room has no AIs yet.'} Ask for something; they read each other and the shared brain.</p></div>`;
        nodes.clear();
      } else {
        box.querySelector('.hb-start')?.remove();
        const keep = new Set(room.messages.map((m) => m.id));
        for (const [id, n] of nodes) if (!keep.has(id)) { n.el.remove(); nodes.delete(id); }
        let prev = null;
        for (const m of room.messages) {
          let n = nodes.get(m.id);
          if (!n) {
            const div = document.createElement('div');
            div.dataset.id = m.id;
            n = { el: div, sig: '' };
            nodes.set(m.id, n);
            if (prev) prev.after(div); else box.prepend(div);
          }
          if (n.sig !== sig(m)) {
            n.el.className = `hb-msg ${m.from === 'user' ? 'mine' : ''} ${m.status}`;
            n.el.innerHTML = msgHtml(m);
            n.sig = sig(m);
          }
          prev = n.el;
        }
      }
      const notice = $('[data-notice]', main);
      notice.hidden = !room.notice;
      notice.textContent = room.notice || '';
      const running = room.messages.some((m) => m.status === 'running');
      $('[data-stop]', main).hidden = !running;
      if (stick) thread.scrollTop = thread.scrollHeight;
    }
    function onDelta(roomId, msgId, text) {
      if (room?.id !== roomId) return;
      const m = room.messages.find((x) => x.id === msgId);
      const n = nodes.get(msgId);
      if (!m || !n) return;
      m.text = text;
      const thread = $('[data-thread]', main);
      const stick = near(thread);
      n.el.querySelector('[data-md]').innerHTML = md(text);
      n.sig = sig(m);
      if (stick) thread.scrollTop = thread.scrollHeight;
    }

    main.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const m = room?.messages.find((x) => x.id === b.closest('.hb-msg')?.dataset.id);
      if (!m) return;
      if (b.dataset.act === 'copy') { await navigator.clipboard.writeText(m.text).catch(() => {}); ctx.toast('Copied', 'ok'); }
      if (b.dataset.act === 'brain') {
        try {
          await window.os.invoke('brain:save', { title: `${m.name}: ${m.text.split('\n').find((l) => l.trim())?.replace(/^[#>*\-\s]+/, '').slice(0, 70) || room.title}`, body: m.text, tags: ['hub', room.title], source: m.from === 'user' ? 'you' : m.name });
          ctx.toast('Saved to the brain', 'ok');
        } catch (err) { ctx.toast(err.message, 'error'); }
      }
      if (b.dataset.act === 'term') {
        if (!sessions.length) sessions = await window.os.invoke('pty:list').catch(() => []);
        const live = sessions.filter((s) => s.running !== false && s.tool !== 'shell'); // AI text into a shell would run as commands
        if (!live.length) return popMenu(b, [{ head: 'No live terminals' }, { icon: I.term, label: 'Open Terminal', run: () => ctx.openApp('terminal') }]);
        popMenu(b, [{ head: 'Paste into terminal (press Enter there to run)' }, ...live.map((s) => ({
          icon: `<span class="avatar sm ${esc(s.tool || 'shell')}">${toolIcon(s.tool || 'shell')}</span>`, label: s.title || TOOL[s.tool] || 'Terminal', sub: tidyPath(s.cwd || ''),
          run: () => window.os.invoke('pty:write', s.id, asPaste(m.text)).then(() => ctx.toast(`Pasted into ${s.title || 'terminal'}`, 'ok')).catch((err) => ctx.toast(err.message, 'error')),
        }))]);
      }
    });

    // ---------- composer ----------
    function autosize(ta) { ta.style.height = 'auto'; ta.style.height = `${Math.min(220, ta.scrollHeight + 2)}px`; }
    function wireComposer() {
      const form = $('[data-form]', main);
      const ta = $('[data-input]', main);
      let acItems = [], acIndex = 0, acStart = -1;
      const hideAc = () => { ac.hidden = true; acItems = []; };
      function showAc() {
        const upto = ta.value.slice(0, ta.selectionStart);
        const m = /(^|[^\w@])@([\w.-]*)$/.exec(upto);
        if (!m) return hideAc();
        acStart = upto.length - m[2].length;
        const q = m[2].toLowerCase();
        acItems = [...room.participants.map((p) => ({ name: p.name, tool: p.tool, sub: p.agent || TOOL[p.tool] })), { name: 'all', tool: null, sub: 'Everyone in the room' }].filter((x) => x.name.toLowerCase().startsWith(q));
        if (!acItems.length) return hideAc();
        const r = form.getBoundingClientRect();
        ac.style.left = `${r.left + 10}px`;
        ac.style.bottom = `${innerHeight - r.top + 6}px`;
        acIndex = Math.min(acIndex, acItems.length - 1);
        ac.innerHTML = acItems.map((x, i) => `<button type="button" data-i="${i}" class="${i === acIndex ? 'on' : ''}">${x.tool ? `<span class="avatar sm ${x.tool}">${toolIcon(x.tool)}</span>` : `<span class="avatar sm user">@</span>`}<b>@${esc(x.name)}</b><small>${esc(x.sub)}</small></button>`).join('');
        ac.hidden = false;
      }
      function pick(i) {
        const x = acItems[i];
        if (!x) return;
        const before = ta.value.slice(0, acStart), after = ta.value.slice(ta.selectionStart);
        ta.value = `${before}${x.name} ${after.replace(/^\S*/, '')}`;
        const pos = before.length + x.name.length + 1;
        ta.setSelectionRange(pos, pos);
        hideAc(); updateWho(); ta.focus();
      }
      ac.onmousedown = (e) => { e.preventDefault(); const b = e.target.closest('[data-i]'); if (b) pick(Number(b.dataset.i)); };
      ta.oninput = () => { autosize(ta); acIndex = 0; showAc(); updateWho(); };
      ta.onclick = showAc;
      ta.onblur = () => setTimeout(hideAc, 120);
      ta.onkeydown = (e) => {
        if (!ac.hidden && acItems.length) {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); acIndex = (acIndex + (e.key === 'ArrowDown' ? 1 : -1) + acItems.length) % acItems.length; showAc(); return; }
          if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(acIndex); return; }
          if (e.key === 'Escape') { e.preventDefault(); hideAc(); return; }
        }
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
      };
      form.onsubmit = async (e) => {
        e.preventDefault();
        const text = ta.value.trim();
        if (!text) return ta.focus();
        ta.value = ''; autosize(ta); updateWho();
        try { await window.os.invoke('hub:send', room.id, { text }); } catch (err) { ta.value = text; ctx.toast(err.message, 'error'); }
      };
      $('[data-stop]', main).onclick = () => window.os.invoke('hub:stop', room.id).catch(() => {});
    }

    // ---------- live updates + params ----------
    const offs = [
      window.os.on('hub:changed', (roomId, r) => {
        if (room?.id === roomId) {
          if (!r) { room = null; nodes.clear(); renderMain(); } else {
            const partsChanged = JSON.stringify(r.participants) !== JSON.stringify(room.participants) || r.mode !== room.mode || r.cwd !== room.cwd || r.allowWrites !== room.allowWrites || r.title !== room.title;
            room = r;
            if (partsChanged) renderMain(); else renderThread();
          }
        }
        clearTimeout(offs.t);
        offs.t = setTimeout(refreshRooms, 150);
      }),
      window.os.on('hub:delta', onDelta),
      ctx.on('sessions', (list) => { sessions = Array.isArray(list) ? list : []; }),
      ctx.on('hub:params', (p) => { pending = p; applyParams(); }),
      ctx.on('app:shown', (id) => { if (id !== 'hub') { closeMenu(); ac.hidden = true; } }),
    ];

    // roomId opens a room; cwd alone starts a new room there; cwd + prefill reuses that folder's latest room;
    // prefill lands in the composer (a room is made if there is none).
    async function applyParams() {
      const p = pending || {};
      pending = null;
      if (p.roomId && rooms.some((r) => r.id === p.roomId)) await open(p.roomId);
      else if (p.cwd) {
        const same = p.prefill && rooms.find((r) => samePath(r.cwd, p.cwd));
        if (same) await open(same.id);
        else await newRoom({ cwd: p.cwd, title: String(p.cwd).split(/[\\/]/).filter(Boolean).pop() || 'New room' });
      }
      if ((p.addAgent || p.prefill) && !room) await newRoom({ title: 'AI team' });
      if (p.addAgent && room && !room.participants.some((x) => x.agent === p.addAgent)) {
        const a = (await loadAgents()).find((x) => x.name === p.addAgent);
        await patch({ participants: participantsPlus({ tool: 'claude', agent: p.addAgent, role: a ? String(a.description || '').slice(0, 200) : undefined }) });
      }
      if (p.prefill && room) { const ta = $('[data-input]', main); if (ta) { ta.value = String(p.prefill); autosize(ta); ta.focus(); updateWho(); } }
    }

    (async () => {
      await refreshRooms();
      const last = await ctx.settings.get('hub.last', null).catch(() => null);
      const first = rooms.find((r) => r.id === last) || rooms[0];
      if (first) await open(first.id); else renderMain();
      if (pending) await applyParams();
    })();

    return () => { offs.forEach((off) => typeof off === 'function' && off()); clearTimeout(offs.t); closeMenu(); ac.remove(); document.removeEventListener('mousedown', onDoc); };
  },
};
