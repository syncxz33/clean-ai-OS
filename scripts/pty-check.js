// node scripts/pty-check.js : checks main/pty.js helpers and runs a real PowerShell PTY that must print "ok".
const assert = require('assert');
const os = require('os');
const pty = require('@lydell/node-pty');
const fs = require('fs');
const path = require('path');
const { childEnv, resolveTool, spawnArgs, safeCwd, plain, splitTail, tail, pruneLogs } = require('../main/pty.js');

const env = childEnv({ PATH: 'x', ANTHROPIC_API_KEY: 'a', anthropic_auth_token: 'b', OPENAI_API_KEY: 'c', codex_api_key: 'e', Gemini_Api_Key: 'd', GOOGLE_API_KEY: 'f', KEEP: '1' });
assert.deepStrictEqual(Object.keys(env).sort(), ['COLORTERM', 'KEEP', 'PATH', 'TERM']);

assert.deepStrictEqual(spawnArgs('C:\\npm\\codex.cmd', ['--model', 'a b"c']), [process.env.ComSpec || 'cmd.exe', '/d /s /c ""C:\\npm\\codex.cmd" "--model" "a bc""']);
assert.strictEqual(spawnArgs('C:\\npm\\codex.cmd', ['line1\r\n\r\nline2 & calc'])[1], '/d /s /c ""C:\\npm\\codex.cmd" "line1 line2 & calc""');
assert.deepStrictEqual(spawnArgs('C:\\x\\claude.exe', ['-c']), ['C:\\x\\claude.exe', ['-c']]);
assert.strictEqual(safeCwd('Z:\\does\\not\\exist'), os.homedir());
assert.strictEqual(safeCwd(__dirname), __dirname);

const shell = resolveTool('shell');
assert.ok(shell, 'PowerShell resolves');
console.log('shell :', shell);
console.log('claude:', resolveTool('claude') || 'not installed');
console.log('codex :', resolveTool('codex') || 'not installed');
console.log('agy   :', resolveTool('agy') || 'not installed');
assert.strictEqual(resolveTool('nope'), null);

// Plain-text log mirror
assert.strictEqual(plain('\x1b[1;32mhi\x1b[0m there\r\n\x1b]0;title\x07ok\r\n'), 'hi there\nok\n');
assert.strictEqual(plain('a\x1b[2;1Hb\x1b(B\x1b[?25lc'), 'a\nbc');
assert.strictEqual(plain('x\n\n\n\n\ny\x07'), 'x\n\ny');
assert.deepStrictEqual(splitTail('ab\x1b[3'), ['ab', '\x1b[3']);
assert.deepStrictEqual(splitTail('ab\x1b]0;ti'), ['ab', '\x1b]0;ti']);
assert.deepStrictEqual(splitTail('ab\x1b[31m'), ['ab\x1b[31m', '']);
assert.deepStrictEqual(splitTail('ab'), ['ab', '']);
assert.strictEqual(tail('l1\nl2\nl3', 5), 'l3');
assert.strictEqual(tail('short', 50), 'short');
const logDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synx-logs-'));
for (let i = 0; i < 5; i++) { const f = path.join(logDir, `t${i}.log`); fs.writeFileSync(f, 'x'); fs.utimesSync(f, 1000 + i, 1000 + i); }
fs.writeFileSync(path.join(logDir, 'keep.md'), 'x');
assert.deepStrictEqual(pruneLogs(logDir, 2).sort(), ['t0.log', 't1.log', 't2.log']);
assert.deepStrictEqual(fs.readdirSync(logDir).sort(), ['keep.md', 't3.log', 't4.log']);
fs.rmSync(logDir, { recursive: true, force: true });

const [file, args] = spawnArgs(shell, ['-NoLogo', '-NoProfile', '-Command', 'echo ok']);
const p = pty.spawn(file, args, { cols: 80, rows: 24, cwd: os.homedir(), env: childEnv() });
let out = '';
p.onData((d) => (out += d));
const t = setTimeout(() => { p.kill(); assert.fail('no output in 15s: ' + JSON.stringify(out)); }, 15000);
p.onExit(({ exitCode }) => {
  clearTimeout(t);
  assert.ok(/\bok\b/.test(out.replace(/\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07]*\x07/g, ' ')), 'pty printed ok: ' + JSON.stringify(out));
  console.log('pty   : got "ok", exit', exitCode);
  console.log('PASS');
  process.exit(0); // conpty's agent keeps the loop alive after exit
});
