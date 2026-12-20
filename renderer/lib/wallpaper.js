// One wallpaper media element for the entire shell, regardless of which app is open.
let wallpaper = { mode: 'native', status: 'native' };
let layer;
let version = 0;
let stopMedia = () => {};
const listeners = new Set();

export function getWallpaperState() { return wallpaper; }
export function subscribeWallpaper(callback) {
  listeners.add(callback);
  callback(wallpaper);
  return () => listeners.delete(callback);
}

function publish(next) {
  wallpaper = next;
  for (const listener of listeners) listener(wallpaper);
}

function applyWallpaper(selection) {
  // Stop decoding the old wallpaper and ignore any pending callbacks from it.
  stopMedia();
  const current = ++version;
  if (selection.mode === 'native') {
    publish({ ...selection, status: 'native' });
    return;
  }
  if (!selection.url) {
    publish({ ...selection, status: 'fallback' });
    return;
  }

  const video = selection.mode === 'video';
  const media = document.createElement(video ? 'video' : 'img');
  let timeout;
  let ready = false;
  const readinessEvent = video ? 'loadeddata' : 'load';
  const dispose = () => {
    clearTimeout(timeout);
    media.removeEventListener('error', failed);
    media.removeEventListener(readinessEvent, loaded);
    document.removeEventListener('visibilitychange', onVisibility);
    media.remove();
    if (video) media.pause();
    media.removeAttribute('src');
    if (video) media.load();
  };
  const failed = () => {
    if (current !== version) return;
    version++;
    dispose();
    stopMedia = () => {};
    publish({ ...selection, status: 'fallback', error: 'Wallpaper could not be played or opened.' });
  };
  const loaded = () => {
    if (current !== version) return;
    clearTimeout(timeout);
    ready = true;
    media.hidden = false;
    publish({ ...selection, status: 'ready' });
  };
  // Chromium can pause media when the window is fully occluded or minimized.
  // Resume when the wallpaper is visible again and defer the loading timeout while hidden.
  const onVisibility = () => {
    clearTimeout(timeout);
    if (current !== version || document.visibilityState === 'hidden') return;
    if (!ready) timeout = setTimeout(failed, 15000);
    if (video && media.paused) {
      media.play().catch((error) => {
        if (error.name !== 'AbortError' && document.visibilityState === 'visible') failed();
      });
    }
  };
  media.hidden = true;
  if (video) {
    media.muted = true;
    media.defaultMuted = true;
    media.loop = true;
    media.autoplay = true;
    media.playsInline = true;
  } else {
    media.alt = '';
    media.decoding = 'async';
  }
  media.addEventListener('error', failed);
  media.addEventListener(readinessEvent, loaded);
  document.addEventListener('visibilitychange', onVisibility);
  stopMedia = dispose;
  layer.replaceChildren(media);
  publish({ ...selection, status: 'loading' });
  media.src = selection.url;
  onVisibility();
}

export async function initWallpaper() {
  layer = document.getElementById('wallpaper');
  if (!layer) return;
  const startingVersion = version;
  try {
    const saved = await window.os.invoke('wallpaper:get');
    if (startingVersion === version) applyWallpaper(saved);
  } catch {
    if (startingVersion === version) applyWallpaper({ mode: 'native' });
  }
}

export async function chooseWallpaper(mode) {
  const selection = await window.os.invoke('wallpaper:pick', mode);
  if (selection) applyWallpaper(selection);
  return selection;
}

export async function chooseWallpaperPreset(id) {
  applyWallpaper(await window.os.invoke('wallpaper:use-preset', id));
}

export async function clearWallpaper() {
  applyWallpaper(await window.os.invoke('wallpaper:clear'));
}
