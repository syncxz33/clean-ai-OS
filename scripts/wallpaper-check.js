const assert = require('node:assert/strict');
const { mediaType, parseRange } = require('../main/wallpaper');

assert.equal(mediaType('image', 'C:\\Pictures\\Clouds.PNG'), 'image/png');
assert.equal(mediaType('video', 'C:\\Videos\\live.mp4'), 'video/mp4');
assert.equal(mediaType('video', 'C:\\Videos\\live.WebM'), 'video/webm');
assert.equal(mediaType('image', 'live.mp4'), null);
assert.equal(mediaType('image', 'picture.svg'), null);
assert.equal(mediaType('video', 'video.webm.exe'), null);
assert.equal(mediaType('__proto__', 'picture.png'), null);
assert.equal(mediaType('image', null), null);
assert.equal(parseRange(null, 100), null);
assert.deepEqual(parseRange('bytes=0-', 100), { start: 0, end: 99 });
assert.deepEqual(parseRange('bytes=12-20', 100), { start: 12, end: 20 });
assert.deepEqual(parseRange('bytes=90-1000', 100), { start: 90, end: 99 });
assert.deepEqual(parseRange('bytes=-5', 100), { start: 95, end: 99 });
assert.deepEqual(parseRange('bytes=-500', 100), { start: 0, end: 99 });
for (const invalid of ['bytes=100-', 'bytes=8-7', 'bytes=-0', 'bytes=-', 'bytes=1-2,5-6', 'items=0-5', 'bytes=1-9e5']) {
  assert.equal(parseRange(invalid, 100), false, invalid);
}
assert.equal(parseRange('bytes=0-', 0), false);
console.log('wallpaper media type and byte range checks passed');
