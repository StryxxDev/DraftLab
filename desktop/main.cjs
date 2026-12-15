'use strict';

const path = require('node:path');
const { app, BrowserWindow, dialog, protocol, session, shell } = require('electron');
const { isSafeExternalUrl } = require('./security.cjs');
const { isAppNavigation, registerAppProtocol, registerAppScheme } = require('./app-protocol.cjs');

const UI_DIRECTORY = app.isPackaged
  ? path.join(__dirname, 'mobile')
  : path.resolve(__dirname, '../mobile');
const APP_PAGE = 'app://draftlab/index.html';
registerAppScheme(protocol);

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 840,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#14161f',
    title: 'DraftLab',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      devTools: !app.isPackaged
    }
  });

  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (isAppNavigation(url)) return;
    event.preventDefault();
    if (isSafeExternalUrl(url)) void shell.openExternal(url);
  });

  void win.loadFile(APP_PAGE);
  return win;
}

app.setAppUserModelId('com.draftlab.desktop');

app.whenReady().then(() => {
  registerAppProtocol(protocol, UI_DIRECTORY);
  session.defaultSession.on('will-download', (_event, item) => {
    item.pause();
    const suggestedName = path.basename(item.getFilename()) || 'download';
    const owner = BrowserWindow.getFocusedWindow();
    const options = {
      title: 'Salvar arquivo do DraftLab',
      defaultPath: path.join(app.getPath('downloads'), suggestedName),
      buttonLabel: 'Salvar'
    };
    const saveDialog = owner
      ? dialog.showSaveDialog(owner, options)
      : dialog.showSaveDialog(options);

    void saveDialog.then(({ canceled, filePath }) => {
      if (canceled || !filePath) {
        item.cancel();
        return;
      }
      item.setSavePath(filePath);
      item.once('done', (_downloadEvent, state) => {
        if (state !== 'completed' && state !== 'cancelled') {
          dialog.showErrorBox('Falha no download', 'Não foi possível salvar o arquivo. Verifique as permissões e o espaço disponível.');
        }
      });
      item.resume();
    }).catch(() => item.cancel());
  });

  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
