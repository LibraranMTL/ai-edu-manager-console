'use strict';

const { app, BrowserWindow, ipcMain, safeStorage, dialog, shell, desktopCapturer } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const dgram = require('node:dgram');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const readline = require('node:readline');
const { pairingClient, CODE } = require('./windows-teacher-pair-code.cjs');
const { callHost, callPairHandshake, endpoint, PORT } = require('./windows-teacher-tls.cjs');
const { createTeacherCollection } = require('./windows-teacher-collection.cjs');
const { atomicJson, PREFIX, DISCOVER, WORKSPACE_READS } = require('./windows-teacher-service.cjs');
const { lanDiscoveryBroadcastTargets } = require('./lan-discovery.cjs');
const { manage } = require('./windows-teacher-agent-install.cjs');
const { stageTerminalUpload, readTerminalUploadQueue, writeTerminalUploadQueue, verifyTerminalStagedCopy,
  terminalUploadAcknowledgement, publicTerminalUploadQueue } = require('./terminal-upload.cjs');

app.setName('AI Education Teacher Terminal');
const isolated = app.commandLine.getSwitchValue('user-data-dir');
if (isolated) {
  if (!path.isAbsolute(isolated) || isolated === path.parse(isolated).root) throw Error('隔离目录无效。');
  app.setPath('userData', isolated);
}
const providers = ['codex', 'workbuddy'];
let window, localServer, localToken, draining;
const root = () => app.getPath('userData');
const configFile = () => path.join(root(), 'connection.json');
const queueFile = () => path.join(root(), 'uploads.json');
const mcpRoot = () => path.join(root(), 'mcp');
const providerFile = provider => path.join(mcpRoot(), provider + '.json');
const readConfig = () => fs.existsSync(configFile()) ? JSON.parse(fs.readFileSync(configFile(), 'utf8')) : null;
const save = value => atomicJson(configFile(), value);
const publicConfig = value => value ? { address: value.address, hostId: value.hostId, deviceId: value.deviceId } : null;

function encrypted(value) {
  if (!safeStorage.isEncryptionAvailable()) throw Error('Windows 安全存储不可用。');
  return safeStorage.encryptString(value).toString('base64');
}
function host(value = readConfig()) {
  if (!value) throw Error('请先配对主机。');
  return { address: value.address, cert: value.cert, token: safeStorage.decryptString(Buffer.from(value.credential, 'base64')) };
}
function assertIdentity(config, status) {
  if (status.protocol !== 1 || status.hostId !== config.hostId) throw Error('地址指向另一台主机，请重新配对。');
  return status;
}
function statusFor(config) {
  return callHost(host(config), PREFIX + '/status', { timeoutMs: 5000 }).then(result => assertIdentity(config, result));
}
function localOptions(provider) {
  if (!providers.includes(provider)) throw Error('未知 Agent。');
  return { home: os.homedir(), provider, root: mcpRoot(), command: process.execPath, codexHome: process.env.CODEX_HOME };
}
function installers() {
  return Object.fromEntries(providers.map(provider => {
    try { return [provider, manage(localOptions(provider), 'inspect')]; }
    catch (error) { return [provider, { error: error.message }]; }
  }));
}

async function discover() {
  const socket = dgram.createSocket('udp4');
  const hosts = new Map();
  return new Promise((resolve, reject) => {
    const end = setTimeout(() => {
      socket.close();
      resolve([...hosts.values()]);
    }, 1400);
    socket.on('error', error => { clearTimeout(end); socket.close(); reject(error); });
    socket.on('message', (chunk, peer) => {
      try {
        const item = JSON.parse(chunk);
        if (item.type !== DISCOVER || !Number.isInteger(item.port) || item.port < 1 || item.port > 65535 || typeof item.hostId !== 'string') return;
        const url = 'https://' + peer.address + ':' + item.port;
        if (!hosts.has(item.hostId)) hosts.set(item.hostId, { name: String(item.hostName || '').slice(0, 80), address: url, hostId: item.hostId });
      } catch {}
    });
    socket.bind(0, '0.0.0.0', () => {
      socket.setBroadcast(true);
      for (const target of lanDiscoveryBroadcastTargets()) socket.send(DISCOVER, PORT, target, () => {});
    });
  });
}

async function probeLegacy(address) {
  const url = new URL(endpoint(address));
  url.protocol = 'http:';
  url.port = '18777';
  url.pathname = '/api/health';
  try {
    const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(2400) });
    const data = await res.json();
    return data.ok === true && typeof data.hostId === 'string' && typeof data.version === 'string';
  } catch { return false; }
}

async function connect(input) {
  const code = String(input.code || '').trim();
  if (!CODE.test(code)) throw Error('请输入主机显示的六位配对码。');
  if (draining) throw Error('请等当前上传结束后重新配对。');
  let address = String(input.address || '').trim();
  if (!address) {
    const candidates = await discover();
    if (candidates.length !== 1) throw Error(candidates.length ? '发现多台主机，请选择要连接的主机。' : '未发现附近主机，请输入主机地址。');
    address = candidates[0].address;
  }
  address = endpoint(address);
  let challenge;
  try { challenge = await callPairHandshake(address, 'start', {}); }
  catch (error) {
    if (error.status === 401 || error.status === 410) throw Error('此主机还不支持六位配对码，请升级配套主机。');
    if ((!error.status || error.status === 404) && await probeLegacy(address)) {
      throw Error('请在配套主机启动教师服务并生成配对码。若主机只支持旧邀请，请升级配套主机。');
    }
    throw error;
  }

  const exchange = pairingClient(code, challenge);
  const confirmation = await callPairHandshake(address, 'prove', exchange.proof);
  const claim = exchange.confirm(confirmation);
  const connection = { address, cert: challenge.cert, hostId: challenge.hostId };
  assertIdentity(connection, await callHost(connection, PREFIX + '/health', { timeoutMs: 6000 }));
  await stopMcp();
  const old = readConfig();
  const sameHost = old?.hostId === connection.hostId && old.cert === connection.cert;
  let token = sameHost ? host(old).token : crypto.randomBytes(32).toString('hex');
  let deviceId = sameHost ? old.deviceId : 'win-teacher-' + crypto.randomUUID();
  const register = async () => {
    const request = { timeoutMs: 7000, body: { sessionId: challenge.sessionId, claim, token, deviceId, name: os.hostname() + ' · Windows 教师端' } };
    try { return await callHost(connection, PREFIX + '/pair-code/finish', request); }
    catch (error) {
      if (error.status) throw error;
      return callHost(connection, PREFIX + '/pair-code/finish', request);
    }
  };
  let result;
  try { result = await register(); }
  catch (error) {
    if (!sameHost || error.code !== 'PAIR_NEW_DEVICE_REQUIRED') throw error;
    token = crypto.randomBytes(32).toString('hex');
    deviceId = 'win-teacher-' + crypto.randomUUID();
    result = await register();
  }
  save({ ...connection, deviceId, credential: encrypted(token) });
  collection.stopCapture();
  return result;
}

async function relocate(value) {
  const config = readConfig();
  if (!config) throw Error('请先配对。');
  if (draining) throw Error('请等当前上传结束后更新地址。');
  const next = { ...config, address: endpoint(value) };
  assertIdentity(config, await callHost({ address: next.address, cert: next.cert }, PREFIX + '/health'));
  const status = await statusFor(next);
  save(next);
  return status;
}

function removeMcpDescriptor(provider) {
  const file = providerFile(provider);
  if (fs.existsSync(file)) fs.unlinkSync(file);
}

async function stopMcp() {
  localToken = undefined;
  providers.forEach(removeMcpDescriptor);
  if (!localServer) return;
  const closing = localServer;
  localServer = undefined;
  closing.closeAllConnections();
  await new Promise(resolve => closing.close(resolve));
}

async function startMcp() {
  const config = readConfig();
  const status = await statusFor(config);
  if (status.status !== 'active' || !status.agent) throw Error('请在主机授权此设备的 Agent 查询。');
  if (localServer) return;
  const token = crypto.randomBytes(32).toString('hex');
  const server = http.createServer(async (req, res) => {
    const reply = (statusCode, value) => {
      if (res.destroyed) return;
      res.writeHead(statusCode, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(value));
    };
    try {
      if (localToken !== token || req.headers.authorization !== 'Bearer ' + token || req.method !== 'POST' || req.url !== '/invoke') {
        return reply(401, { ok: false, code: 'LOCAL_AUTH_REQUIRED' });
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        if ((size += chunk.length) > 65536) return reply(413, { ok: false, code: 'BODY_TOO_LARGE' });
        chunks.push(chunk);
      }
      const body = JSON.parse(Buffer.concat(chunks));
      const current = readConfig();
      const value = body.action === 'health' ? await statusFor(current) : await callHost(host(current), PREFIX + '/agent', { body });
      if (localToken !== token || readConfig()?.deviceId !== current?.deviceId) return reply(403, { ok: false, code: 'LOCAL_AUTH_CHANGED' });
      if (body.action === 'health') {
        if (value.status !== 'active' || !value.agent) return reply(403, { ok: false, code: 'AGENT_DISABLED' });
        return reply(200, { ok: true, online: true, authorized: true });
      }
      return reply(200, value);
    } catch (error) { reply(error.status || 503, { ok: false, code: error.code || 'HOST_UNAVAILABLE', message: error.message }); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  localServer = server;
  localToken = token;
  for (const provider of providers) atomicJson(providerFile(provider), { endpoint: 'http://127.0.0.1:' + server.address().port + '/invoke', token });
}

function mcpProbe(provider) {
  const settings = localOptions(provider);
  const child = spawn(process.execPath, [path.join(settings.root, 'windows-teacher-mcp.cjs'), providerFile(provider)], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
  });
  child.stderr.resume();
  child.stdin.on('error', () => {});
  return new Promise((resolve, reject) => {
    const responses = [];
    const lines = readline.createInterface({ input: child.stdout });
    function finish(error) {
      clearTimeout(timer);
      lines.close();
      child.kill();
      if (error) reject(error);
      else resolve({ verified: true, authorized: Boolean(localToken) });
    }
    const timer = setTimeout(() => finish(Error('本机 MCP 验证超时。')), 14000);
    child.once('error', finish);
    child.once('exit', () => finish(Error('本机 MCP 提前退出。')));
    lines.on('line', line => {
      try {
        const value = JSON.parse(line);
        if (value.error || value.result?.isError) throw Error('Agent 查询桥接尚未通过授权验证。');
        responses[value.id] = value.result;
        if (responses[1] && responses[2] && (!localToken || responses[3])) {
          if (responses[1].serverInfo?.name !== 'ai-education-teacher' || !responses[2].tools.some(item => item.name === 'education_query_students')) throw Error('MCP 工具列表不匹配。');
          finish();
        }
      } catch (error) { finish(error); }
    });
    const send = (id, method, params) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    send(1, 'initialize', {});
    send(2, 'tools/list', {});
    if (localToken) send(3, 'tools/call', { name: 'education_connector_health', arguments: {} });
  });
}

function queue() { return readTerminalUploadQueue(queueFile()); }
function visibleQueue(config = readConfig()) {
  const ledger = queue();
  return publicTerminalUploadQueue({ ...ledger, items: ledger.items.filter(item => item.deviceId === config?.deviceId) });
}
function setQueueItem(item, changes) {
  const current = queue();
  const index = current.items.findIndex(record => record.queueId === item.queueId);
  current.items[index] = { ...current.items[index], ...changes, updatedAt: new Date().toISOString() };
  writeTerminalUploadQueue(queueFile(), current);
}
function uploadRoute(item) {
  return PREFIX + '/upload?' + new URLSearchParams({ studentId: item.studentId,
    domainIntent:item.target.type==='project'?'auto':require('./terminal-upload.cjs').uploadDomain(item.filename,{...item,domainIntent:item.target.domainIntent}),
    projectId: item.target.type === 'project' ? item.target.id : '', uploadId: item.uploadId, filename: item.filename, sourceType: item.sourceType });
}
async function flush() {
  if (draining) return draining;
  draining = (async () => {
    const config = readConfig();
    const {needsPublicationUpdate,refreshPublication}=require('./terminal-upload.cjs');
    if (!config || !queue().items.some(item => (item.state !== 'received'||needsPublicationUpdate(item)) && item.deviceId === config.deviceId)) return;
    const status = await statusFor(config);
    if (status.status !== 'active') return;
    const connection = host(config);
    for(const item of queue().items.filter(i=>i.deviceId===config.deviceId&&i.hostId===status.hostId&&
        i.dataGeneration===status.dataGeneration&&needsPublicationUpdate(i)).slice(0,2)){
      const receipt=await refreshPublication(item,()=>callHost(connection,uploadRoute(item),{headers:{'x-edu-data-generation':item.dataGeneration}}));
      setQueueItem(item,{receipt});
    }
    for (const item of queue().items) {
      if (item.state === 'received' || item.deviceId !== config.deviceId || item.hostId !== status.hostId) continue;
      if (item.dataGeneration !== status.dataGeneration) {
        if (item.pauseCode !== 'host_data_generation_changed') setQueueItem(item, { state: 'receipt_unknown', pauseCode: 'host_data_generation_changed', lastError: '主机资料代次已变化，请人工核对原上传记录。' });
        continue;
      }
      try {
        const route = uploadRoute(item);
        const headers = { 'x-edu-data-generation': item.dataGeneration };
        const response = await callHost(connection, route, { headers });
        let accepted = terminalUploadAcknowledgement(item, response, { source: 'query' });
        if (!accepted.ok) {
          if (response.status !== 'not_found') throw Error('原接收回执暂不能核对。');
          if(item.target.type==='student'){
            const support=await callHost(connection,route+'&intakeProbe=2',{headers});
            if(support.intakeContract!==2||support.studentId!==item.studentId||support.dataGeneration!==item.dataGeneration)
              throw Error('主机暂不支持安全归档或目标已变化，原件保留在本机。');
          }
          const staged = verifyTerminalStagedCopy(item);
          if (!staged.ok) throw Error('本机暂存资料无法核对。');
          setQueueItem(item, { state: 'uploading' });
          const result = await callHost(connection, route, { file: item.stagingPath,
            headers: { ...headers, 'Content-Type': 'application/octet-stream', 'x-edu-content-sha256': item.sha256 } });
          accepted = terminalUploadAcknowledgement(item, result, { source: 'upload' });
          if (!accepted.ok) throw Error('已发送，等待可核对的主机回执。');
        }
        setQueueItem(item, { state: 'received', receipt: accepted.receipt, lastError: '' });
      } catch (error) { setQueueItem(item, { state: 'receipt_unknown', lastError: error.message }); }
    }
  })().finally(() => { draining = undefined; });
  return draining;
}

async function authorizeTarget(input) {
  const config = readConfig();
  const connection = host(config);
  const [status, directory] = await Promise.all([statusFor(config), callHost(connection, PREFIX + '/students', { timeoutMs: 6500 })]);
  if (status.status !== 'active') throw Error('设备尚未获得授权。');
  const student = directory.students.find(item => item.studentId === input.studentId);
  if (!student) throw Error('学生未获授权。');
  let projectName = '';
  const projectId = String(input.projectId || '');
  if (projectId) {
    const projects = await callHost(connection, PREFIX + '/student/' + encodeURIComponent(student.studentId) + '/projects', { timeoutMs: 6500 });
    const project = projects.projects.find(item => item.id === projectId && item.status !== 'sealed');
    if (!project) throw Error('项目未获授权或已封存。');
    projectName = project.name;
  }
  if (config.deviceId !== readConfig()?.deviceId) throw Error('连接已变化，请重新选择目标。');
  return { hostId: status.hostId, dataGeneration: status.dataGeneration, deviceId: config.deviceId, hostUrl: config.address,
    studentId: student.studentId, studentName: student.name, projectId, projectName,
    domainIntent: !projectId && ['health','education'].includes(input.domainIntent)?input.domainIntent:'auto' };
}

function stageFiles(target, items) {
  for (const item of items) stageTerminalUpload({
    sourcePath: item.file, queuePath: queueFile(), stagingDir: path.join(root(), 'upload-staging'), uploadId: item.uploadId,
    hostId: target.hostId, dataGeneration: target.dataGeneration, hostUrl: target.hostUrl, deviceId: target.deviceId,
    studentId: target.studentId, target: { domainIntent:target.domainIntent, type: target.projectId ? 'project' : 'student', id: target.projectId || target.studentId, studentId: target.studentId },
    sourceType: item.sourceType,
  });
  void flush().catch(() => {});
  return visibleQueue();
}

async function captureScreenshot(sourceId) {
  if (typeof sourceId !== 'string' || !/^(?:screen|window):/.test(sourceId)) throw Error('请选择采集屏幕或窗口。');
  const sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 1920, height: 1080 } });
  const source = sources.find(item => item.id === sourceId);
  if (!source || source.thumbnail.isEmpty()) throw Error('该屏幕或窗口当前不可截取。');
  return source.thumbnail.toPNG();
}

const collection = createTeacherCollection({ root, authorize: authorizeTarget, config: readConfig, stageFiles, screenshot: captureScreenshot });

async function action(input) {
  const config = readConfig();
  switch (input.action) {
    case 'check-update': {
      const {fetchWindowsUpdateManifest,isAllowedWindowsDownloadUrl}=require('./windows-update-check.cjs');
      const manifest=await fetchWindowsUpdateManifest();
      const versionName=String(manifest.windowsTeacherVersionName||'');
      const url=String(manifest.windowsTeacherInstallerUrl||'');
      const parts=value=>value.split('.').map(Number);
      if(manifest.windowsTeacherReleaseStatus!=='stable'||!/^\d+\.\d+\.\d+$/.test(versionName)||!isAllowedWindowsDownloadUrl(url))throw Error('更新清单不可用。');
      const candidate=parts(versionName),current=parts(app.getVersion());
      const difference=candidate.map((value,i)=>value-current[i]).find(value=>value!==0)||0;
      return {available:difference>0,versionName,url};
    }
    case 'open-update': {
      const update=await action({action:'check-update'});
      if(!update.available)throw Error('当前已是最新正式版本。');
      await shell.openExternal(update.url);return true;
    }
    case 'snapshot': return { connection: publicConfig(config), enabled: Boolean(localServer), capture: collection.state({ studentId: '', projectId: '' }).capture, agents: installers(), uploads: visibleQueue(config) };
    case 'discover': return discover();
    case 'pair': return connect(input);
    case 'relocate': return relocate(input.address);
    case 'status': return statusFor(config);
    case 'students': return callHost(host(config), PREFIX + '/students');
    case 'read': {
      if (!WORKSPACE_READS.has(input.section)) throw Error('资料类别无效。');
      const encoded = [input.studentId, input.section, input.item].filter(Boolean).map(encodeURIComponent).join('/');
      return callHost(host(config), PREFIX + '/student/' + encoded + '?' + new URLSearchParams({ file: input.file || '', ...(input.section==='academics-growth'?{module:input.module||'preschool',periodDays:String(input.periodDays||90),reportId:input.reportId||''}:{}), ...(input.offset === undefined ? {} : { offset: input.offset, contentHash: input.contentHash || '' }) }));
    }
    case 'open-link': {
      const url = new URL(input.url);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw Error('不支持此链接。');
      return shell.openExternal(url.href);
    }
    case 'enable-agent': await startMcp(); return true;
    case 'disable-agent': await stopMcp(); return false;
    case 'manage-agent': {
      const options = localOptions(input.provider);
      if (input.mode === 'verify') {
        if (!manage(options, 'inspect').configured) throw Error('请先安装或修复该连接器。');
        return mcpProbe(input.provider);
      }
      if (input.mode === 'remove') return manage(options, 'remove');
      if (input.mode !== 'install') throw Error('未知操作。');
      if (!app.isPackaged) throw Error('请使用教师端安装版配置 Agent。');
      fs.mkdirSync(mcpRoot(), { recursive: true });
      const script = path.join(mcpRoot(), 'windows-teacher-mcp.cjs');
      const temporary = script + '.' + crypto.randomUUID() + '.tmp';
      fs.copyFileSync(path.join(__dirname, 'windows-teacher-mcp.cjs'), temporary);
      fs.renameSync(temporary, script);
      return manage(options, 'install');
    }
    case 'collection-state': return collection.state(input);
    case 'pick-files': {
      const filters = input.kind === 'images' ? [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }] : undefined;
      const selection = await dialog.showOpenDialog(window, { properties: ['openFile', 'multiSelections'], ...(filters ? { filters } : {}) });
      return selection.canceled ? collection.state(input) : collection.addFiles(input, selection.filePaths, input.kind);
    }
    case 'add-conversation': return collection.addConversation(input);
    case 'capture-sources': {
      const sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 0, height: 0 } });
      return sources.map(item => ({ id: item.id, name: item.name }));
    }
    case 'capture-screen': return collection.startCapture(input, input.continuous === true);
    case 'stop-capture': collection.stopCapture(); return collection.state(input);
    case 'configure-auto': {
      const selection = await dialog.showOpenDialog(window, { properties: ['openDirectory'] });
      return selection.canceled ? collection.state(input) : collection.configureAuto(input, selection.filePaths[0]);
    }
    case 'disable-auto': return collection.disableAuto(input);
    case 'discard-draft': return collection.discard(input);
    case 'stage': return collection.submit(input);
    case 'retry': await flush(); return visibleQueue(config);
    default: throw Error('未知操作。');
  }
}

require('./ui-locale-shell.cjs').installHostUiShell({dialog,ipcMain,
  catalogue:require('../shared/secondary-ui-en.json'),
  readLanguage:()=>{try{return JSON.parse(fs.readFileSync(path.join(root(),'ui-language.json'),'utf8')).locale;}catch{return 'zh-CN';}},
  writeLanguage:locale=>atomicJson(path.join(root(),'ui-language.json'),{locale}),
  broadcast:locale=>{if(window&&!window.isDestroyed()){window.webContents.send('host-ui:locale',locale);window.setTitle(locale==='en'?'AI Education Manager · Windows Teacher Terminal':'AI教育管家 · Windows 教师端');}},
  allowedSender:event=>Boolean(window&&event.sender===window.webContents&&event.senderFrame===window.webContents.mainFrame)
});
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (window?.isMinimized()) window.restore(); window?.focus(); });
  app.whenReady().then(() => {
    providers.forEach(removeMcpDescriptor);
    ipcMain.handle('windows-teacher:action', (event, input) => {
      if (!window || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) throw Error('无权操作。');
      return action(input);
    });
    window = new BrowserWindow({ width: 1240, height: 820, minWidth: 790, minHeight: 560, autoHideMenuBar: true,
      title: 'AI教育管家 · Windows 教师端', webPreferences: { preload: path.join(__dirname, 'windows-teacher-preload.cjs'),
        contextIsolation: true, sandbox: true, nodeIntegration: false } });
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', event => event.preventDefault());
    void window.loadFile(path.join(__dirname, '..', 'dist-teacher', 'teacher.html'));
    const retry = setInterval(() => { void flush().catch(() => {}); }, 20000);
    retry.unref();
    const automatic = setInterval(() => { void collection.tickAuto().catch(() => {}); }, 12000);
    automatic.unref();
    app.once('will-quit', () => { clearInterval(retry); clearInterval(automatic); collection.stopCapture(); void stopMcp(); });
  });
  app.on('window-all-closed', () => app.quit());
}
