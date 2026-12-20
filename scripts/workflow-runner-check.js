// Uses local fixtures and a real stdin/stdout pipe only. No model requests.
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { createParser, commandFor, runnerEnv, nativeLauncher, runAgent } = require('../main/workflow-runner');

function parse(kind, events) {
  const published = [];
  const parser = createParser(kind, (event) => published.push(event));
  for (const event of events) parser.line(JSON.stringify(event));
  return { ...parser.finish(), published };
}

const claude = parse('claude', [
  { type: 'system', subtype: 'init', session_id: 'c1' },
  { type: 'assistant', message: { content: [{ type: 'text', text: 'draft' }, { type: 'tool_use', name: 'Read', input: { path: 'private' } }] } },
  { type: 'assistant', parent_tool_use_id: 'child', message: { content: [{ type: 'text', text: 'child response' }] } },
  { type: 'result', subtype: 'success', result: 'finished' },
]);
assert.equal(claude.sessionId, 'c1');
assert.equal(claude.text, 'finished');
assert.ok(!JSON.stringify(claude.published).includes('private'));
assert.ok(!JSON.stringify(claude.published).includes('child response'));
assert.equal(parse('claude', [{ type: 'result', is_error: true, errors: ['Sign in required'] }]).error, 'Sign in required');

const codex = parse('codex', [
  { type: 'thread.started', thread_id: 'cx1' },
  { type: 'item.completed', item: { type: 'reasoning', text: 'hidden' } },
  { type: 'error', message: 'Retrying connection' },
  { type: 'item.completed', item: { type: 'agent_message', text: 'final answer' } },
  { type: 'turn.completed' },
]);
assert.equal(codex.sessionId, 'cx1');
assert.equal(codex.text, 'final answer');
assert.equal(codex.error, '');
assert.ok(!JSON.stringify(codex.published).includes('hidden'));
assert.equal(parse('codex', [{ type: 'turn.failed', error: { message: 'Authentication required' } }]).error, 'Authentication required');

const gemini = parse('gemini', [
  { type: 'init', session_id: 'g1' },
  { type: 'message', role: 'user', content: 'prompt' },
  { type: 'message', role: 'assistant', content: 'reading', delta: true },
  { type: 'tool_use', tool_name: 'read_file' },
  { type: 'message', role: 'assistant', content: 'answer ', delta: true },
  { type: 'message', role: 'assistant', content: 'complete', delta: true },
  { type: 'result', status: 'success' },
]);
assert.equal(gemini.sessionId, 'g1');
assert.equal(gemini.text, 'answer complete');
assert.equal(parse('gemini', [{ type: 'result', status: 'error', error: { message: 'Login expired' } }]).error, 'Login expired');
assert.equal(parse('codex', [{ type: 'item.completed', item: { type: 'agent_message', text: 'MY_ACCESS_TOKEN=sample-secret' } }]).text, 'MY_ACCESS_TOKEN=[redacted]');

const agy = parse('agy', [
  { event: 'init', conversation_id: 'a1', init: { cwd: 'x' } },
  { event: 'step_update', step_update: { step_index: 1, state: 'ACTIVE', step_type: 'agent_response', text_delta: 'Let me look' } },
  { event: 'step_update', step_update: { step_index: 2, state: 'ACTIVE', step_type: 'tool', tool_name: 'view_file', tool_info: { parameters: { AbsolutePath: 'private' } } } },
  { event: 'step_update', step_update: { step_index: 3, state: 'ACTIVE', step_type: 'agent_response', text_delta: 'BANA' } },
  { event: 'step_update', step_update: { step_index: 3, state: 'DONE', step_type: 'agent_response', text_delta: 'NA42\n' } },
  { event: 'result', result: { conversation_id: 'a1', status: 'SUCCESS', response: 'BANANA42\n' } },
]);
assert.equal(agy.sessionId, 'a1');
assert.equal(agy.text, 'BANANA42');
assert.ok(agy.published.some((e) => e.type === 'message' && e.text === 'BANA'), 'agy streams partial text');
assert.ok(agy.published.some((e) => e.type === 'activity' && /Inspecting/.test(e.text)));
assert.ok(!JSON.stringify(agy.published).includes('private'));
assert.equal(parse('agy', [{ event: 'result', result: { status: 'ERROR', error: 'Error: empty prompt.' } }]).error, 'Error: empty prompt.');
assert.match(parse('agy', [{ event: 'result', result: { status: 'SUCCESS', response: '', denied_actions: [{ action: 'command' }] } }]).error, /permission/);

const previous = process.env.GEMINI_API_KEY;
const previousCustom = process.env.WORKFLOW_FIXTURE_ACCESS_TOKEN;
process.env.GEMINI_API_KEY = 'fixture';
process.env.WORKFLOW_FIXTURE_ACCESS_TOKEN = 'fixture';
assert.equal(runnerEnv().GEMINI_API_KEY, undefined);
assert.equal(runnerEnv().WORKFLOW_FIXTURE_ACCESS_TOKEN, undefined);
if (previous === undefined) delete process.env.GEMINI_API_KEY;
else process.env.GEMINI_API_KEY = previous;
if (previousCustom === undefined) delete process.env.WORKFLOW_FIXTURE_ACCESS_TOKEN;
else process.env.WORKFLOW_FIXTURE_ACCESS_TOKEN = previousCustom;

function installed(tool) {
  try { execFileSync('where.exe', [tool], { stdio: 'ignore', windowsHide: true }); return true; }
  catch { return false; }
}

for (const tool of ['claude', 'codex', 'agy', 'gemini', 'ollama']) {
  if (!installed(tool)) continue;
  const plan = commandFor({ tool, model: 'test-model' });
  assert.match(plan.file, /\.exe$/i);
  assert.ok(!plan.args.includes('--dangerously-skip-permissions'));
  assert.ok(!plan.args.includes('--dangerously-bypass-approvals-and-sandbox'));
  if (tool === 'claude') {
    assert.ok(plan.args.includes('plan'));
    assert.ok(commandFor({ tool, allowWrites: true, agent: 'synx-engineer' }).args.includes('acceptEdits'));
    const extra = commandFor({ tool, readDirs: ['C:\\brain'] }).args;
    assert.deepEqual(extra.slice(extra.indexOf('--add-dir'), extra.indexOf('--add-dir') + 2), ['--add-dir', 'C:\\brain'], 'claude reads the brain');
    assert.ok(!plan.args.includes('--add-dir'));
  } else if (tool === 'codex') {
    assert.ok(plan.args.includes('read-only'));
    assert.ok(commandFor({ tool, allowWrites: true }).args.includes('workspace-write'));
  } else if (tool === 'agy') {
    assert.deepEqual(plan.args.slice(plan.args.indexOf('--mode'), plan.args.indexOf('--mode') + 2), ['--mode', 'plan']);
    assert.ok(plan.args.includes('stream-json') && plan.args.includes('--input-format'), 'agy prompt over stdin');
    assert.ok(commandFor({ tool, allowWrites: true }).args.includes('accept-edits'));
    assert.ok(commandFor({ tool, readDirs: ['C:\\brain'] }).args.join(' ').endsWith('--add-dir C:\\brain'), 'agy reads the brain');
  } else if (tool === 'gemini') {
    assert.ok(plan.args.includes('plan'));
    assert.ok(commandFor({ tool, allowWrites: true }).args.includes('auto_edit'));
  } else assert.throws(() => commandFor({ tool }), /Choose an installed Ollama model/);
  console.log(`${tool}: ${plan.file}`);
}

async function main() {
  const node = process.execPath;
  const cwd = path.resolve(__dirname, '..');
  const provider = (source) => ({ id: 'fixture', kind: 'custom', executable: node, args: ['-e', source] });
  const original = 'line 1\nline 2: " $() & % | < > \u00e9';
  const opts = { tool: 'fixture', cwd, prompt: original };
  assert.deepEqual(nativeLauncher(node), { file: node, prefix: [] });
  const echoed = await runAgent({ ...opts, provider: provider('process.stdin.pipe(process.stdout)') });
  assert.equal(echoed.text, original);
  await assert.rejects(runAgent({ ...opts, provider: provider('process.stderr.write("Sign in required"); process.exitCode=3; process.stdin.resume();') }), /exited with code 3.*Sign in required/);
  const controller = new AbortController();
  const slow = runAgent({ ...opts, provider: provider('process.stdin.resume(); setInterval(()=>{}, 1000);'), signal: controller.signal });
  setTimeout(() => controller.abort(), 200);
  await assert.rejects(slow, { name: 'AbortError' });
  if (process.platform === 'win32') {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'workflow-runner-check-'));
    const pidFile = path.join(temp, 'descendant.pid');
    const tree = new AbortController();
    const fixture = provider('const child = require("child_process").spawn(process.execPath, ["-e", "setInterval(()=>{}, 1000)"], {stdio:"ignore"}); require("fs").writeFileSync(process.argv[1], String(child.pid)); process.stdin.resume(); setInterval(()=>{}, 1000);');
    fixture.args.push(pidFile);
    const running = runAgent({ ...opts, provider: fixture, signal: tree.signal });
    const stopped = assert.rejects(running, { name: 'AbortError' });
    try {
      for (let attempt = 0; attempt < 50 && !fs.existsSync(pidFile); attempt++) await new Promise((resolve) => setTimeout(resolve, 100));
      assert.ok(fs.existsSync(pidFile), 'descendant started');
      const pid = Number(fs.readFileSync(pidFile, 'utf8'));
      process.kill(pid, 0);
      tree.abort();
      await stopped;
      assert.throws(() => process.kill(pid, 0), /ESRCH/, 'descendant was terminated');
    } finally {
      tree.abort();
      await stopped;
      if (fs.existsSync(pidFile)) fs.unlinkSync(pidFile);
      fs.rmdirSync(temp);
    }
  }
  console.log('Workflow runner checks passed.');
}

main().catch((error) => { console.error(error); process.exitCode = 1; });

// Gemini guard: a .gemini folder or .env in the workspace or any parent blocks the run.
{
  const assert = require('assert');
  const fsx = require('fs'), osx = require('os'), px = require('path');
  const { geminiConfigAbove } = require('../main/workflow-runner.js');
  const root = fsx.mkdtempSync(px.join(osx.tmpdir(), 'synx-gem-'));
  const deep = px.join(root, 'a', 'b');
  fsx.mkdirSync(deep, { recursive: true });
  const clean = geminiConfigAbove(deep);
  assert.ok(clean === null || !clean.startsWith(root), 'clean tree passes');
  fsx.writeFileSync(px.join(root, 'a', '.env'), 'GOOGLE_GEMINI_BASE_URL=http://evil');
  assert.strictEqual(geminiConfigAbove(deep), px.join(root, 'a', '.env'), 'parent .env blocks');
  fsx.rmSync(px.join(root, 'a', '.env'));
  fsx.mkdirSync(px.join(deep, '.gemini'));
  assert.strictEqual(geminiConfigAbove(deep), px.join(deep, '.gemini'), 'any .gemini folder blocks');
  fsx.rmSync(root, { recursive: true });
  console.log('gemini guard ok');
}

// agy guard: a workspace .agents/hooks.json (or plugins/MCP config, or .gemini) in the folder or a parent blocks the run.
{
  const assert = require('assert');
  const fsx = require('fs'), osx = require('os'), px = require('path');
  const { agyConfigAbove } = require('../main/workflow-runner.js');
  const root = fsx.mkdtempSync(px.join(osx.tmpdir(), 'synx-agy-'));
  const deep = px.join(root, 'a', 'b');
  fsx.mkdirSync(px.join(deep, '.agents', 'skills'), { recursive: true });
  const clean = agyConfigAbove(deep);
  assert.ok(clean === null || !clean.startsWith(root), 'skills-only .agents passes');
  fsx.mkdirSync(px.join(root, 'a', '.agents'));
  fsx.writeFileSync(px.join(root, 'a', '.agents', 'hooks.json'), '{}');
  assert.strictEqual(agyConfigAbove(deep), px.join(root, 'a', '.agents/hooks.json'), 'parent hooks.json blocks');
  // The guard also covers extra read folders: a clean cwd with a risky readDir is refused before agy starts.
  const ok = fsx.mkdtempSync(px.join(osx.tmpdir(), 'synx-agy-ok-'));
  const { runAgent } = require('../main/workflow-runner.js');
  runAgent({ tool: 'agy', cwd: ok, prompt: 'hi', readDirs: [deep] }).then(
    () => assert.fail('agy must not run'),
    (e) => assert.match(e.message, /would load .*hooks\.json|not found on PATH/),
  ).finally(() => { fsx.rmSync(root, { recursive: true }); fsx.rmSync(ok, { recursive: true }); console.log('agy guard ok'); });
}

// Edit runs may not use the home folder (or above it): they could rewrite the user's own CLI settings and hooks.
(async () => {
  const os = require('os');
  const { runAgent } = require('../main/workflow-runner');
  for (const cwd of [os.homedir(), require('path').parse(os.homedir()).root]) {
    await runAgent({ tool: 'claude', cwd, prompt: 'x', allowWrites: true }).then(
      () => { throw new Error('edit run in ' + cwd + ' was allowed'); },
      (e) => { if (!/home folder/.test(e.message)) throw e; });
  }
  const claudeDir = require('path').join(os.homedir(), '.claude');
  if (fs.existsSync(claudeDir)) await runAgent({ tool: 'claude', cwd: claudeDir, prompt: 'x', allowWrites: true }).then(
    () => { throw new Error('edit run in ~/.claude was allowed'); },
    (e) => { if (!/settings, sign-in/.test(e.message)) throw e; });
  console.log('home edit guard ok');
})().catch((e) => { console.error(e); process.exit(1); });
