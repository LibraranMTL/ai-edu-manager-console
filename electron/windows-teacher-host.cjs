'use strict';

const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { BrowserWindow, clipboard, ipcMain, safeStorage } = require('electron');
const { createTeacherService, atomicJson } = require('./windows-teacher-service.cjs');
const { endpoint } = require('./windows-teacher-tls.cjs');
const { CAPABILITIES } = require('./agent-capability-contract.cjs');

function attachWindowsTeacherHost(options) {
  const contexts = new WeakMap();
  const prefs = path.join(options.root, 'enabled.json');
  let window;
  const service = createTeacherService({
    ...options,
    protect: value => {
      if (!safeStorage.isEncryptionAvailable()) throw Error('Windows 安全存储不可用。');
      return safeStorage.encryptString(value).toString('base64');
    },
    unprotect: value => safeStorage.decryptString(Buffer.from(value, 'base64')),
    query(studentId, name, input, allowedProjectIds) {
      return options.invoke({ authContext: { type: 'agent_grant', allowedStudentIds: [studentId],
        allowedProjectIds, capabilities: [CAPABILITIES[name].permission] } }, name, { ...input, studentId });
    },
    async read(req, studentId, section, item, projectId, allowedStudentIds, deviceId) {
      contexts.set(req, { type: 'device', deviceRole: 'windows_teacher', deviceId, terminalMode: 'personal', allowedStudentIds });
      try {
        if (section === 'reports') {
          const name = item ? 'report.read' : 'report.list';
          const route = new URL(req.url, 'https://education-teacher.local');
          const offset = route.searchParams.has('offset') ? Number(route.searchParams.get('offset')) : undefined;
          const contentHash = route.searchParams.get('contentHash') || undefined;
          return options.invoke({ authContext: { type: 'agent_grant', allowedStudentIds: [studentId],
            allowedProjectIds: [], capabilities: ['report:read'] } }, name, { studentId, ...(item ? { reportId: item, limit: 65536, ...(offset === undefined ? {} : { offset, contentHash }) } : {}) });
        }
        const query = new URL('https://education-teacher.local/read');
        if (item) query.searchParams.set('path', item);
        let status = 200;
        let response;
        const captured = {
          writeHead(code) { status = code; return this; },
          setHeader() {},
          end(body) { response = JSON.parse(body); },
        };
        if (section === 'archives') {
          if (item) await options.archiveFile(req, captured, studentId, query);
          else await options.archives(req, captured, studentId);
        }
        if (section === 'growth') await options.growth(req, captured, studentId);
        if (section === 'project-files') await options.projectFiles(req, captured, projectId);
        if (section === 'project-file') await options.projectFile(req, captured, projectId, query);
        if (status >= 400 || !response) throw Object.assign(Error('所选资料暂不可读取。'), { status: status >= 400 ? status : 500, code: 'READ_FAILED' });
        if (section === 'archives' || section === 'project-files') {
          return { ok: true, files: (response.files || []).map(({ name, title, path }) => ({ name: name || title || path, path })) };
        }
        if (section === 'growth') return { ok: true, summary: response.summary || response.markdown || response };
        return { ok: true, content: response.content || '' };
      } finally { contexts.delete(req); }
    },
    async upload(req, res, url, target) {
      contexts.set(req, { type: 'device', deviceRole: 'windows_teacher', deviceId: target.deviceId,
        terminalMode: 'personal', allowedStudentIds: target.allowedStudentIds });
      const query = new URL('https://education-teacher.local/upload');
      query.searchParams.set('filename', target.filename);
      query.searchParams.set('uploadId', target.uploadId);
      query.searchParams.set('studentId', target.studentId);
      query.searchParams.set('targetType', target.projectId ? 'project' : 'student');
      query.searchParams.set('targetId', target.projectId || target.studentId);
      query.searchParams.set('sourceType', 'windows_teacher_terminal');
      try {
        if (req.method === 'GET') return await options.receipt(req, res, query);
        if (target.projectId) return await options.uploadProject(req, res, target.projectId, query);
        return await options.uploadStudent(req, res, target.studentId, query);
      } finally { contexts.delete(req); }
    },
  });

  function interfaces() {
    return Object.values(os.networkInterfaces()).flat().filter(i => i?.family === 'IPv4' && !i.internal)
      .map(i => 'https://' + i.address + ':' + service.snapshot().port);
  }

  function status() { return { ...service.snapshot(), addresses: [...new Set(interfaces())] }; }

  ipcMain.handle('windows-teacher-host:action', async (event, input) => {
    if (!window || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) throw Error('无权操作。');
    switch (input.action) {
      case 'start':
        await service.start();
        atomicJson(prefs, { enabled: true });
        break;
      case 'stop':
        atomicJson(prefs, { enabled: false });
        await service.stop();
        break;
      case 'invite': {
        const address = endpoint(input.address);
        if (!interfaces().includes(address)) throw Error('请选择主机当前的网络地址。');
        const invite = service.makeInvite(address);
        clipboard.writeText(JSON.stringify(invite));
        return { copied: true, ...status() };
      }
      case 'update':
        if (input.revoke !== true && !options.canApprove(service.snapshot().devices.filter(item => item.status === 'active').length,
          service.snapshot().devices.find(item => item.id === input.id)?.status === 'active')) throw Error('当前许可证无法授权更多设备。');
        service.update(input.id, input);
        break;
      case 'get': break;
      default: throw Error('未知操作。');
    }
    return status();
  });

  if (options.autoStart) {
    void options.app.whenReady().then(async () => {
      if (fs.existsSync(prefs) && JSON.parse(fs.readFileSync(prefs, 'utf8')).enabled) await service.start();
    }).catch(error => console.warn('Windows 教师服务未启动：', error.code || error.message));
  }
  options.app.on('will-quit', () => { void service.stop(); });
  function open() {
      if (window && !window.isDestroyed()) { window.focus(); return; }
      window = new BrowserWindow({ title: 'Windows 教师设备管理', width: 760, height: 720, autoHideMenuBar: true,
        webPreferences: { preload: path.join(__dirname, 'windows-teacher-host-preload.cjs'), sandbox: true, contextIsolation: true } });
      window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      window.webContents.on('will-navigate', e => e.preventDefault());
      window.on('closed', () => { window = undefined; });
      void window.loadFile(path.join(__dirname, 'windows-teacher-host.html'));
  }
  if (options.openAtStartup) void options.app.whenReady().then(open);
  return { authContext: request => contexts.get(request), open };
}

module.exports = { attachWindowsTeacherHost };
