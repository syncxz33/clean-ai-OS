// Brain: one shared folder every AI and app can read. Plain markdown, so the CLIs can open it themselves.
//   ~/.synxmzos/brain/memory/<id>.md     memories (frontmatter + body), written by you, the rooms and the AIs
//   ~/.synxmzos/brain/rooms/<id>.md      room transcripts, mirrored by main/hub.js
//   ~/.synxmzos/brain/terminals/<id>.log terminal output, mirrored by main/pty.js
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = process.env.SYNX_BRAIN_DIR || path.join(os.homedir(), '.synxmzos', 'brain');
const DIRS = { memory: 'memory', room: 'rooms', terminal: 'terminals' };
const EXT = { memory: '.md', room: '.md', terminal: '.log' };
const ID = /^[a-z0-9][a-z0-9-]{0,79}$/;
const README = `# Your Personal OS brain

Shared memory for every AI that Your Personal OS runs (Claude Code, Codex, Antigravity).
- memory/     one markdown file per memory. Frontmatter: title, tags, source, pinned.
- rooms/      transcripts of AI Hub rooms, newest message last.
- terminals/  recent output of each terminal pane (plain text).
Read freely. To save a memory from a room, write a line that starts with "REMEMBER:".
`;

let onChange = () => {};
const dirOf = (kind) => path.join(ROOT, DIRS[kind]);
function ensure() {
  for (const k of Object.keys(DIRS)) fs.mkdirSync(dirOf(k), { recursive: true });
  const readme = path.join(ROOT, 'README.md');
  if (!fs.existsSync(readme)) fs.writeFileSync(readme, README);
}

function fileFor(kind, id) {
  if (!DIRS[kind]) throw new Error('Unknown brain kind.');
  if (typeof id !== 'string' || !ID.test(id)) throw new Error('Invalid brain id.');
  return path.join(dirOf(kind), id + EXT[kind]);
}
// "memory:abc" -> ['memory','abc']
function split(ref) {
  const [kind, id] = String(ref).split(':');
  fileFor(kind, id);
  return [kind, id];
}

// Frontmatter: simple `key: value` lines; tags as comma list.
function parse(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  const meta = {};
  if (m) for (const line of m[1].split(/\r?\n/)) { const i = line.indexOf(':'); if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
  return { meta, body: m ? text.slice(m[0].length) : text };
}
const oneLine = (s) => String(s ?? '').replace(/[\r\n]+/g, ' ').trim();
function serialize(e) {
  return `---\ntitle: ${oneLine(e.title)}\ntags: ${(e.tags || []).map(oneLine).join(', ')}\nsource: ${oneLine(e.source)}\npinned: ${e.pinned ? 'true' : 'false'}\ncreated: ${e.created}\nupdated: ${e.updated}\n---\n${e.body || ''}`;
}

function read(kind, id) {
  const file = fileFor(kind, id);
  const st = fs.statSync(file);
  const raw = fs.readFileSync(file, 'utf8');
  const { meta, body } = kind === 'memory' ? parse(raw) : { meta: {}, body: raw };
  const firstLine = body.trim().split('\n')[0]?.replace(/^[#\s]+/, '').slice(0, 80);
  return {
    ref: `${kind}:${id}`, kind, id, path: file, body,
    title: meta.title || firstLine || id,
    tags: (meta.tags || '').split(',').map((t) => t.trim()).filter(Boolean),
    source: meta.source || (kind === 'memory' ? 'you' : kind),
    pinned: meta.pinned === 'true',
    created: Number(meta.created) || st.birthtimeMs,
    updated: Number(meta.updated) || st.mtimeMs,
    size: st.size,
  };
}

function list({ kinds = Object.keys(DIRS) } = {}) {
  ensure();
  const out = [];
  for (const kind of kinds) {
    if (!DIRS[kind]) continue;
    for (const f of fs.readdirSync(dirOf(kind))) {
      if (!f.endsWith(EXT[kind])) continue;
      const id = f.slice(0, -EXT[kind].length);
      if (!ID.test(id)) continue;
      try { const { body, ...e } = read(kind, id); out.push({ ...e, preview: body.slice(0, 240) }); } catch { /* unreadable: skip */ }
    }
  }
  return out.sort((a, b) => (b.pinned - a.pinned) || b.updated - a.updated);
}

function get(ref) { const [kind, id] = split(ref); return read(kind, id); }

function slug(s) { return oneLine(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'memory'; }

function save({ id, title = '', body = '', tags = [], source = 'you', pinned = false } = {}) {
  ensure();
  const now = Date.now();
  if (!id) id = `${slug(title || body.split('\n')[0])}-${now.toString(36)}`;
  const file = fileFor('memory', id);
  let created = now;
  try { created = read('memory', id).created; } catch { /* new */ }
  const entry = { title: title || body.trim().split('\n')[0].slice(0, 80), body: String(body), tags: Array.isArray(tags) ? tags : String(tags).split(','), source, pinned: !!pinned, created, updated: now };
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, serialize(entry));
  fs.renameSync(tmp, file);
  onChange();
  return read('memory', id);
}

// Rooms and terminals are owned by hub/pty; only memories can be deleted here. Deleted ones go to .trash.
function remove(ref) {
  const [kind, id] = split(ref);
  if (kind !== 'memory') throw new Error('Only memories can be deleted.');
  const trash = path.join(ROOT, '.trash');
  fs.mkdirSync(trash, { recursive: true });
  fs.renameSync(fileFor(kind, id), path.join(trash, `${id}-${Date.now().toString(36)}.md`));
  onChange();
  return true;
}

function writeRaw(kind, id, text) {
  if (kind === 'memory') throw new Error('Use save() for memories.');
  ensure();
  fs.writeFileSync(fileFor(kind, id), text);
}

const words = (s) => (String(s).toLowerCase().match(/[a-z0-9]{2,}/g) || []);
function search(query, { limit = 20, kinds } = {}) {
  const terms = [...new Set(words(query))];
  const now = Date.now();
  const scored = [];
  for (const e of list({ kinds })) {
    let body = e.preview;
    try { body = get(e.ref).body; } catch { /* keep preview */ }
    const title = e.title.toLowerCase(), tags = e.tags.join(' ').toLowerCase(), text = body.toLowerCase();
    let score = 0;
    for (const t of terms) {
      if (title.includes(t)) score += 6;
      if (tags.includes(t)) score += 4;
      score += Math.min(5, text.split(t).length - 1);
    }
    if (terms.length && !score) continue;
    score += Math.max(0, 2 - (now - e.updated) / 864e5 / 7) + (e.pinned ? 3 : 0); // fresher and pinned rank higher
    const at = terms.length ? Math.max(0, text.indexOf(terms.find((t) => text.includes(t)) || '') - 60) : 0;
    scored.push({ ...e, score, snippet: body.slice(at, at + 220).replace(/\s+/g, ' ').trim() });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

// Text block an AI gets before its turn: pinned memories, then the best matches for the query.
// trustedOnly: only what the user wrote or pinned (AI-written memories and room transcripts are left out), for runs that may edit files.
function context(query, { limit = 6, maxChars = 6000, trustedOnly = false } = {}) {
  const pinned = list({ kinds: ['memory'] }).filter((e) => e.pinned);
  const hits = search(query, { limit, kinds: trustedOnly ? ['memory'] : ['memory', 'room'] }).filter((e) => !e.pinned && (!trustedOnly || e.source === 'you'));
  let out = '';
  for (const e of [...pinned, ...hits]) {
    let body = '';
    try { body = get(e.ref).body; } catch { continue; }
    const piece = `### ${e.title} (${e.ref}${e.tags.length ? `, tags: ${e.tags.join(', ')}` : ''})\n${body.trim().slice(0, 1500)}\n\n`;
    if (out.length + piece.length > maxChars) break;
    out += piece;
  }
  return out.trim();
}

// Same credential shapes the workflow runner hides, for text mirrored into the brain.
function redact(text) {
  return String(text || '')
    .replace(/\b(?:sk-[\w-]{12,}|AIza[\w-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|Bearer\s+[\w.\-]+)\b/gi, '[redacted]')
    .replace(/\b([\w-]*(?:api[_-]?key|auth[_-]?token|access[_-]?token|oauth[_-]?token|secret|password)\s*[:=]\s*)(["']?)[^\s"'`,]+\2/gi, '$1[redacted]');
}

function register({ ipcMain, send }) {
  ensure();
  onChange = () => send('brain:changed');
  ipcMain.handle('brain:dir', () => ROOT);
  ipcMain.handle('brain:list', (_e, opts) => list(opts));
  ipcMain.handle('brain:get', (_e, ref) => get(ref));
  ipcMain.handle('brain:save', (_e, entry) => save(entry));
  ipcMain.handle('brain:remove', (_e, ref) => remove(ref));
  ipcMain.handle('brain:search', (_e, q, opts) => search(q, opts));
  ipcMain.handle('brain:context', (_e, q, opts) => context(q, opts));
}

module.exports = { ROOT, register, redact, ensure, list, get, save, remove, search, context, writeRaw, fileFor, notify: () => onChange() };
