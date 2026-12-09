'use strict';

const crypto = require('node:crypto');
const https = require('node:https');
const dgram = require('node:dgram');
const fs = require('node:fs');
const path = require('node:path');
const { createPairingCodes } = require('./windows-teacher-pair-code.cjs');
const { createIdentity, PORT } = require('./windows-teacher-tls.cjs');

const PREFIX = '/api/windows-teacher/v1';
const DISCOVER = 'AI_EDU_WINDOWS_TEACHER_V1';
const DEVICE = /^win-teacher-[a-f0-9-]{36}$/;
const SECRET = /^[a-f0-9]{64}$/;
const AGENT_READ = new Set(['student.overview', 'knowledge.query', 'archive.list', 'report.list', 'report.read']);
const WORKSPACE_READS = new Set(['archives', 'archive-file', 'reports', 'growth', 'projects', 'project-files',
  'project-file', 'project-report', 'guidance', 'topics', 'competitions', 'academics-growth', 'growth-weeks', 'growth-image']);
const UPLOAD_SOURCES = new Set(['windows_teacher_terminal', 'windows_teacher_image', 'windows_teacher_screen_capture',
  'windows_teacher_agent_conversation', 'windows_teacher_auto_delivery']);
const PROJECT_READS = new Set(['project-files', 'project-file', 'project-report']);
const MANY_READ = new Set(['student.overview', 'knowledge.query', 'archive.list', 'report.list']);
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const secret = () => crypto.randomBytes(32).toString('hex');
const error = (status, code, message) => Object.assign(Error(message || code), { status, code });

function atomicJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = file + '.' + crypto.randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temp, JSON.stringify(value), { flag: 'wx', mode: 0o600 });
    fs.renameSync(temp, file);
  } finally { if (fs.existsSync(temp)) fs.unlinkSync(temp); }
}

async function jsonBody(req) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    if ((bytes += chunk.length) > 65536) throw error(413, 'BODY_TOO_LARGE');
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString());
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error();
    return value;
  } catch { throw error(400, 'INVALID_INPUT'); }
}

function respond(res, status, value) {
  if (res.writableEnded || res.destroyed) return;
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(value));
}

function createTeacherService(options) {
  const file = name => path.join(options.root, name + '.json');
  const read = (name, fallback) => fs.existsSync(file(name)) ? JSON.parse(fs.readFileSync(file(name), 'utf8')) : fallback;
  const write = (name, value) => atomicJson(file(name), value);
  const devices = () => read('devices', []);
  const lanes = new Map();
  const sessions = new Map();
  let server, discovery, serverCertificate;
  let state = 'stopped';
  const trace = (event, detail) => { try { options.audit?.(event, detail); } catch (cause) { console.warn('教师端审计记录失败：', cause.code || cause.message); } };
  const publicStudent = student => ({ studentId: String(student.id), name: String(student.name), grade: String(student.grade || '') });
  const currentStudents = () => options.students().map(publicStudent);
  const scope = device => currentStudents().filter(item => device.scope === 'all' || device.studentIds.includes(item.studentId));
  const visibleDevice = ({ tokenHash, ...item }) => item;

  function grant(input) {
    if (!['all', 'selected'].includes(input.scope)) throw error(400, 'INVALID_SCOPE', '请选择学生范围。');
    const selected = Array.isArray(input.studentIds) ? [...new Set(input.studentIds)] : [];
    const available = new Set(currentStudents().map(item => item.studentId));
    if (input.scope === 'selected' && (!selected.length || selected.some(id => !available.has(id)))) {
      throw error(400, 'INVALID_STUDENT_SELECTION', '请选择有效学生。');
    }
    return { scope: input.scope, studentIds: input.scope === 'selected' ? selected : [], agent: input.agent === true };
  }

  function requireCapacity(stored, existing) {
    if (options.canApprove && !options.canApprove(stored.filter(item => item.status === 'active').length, existing)) {
      throw error(403, 'DEVICE_LIMIT_REACHED', '当前许可证无法授权更多设备。');
    }
  }

  function update(id, input) {
    const stored = devices();
    const previous = stored.find(item => item.id === id);
    if (!previous || previous.status === 'revoked' || (previous.status === 'pending' && previous.expiresAt <= Date.now())) {
      throw error(404, 'DEVICE_UNAVAILABLE', '设备申请已失效。');
    }
    const next = { ...previous, revision: previous.revision + 1 };
    if (input.revoke) next.status = 'revoked';
    else {
      requireCapacity(stored, previous.status === 'active');
      Object.assign(next, grant(input), { status: 'active' });
    }
    write('devices', stored.map(item => item.id === id ? next : item));
    for (const [key, session] of sessions) if (session.deviceId === id) sessions.delete(key);
    trace('teacher_device_' + next.status, id);
    return visibleDevice(next);
  }

  function identity() {
    const saved = read('https-identity', null);
    if (saved) return { cert: saved.cert, key: options.unprotect(saved.key) };
    const generated = createIdentity();
    write('https-identity', { cert: generated.cert, key: options.protect(generated.key) });
    return generated;
  }

  const pairing = createPairingCodes({
    saveDevice(input, initialGrant) {
      if (typeof input.deviceId !== 'string' || !DEVICE.test(input.deviceId) || typeof input.token !== 'string' ||
        !SECRET.test(input.token) || typeof input.name !== 'string' || !input.name.trim()) {
        throw error(400, 'INVALID_PAIRING', '设备信息无效。');
      }
      const stored = devices();
      const existing = stored.find(item => item.id === input.deviceId);
      const tokenHash = hash(input.token);
      if (existing && (existing.status === 'revoked' || tokenHash !== existing.tokenHash)) {
        throw error(409, 'PAIR_NEW_DEVICE_REQUIRED', '该设备需要重新登记。');
      }
      requireCapacity(stored, existing?.status === 'active');
      const device = { ...grant(initialGrant), id: input.deviceId, name: input.name.trim().slice(0, 80), tokenHash,
        revision: (existing?.revision || 0) + 1, status: 'active' };
      write('devices', stored.filter(item => item.id !== device.id).concat(device));
      for (const [key, session] of sessions) if (session.deviceId === device.id) sessions.delete(key);
      trace('teacher_device_active', device.id);
      return { ok: true, status: device.status };
    },
  });

  function issueCode(input) {
    if (state !== 'online') throw Error('请先启动教师连接服务。');
    if (!options.ready()) throw Error('主机服务正在初始化或尚未获得授权。');
    return pairing.issue(grant(input));
  }

  function authenticate(req, pending = false) {
    const token = String(req.headers.authorization || '').match(/^Bearer ([a-f0-9]{64})$/)?.[1];
    const device = token && devices().find(item => item.tokenHash === hash(token));
    if (!device || device.status === 'revoked') throw error(401, 'DEVICE_UNAUTHORIZED', '教师设备尚未配对或授权已撤销。');
    if (device.status !== 'active' && (!pending || device.expiresAt < Date.now())) {
      throw error(403, 'DEVICE_PENDING', '请在主机审批教师设备。');
    }
    return device;
  }

  function access(device, studentId, projectId = '') {
    const allowedStudentIds = scope(device).map(item => item.studentId);
    if (!allowedStudentIds.includes(studentId)) throw error(403, 'STUDENT_SCOPE_DENIED', '该学生不在教师设备授权范围内。');
    const allowedProjects = options.projects().filter(project => {
      const ids = project.studentIds.map(String);
      return ids.includes(studentId) && ids.every(id => allowedStudentIds.includes(id));
    });
    if (projectId && !allowedProjects.some(project => String(project.id) === projectId)) {
      throw error(403, 'PROJECT_SCOPE_DENIED', '该项目不在教师设备授权范围内。');
    }
    return { allowedStudentIds, allowedProjects };
  }

  async function agent(req, device) {
    if (!device.agent) throw error(403, 'AGENT_DISABLED', '主机未授权此设备的 Agent 查询。');
    const body = await jsonBody(req);
    const refresh = () => {
      const fresh = authenticate(req);
      if (!fresh.agent || fresh.revision !== device.revision) throw error(403, 'AGENT_SCOPE_CHANGED', '授权已变化，请重新打开查询会话。');
      return fresh;
    };
    refresh();
    if (body.action === 'open') {
      for (const [id, session] of sessions) if (session.expiresAt <= Date.now()) sessions.delete(id);
      if ([...sessions.values()].filter(session => session.deviceId === device.id).length >= 64) throw error(429, 'TOO_MANY_SESSIONS');
      const id = crypto.randomUUID();
      sessions.set(id, { deviceId: device.id, revision: device.revision, expiresAt: Date.now() + 2 * 3600000 });
      return { ok: true, sessionId: id, contextRevision: device.revision };
    }
    const session = sessions.get(body.sessionId);
    if (!session || session.deviceId !== device.id || session.revision !== device.revision
      || body.contextRevision !== session.revision || session.expiresAt <= Date.now()) throw error(403, 'AGENT_SESSION_REQUIRED', '请重新打开查询会话。');
    if (body.action === 'students') return { ok: true, students: scope(device) };
    const many = body.action === 'queryMany';
    if ((!many && body.action !== 'query') || !(many ? MANY_READ : AGENT_READ).has(body.name)) throw error(403, 'READ_CAPABILITY_REQUIRED');
    const input = body.input === undefined ? {} : body.input;
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.hasOwn(input, 'studentId') ||
      (many && Object.hasOwn(input, 'projectId'))) throw error(400, 'INVALID_INPUT');
    const directory = scope(device);
    const ids = many ? (body.studentIds === 'all' ? directory.map(item => item.studentId) : body.studentIds) : [body.studentId];
    if (!Array.isArray(ids) || !ids.length || ids.length > 50 || new Set(ids).size !== ids.length || ids.some(id => typeof id !== 'string')) {
      throw error(400, 'INVALID_STUDENT_SELECTION', '每批查询请选择 1–50 名学生。');
    }
    for (const id of ids) access(device, id, input.projectId);
    const results = [];
    for (const id of ids) {
      const { allowedProjects } = access(refresh(), id, input.projectId);
      const safeProjects = allowedProjects.filter(project => project.studentIds.length === 1);
      const projectIds = safeProjects.map(project => String(project.id));
      const result = await options.query(id, body.name, input, projectIds);
      const fresh = access(refresh(), id, input.projectId);
      if (projectIds.some(projectId => !fresh.allowedProjects.some(p => String(p.id) === projectId && p.studentIds.length === 1))) {
        throw error(403, 'PROJECT_SCOPE_CHANGED', '项目范围已变化，请重新查询。');
      }
      results.push({ studentId: id, name: directory.find(item => item.studentId === id).name, result,
        omittedMixedProjects: options.projects().some(project => project.studentIds.length > 1 && project.studentIds.map(String).includes(id)) });
    }
    refresh();
    for (const id of ids) access(device, id, input.projectId);
    trace('teacher_agent_read', { deviceId: device.id, operation: body.name, studentIds: ids });
    return { ok: true, results };
  }

  async function route(req, res) {
    const url = new URL(req.url, 'https://education-teacher.local');
    if (!url.pathname.startsWith(PREFIX + '/')) throw error(404, 'NOT_FOUND');
    const parts = url.pathname.slice(PREFIX.length + 1).split('/').map(decodeURIComponent);
    const [op, id, section, item] = parts;
    const identityInfo = options.identity();
    if (op === 'health' && parts.length === 1 && req.method === 'GET') return { ok: true, protocol: 1, pairCode: true, ...identityInfo };
    if (!options.ready()) throw error(503, 'HOST_NOT_READY', '主机服务正在初始化或尚未获得授权。');
    if (op === 'pair-code' && parts.length === 2 && req.method === 'POST') {
      const body = await jsonBody(req);
      if (id === 'start') return pairing.begin({ hostId: identityInfo.hostId, cert: serverCertificate });
      if (id === 'prove') return pairing.prove(body);
      if (id === 'finish') return pairing.finish(body);
    }
    if (op === 'pair' && req.method === 'POST') throw error(410, 'PAIR_USE_CODE', '请升级教师端并使用六位配对码。');
    const device = authenticate(req, op === 'status');
    if (op === 'status' && parts.length === 1 && req.method === 'GET') {
      return { ok: true, protocol: 1, ...identityInfo, status: device.status, scope: device.scope, agent: device.agent, revision: device.revision };
    }
    if (op === 'students' && parts.length === 1 && req.method === 'GET') return { ok: true, students: scope(device) };
    if (op === 'agent' && parts.length === 1 && req.method === 'POST') return agent(req, device);
    if (op === 'student' && id && req.method === 'GET' && parts.length <= 4 && WORKSPACE_READS.has(section)) {
      const projectId = PROJECT_READS.has(section) ? item : '';
      if (PROJECT_READS.has(section) && !projectId) throw error(400, 'INVALID_PROJECT');
      const allowed = access(device, id, projectId);
      if (section === 'projects') return { ok: true, projects: allowed.allowedProjects.map(p => ({ id: String(p.id), name: p.name, status: p.status })) };
      const file = url.searchParams.get('file') || '';
      if (['archive-file', 'project-file'].includes(section) && !file) throw error(400, 'INVALID_DOCUMENT');
      if (section === 'growth-image' && !/^\d{4}-W\d{2}$/.test(item || '')) throw error(400, 'INVALID_WEEK');
      const value = await options.read(req, id, section, file || (projectId ? '' : item), projectId, allowed.allowedStudentIds, device.id);
      const refreshed = authenticate(req);
      if (refreshed.revision !== device.revision) throw error(403, 'DEVICE_SCOPE_CHANGED');
      access(refreshed, id, projectId);
      return value;
    }
    if (op === 'upload' && parts.length === 1 && ['GET', 'POST'].includes(req.method)) {
      const studentId = url.searchParams.get('studentId') || '';
      const projectId = url.searchParams.get('projectId') || '';
      const uploadId = url.searchParams.get('uploadId') || '';
      const filename = url.searchParams.get('filename') || '';
      const requestedSource = url.searchParams.get('sourceType');
      const sourceType = UPLOAD_SOURCES.has(requestedSource) ? requestedSource : 'windows_teacher_terminal';
      if (!studentId || !/^[a-f0-9-]{36}$/.test(uploadId)) throw error(400, 'INVALID_UPLOAD');
      if (req.method === 'POST' && (!filename || filename !== path.win32.basename(filename) ||
        !/^[a-f0-9]{64}$/i.test(String(req.headers['x-edu-content-sha256'] || '')) ||
        String(req.headers['content-type'] || '') !== 'application/octet-stream')) throw error(400, 'INVALID_UPLOAD');
      const lane = device.id + ':' + uploadId;
      if (req.method === 'POST' && lanes.has(lane)) throw error(409, 'UPLOAD_IN_PROGRESS');
      if (req.method === 'POST') lanes.set(lane, true);
      try {
        const allowed = access(device, studentId, projectId);
        await options.upload(req, res, url, { uploadId, filename, studentId, projectId, sourceType, deviceId: device.id, allowedStudentIds: allowed.allowedStudentIds });
      } finally { if (req.method === 'POST') lanes.delete(lane); }
      return;
    }
    throw error(404, 'NOT_FOUND');
  }

  async function start() {
    if (server) return;
    const tls = identity();
    serverCertificate = tls.cert;
    state = 'starting';
    const listener = https.createServer({ ...tls, minVersion: 'TLSv1.2' }, (req, res) => {
      route(req, res).then(value => {
        if (value !== undefined) respond(res, 200, value);
      }, cause => respond(res, cause.status || 500, { ok: false, code: cause.code || 'TEACHER_SERVICE_ERROR',
        message: cause.status ? cause.message : '教师服务暂时无法完成请求。' }));
    });
    listener.requestTimeout = 180000;
    server = listener;
    try {
      await new Promise((resolve, reject) => {
        listener.on('error', reject);
        listener.listen(options.port ?? PORT, options.address || '0.0.0.0', resolve);
      });
      state = 'online';
    } catch (cause) { server = undefined; state = 'stopped'; throw cause; }
    if (options.discovery === false) return;
    discovery = dgram.createSocket('udp4');
    discovery.on('error', () => { discovery?.close(); discovery = undefined; });
    discovery.on('message', (buffer, peer) => {
      if (buffer.toString() === DISCOVER) discovery?.send(Buffer.from(JSON.stringify({ type: DISCOVER, ...options.identity(), port: listener.address().port })), peer.port, peer.address);
    });
    discovery.bind(listener.address().port, options.address || '0.0.0.0');
  }

  async function stop() {
    pairing.clear();
    sessions.clear();
    if (discovery) { discovery.close(); discovery = undefined; }
    if (server) {
      const listener = server;
      server = undefined;
      listener.closeAllConnections();
      await new Promise(resolve => listener.close(resolve));
    }
    state = 'stopped';
  }

  return { start, stop, update, issueCode, cancelCode: pairing.clear, snapshot: () => ({ state, pairCode: pairing.current(), port: server?.address()?.port || options.port || PORT,
    students: currentStudents(), devices: devices().filter(item => item.status !== 'pending' || item.expiresAt > Date.now()).map(visibleDevice) }) };
}

module.exports = { createTeacherService, atomicJson, PREFIX, DISCOVER, WORKSPACE_READS };
