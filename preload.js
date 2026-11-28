const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("api", {
  get: () => ipcRenderer.invoke("get"),
  import: () => ipcRenderer.invoke("import"),
  importFiles: () => ipcRenderer.invoke("import-files"),
  direction: (a, b) => ipcRenderer.invoke("direction", a, b),
  movePage: (a, b, c, d) => ipcRenderer.invoke("move-page", a, b, c, d),
  language: (source) => ipcRenderer.invoke("language", source),
  queue: (a, b) => ipcRenderer.invoke("queue", a, b),
  pause: () => ipcRenderer.invoke("pause"),
  resume: () => ipcRenderer.invoke("resume"),
  settings: (x) => ipcRenderer.invoke("settings", x),
  engine: () => ipcRenderer.invoke("engine"),
  engineStatus: () => ipcRenderer.invoke("engine-status"),
  prepareModels: () => ipcRenderer.invoke("prepare-models"),
  onSetupProgress: (cb) => ipcRenderer.on("setup-progress", (_, text) => cb(text)),
  reviewLoad: (a, b, c) => ipcRenderer.invoke("review-load", a, b, c),
  reviewSave: (a, b, c, d, e) =>
    ipcRenderer.invoke("review-save", a, b, c, d, e),
  export: (a, b) => ipcRenderer.invoke("export", a, b),
  remove: (a) => ipcRenderer.invoke("remove", a),
  onState: (cb) => ipcRenderer.on("state", (_, s) => cb(s)),
});
