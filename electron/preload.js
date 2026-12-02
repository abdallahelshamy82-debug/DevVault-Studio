const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("devvaultElectron", {
  isElectron: true,
  minimize: () => ipcRenderer.invoke("window:minimize"),
  toggleMaximize: () => ipcRenderer.invoke("window:toggle-maximize"),
  close: () => ipcRenderer.invoke("window:close"),
  isMaximized: () => ipcRenderer.invoke("window:is-maximized"),
  getAppInfo: () => ipcRenderer.invoke("app:get-info"),
  saveFile: (payload) => ipcRenderer.invoke("app:save-file", payload),
  checkForUpdate: () => ipcRenderer.invoke("app:check-update"),
  installUpdate: (downloadUrl) => ipcRenderer.invoke("app:install-update", downloadUrl),
  onMaximizedChange: (callback) => {
    const listener = (_event, isMaximized) => callback(isMaximized);
    ipcRenderer.on("window:maximized-change", listener);
    return () => {
      ipcRenderer.removeListener("window:maximized-change", listener);
    };
  },
});
