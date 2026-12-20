const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createEngine, parsePlan, createWorkspaceGate, BUILTINS } = require('../main/workflows');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synx-workflow-check-'));
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const active = run => ['planning', 'running'].includes(run.status);
async function until(predicate) {
  for (let i = 0; i < 200; i++) {
    const value = predicate();
    if (value) return value;
    await delay(10);
  }
  throw new Error('Timed out waiting for workflow');
}
const task = (id, tool, dependsOn = [], allowWrites = false) => ({ id, tool, title: id, instructions: `Perform ${id}`, dependsOn, allowWrites });

async function main() {
  const parse = tasks => parsePlan(JSON.stringify({ tasks }), { providers: BUILTINS, allowWrites: false });
  assert.throws(() => parse([task('a', 'codex', ['b']), task('b', 'claude', ['a'])]), /cycle/);
  assert.throws(() => parse([task('a', 'unselected')]), /unselected/);
  assert.throws(() => parse([task('a', 'codex'), task('a', 'codex')]), /duplicate/);
  assert.throws(() => parse([task('a', 'codex', ['missing'])]), /dependency/);
  assert.equal(parse([task('a', 'codex', [], true)])[0].allowWrites, false);

  const gate = createWorkspaceGate();
  const gateController = new AbortController();
  const releaseWriter = await gate(root, true, gateController.signal);
  let nestedAcquired = false;
  const nestedReader = gate(path.join(root, 'nested'), false, gateController.signal).then(release => {
    nestedAcquired = true;
    release();
  });
  await delay(15);
  assert.equal(nestedAcquired, false, 'Nested workspaces must wait for an overlapping writer');
  releaseWriter();
  await nestedReader;
  assert.equal(nestedAcquired, true);

  const file = path.join(root, 'main.json');
  let running = 0, highest = 0, writer = false, reviewStarted = false;
  const prompts = [];
  const events = [];
  const engine = createEngine({ file, send: (channel, run) => { assert.equal(channel, 'workflow:changed'); events.push(run); }, runner: async options => {
    const { prompt, tool, allowWrites } = options;
    prompts.push(prompt);
    if (prompt.startsWith('You are the lead planner')) return { text: JSON.stringify({ tasks: [
      task('verify', 'claude', ['write']), task('write', 'codex', ['inspect'], true), task('inspect', 'claude'), task('compare', 'agy'),
    ] }) };
    if (prompt.startsWith('You are the lead agent reviewing')) reviewStarted = true;
    assert.equal(writer, false, 'No task may overlap a writer in the same workspace');
    if (allowWrites) { assert.equal(running, 0); writer = true; }
    running++; highest = Math.max(highest, running);
    await delay(45);
    running--;
    if (allowWrites) writer = false;
    if (prompt.includes('Assignment: verify')) assert.match(prompt, /write result/);
    return { text: prompt.includes('Assignment: write') ? 'write result' : `${tool} result`, sessionId: 'mock-session' };
  } });
  const providers = engine.saveProvider({ kind: 'custom', label: 'Mock local CLI', executable: process.execPath, args: ['--version'] });
  const custom = providers.find(p => p.kind === 'custom');
  assert(custom?.id.startsWith('custom-'));
  assert.throws(() => engine.saveProvider({ kind: 'custom', label: 'bad', executable: './bad.exe' }), /absolute/);
  assert.throws(() => engine.saveProvider({ id: 'codex', model: '--bad' }), /Invalid model/);
  assert.equal(engine.saveProvider({ id: 'codex', model: 'gpt-test' }).find(p => p.id === 'codex').model, 'gpt-test');
  assert.throws(() => engine.removeProvider('codex'), /custom/);
  assert.throws(() => engine.start({ goal: 'test', cwd: root, lead: 'ollama', team: [] }), /Configure/);

  const run = engine.start({ goal: 'Build the goal', cwd: root, lead: 'codex', team: ['claude', 'agy'], allowWrites: true, concurrency: 3 });
  assert.equal(run.status, 'planning');
  assert.equal(run.messages[0].role, 'user');
  await until(() => reviewStarted);
  engine.message(run.id, 'Please include the additional context.');
  await until(() => !active(engine.get(run.id)));
  const complete = engine.get(run.id);
  assert.equal(complete.status, 'completed');
  assert(highest >= 2, 'Independent reads must overlap');
  assert(complete.steps.every(s => s.status === 'completed'));
  assert(complete.steps.find(s => s.id === 'inspect').dependsOn.includes('plan'));
  assert(complete.steps.some(s => s.phase === 'followup'));
  assert(complete.messages.some(m => m.text.includes('Handoff: write')));
  assert(prompts.some(p => p.startsWith('You are the lead agent responding') && p.includes('additional context')));
  assert(events.some(e => e.status === 'planning') && events.some(e => e.status === 'running'));
  engine.message(run.id, 'A later explicit follow-up.');
  await until(() => !active(engine.get(run.id)));
  assert.equal(engine.get(run.id).steps.filter(s => s.phase === 'followup').length, 2);
  const restored = createEngine({ file, runner: async () => { throw new Error('Reload must not execute any agents'); } });
  assert.equal(restored.get(run.id).status, 'completed');
  assert(restored.providers().some(p => p.id === custom.id));
  assert(!restored.removeProvider(custom.id).some(p => p.id === custom.id));

  const fallback = createEngine({ file: path.join(root, 'fallback.json'), runner: async ({ prompt }) => ({ text: prompt.startsWith('You are the lead planner') ? 'No JSON' : 'Actual mock result' }) });
  const solo = fallback.start({ goal: 'Solo assignment', cwd: root, lead: 'codex', team: [], concurrency: 2 });
  await until(() => !active(fallback.get(solo.id)));
  const finishedSolo = fallback.get(solo.id);
  assert.equal(finishedSolo.status, 'completed');
  assert.equal(finishedSolo.steps.filter(s => s.phase === 'work').length, 2);
  assert(finishedSolo.steps[2].dependsOn.includes(finishedSolo.steps[1].id));
  assert(finishedSolo.messages.some(m => m.text.includes('automatic fallback')));

  const failures = createEngine({ file: path.join(root, 'failure.json'), runner: async ({ prompt }) => {
    if (prompt.startsWith('You are the lead planner')) return { text: JSON.stringify({ tasks: [task('c', 'codex', ['b']), task('b', 'codex', ['a']), task('a', 'codex')] }) };
    if (prompt.includes('Assignment: a')) throw new Error('Mock worker error');
    assert(prompt.startsWith('You are the lead agent reviewing'), 'Skipped downstream tasks must not execute');
    assert.match(prompt, /Mock worker error/);
    return { text: 'Partial result' };
  } });
  const failed = failures.start({ goal: 'Failure test', cwd: root, lead: 'codex', team: [] });
  await until(() => !active(failures.get(failed.id)));
  const failedResult = failures.get(failed.id);
  assert.equal(failedResult.status, 'failed');
  assert.equal(failedResult.steps.find(s => s.id === 'a').status, 'failed');
  assert.equal(failedResult.steps.find(s => s.id === 'b').status, 'skipped');
  assert.equal(failedResult.steps.find(s => s.id === 'c').status, 'skipped');
  assert.equal(failedResult.steps.find(s => s.phase === 'review').status, 'completed');

  let aborted = 0;
  const waitForAbort = ({ signal }) => new Promise((resolve, reject) => signal.addEventListener('abort', () => { aborted++; reject(signal.reason); }, { once: true }));
  const interruptedFile = path.join(root, 'interrupted.json');
  const cancellable = createEngine({ file: interruptedFile, runner: waitForAbort });
  const cancelledRun = cancellable.start({ goal: 'Cancel test', cwd: root, lead: 'codex', team: [] });
  await until(() => cancellable.get(cancelledRun.id).steps[0].status === 'running');
  cancellable.cancel(cancelledRun.id);
  assert.equal(cancellable.get(cancelledRun.id).status, 'cancelled');
  await until(() => aborted === 1);
  const interrupted = cancellable.start({ goal: 'Interrupt test', cwd: root, lead: 'codex', team: [] });
  await until(() => cancellable.get(interrupted.id).steps[0].status === 'running');
  cancellable.shutdown();
  assert.equal(cancellable.get(interrupted.id).status, 'interrupted');
  assert.equal(cancellable.get(interrupted.id).steps[0].status, 'interrupted');
  await until(() => aborted === 2);
  const restoredInterrupted = createEngine({ file: interruptedFile, runner: waitForAbort });
  assert.equal(restoredInterrupted.get(interrupted.id).status, 'interrupted');

  const crashedFile = path.join(root, 'crashed.json');
  const crashed = restoredInterrupted.get(interrupted.id);
  crashed.status = 'planning'; crashed.steps[0].status = 'running';
  fs.writeFileSync(crashedFile, JSON.stringify({ providers: BUILTINS, runs: [crashed] }));
  const recovered = createEngine({ file: crashedFile, runner: waitForAbort });
  assert.equal(recovered.get(interrupted.id).status, 'interrupted');
  assert.equal(recovered.get(interrupted.id).steps[0].status, 'interrupted');

  const timed = createEngine({ file: path.join(root, 'timeout.json'), runner: waitForAbort, taskTimeout: 20 });
  const timedRun = timed.start({ goal: 'Timeout test', cwd: root, lead: 'codex', team: [] });
  await until(() => !active(timed.get(timedRun.id)));
  assert.equal(timed.get(timedRun.id).status, 'failed');
  assert.match(timed.get(timedRun.id).error, /timed out/);
  console.log('workflow checks passed (provider registry, DAG, parallel reads, exclusive writes, actual handoffs, fallback, messages, persistence, errors, cancellation, timeout)');
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  const resolved = fs.realpathSync(root);
  if (path.dirname(resolved) === fs.realpathSync(os.tmpdir()) && path.basename(resolved).startsWith('synx-workflow-check-')) {
    fs.rmSync(resolved, { recursive: true, force: true });
  }
});
