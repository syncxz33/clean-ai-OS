// Self-check for main/usage.js pure logic, then a real-log scan. Run: node scripts/usage-check.js
const assert = require('assert');
const u = require('../main/usage.js');

const cl = (id, out, extra = {}) => ({ type: 'assistant', timestamp: '2026-12-10T12:00:00Z', requestId: 'r1', cwd: 'C:\\Users\\X\\proj', sessionId: 's1',
  message: { id, model: 'claude-opus-5-5', usage: { input_tokens: 100, output_tokens: out, cache_creation_input_tokens: 1000, cache_read_input_tokens: 10000, cache_creation: { ephemeral_1h_input_tokens: 400 }, ...extra } } });
const a = u.parseClaudeLine(cl('m1', 10)), b = u.parseClaudeLine(cl('m1', 50));
assert.equal(a.id, b.id);
assert.equal(u.mergeRecords([[a], [b]]).length, 1);               // duplicate lines collapse
assert.equal(u.mergeRecords([[a], [b]])[0].output, 50);            // keeps the final streamed count
assert.equal(u.parseClaudeLine({ type: 'user' }), null);
assert.equal(u.parseClaudeLine({ ...cl('m2', 1), message: { ...cl('m2', 1).message, model: '<synthetic>' } }), null);
// opus 5.5: 100*4 + 50*20 + 10000*0.2 + 600*5 + 400*8 = 400+1000+2000+3000+3200 = 9600 -> $0.0096
assert.ok(Math.abs(u.costOf(b) - 0.0096) < 1e-9, u.costOf(b));
assert.ok(Math.abs(u.costOf({ ...b, model: 'claude-sonnet-5-5', cw1h: 0, cw: 0, cr: 0, input: 1e6, output: 1e6 }) - 12) < 1e-9); // $2 + $10
const sav = 10000 * (4 - 0.2) / 1e6;
assert.ok(Math.abs(u.summarize([b], 'all', new Date('2026-12-12T00:00:00')).totals.savings - sav) < 1e-9);

const cx = u.makeCodexParser('f');
cx({ type: 'session_meta', payload: { id: 'S', cwd: 'C:\\w' } });
cx({ type: 'turn_context', payload: { model: 'gpt-6.1-terra' } });
const c = cx({ type: 'token_usage_record', ordinal: 5, timestamp: '2026-12-10T12:00:00Z', payload: { response_id: 'resp1', usage: { input_tokens: 1000, cached_input_tokens: 800, output_tokens: 100 } } });
assert.deepEqual([c.input, c.cr, c.output, c.model, c.cwd, c.session], [200, 800, 100, 'gpt-6.1-terra', 'C:\\w', 'S']);
assert.equal(u.mergeRecords([[c], [c]]).length, 1);                // same response twice counts once

const s = u.summarize([b, c], 'all', new Date('2026-12-12T00:00:00'));
assert.equal(s.sessions, 2); assert.equal(s.days.length, 3); assert.equal(s.models.length, 2);
assert.ok(Math.abs(s.models.reduce((x, m) => x + m.share, 0) - 1) < 1e-9);
assert.equal(u.summarize([b], '7d', new Date('2027-03-01T00:00:00')).totals.messages, 0); // out of range
assert.equal(u.workspaceName('C:\\a\\b\\proj\\'), 'proj');
assert.equal(u.priceFor('claude', 'claude-unknown-9').in, 5);           // unknown Claude -> generic Opus row
assert.equal(u.priceFor('claude', 'claude-fable-5').cr, 1);               // Fable 5 cache hit is $1, 5.1 is $0.25
assert.equal(u.priceFor('claude', 'claude-fable-5-1').cr, 0.25);
const hk = { tool: 'claude', model: 'claude-haiku-5-5', input: 0, output: 1e6, cw: 0, cw1h: 0, cr: 0 };
assert.ok(Math.abs(u.costOf(hk) - 0.5) < 1e-9);                           // short prompt: $0.50/M out
assert.ok(Math.abs(u.costOf({ ...hk, input: 200000 }) - (2.5 + 0.2 * 0.5)) < 1e-9); // >100k prompt: x5 tier
const c2 = cx({ type: 'token_usage_record', timestamp: '2026-12-10T12:00:00Z', payload: { response_id: 'r2', model: 'gpt-6.3-astra', usage: { input_tokens: 1, output_tokens: 1 } } });
assert.equal(c2.model, 'gpt-6.3-astra');                                  // record's own model wins over turn_context
console.log('pure checks ok');

(async () => {
  const t = Date.now();
  await u.scan();
  const all = u.summarize(u.getMerged(), 'all');
  const f = (x) => Math.round(x * 100) / 100;
  console.log(`scan ${Date.now() - t}ms, ${all.totals.messages} messages, ${all.sessions} sessions`);
  console.log('ALL total', f(all.totals.cost), 'tokens', all.totals.tokens, 'cached%', f(all.totals.cachedPct * 100), 'savings', f(all.totals.savings));
  console.log('claude', f(all.tools.claude.cost), all.tools.claude.tokens, '| codex', f(all.tools.codex.cost), all.tools.codex.tokens);
  console.log('models', all.models.map((m) => `${m.model} $${f(m.cost)}`).join(', '));
  console.log('workspaces', all.workspaces.slice(0, 6).map((m) => `${m.name} $${f(m.cost)}`).join(', '));
  for (const r of ['7d', '30d', '90d']) console.log(r, f(u.summarize(u.getMerged(), r).totals.cost));
})();
