// The only bridge between the UI and the main process: os.invoke(channel, ...args) and os.on(channel, cb).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('os', {
  invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),
  on: (channel, cb) => {
    const fn = (_e, ...args) => cb(...args);
    ipcRenderer.on(channel, fn);
    return () => ipcRenderer.removeListener(channel, fn);
  },
  platform: process.platform,
  home: require('os').homedir(),
});
