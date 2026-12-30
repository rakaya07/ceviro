const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('api', {
  call: async (ch, ...a) => {
    const r = await ipcRenderer.invoke(ch, ...a);
    if (r.error) throw new Error(r.error);
    return r.ok;
  },
  on: (ch, fn) => { if (['files', 'frames', 'link', 'v:install', 'v:progress'].includes(ch)) ipcRenderer.on(ch, (_e, d) => fn(d)); },
  pathOf: (f) => webUtils.getPathForFile(f),
});
