// Hub turn engine with a fake runner and a fake brain: routing, modes, hand-offs, turn cap, stop, REMEMBER. No model requests.
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createHub, mentions, remembers, buildPrompt } = require('../main/hub');

const P = [{ id: 'pc', name: 'Claude' }, { id: 'px', name: 'Codex' }, { id: 'pa', name: 'Antigravity' }];
assert.deepEqual(mentions('hey @codex and @Claude, also @Codex.', P), ['px', 'pc']);
assert.deepEqual(mentions('mail me at a@claude.com', P), []);
assert.deepEqual(mentions('@all go', P), ['pc', 'px', 'pa']);
assert.deepEqual(remembers('ok\nREMEMBER: use pnpm\n- REMEMBER: tabs not spaces\n**REMEMBER:** ship friday\nnot REMEMBER: this'), ['use pnpm', 'tabs not spaces', 'ship friday']);
assert.equal(remembers(Array(9).fill('REMEMBER: x').join('\n')).length, 5);

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synx-hub-'));
  const saved = [];
  const mirrored = new Map();
  const brain = {
    ROOT: '/brain', context: () => 'pinned fact', save: (e) => saved.push(e),
    writeRaw: (kind, id, md) => mirrored.set(id, md), fileFor: () => path.join(dir, 'none.md'), notify() {},
  };
  const calls = [];
  let script = () => 'ok';
  const runAgent = async (opts) => {
    calls.push(opts);
    const name = /^You are (\w+)/.exec(opts.prompt)[1];
    opts.onEvent({ type: 'activity', text: 'Inspecting files or searching' });
    opts.onEvent({ type: 'message', text: 'partial' });
    const out = await script(name, opts);
    return { text: out };
  };
  const events = [];
  const hub = createHub({ dir, runAgent, brain, send: (...a) => events.push(a) });
  const names = () => calls.map((c) => /^You are (\w+)/.exec(c.prompt)[1]);

  // Default room: Claude + Codex + Antigravity, mode all, read-only.
  const room = hub.create({ title: 'Test', cwd: dir });
  assert.deepEqual(room.participants.map((p) => [p.tool, p.name]), [['claude', 'Claude'], ['codex', 'Codex'], ['agy', 'Antigravity']]);
  assert.equal(room.allowWrites, false);

  // mode all: every participant in order, each seeing the replies before it.
  script = async (name) => { await new Promise((r) => setTimeout(r, 100)); return `${name} here`; };
  hub.send(room.id, { text: 'hello team' });
  await hub.idle(room.id);
  assert.deepEqual(names(), ['Claude', 'Codex', 'Antigravity']);
  assert.ok(calls[2].prompt.includes('Claude here') && calls[2].prompt.includes('Codex here'), 'later turns see earlier replies');
  assert.ok(calls[0].prompt.includes('pinned fact') && calls[0].prompt.endsWith('Your turn, Claude.'));
  assert.ok(calls.every((c) => c.allowWrites === false && c.cwd === dir));
  assert.ok(mirrored.get(room.id).includes('Antigravity here'), 'room mirrored to brain');
  assert.ok(events.some(([ch]) => ch === 'hub:delta'), 'deltas streamed');

  // mention routing beats mode; an AI's @Name hands off; self-mentions do not loop.
  calls.length = 0;
  script = (name) => (name === 'Codex' ? 'I am @Codex. @Antigravity please verify.\nREMEMBER: tests live in scripts/' : 'verified');
  hub.send(room.id, { text: '@codex fix it' });
  await hub.idle(room.id);
  assert.deepEqual(names(), ['Codex', 'Antigravity']);
  assert.deepEqual(saved.map((s) => [s.body, s.source, s.tags[0]]), [['tests live in scripts/', 'Codex', 'hub']]);
  assert.equal(hub.room(room.id).messages.find((m) => m.name === 'Codex' && m.saved).saved, 1);

  // mode lead / mention.
  hub.update(room.id, { mode: 'lead' });
  calls.length = 0; script = () => 'done';
  hub.send(room.id, { text: 'go' });
  await hub.idle(room.id);
  assert.deepEqual(names(), ['Claude']);
  hub.update(room.id, { mode: 'mention' });
  calls.length = 0;
  hub.send(room.id, { text: 'nobody named' });
  await hub.idle(room.id);
  assert.deepEqual(names(), []);

  // turn cap: two AIs that keep handing off stop at maxTurns.
  hub.update(room.id, { maxTurns: 4 });
  calls.length = 0;
  script = (name) => (name === 'Claude' ? '@Codex your turn' : '@Claude your turn');
  hub.send(room.id, { text: '@Claude start' });
  await hub.idle(room.id);
  assert.deepEqual(names(), ['Claude', 'Codex', 'Claude', 'Codex']);
  assert.match(hub.room(room.id).notice, /4 AI turns/);

  // stop: aborts the running CLI and clears the queue.
  hub.update(room.id, { mode: 'all', maxTurns: 6 });
  calls.length = 0;
  script = (name, opts) => new Promise((_res, rej) => opts.signal.addEventListener('abort', () => { const e = new Error('cancelled'); e.name = 'AbortError'; rej(e); }));
  hub.send(room.id, { text: 'long job' });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(hub.stop(room.id), true);
  await hub.idle(room.id);
  assert.deepEqual(names(), ['Claude']);
  assert.equal(hub.room(room.id).messages.at(-1).status, 'stopped');
  assert.equal(hub.room(room.id).messages.at(-1).text, 'partial');

  // errors are kept on the message; terminal posts only run AIs when asked.
  calls.length = 0;
  script = () => { throw new Error('codex was not found on PATH'); };
  hub.update(room.id, { mode: 'lead' });
  hub.post(room.id, { text: 'build output', from: 'Shell 1' });
  await hub.idle(room.id);
  assert.equal(calls.length, 0);
  hub.post(room.id, { text: 'look at this', from: 'Shell 1', run: true });
  await hub.idle(room.id);
  const last = hub.room(room.id).messages.at(-1);
  assert.equal(last.status, 'error');
  assert.match(last.text, /not found/);
  assert.equal(hub.room(room.id).messages.at(-2).from, 'terminal');

  // moving a room to another folder turns edits off unless the same patch grants them again.
  hub.update(room.id, { allowWrites: true });
  assert.equal(hub.update(room.id, { cwd: dir.toUpperCase() }).allowWrites, true, 'same folder keeps edits');
  assert.equal(hub.update(room.id, { cwd: os.tmpdir() }).allowWrites, false, 'new folder resets edits');
  assert.equal(hub.update(room.id, { cwd: dir, allowWrites: true }).allowWrites, true);
  hub.update(room.id, { allowWrites: false });
  assert.ok(calls.every((c) => c.readDirs?.[0] === '/brain'), 'AIs may read the brain folder');

  // validation at the IPC boundary.
  assert.throws(() => hub.create({ participants: [{ tool: 'gemini' }] }), /claude, codex or agy/);
  assert.throws(() => hub.create({ participants: [{ tool: 'claude', agent: '../evil' }] }), /agent/);
  assert.throws(() => hub.create({ cwd: 'relative/path' }), /absolute/);
  assert.throws(() => hub.update(room.id, { mode: 'chaos' }), /mode/);
  const two = hub.create({ participants: [{ tool: 'claude' }, { tool: 'claude', agent: 'synx-engineer' }, { tool: 'claude' }], cwd: dir });
  assert.deepEqual(two.participants.map((p) => p.name), ['Claude', 'engineer', 'Claude2']);
  assert.equal(two.participants[1].agent, 'synx-engineer');

  // persistence: a reloaded hub sees the rooms; a turn left running is marked stopped.
  const raw = JSON.parse(fs.readFileSync(path.join(dir, `${room.id}.json`), 'utf8'));
  raw.messages.push({ id: 'm-x', from: 'pc', name: 'Claude', text: '', ts: 1, status: 'running' });
  fs.writeFileSync(path.join(dir, `${room.id}.json`), JSON.stringify(raw));
  const again = createHub({ dir, runAgent, brain });
  assert.equal(again.list().length, 2);
  assert.equal(again.room(room.id).messages.at(-1).status, 'stopped');
  again.remove(two.id);
  assert.equal(again.list().length, 1);

  // prompt caps: each message ~4000 chars, whole transcript ~40000, newest kept.
  const big = { ...hub.room(room.id), messages: Array.from({ length: 30 }, (_, i) => ({ from: 'user', name: 'You', text: `msg${i} ` + 'x'.repeat(6000), status: 'done' })) };
  const prompt = buildPrompt(big, big.participants[0], { brainRoot: '/b', brainContext: '' });
  assert.ok(prompt.length < 46000 && prompt.includes('msg29') && !prompt.includes('msg0 ') && prompt.includes('[older messages omitted]'));

  fs.rmSync(dir, { recursive: true, force: true });
  console.log('Hub checks passed.');
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
