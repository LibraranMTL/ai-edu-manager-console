'use strict';

const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const { createHash } = require('node:crypto');
const { BrowserWindow, ipcMain, safeStorage } = require('electron');
const { createTeacherService, atomicJson } = require('./windows-teacher-service.cjs');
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
        if(section==='academics-growth')return options.academics(studentId, new URL(req.url,'https://education-teacher.local').searchParams);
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
        if (section === 'archive-file' || section === 'archives' && item) await options.archiveFile(req, captured, studentId, query);
        else if (section === 'archives') await options.archives(req, captured, studentId);
        else if (section === 'growth') await options.growth(req, captured, studentId);
        else if (section === 'project-files') await options.projectFiles(req, captured, projectId);
        else if (section === 'project-file') await options.projectFile(req, captured, projectId, query);
        else if (section === 'project-report') await options.projectReport(req, captured, projectId, studentId);
        else if (section === 'growth-weeks' || section === 'growth-image') await options.weeklyGrowth(req, captured, item || '', studentId);
        else if (['guidance', 'topics', 'competitions'].includes(section)) await options.planning(req, captured, section, studentId);

        const fallback = section === 'growth-image' && status === 409 ? '周图已更新，请刷新后重试。' : '所选资料暂不可读取。';
        if (status >= 400 || !response || response.ok === false) throw Object.assign(Error(fallback), {
          status: status >= 400 ? status : 500, code: response?.code || 'READ_FAILED',
        });
        if (section === 'archives' && !item || section === 'project-files') {
          return { ok: true, files: (response.files || []).filter(file => typeof file.path === 'string' && file.path)
            .map(({ name, title, path }) => ({ name: name || title || path, path })) };
        }
        if (section === 'growth') return { ok: true, growth: response };
        if (section === 'growth-image') {
          const imageBase64 = String(response.imageBase64 || '');
          const bytes = Buffer.from(imageBase64, 'base64');
          if (response.mimeType !== 'image/png' || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
              response.sha256 && createHash('sha256').update(bytes).digest('hex') !== response.sha256.toLowerCase()) {
            throw Object.assign(Error('主机暂未生成可查看的周增长图。'), { status: 409, code: 'WEEKLY_IMAGE_UNAVAILABLE' });
          }
          return { ok: true, imageBase64, week: response.week, generatedAt: response.generatedAt, mimeType: 'image/png' };
        }
        if (section === 'growth-weeks') return { ok: true, weeks: response.weeks, currentWeek: response.currentWeek };
        if (['guidance', 'topics', 'competitions'].includes(section)) return { ok: true, current: response.current,
          needsRefresh: response.needsRefresh, configurationWarning: response.configurationWarning };
        return { ok: true, content: response.content || '', ...(section === 'project-report' ?
          { status: response.status, updatedAt: response.updatedAt } : {}) };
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
      query.searchParams.set('sourceType', target.sourceType);
      for(const key of ['domainIntent','intakeProbe'])if(url.searchParams.has(key))query.searchParams.set(key,url.searchParams.get(key));
      try {
        if (req.method === 'GET') return await options.receipt(req, res, query);
        if (target.projectId) return await options.uploadProject(req, res, target.projectId, query);
        return await options.uploadStudent(req, res, target.studentId, query);
      } finally { contexts.delete(req); }
    },
  });

  function interfaces() {
    return Object.values(os.networkInterfaces()).flat().filter(i => i?.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.'))
      .map(i => 'https://' + i.address + ':' + service.snapshot().port);
  }

  function status() { return { ...service.snapshot(), addresses: [...new Set(interfaces())] }; }

  ipcMain.handle('windows-teacher-host:action', async (event, input) => {
    const owners = [window, options.mainWindow?.()].filter(item => item && !item.isDestroyed());
    const trusted = [pathToFileURL(path.join(__dirname, 'windows-teacher-host.html')).href,
      pathToFileURL(path.join(__dirname, '..', 'dist', 'index.html')).href];
    if (!owners.some(item => event.sender === item.webContents && event.senderFrame === item.webContents.mainFrame)
        || !trusted.includes(event.senderFrame?.url)) throw Error('无权操作。');
    switch (input.action) {
      case 'start':
        await service.start();
        atomicJson(prefs, { enabled: true });
        break;
      case 'stop':
        atomicJson(prefs, { enabled: false });
        await service.stop();
        break;
      case 'issue-code':
        await service.start();
        atomicJson(prefs, { enabled: true });
        service.issueCode(input);
        break;
      case 'cancel-code':
        service.cancelCode();
        break;
      case 'update':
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
  return { authContext: request => contexts.get(request), devices: () => service.snapshot().devices, open };
}

module.exports = { attachWindowsTeacherHost };
