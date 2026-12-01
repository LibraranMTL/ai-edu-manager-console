{
  const teacherConnectionElectron = require('electron');
  teacherConnectionElectron.contextBridge.exposeInMainWorld('windowsTeacherConnection', {
    action: input => teacherConnectionElectron.ipcRenderer.invoke('windows-teacher-host:action', input),
  });
}
