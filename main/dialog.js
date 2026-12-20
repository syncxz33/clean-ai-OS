// Native dialogs: folder picker for adding workspaces.
exports.register = ({ ipcMain, getWindow }) => {
  const { dialog } = require('electron');
  ipcMain.handle('dialog:pickFolder', async (_e, title = 'Choose a folder') => {
    const r = await dialog.showOpenDialog(getWindow(), { title: String(title), properties: ['openDirectory'] });
    return r.canceled ? null : r.filePaths[0] || null;
  });
  ipcMain.handle('dialog:pickExecutable', async () => {
    const result = await dialog.showOpenDialog(getWindow(), {
      title: 'Choose a local AI executable',
      properties: ['openFile'],
      filters: [{ name: 'Windows executable', extensions: ['exe'] }],
    });
    return result.canceled ? null : result.filePaths[0] || null;
  });
};
