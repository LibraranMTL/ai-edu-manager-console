'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('teacherTerminal', {
  action: input => ipcRenderer.invoke('windows-teacher:action', input),
});
