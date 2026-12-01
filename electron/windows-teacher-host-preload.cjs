'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('teacherAdmin', {
  action: input => ipcRenderer.invoke('windows-teacher-host:action', input),
});
