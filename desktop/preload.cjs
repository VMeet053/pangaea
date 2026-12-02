const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pangaeaDesktop', Object.freeze({
  openGoogleAccountCreation: () => ipcRenderer.invoke('desktop:google-account-creation'),
}));
