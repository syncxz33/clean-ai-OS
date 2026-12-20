const assert = require('assert');
const fs = require('fs');
const { list, skills, save, ROOT } = require('../main/agents');
const all = list(); const mine = all.filter((a) => a.editable);
assert.strictEqual(mine.length, 15);
const sk = new Set(skills().map((s) => s.name));
for (const a of mine) {
  assert(a.description.length > 40 && a.prompt.split('\n').length >= 8, a.name);
  assert(['create', 'build', 'grow', 'run'].includes(a.department));
  for (const s of a.skills) assert(sk.has(s), `${a.name}: unknown skill ${s}`);
}
assert.strictEqual(mine.find((a) => a.name === 'synx-chief').model, 'opus');
const before = mine.find((a) => a.name === 'synx-writer');
save('synx-writer', { skills: ['brand', 'watch'] }); // skills-only save keeps prompt
const after = list().find((a) => a.name === 'synx-writer');
assert.strictEqual(after.prompt.trim(), before.prompt.trim()); assert.deepStrictEqual(after.skills, ['brand', 'watch']);
save('synx-writer', { skills: before.skills });
assert.strictEqual(save('synx-writer', { name: 'ceo' }).name, 'synx-writer'); // fields cannot rename/shadow another agent
assert.strictEqual(require('../main/agents').list().find((x) => x.name === 'ceo')?.editable, false);
for (const bad of ['../x', 'synx-../x', 'foo', 'synx-A']) assert.throws(() => save(bad, { description: 'x' }, true));
console.log('ok', mine.length, 'agents,', all.length - mine.length, 'exec agents,', sk.size, 'skills');
