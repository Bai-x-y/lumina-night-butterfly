const path = require('node:path');
const fs = require('node:fs');
const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const { startBridgeServer } = require('../dist/bridge.cjs');

let mainWindow = null;
let bridgeHandle = null;

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-gpu-rasterization');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
}

function resolveMusicDir(rootDir) {
  if (!app.isPackaged) {
    const devMusic = path.join(rootDir, 'music');
    fs.mkdirSync(devMusic, { recursive: true });
    return devMusic;
  }
  const exeMusic = path.join(path.dirname(app.getPath('exe')), 'music');
  try {
    fs.mkdirSync(exeMusic, { recursive: true });
    fs.accessSync(exeMusic, fs.constants.W_OK);
    return exeMusic;
  } catch (_) {
    const userMusic = path.join(app.getPath('userData'), 'music');
    fs.mkdirSync(userMusic, { recursive: true });
    return userMusic;
  }
}

function closeBridge() {
  if (bridgeHandle && bridgeHandle.server) {
    try {
      bridgeHandle.server.close();
    } catch (_) { /* ignore server close errors */ }
    bridgeHandle = null;
  }
}

async function createWindow() {
  const rootDir = app.getAppPath();
  const musicDir = resolveMusicDir(rootDir);
  const desiredPort = Number(process.env.LUMINA_PORT || 38230);

  bridgeHandle = await startBridgeServer({
    rootDir,
    musicDir,
    port: desiredPort,
    host: '127.0.0.1',
    fallbackRandomPort: true,
  });

  const win = new BrowserWindow({
    title: 'LUMINA — 暗夜蝶灵',
    width: 1366,
    height: 820,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#02060c',
    show: false,
    autoHideMenuBar: true,
    icon: path.join(rootDir, 'build', 'icon.png'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  mainWindow = win;
  win.setMenuBarVisibility(false);

  win.once('ready-to-show', () => {
    win.show();
    win.focus();
  });

  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11' || (input.alt && input.key === 'Enter')) {
      event.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    }
  });

  await win.loadURL(bridgeHandle.url);
}

app.whenReady().then(async () => {
  if (!gotLock) return;
  Menu.setApplicationMenu(null);
  try {
    await createWindow();
  } catch (err) {
    dialog.showErrorBox('LUMINA 启动失败', `无法启动本地游戏服务：${err && err.message ? err.message : String(err)}`);
    closeBridge();
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0 && gotLock) {
    createWindow().catch(() => {});
  }
});

app.on('before-quit', () => {
  closeBridge();
});

app.on('window-all-closed', () => {
  closeBridge();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
