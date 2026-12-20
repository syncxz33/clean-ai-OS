// Serves the explicitly selected wallpaper or a saved personal preset.
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const { Readable } = require('stream');

const SCHEME = 'synx-wallpaper';
const FORMATS = {
  image: { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp' },
  video: { mp4: 'video/mp4', webm: 'video/webm' },
};
const NATIVE = { mode: 'native' };

function mediaType(mode, filename) {
  if (typeof filename !== 'string' || !Object.hasOwn(FORMATS, mode)) return null;
  const ext = path.extname(filename).slice(1).toLowerCase();
  return Object.hasOwn(FORMATS[mode], ext) ? FORMATS[mode][ext] : null;
}

// Chromium may request any single byte range while decoding or seeking a video.
function parseRange(header, size) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header);
  if (!match || (!match[1] && !match[2]) || !size) return false;
  if (!match[1]) {
    const length = Number(match[2]);
    if (!Number.isSafeInteger(length) || length <= 0) return false;
    return { start: Math.max(0, size - length), end: size - 1 };
  }
  const start = Number(match[1]);
  const end = match[2] ? Number(match[2]) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= size || end < start) return false;
  return { start, end: Math.min(end, size - 1) };
}

exports.SCHEME = SCHEME;
exports.mediaType = mediaType;
exports.parseRange = parseRange;

exports.register = ({ ipcMain, app, getWindow }) => {
  const { dialog, protocol } = require('electron');
  const configFile = path.join(app.getPath('userData'), 'wallpaper.json');
  const presetFile = path.join(app.getPath('userData'), 'wallpapers', 'main-monitor.mp4');
  const savedPreset = () => {
    try {
      const filename = fs.realpathSync(presetFile);
      const stat = fs.statSync(filename);
      if (stat.isFile() && stat.size > 0) return { id: 'saved', label: 'Saved video', mode: 'video', path: filename };
    } catch { /* this profile has no saved wallpaper video */ }
    return null;
  };
  let selected = NATIVE;
  let token = randomUUID();
  try {
    const saved = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    if (mediaType(saved.mode, saved.path) && path.isAbsolute(saved.path)) selected = saved;
  } catch {
    const preset = savedPreset();
    if (preset) selected = { mode: preset.mode, path: preset.path };
  }

  // The URL is an unguessable identifier for the current selection, never a filesystem path.
  const mediaURL = () => `${SCHEME}://media/${token}`;
  const readSelected = async () => {
    if (selected.mode === 'native') return NATIVE;
    const { mode, path: filename } = selected;
    const preset = savedPreset();
    const isPreset = preset?.path === filename;
    const state = { mode, name: isPreset ? `${preset.label} · saved wallpaper` : path.basename(filename), path: filename, url: mediaURL(), ...(isPreset ? { preset: preset.id } : {}) };
    try {
      const real = await fs.promises.realpath(filename);
      const stat = await fs.promises.stat(real);
      if (real !== filename || !stat.isFile() || stat.size === 0) throw new Error('Unavailable');
      return state;
    } catch {
      return { ...state, url: null, error: 'Wallpaper file is missing or unavailable.' };
    }
  };

  // Persist before changing the served file, so a save failure leaves the active wallpaper intact.
  const save = (next) => {
    fs.mkdirSync(path.dirname(configFile), { recursive: true });
    const tmp = configFile + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2));
    fs.renameSync(tmp, configFile);
    selected = next;
    token = randomUUID();
  };

  ipcMain.handle('wallpaper:get', readSelected);
  ipcMain.handle('wallpaper:presets', () => {
    const preset = savedPreset();
    return preset ? [{ id: preset.id, label: preset.label, mode: preset.mode }] : [];
  });
  ipcMain.handle('wallpaper:use-preset', async (_event, id) => {
    const preset = savedPreset();
    if (!preset || preset.id !== id) throw new Error('Saved wallpaper is unavailable.');
    save({ mode: preset.mode, path: preset.path });
    return readSelected();
  });
  ipcMain.handle('wallpaper:pick', async (_event, mode) => {
    if (!Object.hasOwn(FORMATS, mode)) throw new Error('Unsupported wallpaper format');
    const result = await dialog.showOpenDialog(getWindow(), {
      title: mode === 'image' ? 'Choose a wallpaper image' : 'Choose a live wallpaper video',
      properties: ['openFile'],
      filters: [{ name: mode === 'image' ? 'Pictures' : 'Videos', extensions: Object.keys(FORMATS[mode]) }],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    const filename = await fs.promises.realpath(result.filePaths[0]);
    const stat = await fs.promises.stat(filename);
    if (!mediaType(mode, filename) || !stat.isFile() || !stat.size) throw new Error('Unsupported or empty wallpaper file');
    save({ mode, path: filename });
    return readSelected();
  });
  ipcMain.handle('wallpaper:clear', () => { save(NATIVE); return NATIVE; });

  protocol.handle(SCHEME, async (request) => {
    if (request.url !== mediaURL() || selected.mode === 'native') return new Response(null, { status: 404 });
    if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 });
    const { mode, path: filename } = selected;
    let handle;
    try {
      const real = await fs.promises.realpath(filename);
      if (real !== filename) return new Response(null, { status: 404 });
      handle = await fs.promises.open(real, 'r');
      const stat = await handle.stat();
      if (!stat.isFile() || !stat.size) throw new Error('Unavailable');
      const { size } = stat;
      const range = parseRange(request.headers.get('range'), size);
      const headers = {
        'Content-Type': mediaType(mode, filename),
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      };
      if (range === false) {
        await handle.close();
        return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${size}` } });
      }
      const status = range ? 206 : 200;
      if (range) headers['Content-Range'] = `bytes ${range.start}-${range.end}/${size}`;
      headers['Content-Length'] = String(range ? range.end - range.start + 1 : size);
      if (request.method === 'HEAD') {
        await handle.close();
        return new Response(null, { status, headers });
      }
      // Stream from disk rather than loading potentially large live wallpapers into memory.
      const stream = handle.createReadStream(range || {});
      const body = Readable.toWeb(stream, { strategy: { highWaterMark: 64 * 1024, size: (chunk) => chunk.byteLength } });
      return new Response(body, { status, headers });
    } catch {
      if (handle) await handle.close().catch(() => {});
      return new Response(null, { status: 404 });
    }
  });
};
