'use strict'
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('sayr', {
  rpc: (method, payload) => ipcRenderer.invoke('rpc', method, payload),
  info: () => ipcRenderer.invoke('app:info'),
  exportBackup: () => ipcRenderer.invoke('backup:export'),
  importBackup: () => ipcRenderer.invoke('backup:import'),
  exportCsv: (kind, rows) => ipcRenderer.invoke('csv:export', kind, rows),
  exportPdf: (name) => ipcRenderer.invoke('report:pdf', name),
  loadDemo: () => ipcRenderer.invoke('demo:load'),
  resetDemo: () => ipcRenderer.invoke('demo:reset'),
  platform: process.platform,
})
