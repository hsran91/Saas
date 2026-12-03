const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("emarDesktop", {
  saveSetup: (mongodbUri) => ipcRenderer.invoke("setup-save", mongodbUri)
});
