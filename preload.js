const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  setPinned: (value) => ipcRenderer.send('pin:set', value),
  flash: (value) => ipcRenderer.send('flash:set', value),
  setTheme: (light) => ipcRenderer.send('theme:set', light),
  dragStart: () => ipcRenderer.send('drag:start'),
  dragEnd: () => ipcRenderer.send('drag:end'),
  win: (action) => ipcRenderer.send('win:action', action),
  onState: (callback) => ipcRenderer.on('win:state', (_event, state) => callback(state)),
});
