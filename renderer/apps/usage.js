// Usage & cost screen: API-equivalent value of Claude Code + Codex activity, read from local session logs.
const ORANGE = '#d97757', TEAL = '#10a37f'; // --claude / --codex
const RANGES = [['7d', '7 days'], ['30d', '30 days'], ['90d', '90 days'], ['all', 'All time']];
const usd = (v) => (v >= 1000 ? '$' + Math.round(v).toLocaleString() : '$' + v.toFixed(v >= 100 ? 0 : 2));
const tok = (v) => (v >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'K' : String(Math.round(v)));
const pct = (v) => (v * 100).toFixed(v > 0.995 || v === 0 ? 0 : 1) + '%';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const prettyModel = (m) => m.replace(/^claude-/, '').replace(/-\d{8}$/, '').replace(/-(\d+)-(\d+)$/, ' $1.$2').replace(/^gpt/, 'GPT').replace(/^(\w)/, (c) => c.toUpperCase()).replace(/-/g, ' ');

// Catmull-Rom -> cubic bezier path through points
function smooth(pts) {
  if (pts.length < 2) return pts.length ? `M${pts[0][0]},${pts[0][1]}` : '';
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    const lo = Math.min(p1[1], p2[1]), hi = Math.max(p1[1], p2[1]), cl = (v) => Math.max(lo, Math.min(hi, v)); // no overshoot below zero
    d += `C${p1[0] + (p2[0] - p0[0]) / 6},${cl(p1[1] + (p2[1] - p0[1]) / 6)} ${p2[0] - (p3[0] - p1[0]) / 6},${cl(p2[1] - (p3[1] - p1[1]) / 6)} ${p2[0]},${p2[1]}`;
  }
  return d;
}

// Drawn at the box's real pixel size (no viewBox stretching, so axis text stays crisp); tip is an HTML overlay.
function chart(box, days, metric) {
  const W = Math.max(320, box.clientWidth || 1000), H = Math.max(160, box.clientHeight || 270), pl = 54, pr = 14, pt = 14, pb = 28;
  const val = (d, t) => d[t][metric];
  const tops = days.map((d) => val(d, 'claude') + val(d, 'codex'));
  const peak = Math.max(...tops, 0);
  const raw = (peak > 0 ? peak * 1.05 : metric === 'cost' ? 4 : 4000) / 4, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((v) => v >= raw);
  const max = step * 4;
  const x = (i) => pl + (days.length < 2 ? (W - pl - pr) / 2 : (i * (W - pl - pr)) / (days.length - 1));
  const y = (v) => pt + (H - pt - pb) * (1 - v / max);
  const base = y(0);
  const claudeTop = days.map((d, i) => [x(i), y(val(d, 'claude'))]);
  const bothTop = days.map((d, i) => [x(i), y(val(d, 'claude') + val(d, 'codex'))]);
  const area = (top, low) => smooth(top) + (low ? smooth([...low].reverse()).replace(/^M/, 'L') : `L${top[top.length - 1][0]},${base}L${top[0][0]},${base}`) + 'Z';
  const fmt = metric === 'cost' ? usd : tok;
  const axis = (v) => (metric === 'cost' ? '$' + +v.toFixed(2) : tok(v).replace(/\.0(?=[KMB])/, '')); // $50 not $50.00
  const grid = [0, 1, 2, 3, 4].map((k) => `<g><line x1="${pl}" x2="${W - pr}" y1="${y(step * k)}" y2="${y(step * k)}" class="u-grid"/><text x="${pl - 8}" y="${y(step * k) + 4}" class="u-ax" text-anchor="end">${axis(step * k)}</text></g>`).join('');
  const every = Math.max(1, Math.ceil(days.length / 8));
  const xl = days.map((d, i) => (i % every === 0 ? `<text x="${x(i)}" y="${H - 8}" class="u-ax" text-anchor="middle">${d.day.slice(5).replace('-', '/')}</text>` : '')).join('');
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" class="u-svg">
    <defs>
      <linearGradient id="ug-o" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${ORANGE}" stop-opacity=".55"/><stop offset="1" stop-color="${ORANGE}" stop-opacity=".04"/></linearGradient>
      <linearGradient id="ug-t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${TEAL}" stop-opacity=".55"/><stop offset="1" stop-color="${TEAL}" stop-opacity=".04"/></linearGradient>
    </defs>${grid}${xl}
    <path d="${area(bothTop, claudeTop)}" fill="url(#ug-t)"/><path d="${smooth(bothTop)}" fill="none" stroke="${TEAL}" stroke-width="2" vector-effect="non-scaling-stroke"/>
    <path d="${area(claudeTop)}" fill="url(#ug-o)"/><path d="${smooth(claudeTop)}" fill="none" stroke="${ORANGE}" stroke-width="2" vector-effect="non-scaling-stroke"/>
    <line class="u-cursor" y1="${pt}" y2="${base}" x1="0" x2="0" visibility="hidden"/>
  </svg><div class="u-tip" hidden></div>`;
  const svg = box.querySelector('svg'), cur = svg.querySelector('.u-cursor'), tip = box.querySelector('.u-tip');
  box.onmousemove = (e) => {
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(days.length - 1, Math.round(((px - pl) / (W - pl - pr)) * (days.length - 1))));
    const d = days[i];
    cur.setAttribute('visibility', 'visible'); cur.setAttribute('x1', x(i)); cur.setAttribute('x2', x(i));
    tip.hidden = false;
    tip.innerHTML = `<b>${d.day}</b><div><i style="background:${ORANGE}"></i>Claude <span>${fmt(val(d, 'claude'))}</span></div><div><i style="background:${TEAL}"></i>Codex <span>${fmt(val(d, 'codex'))}</span></div><div class="u-tip-t">Total <span>${fmt(val(d, 'claude') + val(d, 'codex'))}</span></div>`;
    const bx = box.getBoundingClientRect();
    const left = (x(i) / W) * r.width + (r.left - bx.left);
    tip.style.left = (left + 14 + tip.offsetWidth > bx.width ? left - 14 - tip.offsetWidth : left + 14) + 'px'; // flip left near the right edge
    tip.style.top = '8px';
  };
  box.onmouseleave = () => { tip.hidden = true; cur.setAttribute('visibility', 'hidden'); };
}

const skeleton = () => `<div class="empty"><p>Scanning Claude Code and Codex session logs&hellip;</p></div>`;

export default {
  id: 'usage', title: 'Usage', group: 'operate', hotkey: '3',
  icon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  mount(el) {
    if (!document.querySelector('link[data-usage-css]')) {
      const l = document.createElement('link');
      l.rel = 'stylesheet'; l.href = './css/usage.css'; l.dataset.usageCss = '1';
      document.head.append(l);
    }
    let range = '30d', metric = 'cost', data = null, failed = false;
    el.innerHTML = `<div class="u-wrap"></div>`; // layout only
    const wrap = el.firstChild;
    wrap.innerHTML = skeleton();

    const load = async () => {
      const want = range;
      let res, err = false;
      try { res = await window.os.invoke('usage:summary', { range: want }); } catch (e) { err = String(e.message || e); }
      if (want !== range) return; // a newer range click is in flight
      if (err && data) return; // keep showing the last good data on a failed refresh
      data = res; failed = err;
      draw();
    };

    const bar = (share, c) => `<div class="meter" style="--c:${c}"><i style="--v:${Math.max(2, share * 100)}%;background:${c}"></i></div>`;
    const none = (n) => `<div class="empty u-none"><p>${n}</p></div>`;
    const seg = (k, opts, cur) => `<div class="seg glass" data-k="${k}">${opts.map(([v, l]) => `<button data-v="${v}" class="${v === cur ? 'on' : ''}">${l}</button>`).join('')}</div>`;

    function draw() {
      if (failed) { wrap.innerHTML = `<div class="empty"><h3>Usage data is unavailable</h3><p>${esc(failed)}</p><button class="btn primary">Try again</button></div>`; wrap.querySelector('button').onclick = () => { wrap.innerHTML = skeleton(); load(); }; return; }
      const t = data.totals, c = data.tools.claude, x = data.tools.codex;
      const total = (c.cost + x.cost) || 1;
      const top = data.models[0];
      const upd = data.updated ? new Date(data.updated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '...';
      const toolRow = (id, name, d, color) => `<div class="list-item u-tool"><i class="u-sw" style="background:${color}"></i><div class="meta"><b>${name}</b><small>${d.messages ? tok(d.tokens) + ' tokens &middot; ' + d.messages.toLocaleString() + ' responses' : 'No usage logs found'}</small></div><span class="trail tnum">${d.messages ? usd(d.cost) : '-'}</span>${bar(d.cost / total, color)}</div>`;
      const rows = (arr, name, sub) => arr.length ? arr.slice(0, 8).map((r) => `<div class="list-item u-tool" title="${esc(r.path || '')}"><div class="meta"><b class="ellipsis">${name(r)}</b><small>${tok(r.tokens)} tokens &middot; ${pct(r.share)}</small></div><span class="trail tnum">${usd(r.cost)}</span>${bar(r.share, sub(r))}</div>`).join('') : none('No activity in this range');
      wrap.innerHTML = `
        <header class="page-head">
          <div><div class="eyebrow">Know</div><h1>Usage</h1><p>Tokens and API-equivalent value from your local Claude Code and Codex session logs.</p></div>
          <span class="spacer"></span>
          ${seg('range', RANGES, range)}
          <button class="btn icon u-refresh" aria-label="Rescan logs" title="Rescan logs">&#8635;</button>
        </header>
        <div class="stats">
          <div class="stat"><span class="stat-label">Tokens processed</span><b class="stat-value tnum">${tok(t.tokens)}</b><span class="stat-sub">input + cache + output</span></div>
          <div class="stat"><span class="stat-label">API-equivalent cost</span><b class="stat-value tnum">${usd(t.cost)}</b><span class="stat-sub">estimate &middot; you pay a flat subscription</span></div>
          <div class="stat"><span class="stat-label">Sessions</span><b class="stat-value tnum">${data.sessions.toLocaleString()}</b><span class="stat-sub">${t.messages.toLocaleString()} responses</span></div>
          <div class="stat"><span class="stat-label">Top model</span><b class="stat-value u-topm" data-tone="${top ? top.tool : ''}">${top ? esc(prettyModel(top.model)) : '-'}</b><span class="stat-sub">${top ? pct(top.share) + ' of cost' : 'no activity'}</span></div>
        </div>
        <section class="section">
          <header class="section-head"><h2>Over time</h2><span class="spacer"></span><span class="faint u-upd">updated ${upd}</span>${seg('metric', [['cost', 'Cost'], ['tokens', 'Tokens']], metric)}</header>
          <div class="u-legend"><span><i class="u-sw" style="background:${ORANGE}"></i>Claude Code</span><span><i class="u-sw" style="background:${TEAL}"></i>Codex</span></div>
          <div class="u-chart"></div>
        </section>
        <div class="u-grid2">
          <section class="section"><header class="section-head"><h2>By tool</h2></header><div class="list">
            ${toolRow('claude', 'Claude Code', c, ORANGE)}${toolRow('codex', 'Codex', x, TEAL)}${toolRow('agy', 'Antigravity', { messages: 0, cost: 0 }, '#4f8cff')}
          </div><p class="faint u-fine">Antigravity keeps no local token logs, so it is not counted.</p></section>
          <section class="section"><header class="section-head"><h2>Cache efficiency</h2></header>
            <div class="u-cache"><b class="tnum">${pct(t.cachedPct)}</b><span class="muted">of input served from cache</span></div>
            <div class="meter"><i style="--v:${t.cachedPct * 100}%"></i></div>
            <div class="u-kv"><span>Uncached input</span><b class="tnum">${tok(t.input)}</b><span>Cache writes</span><b class="tnum">${tok(t.cacheWrite)}</b><span>Output</span><b class="tnum">${tok(t.output)}</b><span>Estimated savings</span><b class="tnum">${usd(t.savings)}</b></div>
          </section>
          <section class="section"><header class="section-head"><h2>By model</h2></header><div class="list">${rows(data.models, (m) => esc(prettyModel(m.model)), (m) => (m.tool === 'claude' ? ORANGE : TEAL))}</div>
            ${x.messages ? '<p class="faint u-fine">OpenAI prices are estimates; Claude prices follow Anthropic&rsquo;s published table.</p>' : ''}</section>
          <section class="section"><header class="section-head"><h2>By project</h2></header><div class="list">${rows(data.workspaces, (w) => esc(w.name), () => 'var(--accent)')}</div></section>
        </div>`;
      wrap.querySelectorAll('.seg').forEach((seg) => seg.onclick = (e) => {
        const v = e.target.dataset?.v; if (!v) return;
        if (seg.dataset.k === 'range') { range = v; wrap.classList.add('busy'); load().then(() => wrap.classList.remove('busy')); } else { metric = v; draw(); }
      });
      wrap.querySelector('.u-refresh').onclick = async () => { wrap.classList.add('busy'); await window.os.invoke('usage:refresh').catch(() => {}); await load(); wrap.classList.remove('busy'); };
      ro.disconnect();
      const box = wrap.querySelector('.u-chart');
      chart(box, data.days, metric);
      lastW = Math.round(box.clientWidth);
      ro.observe(box);
    }
    // redraw at the new pixel size when the window resizes or the hidden app is shown again
    let lastW = 0;
    const ro = new ResizeObserver(([e]) => {
      const w = Math.round(e.contentRect.width);
      if (w && w !== lastW && data && !failed) { lastW = w; chart(e.target, data.days, metric); }
    });

    const off = window.os.on('usage:updated', () => load());
    load();
    return () => { off(); ro.disconnect(); };
  },
};
