// Tiny JSON key/value store in the app's userData folder. Shared by every app for settings, notes, layout.
const fs = require('fs');
const path = require('path');

exports.register = ({ ipcMain, app }) => {
  const file = path.join(app.getPath('userData'), 'store.json');
  let data = {};
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* first run */ }

  let timer;
  const save = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
      fs.renameSync(tmp, file); // atomic swap so a crash mid-write can't wipe notes/settings
    }, 200);
  };

  ipcMain.handle('store:get', (_e, key, fallback = null) => (key in data ? data[key] : fallback));
  ipcMain.handle('store:set', (_e, key, value) => { data[key] = value; save(); return true; });
};
