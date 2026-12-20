// node scripts/check-system.js : unit checks for main/system.js pure logic.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { cpuBusy, parseVersion, gitBranch, pathInfo, pickPath } = require('../main/system.js');

assert.strictEqual(pickPath('C:\\npm\\codex\r\nC:\\npm\\codex.cmd\r\n'), 'C:\\npm\\codex.cmd');
assert.strictEqual(pickPath('C:\\x\\claude.exe\n'), 'C:\\x\\claude.exe');
assert.strictEqual(pickPath(''), null);

const t = (user, idle) => ({ times: { user, nice: 0, sys: 0, idle, irq: 0 } });
assert.strictEqual(cpuBusy([t(0, 0), t(0, 0)], [t(50, 50), t(0, 100)]), 0.25);
assert.strictEqual(cpuBusy([t(0, 0)], [t(0, 0)]), 0);

assert.strictEqual(parseVersion('2.1.3 (Claude Code)\n'), '2.1.3');
assert.strictEqual(parseVersion('codex-cli 0.77.0'), '0.77.0');
assert.strictEqual(parseVersion("'codex' is not recognized"), null);

assert.strictEqual(gitBranch('ref: refs/heads/main\n'), 'main');
assert.strictEqual(gitBranch('ref: refs/heads/feat/x'), 'feat/x');
assert.strictEqual(gitBranch('a1b2c3d4e5f6'), 'a1b2c3d');
assert.strictEqual(gitBranch(''), null);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synx-'));
fs.mkdirSync(path.join(dir, '.git'));
fs.writeFileSync(path.join(dir, '.git', 'HEAD'), 'ref: refs/heads/dev\n');
fs.writeFileSync(path.join(dir, 'package.json'), '{}');
fs.writeFileSync(path.join(dir, 'CLAUDE.md'), '');
const info = pathInfo(dir);
assert.strictEqual(info.exists, true);
assert.strictEqual(info.git, 'dev');
assert.strictEqual(info.entries, 3);
assert.deepStrictEqual(info.kinds, ['node', 'claude']);
assert.ok(info.mtime > 0);
assert.strictEqual(pathInfo(path.join(dir, 'nope')).exists, false);
fs.rmSync(dir, { recursive: true });

console.log('check-system: ok');
