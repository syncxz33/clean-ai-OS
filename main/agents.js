// Agents: reads/writes the synx-* Claude Code subagent files and lists skills. Writes only inside ROOT.
const fs = require('fs');
const os = require('os');
const path = require('path');

const AGENTS_DIR = path.join(os.homedir(), '.claude', 'agents');
const ROOT = path.join(AGENTS_DIR, 'synxmzos');
const SKILLS_DIR = path.join(os.homedir(), '.claude', 'skills');
const NAME_RE = /^synx-[a-z0-9-]+$/;
const MODELS = ['opus', 'sonnet', 'haiku'];
const DEPTS = ['create', 'build', 'grow', 'run'];

const unq = (v) => { v = v.trim(); if (v.startsWith('"')) { try { return JSON.parse(v); } catch { /* fall through */ } } return v.replace(/^'(.*)'$/, '$1'); };

// Minimal frontmatter reader: `key: value` lines and `key:` followed by `  - item` lists.
function parse(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) return null;
  const fm = {};
  let list = null;
  for (const line of m[1].split(/\r?\n/)) {
    const li = /^\s+-\s+(.*)$/.exec(line);
    if (li && list) { list.push(unq(li[1])); continue; }
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (!kv) continue;
    if (kv[2] === '' ) { list = fm[kv[1]] = []; } else if (/^\[.*\]$/.test(kv[2].trim())) { fm[kv[1]] = kv[2].trim().slice(1, -1).split(',').map(unq).filter(Boolean); list = null; } else { fm[kv[1]] = unq(kv[2]); list = null; }
  }
  return { fm, body: m[2].replace(/^\s+/, '') };
}

function serialize(f) {
  const skills = f.skills?.length ? `skills:\n${f.skills.map((s) => `  - ${s}`).join('\n')}\n` : '';
  return `---\nname: ${f.name}\ndescription: ${JSON.stringify(f.description || '')}\nmodel: ${f.model}\ndepartment: ${f.department}\n${skills}---\n\n${(f.prompt || '').trim()}\n`;
}

const titleOf = (name) => name.replace(/^synx-/, '').split('-').map((w) => (/^(ui|c[a-z]o)$/.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1))).join(' ');
const fileOf = (name) => {
  if (!NAME_RE.test(name)) throw new Error('Agent name must match synx-[a-z0-9-]+');
  const p = path.resolve(ROOT, `${name}.md`);
  if (path.dirname(p) !== path.resolve(ROOT)) throw new Error('Path escapes the synxmzos folder');
  return p;
};

function loadFile(file, editable) {
  const p = parse(fs.readFileSync(file, 'utf8'));
  if (!p || !p.fm.name) return null;
  const { fm } = p;
  return {
    name: fm.name, title: titleOf(fm.name), description: fm.description || '', model: fm.model || 'inherit',
    skills: Array.isArray(fm.skills) ? fm.skills : [], department: fm.department || (editable ? 'run' : 'exec'),
    file, editable, prompt: p.body,
  };
}

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) { if (path.resolve(f) !== path.resolve(ROOT)) walk(f, out); } else if (e.name.endsWith('.md')) out.push(f);
  }
  return out;
}

function list() {
  const mine = fs.existsSync(ROOT) ? fs.readdirSync(ROOT).filter((f) => /^synx-.*\.md$/.test(f)).map((f) => path.join(ROOT, f)) : [];
  const read = (files, ed) => files.map((f) => { try { return loadFile(f, ed); } catch { return null; } }).filter(Boolean);
  return [...read(mine, true), ...read(walk(AGENTS_DIR), false)];
}

function skills() {
  if (!fs.existsSync(SKILLS_DIR)) return [];
  return fs.readdirSync(SKILLS_DIR, { withFileTypes: true }).map((d) => { // symlinked skill folders are not isDirectory()
    try {
      const t = fs.readFileSync(path.join(SKILLS_DIR, d.name, 'SKILL.md'), 'utf8');
      const m = /^description:\s*(>-?|\|-?)?\s*([\s\S]*?)(?=\n[A-Za-z_-]+:|\n---)/m.exec(t);
      return { name: d.name, description: unq((m ? m[2] : '').replace(/\s*\n\s*/g, ' ')).slice(0, 220) };
    } catch { return null; }
  }).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
}

// Merge fields over the existing file so the prompt body survives a skills-only save.
function save(name, fields = {}, create = false) {
  const file = fileOf(name);
  const exists = fs.existsSync(file);
  if (create && exists) throw new Error(`${name} already exists`);
  if (!create && !exists) throw new Error(`${name} does not exist`);
  const old = exists ? loadFile(file, true) : {};
  const m = { name, description: '', model: 'sonnet', department: 'run', skills: [], prompt: '', ...old, ...Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)), name }; // name last: the file name is the identity
  if (!MODELS.includes(m.model)) throw new Error('model must be opus, sonnet or haiku');
  if (!DEPTS.includes(m.department)) throw new Error('department must be create, build, grow or run');
  if (!String(m.description).trim()) throw new Error('description is required');
  m.skills = [...new Set((m.skills || []).map(String))].filter((s) => /^[\w.-]+$/.test(s));
  fs.mkdirSync(ROOT, { recursive: true });
  fs.writeFileSync(file, serialize(m));
  return loadFile(file, true);
}

function register({ ipcMain }) {
  ipcMain.handle('agents:list', () => list());
  ipcMain.handle('agents:save', (_e, name, fields) => save(name, fields, false));
  ipcMain.handle('agents:create', (_e, name, fields) => save(name, fields, true));
  ipcMain.handle('skills:list', () => skills());
}

module.exports = { register, parse, serialize, save, list, skills, ROOT };
