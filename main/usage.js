// Usage & cost: scans Claude Code + Codex session logs, returns API-equivalent cost estimates.
// Pure functions are exported for scripts/usage-check.js; electron is only touched inside register().
const fs = require('fs');
const path = require('path');
const os = require('os');
const readline = require('readline');

const CLAUDE_DIR = path.join(os.homedir(), '.claude', 'projects');
const CODEX_DIR = path.join(os.homedir(), '.codex', 'sessions');

// USD per million tokens. Claude rows from platform.claude.com pricing (checked in this build);
// cw = 5m cache write, cw1h = 1h cache write, cr = cache hit. OpenAI rows are estimates (list prices unknown for gpt-6.x).
const CLAUDE_PRICES = [
  [/fable-5-2|mythos-5-2/, { in: 8, cw: 10, cw1h: 16, cr: 0.2, out: 40 }],
  [/(fable|mythos)-5(-\d{8})?$/, { in: 10, cw: 12.5, cw1h: 20, cr: 1, out: 50 }],
  [/fable|mythos/, { in: 10, cw: 12.5, cw1h: 20, cr: 0.25, out: 50 }],
  [/opus-5-5/, { in: 4, cw: 5, cw1h: 8, cr: 0.2, out: 20 }],
  [/opus-4-1|opus-4-0|opus-4$|opus-4-2025/, { in: 15, cw: 18.75, cw1h: 30, cr: 1.5, out: 75 }],
  [/opus/, { in: 5, cw: 6.25, cw1h: 10, cr: 0.5, out: 25 }],
  [/sonnet-5-5/, { in: 2, cw: 2.5, cw1h: 4, cr: 0.1, out: 10 }],
  [/sonnet-5/, { in: 2, cw: 2.5, cw1h: 4, cr: 0.2, out: 10 }],
  [/sonnet/, { in: 3, cw: 3.75, cw1h: 6, cr: 0.3, out: 15 }],
  [/haiku-5/, { in: 0.1, cw: 0.125, cw1h: 0.2, cr: 0.01, out: 0.5, long: 5 }], // long: x5 when the prompt is over 100k tokens
  [/haiku/, { in: 1, cw: 1.25, cw1h: 2, cr: 0.1, out: 5 }],
];
const CODEX_DEFAULT = { in: 1.25, cr: 0.125, out: 10 }; // estimate
const CODEX_PRICES = [
  [/mini|nano|luna/, { in: 0.25, cr: 0.025, out: 2 }],
  [/.*/, CODEX_DEFAULT],
];

const priceFor = (tool, model) => {
  const m = String(model || '').toLowerCase();
  const table = tool === 'codex' ? CODEX_PRICES : CLAUDE_PRICES;
  // unknown Claude model: price it like current Opus
  return (table.find(([re]) => re.test(m)) || table.find(([re]) => re.test('claude-opus')) || [0, CODEX_DEFAULT])[1];
};

// rec: { id, tool, day, model, cwd, session, input (uncached), output, cw, cw1h, cr }
const costOf = (r) => {
  const p = priceFor(r.tool, r.model);
  const cw5 = r.cw - (r.cw1h || 0);
  const k = p.long && r.input + r.cw + r.cr > 100000 ? p.long : 1;
  return (k * (r.input * p.in + r.output * p.out + (r.cr * p.cr) + (r.tool === 'claude' ? cw5 * p.cw + (r.cw1h || 0) * p.cw1h : 0))) / 1e6;
};
const savingsOf = (r) => { const p = priceFor(r.tool, r.model); const k = p.long && r.input + r.cw + r.cr > 100000 ? p.long : 1; return (k * r.cr * (p.in - p.cr)) / 1e6; };

const localDay = (ts) => {
  const d = new Date(ts);
  if (isNaN(d)) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const n = (v) => (Number.isFinite(v) ? v : 0);

function parseClaudeLine(o) {
  const m = o && o.message;
  if (!o || o.type !== 'assistant' || !m || !m.usage || !m.model || m.model === '<synthetic>') return null;
  const u = m.usage, day = localDay(o.timestamp);
  if (!day) return null;
  const cc = u.cache_creation || {};
  const cw = n(u.cache_creation_input_tokens);
  return {
    id: `${m.id || ''}|${o.requestId || ''}`, tool: 'claude', day, model: m.model, cwd: o.cwd || '', session: o.sessionId || '',
    input: n(u.input_tokens), output: n(u.output_tokens), cw, cw1h: Math.min(cw, n(cc.ephemeral_1h_input_tokens)), cr: n(u.cache_read_input_tokens),
  };
}

// Codex rollout: token_usage_record (one per model response, has response_id) is the per-turn truth.
// Context (cwd, model) comes from session_meta / turn_context lines seen earlier in the same file.
function makeCodexParser(fallbackSession) {
  const st = { cwd: '', model: 'gpt', session: fallbackSession };
  return (o) => {
    if (!o) return null;
    const p = o.payload || {};
    if (o.type === 'session_meta') { st.cwd = p.cwd || st.cwd; st.session = p.id || st.session; return null; }
    if (o.type === 'turn_context') { st.cwd = p.cwd || st.cwd; st.model = p.model || st.model; return null; }
    if (o.type !== 'token_usage_record' || !p.usage) return null;
    const u = p.usage, day = localDay(o.timestamp);
    if (!day) return null;
    const cached = Math.min(n(u.cached_input_tokens), n(u.input_tokens));
    return {
      id: `codex|${p.response_id || `${st.session}|${o.ordinal}`}`, tool: 'codex', day, model: p.model || st.model, cwd: st.cwd, session: p.session_id || st.session,
      input: n(u.input_tokens) - cached, output: n(u.output_tokens), cw: n(u.cache_write_input_tokens), cw1h: 0, cr: cached,
    };
  };
}

// Same response id repeats (streamed lines): keep the one with the most output.
function mergeRecords(lists) {
  const map = new Map();
  for (const list of lists) for (const r of list) {
    const prev = map.get(r.id);
    if (!prev || r.output > prev.output) map.set(r.id, r);
  }
  return [...map.values()];
}

function workspaceName(cwd) {
  if (!cwd) return 'Unknown';
  if (/scratch-workspaces|Claude-Data/i.test(cwd)) return 'Claude desktop chats';
  if (/[\\/]Documents[\\/]Codex[\\/]/i.test(cwd)) return 'Codex chats';
  const clean = cwd.replace(/[\\/]+$/, '');
  if (/^[A-Za-z]:$/.test(clean) || clean === os.homedir()) return '~ (home)';
  return path.basename(clean) || clean;
}

const RANGE_DAYS = { '7d': 7, '30d': 30, '90d': 90 };
const blank = () => ({ input: 0, output: 0, cacheWrite: 0, cacheRead: 0, tokens: 0, cost: 0, savings: 0, messages: 0 });
const add = (t, r) => {
  t.input += r.input; t.output += r.output; t.cacheWrite += r.cw; t.cacheRead += r.cr;
  t.tokens += r.input + r.output + r.cw + r.cr; t.cost += costOf(r); t.savings += savingsOf(r); t.messages++;
};

function summarize(records, range = '30d', now = new Date()) {
  const days = RANGE_DAYS[range];
  const cutoff = days ? localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1))) : '';
  const rs = records.filter((r) => r.day >= cutoff);
  const totals = blank(), tools = { claude: blank(), codex: blank() };
  const byDay = new Map(), byModel = new Map(), byWs = new Map(), sessions = new Set();
  for (const r of rs) {
    add(totals, r); add(tools[r.tool], r);
    sessions.add(`${r.tool}:${r.session}`);
    const d = byDay.get(r.day) || { day: r.day, claude: blank(), codex: blank() };
    add(d[r.tool], r); byDay.set(r.day, d);
    const mk = `${r.tool}|${r.model}`;
    const m = byModel.get(mk) || { model: r.model, tool: r.tool, ...blank() };
    add(m, r); byModel.set(mk, m);
    const wn = workspaceName(r.cwd);
    const w = byWs.get(wn) || { name: wn, path: r.cwd, claude: 0, codex: 0, ...blank() };
    add(w, r); w[r.tool] += costOf(r); byWs.set(wn, w);
  }
  // continuous day series, so the chart has no gaps
  const series = [];
  const first = days ? cutoff : (byDay.size ? [...byDay.keys()].sort()[0] : localDay(now));
  const end = localDay(now);
  for (let [y, mo, d] = first.split('-').map(Number), cur = first; cur <= end; ) {
    series.push(byDay.get(cur) || { day: cur, claude: blank(), codex: blank() });
    cur = localDay(new Date(y, mo - 1, ++d));
    if (series.length > 4000) break;
  }
  const share = (arr) => { const s = arr.reduce((a, x) => a + x.cost, 0) || 1; arr.forEach((x) => { x.share = x.cost / s; }); return arr; };
  const readable = totals.input + totals.cacheWrite + totals.cacheRead;
  return {
    range, totals: { ...totals, cachedPct: readable ? totals.cacheRead / readable : 0 },
    days: series, tools,
    models: share([...byModel.values()].sort((a, b) => b.cost - a.cost)),
    workspaces: share([...byWs.values()].sort((a, b) => b.cost - a.cost)).slice(0, 25),
    sessions: sessions.size,
  };
}

// ---- scanning -------------------------------------------------------------------------------
function listJsonl(dir) {
  const out = [];
  const walk = (d) => {
    let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) { const f = path.join(d, e.name); e.isDirectory() ? walk(f) : e.name.endsWith('.jsonl') && out.push(f); }
  };
  walk(dir);
  return out;
}

async function parseFile(file, tool) {
  const recs = [];
  const codex = tool === 'codex' ? makeCodexParser(path.basename(file, '.jsonl')) : null;
  const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const line of rl) {
    // cheap prefilter before JSON.parse
    if (codex ? !/"type":"(session_meta|turn_context|token_usage_record)"/.test(line.slice(0, 200)) : !line.includes('"usage"')) continue;
    let o; try { o = JSON.parse(line); } catch { continue; }
    const r = codex ? codex(o) : parseClaudeLine(o);
    if (r) { if (!r.session) r.session = path.basename(file, '.jsonl'); recs.push(r); }
  }
  return recs;
}

const cache = new Map(); // file -> { sig, recs }
let merged = [], updated = 0, scanning = null;

async function scan() {
  const jobs = [...listJsonl(CLAUDE_DIR).map((f) => [f, 'claude']), ...listJsonl(CODEX_DIR).map((f) => [f, 'codex'])];
  const seen = new Set();
  for (const [f, tool] of jobs) {
    seen.add(f);
    let st; try { st = fs.statSync(f); } catch { continue; }
    const sig = `${st.mtimeMs}:${st.size}`;
    if (cache.get(f)?.sig === sig) continue;
    try { cache.set(f, { sig, recs: await parseFile(f, tool) }); } catch { /* unreadable file: skip */ }
    await new Promise((r) => setImmediate(r)); // keep the window responsive
  }
  for (const f of cache.keys()) if (!seen.has(f)) cache.delete(f);
  merged = mergeRecords([...cache.values()].map((c) => c.recs));
  updated = Date.now();
}

const ensureScan = () => (scanning ||= scan().finally(() => { scanning = null; }));

function register({ ipcMain, send }) {
  const build = (range) => ({ ...summarize(merged, range), updated, scanning: !!scanning });
  ipcMain.handle('usage:summary', async (_e, opts) => {
    if (!updated) await ensureScan();
    return build((opts && opts.range) || '30d');
  });
  ipcMain.handle('usage:refresh', async () => { await ensureScan(); send('usage:updated', updated); return updated; });
  const tick = () => ensureScan().then(() => send('usage:updated', updated)).catch((e) => console.error('[usage]', e));
  setTimeout(tick, 1500);
  setInterval(tick, 5 * 60 * 1000).unref?.();
}

module.exports = { register, parseClaudeLine, makeCodexParser, mergeRecords, summarize, priceFor, costOf, workspaceName, localDay, scan, getMerged: () => merged };
