/**
 * Secure preload — minimal diagnostics IPC only. No Node in renderer.
 */
"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("rickDesktop", {
  onStatus(cb) {
    if (typeof cb !== "function") return () => {};
    const handler = (_e, payload) => cb(payload);
    ipcRenderer.on("rick-desktop:status", handler);
    return () => ipcRenderer.removeListener("rick-desktop:status", handler);
  },
  getDiagnostics() {
    return ipcRenderer.invoke("rick-desktop:get-diagnostics");
  },
  copyDiagnostics() {
    return ipcRenderer.invoke("rick-desktop:copy-diagnostics");
  },
});
