// Official non-interactive AI CLIs. Prompts travel only over stdin (agy: as one stream-json message).
const fs = require('fs');
const path = require('path');
const { spawn, execFile, execFileSync } = require('child_process');
const { childEnv, resolveTool } = require('./pty');

const MAX_OUTPUT = 4 * 1024 * 1024;
const MAX_DIAGNOSTIC = 8000;
const BUILT_INS = new Set(['claude', 'codex', 'agy', 'gemini', 'ollama']);
const SHELL_EXES = /^(cmd|powershell|pwsh|bash|sh|wsl|wscript|cscript|mshta)\.exe$/i;
const HINTS = {
  claude: 'Install Claude Code and sign in with claude /login.',
  codex: 'Install @openai/codex and run codex login.',
  agy: 'Install the Antigravity CLI (agy) and sign in with agy login.',
  gemini: 'Install @google/gemini-cli and sign in using gemini.',
  ollama: 'Install and start Ollama, and choose an installed model.',
};

function which(name) {
  try {
    const hits = execFileSync('where.exe', [name], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    return hits.split(/\r?\n/).find((file) => /\.(exe|cmd)$/i.test(file)) || null;
  } catch { return null; }
}

function isFile(file) {
  try { return fs.statSync(file).isFile(); } catch { return false; }
}
function isDir(dir) {
  try { return fs.statSync(dir).isDirectory(); } catch { return false; }
}

// npm shims are batch programs. Resolve their static Node entry point instead
// of running a command shell, so even punctuation in arguments remains literal.
function nativeLauncher(file) {
  if (typeof file !== 'string' || !path.isAbsolute(file) || !isFile(file)) {
    throw new Error('AI executable must be an existing absolute file path.');
  }
  if (/\.exe$/i.test(file)) {
    if (SHELL_EXES.test(path.basename(file))) throw new Error('Choose an AI executable instead of a command shell.');
    return { file, prefix: [] };
  }
  if (!/\.cmd$/i.test(file)) throw new Error('Choose a native .exe or an npm-installed AI CLI .cmd launcher.');
  if (fs.statSync(file).size > 16384) throw new Error('Unsupported npm CLI launcher.');
  const shim = fs.readFileSync(file, 'utf8');
  const entryMatch = /"%_prog%"\s+"%dp0%[\\/](node_modules[\\/][^"\r\n]+\.(?:js|mjs|cjs))"\s+%\*\s*$/im.exec(shim);
  if (!entryMatch) throw new Error('Unsupported .cmd launcher. Select the native AI .exe or a standard npm shim.');
  const root = path.resolve(path.dirname(file), 'node_modules');
  const entry = path.resolve(path.dirname(file), entryMatch[1]);
  const relative = path.relative(root, entry);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative) || !isFile(entry)) {
    throw new Error('The npm AI CLI entry point could not be resolved. Reinstall the CLI.');
  }
  const localNode = path.join(path.dirname(file), 'node.exe');
  const node = isFile(localNode) ? localNode : which('node.exe');
  if (!node || !/\.exe$/i.test(node)) throw new Error('Node.js is required to run this npm AI CLI.');
  return { file: node, prefix: [entry] };
}

function safeValue(value, name) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.:/@+\-]{0,199}$/.test(value)) {
    throw new Error(`Invalid ${name}.`);
  }
  return value;
}

function commandFor({ tool, provider, agent, model, allowWrites, readDirs = [] }) {
  const writes = allowWrites === true;
  const kind = BUILT_INS.has(tool) ? tool : provider?.kind;
  let resolved;
  let args;
  if (kind === 'custom') {
    if (!provider || provider.id !== tool || typeof provider.executable !== 'string') throw new Error('Custom AI provider is not configured.');
    args = provider.args ?? [];
    if (!Array.isArray(args) || args.length > 100 || args.some((arg) => typeof arg !== 'string' || arg.length > 8192 || arg.includes('\0'))) {
      throw new Error('Custom AI arguments must be a list of fixed strings.');
    }
    resolved = provider.executable;
  } else {
    if (!BUILT_INS.has(kind)) throw new Error('Unknown AI provider. Configure an AI CLI first.');
    resolved = ['claude', 'codex'].includes(kind) ? resolveTool(kind) : which(kind) || (kind === 'agy' ? agyDefault() : null);
    if (!resolved) throw new Error(`${kind} was not found on PATH. ${HINTS[kind]}`);
    model = safeValue(model || provider?.model, 'model');
    if (kind === 'claude') {
      args = ['--print', '--verbose', '--output-format', 'stream-json', '--input-format', 'text',
        // A workspace's own .claude/settings*.json can define hooks that run commands even in plan mode: load user settings only.
        '--setting-sources', 'user',
        '--restricted', '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}', '--permission-prompts', 'none',
        ...readDirs.flatMap((d) => ['--add-dir', d]),
        '--permission-mode', writes ? 'acceptEdits' : 'plan',
        '--tools', writes ? 'Read,Glob,Grep,Edit,Write' : 'Read,Glob,Grep'];
      agent = safeValue(agent, 'Claude agent name');
      if (agent) args.push('--agent', agent);
    } else if (kind === 'codex') {
      args = ['-a', 'never', 'exec', '--ignore-user-config', '--json', '--color', 'never', '--skip-git-repo-check',
        '--sandbox', writes ? 'workspace-write' : 'read-only'];
    } else if (kind === 'agy') {
      // Prompt comes as one stream-json message on stdin. Headless agy auto-denies anything needing approval (commands).
      args = ['--output-format', 'stream-json', '--input-format', 'stream-json', '--disable-slash-commands',
        '--mode', writes ? 'accept-edits' : 'plan', ...readDirs.flatMap((d) => ['--add-dir', d])];
    } else if (kind === 'gemini') {
      // No extensions and no MCP servers, so a workspace's .gemini config can't start its own programs.
      args = ['--prompt', '', '--output-format', 'stream-json', '--approval-mode', writes ? 'auto_edit' : 'plan',
        '--extensions', 'none', '--allowed-mcp-server-names', '__synx_none__'];
    } else {
      if (!model) throw new Error('Choose an installed Ollama model before running this step.');
      args = ['run', model, '--hidethinking', '--nowordwrap'];
      model = null;
    }
    if (model && model !== 'inherit') args.push('--model', model);
    if (kind === 'codex') args.push('-');
  }
  const launch = nativeLauncher(resolved);
  return { kind, file: launch.file, args: [...launch.prefix, ...args] };
}

function agyDefault() {
  const file = path.join(process.env.LOCALAPPDATA || '', 'agy', 'bin', 'agy.exe');
  return process.env.LOCALAPPDATA && isFile(file) ? file : null;
}

function runnerEnv() {
  const env = childEnv();
  const blocked = /(?:^|_)(?:API_KEY|AUTH_TOKEN|ACCESS_TOKEN|OAUTH_TOKEN)$/i;
  const routing = /^(ANTHROPIC_BASE_URL|CLAUDE_CODE_USE_BEDROCK|CLAUDE_CODE_USE_VERTEX|CLAUDE_CODE_USE_FOUNDRY|OPENAI_BASE_URL|GOOGLE_GENAI_USE_VERTEXAI)$/i;
  // A nested CLI must start a new local session, rather than inherit a parent
  // Codex thread, permission override or private tool pipe. Keep CODEX_HOME for
  // the user's normal CLI auth and session storage.
  for (const k of Object.keys(env)) {
    if (blocked.test(k) || routing.test(k) || (/^CODEX_/i.test(k) && !/^CODEX_HOME$/i.test(k))) delete env[k];
  }
  return { ...env, NO_COLOR: '1', TERM: 'dumb' };
}

function clean(text) {
  return String(text || '').replace(/\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07]*(?:\x07|\x1b\\)/g, '').trim();
}

function redact(text) {
  return String(text || '')
    .replace(/\b(?:sk-[\w-]{12,}|AIza[\w-]{20,}|Bearer\s+[\w.\-]+)\b/gi, '[redacted]')
    .replace(/\b([\w-]*(?:api[_-]?key|auth[_-]?token|access[_-]?token|oauth[_-]?token)\s*[:=]\s*)(["']?)[^\s"'`,]+\2/gi, '$1[redacted]');
}

function diagnostic(text) {
  return redact(clean(text)).slice(-MAX_DIAGNOSTIC);
}

function errorMessage(value) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(errorMessage).filter(Boolean).join('\n');
  return value?.message || value?.error?.message || '';
}

function toolActivity(name) {
  name = String(name || '').toLowerCase();
  if (/read|glob|grep|search|list|view|find/.test(name)) return 'Inspecting files or searching';
  if (/edit|write|replace|file_change/.test(name)) return 'Editing workspace files';
  if (/bash|shell|command|powershell/.test(name)) return 'Running a command';
  return 'Using a tool';
}

// Parse only public response text and coarse activity; never expose tool arguments,
// tool outputs, hidden reasoning, CLI environment, or other event fields to the UI.
function createParser(kind, onEvent = () => {}) {
  let text = '';
  let sessionId;
  let error = '';
  let transientError = '';
  let unparsed = '';
  let pendingGemini = '';
  let agyStep = -1;
  let agyText = '';
  let lastMessage = '';
  function emit(type, value) {
    if (value) onEvent({ type, text: value });
  }
  function message(value) {
    if (typeof value !== 'string' || !value.trim()) return;
    if (value.length > MAX_OUTPUT) throw new Error('AI response exceeded the workflow output limit.');
    value = redact(value);
    text = value;
    if (value !== lastMessage) emit('message', value);
    lastMessage = value;
  }
  function activity(name) { emit('activity', name); }
  function flushGemini() {
    if (pendingGemini) message(pendingGemini);
    pendingGemini = '';
  }
  function line(raw) {
    if (!raw.trim()) return;
    let event;
    try { event = JSON.parse(raw); } catch {
      unparsed = (unparsed + '\n' + raw).slice(-MAX_DIAGNOSTIC);
      return;
    }
    if (kind === 'claude') {
      sessionId ||= event.session_id;
      if (event.type === 'system' && event.subtype === 'init') activity('Claude session started');
      if (event.type === 'assistant' && !event.parent_tool_use_id) {
        const content = event.message?.content || [];
        const words = content.filter((part) => part.type === 'text').map((part) => part.text).join('\n');
        message(words);
        for (const part of content) if (part.type === 'tool_use') activity(toolActivity(part.name));
      }
      if (event.type === 'result') {
        if (event.is_error || (event.subtype && event.subtype !== 'success')) error = errorMessage(event.errors) || errorMessage(event.result) || `Claude returned ${event.subtype || 'an error'}.`;
        else message(event.result);
      }
    } else if (kind === 'codex') {
      if (event.type === 'thread.started') { sessionId ||= event.thread_id; activity('Codex session started'); }
      if (event.type === 'item.started' && event.item?.type !== 'agent_message' && event.item?.type !== 'reasoning') activity(toolActivity(event.item?.type));
      if (event.type === 'item.completed' && event.item?.type === 'agent_message') message(event.item.text);
      if (event.type === 'turn.failed') error = errorMessage(event.error) || 'Codex turn failed.';
      if (event.type === 'error') transientError = errorMessage(event) || 'Codex reported an error.';
    } else if (kind === 'agy') {
      if (event.event === 'init') { sessionId ||= event.conversation_id; activity('Antigravity session started'); }
      const step = event.step_update;
      if (step?.step_type === 'agent_response' && typeof step.text_delta === 'string') {
        if (step.step_index !== agyStep) { agyStep = step.step_index; agyText = ''; }
        agyText += step.text_delta;
        if (agyText.length > MAX_OUTPUT) throw new Error('AI response exceeded the workflow output limit.');
        message(agyText);
      }
      if (step?.step_type === 'tool' && step.state === 'ACTIVE') activity(toolActivity(step.tool_name));
      if (event.event === 'result') {
        const r = event.result || {};
        sessionId ||= r.conversation_id;
        if (r.status !== 'SUCCESS') error = errorMessage(r.error) || `Antigravity returned ${r.status || 'an error'}.`;
        else message(r.response);
        if (!text.trim() && r.denied_actions?.length) error = 'Antigravity needed a permission that headless runs cannot grant (it tried to run a command).';
      }
    } else if (kind === 'gemini') {
      if (event.type === 'init') { sessionId ||= event.session_id; activity('Gemini session started'); }
      if (event.type === 'message' && event.role === 'assistant') {
        if (!event.delta) flushGemini();
        if (typeof event.content === 'string') pendingGemini += event.content;
        if (pendingGemini.length > MAX_OUTPUT) throw new Error('AI response exceeded the workflow output limit.');
      }
      if (event.type === 'tool_use') { flushGemini(); activity(toolActivity(event.tool_name)); }
      if (event.type === 'error') transientError = errorMessage(event) || 'Gemini reported an error.';
      if (event.type === 'result') {
        flushGemini();
        if (event.status === 'error') error = errorMessage(event.error) || 'Gemini returned an error.';
      }
    }
  }
  return {
    line,
    finish() {
      flushGemini();
      return { text: text.trim(), sessionId, error: diagnostic(error || (text ? '' : transientError)), unparsed: diagnostic(unparsed) };
    },
  };
}

function abortError() {
  const error = new Error('AI step cancelled.');
  error.name = 'AbortError';
  return error;
}

function terminate(proc, done = () => {}) {
  if (!proc.pid) { done(); return; }
  // Stop the full Windows tree (including the native child of npm's Node launcher).
  const taskkill = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe');
  if (process.platform === 'win32') {
    execFile(taskkill, ['/PID', String(proc.pid), '/T', '/F'], { windowsHide: true, timeout: 6000 }, () => {
      try { proc.kill(); } catch { /* exited */ }
      done();
    });
  } else {
    try { proc.kill(); } catch { /* exited */ }
    done();
  }
}

// agy runs a workspace's .agents/hooks.json (verified: even in plan mode) and loads its plugins/MCP servers,
// with no flag to skip them: refuse such folders. The home folder's own config is the user's, like ~/.claude.
const AGY_RISKY = ['.agents/hooks.json', '.agents/plugins.json', '.agents/plugins', '.agents/mcp_config.json', '.agents/mcp.json', '.agents/settings.json', '.gemini'];
function agyConfigAbove(dir) {
  const home = path.resolve(require('os').homedir()).toLowerCase();
  for (let d = dir; ; d = path.dirname(d)) {
    if (path.resolve(d).toLowerCase() !== home) {
      for (const name of AGY_RISKY) { const p = path.join(d, name); if (fs.existsSync(p)) return p; }
    }
    if (path.dirname(d) === d) return null;
  }
}

function geminiConfigAbove(dir) {
  for (let d = dir; ; d = path.dirname(d)) {
    for (const name of ['.gemini', '.env']) {
      const p = path.join(d, name);
      if (fs.existsSync(p) && path.join(d, name) !== path.join(require('os').homedir(), '.gemini')) return p;
    }
    if (path.dirname(d) === d) return null;
  }
}

// readDirs: extra existing folders the AI may read (the shared brain). Claude and agy need them named; Codex's sandbox already reads everywhere.
async function runAgent({ tool, provider, cwd, prompt, agent, model, allowWrites, readDirs = [], signal, onEvent = () => {} }) {
  if (signal?.aborted) throw abortError();
  if (typeof cwd !== 'string' || !path.isAbsolute(cwd) || !fs.existsSync(cwd) || !fs.statSync(cwd).isDirectory()) {
    throw new Error('The selected workspace directory does not exist.');
  }
  if (typeof prompt !== 'string' || !prompt.trim()) throw new Error('An AI step requires prompt text.');
  // --add-dir would also make the brain writable in an edit run, so extra folders are read-only runs only (the prompt already carries the brain context).
  readDirs = allowWrites === true ? [] : (Array.isArray(readDirs) ? readDirs : []).filter((d) => typeof d === 'string' && path.isAbsolute(d) && isDir(d));
  // An edit run in the home folder (or above it) could write the user's own CLI settings and hooks, which the CLIs then trust.
  if (allowWrites === true) {
    const real = fs.realpathSync(cwd).toLowerCase(), home = fs.realpathSync(require('os').homedir()).toLowerCase();
    const rel = path.relative(real, home);
    if (!rel || (!rel.startsWith('..') && !path.isAbsolute(rel))) throw new Error('Edits are not allowed in your home folder or above it. Choose a project folder.');
    // Nor inside the folders where the CLIs keep settings, hooks and sign-ins, or the shared brain.
    const inside = (dir) => { const r = path.relative(dir.toLowerCase(), real); return !r || (!r.startsWith('..') && !path.isAbsolute(r)); };
    const guarded = ['.claude', '.codex', '.gemini', '.agents', '.antigravity', '.config', '.ssh', '.synxmzos', 'AppData'].map((d) => path.join(home, d));
    if (guarded.some(inside)) throw new Error('Edits are not allowed in AI settings, sign-in or app-data folders. Choose a project folder.');
  }
  const launch = commandFor({ tool, provider, agent, model, allowWrites, readDirs });
  // Gemini reads .gemini/ and .env from the folder and its parents, agy runs a folder's .agents hooks/plugins,
  // and neither has a flag to skip them: refuse such folders (decided by the resolved kind, not the provider id).
  for (const dir of launch.kind === 'agy' ? [cwd, ...readDirs] : [cwd]) {
    const found = launch.kind === 'gemini' ? geminiConfigAbove(fs.realpathSync(dir)) : launch.kind === 'agy' ? agyConfigAbove(fs.realpathSync(dir)) : null;
    if (found) throw new Error(`${launch.kind === 'agy' ? 'Antigravity' : 'Gemini'} would load ${found}, which can run its own programs. Choose another folder or AI.`);
  }
  const structured = ['claude', 'codex', 'agy', 'gemini'].includes(launch.kind);
  const input = launch.kind === 'agy' ? JSON.stringify({ event: 'user', message: { role: 'user', content: prompt } }) + '\n' : prompt;
  const report = (event) => { try { onEvent(event); } catch { /* The event observer must not stop the CLI. */ } };
  const parser = createParser(launch.kind, report);
  report({ type: 'activity', text: 'Starting the AI CLI' });

  return new Promise((resolve, reject) => {
    const proc = spawn(launch.file, launch.args, { cwd, env: runnerEnv(), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], shell: false });
    let output = '';
    let stderr = '';
    let pending = '';
    let stopped = false;
    let settled = false;
    let stopTimer;
    let stdinError;
    const settle = (err, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(stopTimer);
      signal?.removeEventListener('abort', cancel);
      if (err) reject(err); else resolve(result);
    };
    const stop = (err) => {
      if (stopped || settled) return;
      stopped = true;
      // A child with a stuck stdio pipe must not block cancellation indefinitely.
      stopTimer = setTimeout(() => { proc.stdout.destroy(); proc.stderr.destroy(); settle(err); }, 7500);
      terminate(proc, () => settle(err));
    };
    const cancel = () => stop(abortError());
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) cancel();
    proc.stdout.setEncoding('utf8');
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-MAX_DIAGNOSTIC); });
    proc.stdout.on('data', (chunk) => {
      if (stopped || settled) return;
      if (!structured) {
        output += chunk;
        if (output.length > MAX_OUTPUT) stop(new Error('AI output exceeded the workflow output limit.'));
        return;
      }
      pending += chunk;
      let newline;
      while ((newline = pending.indexOf('\n')) >= 0) {
        if (newline > MAX_OUTPUT) { stop(new Error('AI event exceeded the workflow output limit.')); return; }
        try { parser.line(pending.slice(0, newline)); } catch (err) { stop(err); return; }
        pending = pending.slice(newline + 1);
      }
      if (pending.length > MAX_OUTPUT) stop(new Error('AI event exceeded the workflow output limit.'));
    });
    proc.stdin.on('error', (err) => { stdinError = err; });
    proc.on('error', (err) => { if (!stopped) settle(new Error(`Could not start the AI CLI. ${diagnostic(err.message)}`)); });
    proc.on('close', (code) => {
      if (stopped || settled) return;
      let result;
      try {
        if (pending) parser.line(pending);
        result = structured ? parser.finish() : { text: redact(clean(output)) };
      } catch (err) { settle(err); return; }
      const detail = result.error || diagnostic(stderr) || result.unparsed || diagnostic(stdinError?.message);
      if (code !== 0 || result.error || !result.text) {
        settle(new Error(`${tool} ${code !== 0 ? `exited with code ${code}` : 'returned no successful response'}.${detail ? ` ${detail}` : ' Verify that the CLI is installed and signed in.'}`));
        return;
      }
      if (!structured) report({ type: 'message', text: result.text });
      settle(null, { text: result.text, ...(result.sessionId ? { sessionId: result.sessionId } : {}) });
    });
    if (!stopped) proc.stdin.end(input, 'utf8');
  });
}

module.exports = { geminiConfigAbove, agyConfigAbove, register() {}, runAgent, commandFor, createParser, runnerEnv, nativeLauncher };
