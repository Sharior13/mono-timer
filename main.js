const { app, BrowserWindow, Menu, ipcMain, nativeTheme, screen } = require('electron');
const path = require('path');
const fs = require('fs');

// Dark native title bar and scrollbars on Windows and Linux.
nativeTheme.themeSource = 'dark';

const stateFile = () => path.join(app.getPath('userData'), 'window-state.json');

function loadBounds() {
  try {
    const b = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    const visible = screen.getAllDisplays().some(({ workArea: w }) =>
      b.x < w.x + w.width && b.x + b.width > w.x &&
      b.y < w.y + w.height && b.y + b.height > w.y
    );
    // Ignore a saved position if its monitor is gone.
    return visible ? b : { width: b.width, height: b.height };
  } catch {
    return null;
  }
}

function createWindow() {
  const saved = loadBounds();

  const win = new BrowserWindow({
    width: saved?.width ?? 560,
    height: saved?.height ?? 440,
    x: saved?.x,
    y: saved?.y,
    minWidth: 200,
    minHeight: 110,
    backgroundColor: '#000000',
    title: 'Timer',
    show: false,
    frame: false, // no native title bar; the app draws its own controls
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      // Keep timers accurate when the window is hidden or minimized.
      backgroundThrottling: false,
    },
  });

  win.once('ready-to-show', () => win.show());
  win.loadFile('index.html');

  let timeout;
  const persist = () => {
    clearTimeout(timeout);
    timeout = setTimeout(() => {
      if (win.isDestroyed()) return;
      try { fs.writeFileSync(stateFile(), JSON.stringify(win.getNormalBounds())); } catch {}
    }, 400);
  };
  win.on('resize', persist);
  win.on('move', persist);
  win.on('focus', () => win.flashFrame(false));
  win.on('closed', stopDrag);

  const sendState = () => win.webContents.send('win:state', { fullscreen: win.isFullScreen() });
  win.on('enter-full-screen', () => { applyPin(win); sendState(); });
  win.on('leave-full-screen', () => { applyPin(win); sendState(); });
  win.on('maximize', () => applyPin(win));
  win.on('unmaximize', () => applyPin(win));
}

// Dragging is done by hand so that clicking the digits still works.
let dragTimer = null;
const stopDrag = () => { clearInterval(dragTimer); dragTimer = null; };

ipcMain.on('drag:start', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isMaximized() || win.isFullScreen()) return;
  stopDrag();
  const start = screen.getCursorScreenPoint();
  const b = win.getBounds();
  dragTimer = setInterval(() => {
    if (win.isDestroyed()) return stopDrag();
    const p = screen.getCursorScreenPoint();
    // Passing width and height every time avoids resize drift on scaled displays.
    win.setBounds({ x: b.x + p.x - start.x, y: b.y + p.y - start.y, width: b.width, height: b.height });
  }, 8);
});
ipcMain.on('drag:end', stopDrag);

ipcMain.on('win:action', (event, action) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) return;
  if (action === 'minimize') win.minimize();
  else if (action === 'fullscreen') win.setFullScreen(!win.isFullScreen());
  else if (action === 'close') win.close();
});

ipcMain.on('theme:set', (event, light) => {
  nativeTheme.themeSource = light ? 'light' : 'dark';
  BrowserWindow.fromWebContents(event.sender)?.setBackgroundColor(light ? '#ffffff' : '#000000');
});

// Pinning is the user's choice, but it only takes effect while the window is
// neither maximized nor full screen. Leaving full screen restores it.
let pinned = false;

function applyPin(win) {
  if (win.isDestroyed()) return;
  win.setAlwaysOnTop(pinned && !win.isFullScreen() && !win.isMaximized(), 'floating');
}

ipcMain.on('pin:set', (event, value) => {
  pinned = Boolean(value);
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win) applyPin(win);
});

ipcMain.on('flash:set', (event, value) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) return;
  win.flashFrame(Boolean(value) && !win.isFocused());
});

app.whenReady().then(() => {
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
