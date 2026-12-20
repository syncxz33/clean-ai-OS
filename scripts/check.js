// `npm run check`: runs every area's self-check script; exits non-zero if any fails.
const { execFileSync } = require('child_process');
const path = require('path');

const checks = ['pty-check.js', 'usage-check.js', 'agents-check.js', 'check-system.js', 'check-md.mjs', 'wallpaper-check.js', 'workflow-runner-check.js', 'workflows-check.js', 'brain-check.js', 'hub-check.js'];
let failed = 0;
for (const f of checks) {
  try {
    execFileSync(process.execPath, [path.join(__dirname, f)], { stdio: 'pipe', timeout: 60000 });
    console.log(`ok    ${f}`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${f}\n${String(e.stdout || '')}${String(e.stderr || e.message)}`);
  }
}
process.exit(failed ? 1 : 0);
