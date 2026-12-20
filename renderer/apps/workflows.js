// Mission control: provider selection, persistent run history, dependency graph, and shared team conversation.
import { md } from '../lib/md.js';
import { avatar, AI_TOOLS } from '../shell.js';
const icon = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const I = {
  network: icon('M5 7h3v3H5zM16 4h4v4h-4zM16 16h4v4h-4zM8 8.5h4m0 0v11m0-1h4m-4-10V6h4'),
  plus: icon('M12 5v14M5 12h14'),
  arrow: icon('M4 12h15m-6-6 6 6-6 6'),
  gear: icon('M8.5 4h7l.7 2.5 2 .9 2.4-.7 2 3.5-1.7 1.8.1 2.3 1.6 1.8-2 3.5-2.5-.7-2 .9-.6 2.2h-7L7.8 19l-2-.8-2.5.7-2-3.5L3 13.5l.1-2.3L1.4 9.4l2-3.5 2.5.7 2-.9L8.5 4z'),
  fit: icon('M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4'),
  minus: icon('M5 12h14'),
  close: icon('M6 6l12 12M18 6 6 18'),
  clock: icon('M12 5v7l4 2m5-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0z'),
  chat: icon('M4 4h16v12H9l-5 4V4zM8 8h8m-8 4h6'),
  scope: icon('M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6l7-3zM9 12l2 2 4-4'),
  stop: icon('M6 6h12v12H6z'),
  plan: icon('M5 4h14v16H5zM9 8h6m-6 4h6m-6 4h4'),
  work: icon('M8 7l-5 5 5 5m8-10 5 5-5 5m-3-12-2 14'),
  review: icon('M4 12l5 5L20 6'),
  goal: icon('M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 11v2'),
};
const active = (status) => ['planning', 'running'].includes(status);
const known = ['preview', 'planning', 'running', 'completed', 'failed', 'pending', 'skipped', 'cancelled', 'interrupted'];
const statusOf = (status) => known.includes(status) ? status : 'pending';
const statusName = (status) => ({ preview: 'Preview', planning: 'Planning', running: 'Running', completed: 'Complete', failed: 'Failed', pending: 'Waiting', skipped: 'Skipped', cancelled: 'Cancelled', interrupted: 'Interrupted' })[statusOf(status)];
const phaseName = (phase) => ({ plan: 'Planning', work: 'Delegation', review: 'Review', followup: 'Follow-up', goal: 'Goal' })[phase] || 'Execution';
const phaseIcon = (phase) => ({ plan: I.plan, work: I.work, review: I.review, followup: I.chat, goal: I.goal })[phase] || I.work;
const element = (tag, cls, value) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (value != null) node.textContent = String(value);
  return node;
};
const dateLabel = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
};
const errorText = (error) => String(error?.message || error || 'Unexpected error').replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
// Gemini no longer signs in: never offer it.
const usable = (list) => (Array.isArray(list) ? list : []).filter((p) => p.id !== 'gemini');
const svgNS = 'http://www.w3.org/2000/svg';
const call = (method, ...args) => window.os.invoke(`workflow:${method}`, ...args);

function statusBadge(status) {
  const badge = element('span', 'wf-status');
  badge.dataset.status = statusOf(status);
  badge.append(element('i'), element('span', '', statusName(status)));
  return badge;
}

// Layout by dependency depth. Rows may contain parallel tasks; only real dependencies are drawn.
function dependencyLayout(steps) {
  const byId = new Map(steps.map((step) => [step.id, step]));
  const depths = new Map();
  function depth(id, path = new Set()) {
    if (depths.has(id)) return depths.get(id);
    if (path.has(id) || !byId.has(id)) return 0;
    const next = new Set(path).add(id);
    const deps = (byId.get(id).dependsOn || []).filter((dep) => byId.has(dep) && dep !== id);
    const value = deps.length ? 1 + Math.max(...deps.map((dep) => depth(dep, next))) : 0;
    depths.set(id, value);
    return value;
  }
  const rows = [];
  steps.forEach((step) => (rows[depth(step.id)] ||= []).push(step));
  const nodeWidth = 184, nodeHeight = 78, gap = 34, rowHeight = 106;
  const width = Math.max(520, Math.max(0, ...rows.map((row) => row?.length || 0)) * (nodeWidth + gap) - gap + 148);
  const height = Math.max(170, rows.length * rowHeight + 8);
  const positions = new Map();
  rows.forEach((row, index) => {
    if (!row) return;
    const total = row.length * nodeWidth + (row.length - 1) * gap;
    const start = (width - total) / 2 + 31;
    row.forEach((step, i) => positions.set(step.id, { x: start + i * (nodeWidth + gap), y: 24 + index * rowHeight, w: nodeWidth, h: nodeHeight }));
  });
  return { rows, positions, width, height, rowHeight };
}

function orbitLayout(steps) {
  const w = 184, h = 78;
  const hub = steps.find((step) => step.phase === 'plan') || steps[0];
  const satellites = steps.filter((step) => step !== hub);
  const radiusX = Math.max(218, satellites.length * 35), radiusY = Math.max(132, satellites.length * 24);
  const width = radiusX * 2 + w + 44, height = radiusY * 2 + h + 44;
  const cx = width / 2, cy = height / 2, positions = new Map();
  if (hub) positions.set(hub.id, { x: cx - w / 2, y: cy - h / 2, w, h });
  satellites.forEach((step, i) => {
    const angle = -Math.PI / 2 + 2 * Math.PI * i / satellites.length;
    positions.set(step.id, { x: cx + Math.cos(angle) * radiusX - w / 2, y: cy + Math.sin(angle) * radiusY - h / 2, w, h });
  });
  return { width, height, positions, rows: [], rowHeight: 0, center: { x: cx, y: cy }, radiusX, radiusY, hub: hub?.id };
}

function orbitPath(from, to) {
  const a = { x: from.x + from.w / 2, y: from.y + from.h / 2 };
  const b = { x: to.x + to.w / 2, y: to.y + to.h / 2 };
  const dx = b.x - a.x, dy = b.y - a.y;
  const sourceEdge = Math.min((from.w / 2 + 2) / Math.abs(dx), (from.h / 2 + 2) / Math.abs(dy));
  const targetEdge = Math.min((to.w / 2 + 4) / Math.abs(dx), (to.h / 2 + 4) / Math.abs(dy));
  const bend = Math.hypot(dx, dy) > 220 ? .14 : .07;
  return `M${a.x + dx * sourceEdge},${a.y + dy * sourceEdge} Q${(a.x + b.x) / 2 - dy * bend},${(a.y + b.y) / 2 + dx * bend} ${b.x - dx * targetEdge},${b.y - dy * targetEdge}`;
}

export default {
  id: 'workflows', title: 'Workflows', group: 'build', hotkey: '8', icon: I.network,
  mount(root, ctx, params) {
    if (!document.querySelector('link[data-css="workflows"]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet'; link.href = 'css/workflows.css'; link.dataset.css = 'workflows'; document.head.append(link);
    }
    root.innerHTML = `
      <div class="wf">
        <header class="page-head wf-header">
          <div><div class="eyebrow">AI</div><h1>Workflows</h1><p>Direct Claude, Codex and Antigravity as one team, from plan to report.</p></div>
          <span class="spacer"></span><button class="btn" data-providers>${I.gear} Providers <span class="wf-provider-count" data-provider-count></span></button><button class="btn primary" data-new>${I.plus} New run</button>
        </header>
        <div class="wf-layout">
          <aside class="section wf-column wf-control">
            <section class="wf-configuration" data-draft>
              <div class="wf-section-title"><h2>New run</h2><span class="wf-subtle">Setup</span></div>
              <form class="wf-form" data-launch>
                <label class="wf-field"><span>Goal</span><textarea data-goal rows="4" required placeholder="What should your team accomplish?"></textarea></label>
                <label class="wf-field"><span>Workspace</span><div class="wf-input-row"><select data-workspace required><option value="">Loading folders…</option></select><button type="button" class="btn sm" data-choose-folder>Choose…</button></div></label>
                <label class="wf-field" data-custom-folder hidden><span>Folder path</span><input type="text" data-path placeholder="C:\\Projects\\my-project"></label>
                <label class="wf-field"><span>Lead AI</span><select data-lead required><option value="">Loading providers…</option></select></label>
                <fieldset class="wf-team"><legend>Additional participants</legend><div class="wf-team-list" data-team></div><p class="wf-hint">The lead assigns tasks and reviews results.</p></fieldset>
                <label class="wf-field wf-horizontal"><span>Parallel tasks</span><select data-concurrency aria-label="Maximum parallel tasks"><option value="1">1 at a time</option><option value="2" selected>Up to 2</option><option value="3">Up to 3</option><option value="4">Up to 4</option><option value="5">Up to 5</option><option value="6">Up to 6</option></select></label>
                <label class="wf-scope"><input type="checkbox" data-write><span><b>Allow workspace writes</b><small>Enable edits during delegated execution.</small></span>${I.scope}</label>
                <div class="wf-error" data-form-error role="alert" hidden></div>
                <button type="submit" class="btn accent wf-start" data-start>Start workflow ${I.arrow}</button>
              </form>
            </section>
            <section class="wf-configuration" data-run-info hidden>
              <div class="wf-section-title"><h2>Run details</h2><span data-run-badge></span></div>
              <h3 class="wf-run-title selectable" data-run-title></h3><p class="wf-run-goal selectable" data-run-goal></p>
              <dl class="wf-run-meta" data-run-meta></dl>
              <div class="wf-error" data-run-error role="alert" hidden></div>
              <button class="btn danger wf-start" data-cancel hidden>${I.stop} Cancel run</button>
            </section>
            <section class="wf-history"><div class="wf-section-title"><h2>Run history</h2><span class="wf-subtle" data-history-count>0</span></div><div class="wf-history-list" data-history></div></section>
          </aside>
          <section class="section wf-column wf-map">
            <header class="wf-map-head"><div><div class="wf-map-title"><h2>Task network</h2><span class="wf-preview-tag" data-map-mode>PREVIEW</span></div><p data-map-sub>See how the lead and its team will work together.</p></div><div class="wf-map-tools"><div class="seg wf-layout-switch" aria-label="Network layout"><button data-layout="orbit" aria-pressed="true">Orbit</button><button data-layout="flow" aria-pressed="false">Flow</button></div><button class="btn icon sm" data-zoom-out title="Zoom out" aria-label="Zoom out">${I.minus}</button><span class="wf-zoom" data-scale>100%</span><button class="btn icon sm" data-zoom-in title="Zoom in" aria-label="Zoom in">${I.plus}</button><button class="btn icon sm" data-fit title="Fit task network" aria-label="Fit task network">${I.fit}</button></div></header>
            <div class="wf-progress-block" data-progress hidden><div class="wf-progress-caption"><span data-progress-title></span><span data-progress-count></span></div><div class="wf-progress" role="progressbar" aria-label="Task progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i data-progress-fill></i></div><div class="wf-progress-summary" data-progress-summary></div></div>
            <div class="wf-viewport" data-viewport aria-label="Task dependency network"><div class="wf-world" data-world><svg class="wf-edges" data-edges aria-hidden="true"></svg><div class="wf-node-layer" data-nodes></div></div><p class="wf-map-empty" data-map-empty hidden>Waiting for the lead to create a plan.</p></div>
            <footer class="wf-map-footer"><div class="wf-legend" data-legend></div><span>Drag to pan · scroll to zoom</span></footer>
          </section>
          <aside class="section wf-column wf-inspector">
            <div class="wf-tabbar" role="tablist" aria-label="Workflow activity"><button type="button" role="tab" aria-controls="wf-conversation" aria-selected="true" data-tab="conversation">${I.chat} Conversation <span data-message-count></span></button><button type="button" role="tab" aria-controls="wf-task" aria-selected="false" data-tab="task">${I.plan} Task detail</button></div>
            <section id="wf-conversation" class="wf-tab-panel" role="tabpanel" data-panel="conversation">
              <div class="wf-messages" data-messages role="log" aria-live="polite"></div>
              <form class="wf-follow" data-follow><label for="wf-message">Message the lead</label><textarea id="wf-message" data-message rows="2" placeholder="Add context or a follow-up request…" disabled></textarea><div class="wf-follow-foot"><span class="wf-hint" data-follow-hint>Available after a run starts.</span><button class="btn accent" data-send disabled>Send ${I.arrow}</button></div><div class="wf-error" data-message-error role="alert" hidden></div></form>
            </section>
            <section id="wf-task" class="wf-tab-panel wf-task-panel" role="tabpanel" data-panel="task" hidden><div class="wf-detail" data-detail></div></section>
          </aside>
        </div>
        <dialog class="wf-dialog glass" data-dialog aria-labelledby="wf-provider-title">
          <header class="wf-dialog-head"><div><h2 id="wf-provider-title">AI providers</h2><p>Configure the local agents that can participate in a run.</p></div><button type="button" class="btn icon ghost" data-close aria-label="Close provider manager">${I.close}</button></header>
          <div class="wf-provider-body"><nav class="wf-provider-nav" aria-label="Providers"><div data-provider-list></div><button type="button" class="btn accent" data-add-provider>${I.plus} Custom CLI</button></nav><form class="wf-provider-form" data-provider-form><h3 data-provider-title></h3><p class="wf-hint" data-provider-description></p><label class="wf-field" data-custom-only><span>Display name</span><input type="text" data-provider-label placeholder="My local assistant" maxlength="80"></label><label class="wf-field" data-custom-only><span>Executable path (.exe)</span><div class="wf-input-row"><input type="text" data-provider-executable placeholder="C:\\Tools\\assistant.exe"><button type="button" class="btn" data-choose-executable>Choose…</button></div></label><label class="wf-field" data-custom-only><span>Fixed command arguments (one per line)</span><textarea rows="4" data-provider-args placeholder="--headless&#10;--json"></textarea></label><label class="wf-field" data-model-field><span>Model</span><input type="text" data-provider-model placeholder="Provider default" maxlength="200"></label><div class="wf-error" data-provider-error role="alert" hidden></div><div class="wf-provider-actions"><button type="button" class="btn danger" data-remove-provider hidden>Remove provider</button><span class="spacer"></span><button class="btn primary" data-save-provider>Save provider</button></div></form></div>
        </dialog>
      </div>`;
    const $ = (q) => root.querySelector(q);
    const runs = new Map();
    let providers = [], workspaces = [], selectedRun = null, selectedStep = null, editedProvider = null;
    let launchBusy = false, cancelBusy = false, sendBusy = false, providerBusy = false;
    let historyKey = '', graphKey = '', layoutKey = '', detailKey = '', messageKey = '', displayedMessages = [], runErrorKey = '';
    let graphLayout = { width: 520, height: 170 }; let transform = { x: 0, y: 0, k: 1 }, manual = false, drag = null, graphMode = 'orbit';
    let initializedProviders = false, pendingParams = params, followPinned = true; const messageDrafts = new Map();
    const dialog = $('[data-dialog]'); const viewport = $('[data-viewport]'); const world = $('[data-world]');
    const labelFor = (id) => providers.find((p) => p.id === id)?.label || run()?.providerLabels?.[id] || id || 'Lead';
    const run = () => selectedRun && runs.get(selectedRun);
    const stepProvider = (step) => step.tool ? labelFor(step.tool) : step.agent || 'Lead';
    const participantLabel = (id) => id === 'user' ? 'You' : labelFor(id);
    const setError = (node, error) => { node.hidden = !error; node.textContent = error ? errorText(error) : ''; };
    const report = (error) => ctx.toast(errorText(error), 'error');
    const chosenTeam = () => [...$('[data-team]').querySelectorAll('input:checked')].map((input) => input.value);
    const selectedPath = () => $('[data-workspace]').value === '__custom__' ? $('[data-path]').value.trim() : $('[data-workspace]').value;

    function renderProviders() {
      const lead = $('[data-lead]'); const previous = lead.value; const team = new Set(chosenTeam());
      lead.replaceChildren();
      if (!providers.length) lead.append(new Option('No providers configured', ''));
      providers.forEach((provider) => lead.add(new Option(`${provider.label}${provider.model ? ` · ${provider.model}` : ''}`, provider.id)));
      lead.value = providers.some((p) => p.id === previous) ? previous : providers.find((p) => p.id === 'codex')?.id || providers[0]?.id || '';
      if (!initializedProviders && lead.value !== 'claude' && providers.some((p) => p.id === 'claude')) team.add('claude');
      initializedProviders = true;
      $('[data-provider-count]').textContent = providers.length || '';
      renderTeam(team);
      syncControls();
    }
    function renderTeam(team = new Set(chosenTeam())) {
      const container = $('[data-team]'); const lead = $('[data-lead]').value;
      container.replaceChildren();
      providers.filter((provider) => provider.id !== lead).forEach((provider) => {
        const item = element('label', 'wf-provider-option'); const input = element('input'); input.type = 'checkbox'; input.value = provider.id; input.checked = team.has(provider.id);
        const name = element('span', '', provider.label); item.title = provider.model ? `${provider.label} · ${provider.model}` : provider.label;
        item.append(input); if (AI_TOOLS[provider.id]) item.insertAdjacentHTML('beforeend', avatar(provider.id, 'sm')); item.append(name); container.append(item);
      });
      if (!container.children.length) container.append(element('p', 'wf-hint', 'Add a custom CLI to expand your team.'));
    }
    function renderWorkspaces(defaultPath) {
      const select = $('[data-workspace]'); const previous = select.value; select.replaceChildren(new Option('Choose a workspace', ''));
      workspaces.forEach((workspace) => { const option = new Option(workspace.name || workspace.path, workspace.path); option.title = workspace.path; select.add(option); });
      select.add(new Option('Other folder…', '__custom__'));
      if ([...select.options].some((option) => option.value === previous) && previous) select.value = previous;
      else if (defaultPath && [...select.options].some((option) => option.value === defaultPath)) select.value = defaultPath;
      else if (workspaces.length === 1) select.value = workspaces[0].path;
      $('[data-custom-folder]').hidden = select.value !== '__custom__';
      $('[data-path]').required = select.value === '__custom__';
    }
    function setWorkspacePath(path) {
      if (!path) return;
      const select = $('[data-workspace]');
      const match = [...select.options].find((option) => option.value.toLowerCase() === String(path).toLowerCase());
      if (!match && ![...select.options].some((option) => option.value === '__custom__')) select.add(new Option('Other folder…', '__custom__'));
      select.value = match?.value || '__custom__'; $('[data-path]').value = match ? '' : String(path);
      select.dispatchEvent(new Event('change'));
    }
    function applyParams(incoming) {
      if (!incoming?.goal && !incoming?.cwd) return;
      pendingParams = incoming;
      switchSelection(null);
      if (incoming.goal) $('[data-goal]').value = incoming.goal;
      if (incoming.cwd) setWorkspacePath(incoming.cwd);
    }
    function newDraft() {
      switchSelection(null);
      $('[data-goal]').value = '';
      setError($('[data-form-error]'), null);
      $('[data-goal]').focus();
    }
    function switchSelection(id) {
      if (selectedRun) messageDrafts.set(selectedRun, $('[data-message]').value);
      selectedRun = id; selectedStep = null; graphKey = ''; layoutKey = ''; detailKey = ''; messageKey = ''; displayedMessages = [];
      runErrorKey = ''; followPinned = true;
      $('[data-message]').value = id ? messageDrafts.get(id) || '' : '';
      setError($('[data-run-error]'), null); setError($('[data-message-error]'), null);
      manual = false; render(); setTab('conversation');
    }
    function acceptRun(snapshot, choose = false) {
      if (!snapshot?.id) return;
      const existing = runs.get(snapshot.id);
      if (!existing || String(snapshot.updatedAt || '') >= String(existing.updatedAt || '')) runs.set(snapshot.id, snapshot);
      if (choose && selectedRun !== snapshot.id) switchSelection(snapshot.id);
      else render();
    }
    function renderHistory() {
      const list = [...runs.values()].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
      const key = JSON.stringify([selectedRun, list.map((item) => [item.id, item.title, item.status, item.createdAt])]);
      if (key === historyKey) return; historyKey = key;
      const container = $('[data-history]'); const focused = document.activeElement?.closest('[data-run-id]')?.dataset.runId; const scroll = container.scrollTop;
      container.replaceChildren(); $('[data-history-count]').textContent = list.length;
      if (!list.length) container.append(element('p', 'wf-empty-history', 'Your workflows will appear here.'));
      list.forEach((item) => {
        const button = element('button', 'wf-history-item list-item'); button.type = 'button'; button.dataset.runId = item.id;
        button.classList.toggle('is-selected', item.id === selectedRun); button.setAttribute('aria-pressed', String(item.id === selectedRun));
        const top = element('div', 'wf-history-top'); const name = element('b', '', item.title || item.goal || 'Untitled run'); name.title = name.textContent; top.append(name);
        const bottom = element('div', 'wf-history-bottom'); bottom.append(statusBadge(item.status), element('time', '', dateLabel(item.createdAt)));
        button.append(top, bottom); container.append(button);
        if (focused === item.id) button.focus({ preventScroll: true });
      });
      container.scrollTop = scroll;
    }
    function showRunInfo(current) {
      $('[data-draft]').hidden = !!current; $('[data-run-info]').hidden = !current;
      if (!current) return;
      $('[data-run-badge]').replaceChildren(statusBadge(current.status)); $('[data-run-title]').textContent = current.title || 'Workflow';
      $('[data-run-goal]').textContent = current.goal;
      const meta = $('[data-run-meta]'); meta.replaceChildren();
      [['Workspace', current.cwd], ['Lead', labelFor(current.lead)], ['Team', (current.team || []).map(labelFor).join(', ') || 'Lead only'], ['Parallelism', current.concurrency], ['Access', current.allowWrites ? 'Workspace edits allowed' : 'Read-only'], ['Started', dateLabel(current.createdAt)]].forEach(([key, value]) => {
        meta.append(element('dt', '', key), element('dd', 'selectable', value || '—'));
      });
      const errorKey = String(current.error || '');
      if (errorKey !== runErrorKey) { runErrorKey = errorKey; setError($('[data-run-error]'), current.error); }
      $('[data-cancel]').hidden = !active(current.status); $('[data-cancel]').disabled = cancelBusy;
    }

    function previewSteps() {
      const lead = $('[data-lead]').value; const participants = chosenTeam();
      const work = (participants.length ? participants : [lead]).map((id, index) => ({ id: `work-${index}`, title: 'Delegated task', tool: id, agent: id ? labelFor(id) : 'Participant', phase: 'work', status: 'preview', dependsOn: ['plan'] }));
      return [{ id: 'goal', title: 'Your goal', agent: 'User', phase: 'goal', status: 'preview', dependsOn: [] }, { id: 'plan', title: 'Plan the work', tool: lead, agent: lead ? labelFor(lead) : 'Lead AI', phase: 'plan', status: 'preview', dependsOn: ['goal'] }, ...work, { id: 'review', title: 'Review and report', tool: lead, agent: lead ? labelFor(lead) : 'Lead AI', phase: 'review', status: 'preview', dependsOn: work.map((step) => step.id) }];
    }
    function applyTransform() {
      world.style.transform = `translate(${transform.x}px, ${transform.y}px) scale(${transform.k})`;
      $('[data-scale]').textContent = `${Math.round(transform.k * 100)}%`;
    }
    function fit() {
      const { width, height } = viewport.getBoundingClientRect(); if (!width || !height) return;
      const k = Math.max(.1, Math.min(1.15, (width - 18) / graphLayout.width, (height - 18) / graphLayout.height));
      transform = { k, x: (width - graphLayout.width * k) / 2, y: (height - graphLayout.height * k) / 2 }; manual = false; applyTransform();
    }
    function zoom(factor, x = viewport.clientWidth / 2, y = viewport.clientHeight / 2) {
      const k = Math.max(.1, Math.min(2.5, transform.k * factor));
      transform.x = x - (x - transform.x) / transform.k * k; transform.y = y - (y - transform.y) / transform.k * k; transform.k = k; manual = true; applyTransform();
    }
    function renderGraph(current) {
      const steps = current ? current.steps || [] : previewSteps();
      $('[data-map-mode]').textContent = current ? statusName(current.status).toUpperCase() : 'PREVIEW';
      $('[data-map-sub]').textContent = current ? current.title || current.goal : 'Illustrative process · the actual task plan is created when you launch.';
      $('[data-map-empty]').hidden = steps.length !== 0;
      const key = JSON.stringify([graphMode, steps.map((step) => [step.id, step.title, step.agent, step.tool, step.status, step.dependsOn, step.phase, step.model])]);
      if (key !== graphKey) {
        graphKey = key;
        const positionsKey = JSON.stringify([graphMode, steps.map((step) => [step.id, step.dependsOn, step.phase])]);
        const shouldFit = !manual && positionsKey !== layoutKey; layoutKey = positionsKey;
        const container = $('[data-nodes]'); const edges = $('[data-edges]'); const focused = document.activeElement?.closest('[data-step-id]')?.dataset.stepId;
        container.replaceChildren(); edges.replaceChildren(); graphLayout = graphMode === 'orbit' ? orbitLayout(steps) : dependencyLayout(steps);
        const { width, height, positions, rows, rowHeight } = graphLayout;
        world.style.width = `${width}px`; world.style.height = `${height}px`;
        edges.setAttribute('viewBox', `0 0 ${width} ${height}`);
        const defs = document.createElementNS(svgNS, 'defs');
        defs.innerHTML = '<marker id="wf-dependency-arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="context-stroke" stroke="none"/></marker>';
        edges.append(defs);
        if (graphMode === 'orbit' && steps.length) {
          [.58, 1].forEach((ratio) => { const ring = document.createElementNS(svgNS, 'ellipse'); ring.setAttribute('class', 'wf-orbit-ring'); ring.setAttribute('cx', graphLayout.center.x); ring.setAttribute('cy', graphLayout.center.y); ring.setAttribute('rx', graphLayout.radiusX * ratio); ring.setAttribute('ry', graphLayout.radiusY * ratio); edges.append(ring); });
        }
        rows.forEach((row, index) => {
          if (!row?.length) return;
          const phases = [...new Set(row.map((step) => phaseName(step.phase)))];
          const lane = element('div', 'wf-lane'); lane.style.top = `${index * rowHeight + 63}px`;
          lane.append(element('span', '', phases.length === 1 ? phases[0] : `Stage ${index + 1}`)); container.append(lane);
        });
        const byId = new Map(steps.map((step) => [step.id, step]));
        steps.forEach((step) => {
          const pos = positions.get(step.id);
          (step.dependsOn || []).forEach((id) => {
            const parent = positions.get(id); if (!parent) return;
            const path = document.createElementNS(svgNS, 'path'); const x1 = parent.x + parent.w / 2, x2 = pos.x + pos.w / 2, y1 = parent.y + parent.h, y2 = pos.y; const mid = (y1 + y2) / 2;
            path.setAttribute('d', graphMode === 'orbit' ? orbitPath(parent, pos) : `M${x1},${y1} C${x1},${mid} ${x2},${mid} ${x2},${y2 - 3}`);
            path.setAttribute('marker-end', 'url(#wf-dependency-arrow)');
            path.dataset.status = statusOf(step.status); path.classList.toggle('flow', byId.get(id)?.status === 'completed'); edges.append(path);
          });
          const card = element('button', 'wf-node'); card.type = 'button'; card.dataset.status = statusOf(step.status); card.dataset.stepId = step.id;
          card.classList.toggle('wf-node-hub', graphMode === 'orbit' && graphLayout.hub === step.id);
          card.style.left = `${pos.x}px`; card.style.top = `${pos.y}px`; card.style.width = `${pos.w}px`; card.style.height = `${pos.h}px`; card.title = step.title;
          const top = element('div', 'wf-node-top'); const glyph = element('span', 'wf-node-icon'); glyph.innerHTML = AI_TOOLS[step.tool] ? avatar(step.tool, 'sm') : phaseIcon(step.phase); if (AI_TOOLS[step.tool]) glyph.classList.add('is-ai'); top.append(glyph, element('b', '', stepProvider(step)), element('i', 'wf-node-dot'));
          card.append(top, element('strong', '', step.title));
          if (step.status !== 'preview') card.append(element('span', 'wf-node-status', statusName(step.status)));
          card.setAttribute('aria-label', `${step.title}, ${stepProvider(step)}, ${statusName(step.status)}`);
          container.append(card); if (focused === step.id) card.focus({ preventScroll: true });
        });
        if (shouldFit || !steps.length) fit(); else applyTransform();
      }
      $('[data-nodes]').querySelectorAll('[data-step-id]').forEach((node) => {
        node.classList.toggle('is-selected', node.dataset.stepId === selectedStep); node.setAttribute('aria-pressed', String(node.dataset.stepId === selectedStep));
      });
      const statuses = current ? ['pending', 'running', 'completed', 'failed'] : ['preview'];
      $('[data-legend]').replaceChildren(...statuses.map((status) => statusBadge(status)));
      $('[data-progress]').hidden = !current;
      if (current) {
        const settled = steps.filter((step) => !['pending', 'running'].includes(step.status)).length;
        const percent = steps.length ? Math.round(settled / steps.length * 100) : 0;
        $('[data-progress-title]').textContent = statusName(current.status);
        $('[data-progress-count]').textContent = `${settled} / ${steps.length} tasks finished`;
        $('[data-progress-fill]').style.width = `${percent}%`;
        $('[data-progress-fill]').parentElement.setAttribute('aria-valuenow', String(percent));
        const count = (status) => steps.filter((step) => step.status === status).length;
        $('[data-progress-summary]').textContent = `${count('completed')} complete · ${count('running')} running · ${count('pending')} waiting${count('failed') ? ` · ${count('failed')} failed` : ''}`;
      }
    }
    function setTab(tab) {
      root.querySelectorAll('[data-tab]').forEach((button) => button.setAttribute('aria-selected', String(button.dataset.tab === tab)));
      root.querySelectorAll('[data-panel]').forEach((panel) => { panel.hidden = panel.dataset.panel !== tab; });
      if (tab === 'conversation' && followPinned) $('[data-messages]').scrollTop = $('[data-messages]').scrollHeight;
    }
    function renderDetail(current) {
      const step = (current ? current.steps || [] : previewSteps()).find((task) => task.id === selectedStep);
      const key = JSON.stringify([!!current, step]); if (detailKey === key) return; detailKey = key;
      const detail = $('[data-detail]'); const scroll = detail.scrollTop; detail.replaceChildren();
      if (!step) {
        const empty = element('div', 'wf-info-empty'); const mark = element('span', 'wf-empty-mark'); mark.innerHTML = I.network;
        empty.append(mark, element('h3', '', 'Inspect a task'), element('p', '', 'Choose a node in the network to see its assignment, dependencies and output.')); detail.append(empty); return;
      }
      const head = element('div', 'wf-detail-header'); head.append(statusBadge(step.status), element('h3', '', step.title), element('p', 'wf-hint', `${stepProvider(step)}${step.tool && step.agent ? ` · ${step.agent}` : ''}${step.model ? ` · ${step.model}` : ''}`)); detail.append(head);
      if (!current) { detail.append(element('p', 'wf-hint', 'Illustrative stage. Actual task instructions appear when the lead creates the run.')); return; }
      if (step.activity) detail.append(element('p', 'wf-step-activity selectable', step.activity));
      const section = (name, value, cls = '', markdown = false) => {
        const block = element('section', 'wf-detail-section'); const content = element('div', `wf-detail-text selectable ${cls}`, value || '—');
        if (markdown && value) { content.classList.add('wf-md'); content.innerHTML = md(String(value)); }
        block.append(element('h4', '', name), content); detail.append(block);
      };
      if (step.dependsOn?.length) section('Dependencies', step.dependsOn.map((id) => current.steps.find((item) => item.id === id)?.title || id).join('\n'));
      if (step.startedAt || step.finishedAt) section('Timing', [step.startedAt && `Started ${dateLabel(step.startedAt)}`, step.finishedAt && `Finished ${dateLabel(step.finishedAt)}`].filter(Boolean).join('\n'));
      if (step.allowWrites != null) section('Workspace access', step.allowWrites ? 'Writes allowed' : 'Read-only');
      section('Assignment', step.instructions || 'Awaiting assignment');
      if (step.error) section('Error', step.error, 'wf-detail-error');
      section(step.phase === 'review' ? 'Review / report' : 'Output', step.output || (step.status === 'running' ? 'Awaiting response…' : 'No output yet.'), '', !!step.output);
      detail.scrollTop = scroll;
    }
    function messageNode(message) {
      const item = element('article', 'wf-message'); item.dataset.role = ['user', 'agent', 'system'].includes(message.role) ? message.role : 'system';
      const who0 = message.from || message.role || 'S'; const badge = element('span', 'wf-avatar');
      if (AI_TOOLS[who0] || who0 === 'user') badge.innerHTML = avatar(who0, 'sm'); else badge.textContent = String(participantLabel(who0)).slice(0, 2).toUpperCase();
      const body = element('div', 'wf-message-body'); const head = element('div', 'wf-message-head');
      const who = element('b', '', participantLabel(message.from || message.role)); who.title = who.textContent;
      head.append(who); if (message.to) head.append(element('span', 'wf-recipient', `→ ${participantLabel(message.to)}`));
      head.append(element('time', '', dateLabel(message.at)));
      const content = element('div', 'wf-message-text selectable', message.text);
      if (message.role === 'agent') { content.classList.add('wf-md'); content.innerHTML = md(String(message.text || '')); }
      body.append(head, content);
      if (message.stepId) { const link = element('button', 'wf-message-link', 'View task ↗'); link.type = 'button'; link.dataset.messageStep = message.stepId; body.append(link); }
      item.append(badge, body); return item;
    }
    function renderMessages(current) {
      const list = current?.messages || []; const key = JSON.stringify([current?.id, list]);
      if (messageKey === key) return; messageKey = key;
      const container = $('[data-messages]'); const atBottom = container.clientHeight ? container.scrollHeight - container.scrollTop - container.clientHeight < 45 : followPinned; const scroll = container.scrollTop;
      const existingPrefix = displayedMessages.length > 0 && displayedMessages.length <= list.length && displayedMessages.every((message, i) => JSON.stringify(message) === JSON.stringify(list[i]));
      if (existingPrefix) list.slice(displayedMessages.length).forEach((message) => container.append(messageNode(message)));
      else {
        container.replaceChildren(...list.map(messageNode));
        if (!list.length) {
          const empty = element('div', 'wf-info-empty'); const mark = element('span', 'wf-empty-mark'); mark.innerHTML = I.chat;
          empty.append(mark, element('h3', '', current ? 'Waiting for updates' : 'Team conversation'), element('p', '', current ? 'Messages and results will arrive here as the lead and participants work.' : 'The shared conversation will show assignments, agent responses and the final report.')); container.append(empty);
        }
      }
      displayedMessages = list;
      followPinned = atBottom; if (container.clientHeight) container.scrollTop = atBottom ? container.scrollHeight : scroll;
      $('[data-message-count]').textContent = list.length ? String(list.length) : '';
    }
    function syncControls() {
      const current = run(); $('[data-start]').disabled = launchBusy || !providers.length; $('[data-start]').textContent = launchBusy ? 'Starting…' : 'Start workflow';
      if (!launchBusy) $('[data-start]').insertAdjacentHTML('beforeend', I.arrow);
      const enabled = !!current && !sendBusy && !cancelBusy;
      $('[data-message]').disabled = !enabled; $('[data-send]').disabled = !enabled || !$('[data-message]').value.trim();
      $('[data-follow-hint]').textContent = !current ? 'Available after a run starts.' : active(current.status) ? 'Send context to the lead.' : 'Ask the lead to follow up.';
    }
    function render() {
      const current = run(); renderHistory(); showRunInfo(current); renderGraph(current); renderDetail(current); renderMessages(current); syncControls();
    }
    function selectStep(id) { const changed = selectedStep !== id; selectedStep = id; renderGraph(run()); renderDetail(run()); setTab('task'); if (changed) $('[data-detail]').scrollTop = 0; }
    function showProviderForm(id) {
      const provider = providers.find((p) => p.id === id); editedProvider = provider?.id || null;
      const custom = !provider || provider.kind === 'custom';
      $('[data-provider-title]').textContent = provider?.label || 'New custom CLI';
      $('[data-provider-description]').textContent = custom ? 'The executable receives the prompt on stdin and returns its response on stdout. Configure model flags in fixed arguments. Custom commands manage their own permissions.' : provider?.id === 'ollama' ? 'Enter an installed Ollama model name, for example llama3.2.' : 'Uses your installed, signed-in CLI. Leave the model blank for its configured default.';
      root.querySelectorAll('[data-custom-only]').forEach((field) => { field.hidden = !custom; });
      $('[data-model-field]').hidden = custom;
      $('[data-provider-label]').required = custom; $('[data-provider-executable]').required = custom; $('[data-provider-model]').required = provider?.id === 'ollama';
      $('[data-provider-label]').value = custom ? provider?.label || '' : '';
      $('[data-provider-executable]').value = custom ? provider?.executable || '' : '';
      $('[data-provider-args]').value = custom ? (provider?.args || []).join('\n') : '';
      $('[data-provider-model]').value = provider?.model || '';
      $('[data-provider-model]').placeholder = provider?.id === 'ollama' ? 'llama3.2' : 'Provider default';
      $('[data-remove-provider]').hidden = !provider || !custom; setError($('[data-provider-error]'), null); renderProviderNav();
    }
    function renderProviderNav() {
      const container = $('[data-provider-list]'); container.replaceChildren();
      providers.forEach((provider) => {
        const button = element('button', 'wf-provider-nav-item'); button.type = 'button'; button.dataset.editProvider = provider.id;
        button.classList.toggle('is-selected', editedProvider === provider.id); button.setAttribute('aria-pressed', String(editedProvider === provider.id));
        button.append(element('b', '', provider.label), element('small', '', provider.model || (provider.kind === 'custom' ? 'Custom CLI' : 'Built-in CLI'))); container.append(button);
      });
      $('[data-add-provider]').classList.toggle('is-selected', !editedProvider);
    }
    function openProviders() { showProviderForm(providers[0]?.id); dialog.showModal(); }
    function providerResult(next) { if (Array.isArray(next)) { providers = usable(next); renderProviders(); render(); } }
    function setProviderBusy(busy) { providerBusy = busy; $('[data-save-provider]').disabled = busy; $('[data-remove-provider]').disabled = busy; }

    $('[data-new]').onclick = newDraft;
    $('[data-providers]').onclick = openProviders;
    $('[data-close]').onclick = () => dialog.close();
    dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
    $('[data-provider-list]').onclick = (event) => { const id = event.target.closest('[data-edit-provider]')?.dataset.editProvider; if (id && !providerBusy) showProviderForm(id); };
    $('[data-add-provider]').onclick = () => { if (!providerBusy) showProviderForm(null); };
    $('[data-provider-form]').onsubmit = async (event) => {
      event.preventDefault(); if (providerBusy) return;
      setProviderBusy(true); setError($('[data-provider-error]'), null);
      const existing = providers.find((provider) => provider.id === editedProvider);
      const custom = !existing || existing.kind === 'custom';
      const model = custom ? '' : $('[data-provider-model]').value.trim();
      const payload = custom ? { id: existing?.id, kind: 'custom', label: $('[data-provider-label]').value.trim(), executable: $('[data-provider-executable]').value.trim(), args: $('[data-provider-args]').value.split(/\r?\n/).filter((line) => line.trim().length), model } : { id: existing.id, kind: 'builtin', label: existing.label, model };
      try {
        const before = new Set(providers.map((provider) => provider.id)); providerResult(await call('save-provider', payload));
        showProviderForm(existing?.id || providers.find((provider) => !before.has(provider.id))?.id); ctx.toast('Provider saved', 'ok');
      } catch (error) { setError($('[data-provider-error]'), error); }
      finally { setProviderBusy(false); }
    };
    $('[data-remove-provider]').onclick = async () => {
      if (!editedProvider || providerBusy) return;
      setProviderBusy(true); setError($('[data-provider-error]'), null);
      try { providerResult(await call('remove-provider', editedProvider)); showProviderForm(providers[0]?.id); ctx.toast('Provider removed', 'ok'); }
      catch (error) { setError($('[data-provider-error]'), error); }
      finally { setProviderBusy(false); }
    };
    $('[data-lead]').onchange = () => { renderTeam(); render(); };
    $('[data-team]').onchange = (event) => { if (chosenTeam().length > 6) { event.target.checked = false; ctx.toast('Choose up to six additional participants', 'info'); } render(); };
    $('[data-workspace]').onchange = () => { $('[data-custom-folder]').hidden = $('[data-workspace]').value !== '__custom__'; $('[data-path]').required = !$('[data-custom-folder]').hidden; };
    $('[data-choose-folder]').onclick = async () => {
      try { const path = await window.os.invoke('dialog:pickFolder', 'Choose a workflow workspace'); if (path) setWorkspacePath(path); } catch (error) { setError($('[data-form-error]'), error); }
    };
    $('[data-choose-executable]').onclick = async () => {
      try { const path = await window.os.invoke('dialog:pickExecutable'); if (path) $('[data-provider-executable]').value = path; } catch (error) { setError($('[data-provider-error]'), error); }
    };
    $('[data-launch]').onsubmit = async (event) => {
      event.preventDefault(); if (launchBusy) return; setError($('[data-form-error]'), null);
      const payload = { goal: $('[data-goal]').value.trim(), cwd: selectedPath(), lead: $('[data-lead]').value, team: chosenTeam(), allowWrites: $('[data-write]').checked, concurrency: Number($('[data-concurrency]').value) };
      if (!payload.goal || !payload.cwd || !payload.lead) return setError($('[data-form-error]'), 'Enter a goal, workspace and lead AI.');
      if ([payload.lead, ...payload.team].includes('ollama') && !providers.find((provider) => provider.id === 'ollama')?.model) return setError($('[data-form-error]'), 'Set an Ollama model in Providers before launching.');
      launchBusy = true; syncControls();
      try { acceptRun(await call('start', payload), true); }
      catch (error) { setError($('[data-form-error]'), error); }
      finally { launchBusy = false; syncControls(); }
    };
    $('[data-history]').onclick = async (event) => {
      const id = event.target.closest('[data-run-id]')?.dataset.runId; if (!id || id === selectedRun) return;
      switchSelection(id);
      try { acceptRun(await call('get', id)); } catch (error) { report(error); }
    };
    $('[data-cancel]').onclick = async () => {
      const current = run(); if (!current || cancelBusy) return; cancelBusy = true; render();
      try { acceptRun(await call('cancel', current.id)); }
      catch (error) { if (run()?.id === current.id) setError($('[data-run-error]'), error); else report(error); }
      finally { cancelBusy = false; render(); }
    };
    $('[data-message]').addEventListener('input', syncControls);
    $('[data-follow]').onsubmit = async (event) => {
      event.preventDefault(); const current = run(); const value = $('[data-message]').value.trim(); if (!current || !value || sendBusy) return;
      sendBusy = true; syncControls(); setError($('[data-message-error]'), null);
      try { acceptRun(await call('message', current.id, value)); messageDrafts.delete(current.id); if (selectedRun === current.id) { $('[data-message]').value = ''; $('[data-message]').focus({ preventScroll: true }); } }
      catch (error) { if (selectedRun === current.id) setError($('[data-message-error]'), error); else report(error); }
      finally { sendBusy = false; syncControls(); }
    };
    root.querySelectorAll('[data-tab]').forEach((button) => { button.onclick = () => setTab(button.dataset.tab); });
    $('[data-nodes]').onclick = (event) => { const id = event.target.closest('[data-step-id]')?.dataset.stepId; if (id) selectStep(id); };
    $('[data-messages]').onclick = (event) => { const id = event.target.closest('[data-message-step]')?.dataset.messageStep; if (id) selectStep(id); };
    $('[data-messages]').addEventListener('scroll', (event) => { const { scrollTop, scrollHeight, clientHeight } = event.currentTarget; if (clientHeight) followPinned = scrollHeight - scrollTop - clientHeight < 45; });
    $('[data-fit]').onclick = fit; $('[data-zoom-in]').onclick = () => zoom(1.2); $('[data-zoom-out]').onclick = () => zoom(1 / 1.2);
    root.querySelectorAll('[data-layout]').forEach((button) => { button.onclick = () => { if (graphMode === button.dataset.layout) return; graphMode = button.dataset.layout; manual = false; root.querySelectorAll('[data-layout]').forEach((item) => item.setAttribute('aria-pressed', String(item === button))); renderGraph(run()); fit(); }; });
    viewport.addEventListener('wheel', (event) => { event.preventDefault(); const box = viewport.getBoundingClientRect(); zoom(Math.exp(-event.deltaY * .0015), event.clientX - box.left, event.clientY - box.top); }, { passive: false });
    viewport.addEventListener('pointerdown', (event) => { if (event.button !== 0 || event.target.closest('button')) return; drag = { id: event.pointerId, sx: event.clientX, sy: event.clientY, x: transform.x, y: transform.y }; viewport.setPointerCapture(event.pointerId); viewport.classList.add('is-dragging'); });
    viewport.addEventListener('pointermove', (event) => { if (drag?.id !== event.pointerId) return; transform.x = drag.x + event.clientX - drag.sx; transform.y = drag.y + event.clientY - drag.sy; manual = true; applyTransform(); });
    function stopDrag() { drag = null; viewport.classList.remove('is-dragging'); }
    viewport.addEventListener('pointerup', stopDrag); viewport.addEventListener('lostpointercapture', stopDrag);
    const observer = new ResizeObserver(() => { if (!manual) fit(); }); observer.observe(viewport);
    const unsubscribe = window.os.on('workflow:changed', (snapshot) => acceptRun(snapshot));
    render();
    applyParams(params);
    Promise.allSettled([call('providers'), call('list'), ctx.workspaces(), ctx.settings.get('tools.defaultWorkspace', null)]).then(([p, r, ws, defaultPath]) => {
      if (p.status === 'fulfilled') { providers = usable(p.value); renderProviders(); } else setError($('[data-form-error]'), p.reason);
      if (ws.status === 'fulfilled') workspaces = ws.value || [];
      renderWorkspaces(defaultPath.status === 'fulfilled' ? defaultPath.value : null);
      if (pendingParams?.cwd) setWorkspacePath(pendingParams.cwd);
      const hasCommandParams = !!pendingParams; pendingParams = null;
      if (r.status === 'fulfilled') (r.value || []).forEach((snapshot) => acceptRun(snapshot)); else report(r.reason);
      const latest = [...runs.values()].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).find((item) => active(item.status));
      if (latest && !selectedRun && !hasCommandParams && !$('[data-goal]').value) switchSelection(latest.id);
      render();
    });
    const offShown = ctx.on('app:shown', (id) => { if (id === 'workflows' && !manual) requestAnimationFrame(fit); });
    const offParams = ctx.on('workflows:params', applyParams);
    return () => { unsubscribe?.(); offShown?.(); offParams?.(); observer.disconnect(); };
  },
};
