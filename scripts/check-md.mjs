import assert from 'assert'; import fs from 'fs';
globalThis.document = { querySelector: () => 1 };
const src = fs.readFileSync(new URL('../renderer/lib/md.js', import.meta.url), 'utf8');
const { md } = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
assert.equal(md('# Hi <b>'), '<h1>Hi &lt;b&gt;</h1>');
assert.equal(md('- a\n- **b**'), '<ul><li>a</li><li><b>b</b></li></ul>');
assert.equal(md('```\n<x>\n```'), '<pre>&lt;x&gt;</pre>');
console.log('md ok');
