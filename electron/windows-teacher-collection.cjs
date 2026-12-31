'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { atomicJson } = require('./windows-teacher-service.cjs');
const { isTerminalUploadFile } = require('./terminal-upload.cjs');

const sameTarget = (left, right) => left && right && ['deviceId', 'hostId', 'studentId', 'projectId', 'dataGeneration']
  .every(field => left[field] === right[field]) && (left.domainIntent||'auto')===(right.domainIntent||'auto');
const displayFile = item => ({ id: item.uploadId, name: item.name || path.basename(item.file), sourceType: item.sourceType });
const fileSignature = stat => String(stat.size) + ':' + String(stat.mtimeMs);
const closed = { active: false, count: 0 };

function createTeacherCollection({ root, authorize, config, stageFiles, screenshot, now = Date.now }) {
  const file = name => path.join(root(), name);
  const draftsFile = () => file('collection-drafts.json');
  const autoFile = () => file('auto-delivery.json');
  const generatedFiles = () => file('collection-drafts');
  const read = (target, fallback) => fs.existsSync(target) ? JSON.parse(fs.readFileSync(target, 'utf8')) : fallback;
  let capture, autoChecking;
  let autoObservations = new Map();
  const getDrafts = () => read(draftsFile(), []);
  const getAuto = () => read(autoFile(), null);
  const writeDrafts = items => atomicJson(draftsFile(), items);

  function pendingFor(target) {
    const deviceId = config()?.deviceId;
    return getDrafts().filter(item => item.deviceId === deviceId && item.studentId === target.studentId && item.projectId === target.projectId && (item.domainIntent||'auto')===(target.domainIntent||'auto'));
  }

  function captureStatus(input, current = capture) {
    if (!current) return closed;
    return { active: true, count: current.count, matchesTarget: input.studentId === current.target.studentId &&
      input.projectId === current.target.projectId && (input.domainIntent||'auto')===(current.target.domainIntent||'auto'), message: current.error || '' };
  }

  function state(input) {
    const auto = getAuto();
    return { files: pendingFor(input).map(displayFile), capture: captureStatus(input),
      auto: auto && auto.deviceId === config()?.deviceId ? {
        enabled: auto.enabled, folder: auto.folder, studentId: auto.studentId, projectId: auto.projectId,
        studentName: auto.studentName, projectName: auto.projectName, message: auto.message || '',
      } : null };
  }

  function add(target, paths, sourceType, extra = {}) {
    if (config()?.deviceId !== target.deviceId) throw Error('连接已变化，请重新选择目标。');
    const old = getDrafts();
    const added = paths.filter(candidate => !old.some(item => sameTarget(item, target) && item.file === candidate))
      .map(candidate => ({ ...target, ...extra, file: candidate, sourceType, uploadId: crypto.randomUUID() }));
    if (added.length) writeDrafts(old.concat(added));
    return state(target);
  }

  async function addFiles(input, paths, kind) {
    const target = await authorize(input);
    const sourceType = kind === 'images' ? 'windows_teacher_image' : 'windows_teacher_terminal';
    const valid = paths.filter(candidate => isTerminalUploadFile(candidate) && (kind !== 'images' || /\.(?:png|jpe?g|webp|gif)$/i.test(candidate)));
    if (valid.length !== paths.length) throw Error('存在不支持的文件类型，请重新选择。');
    return add(target, valid, sourceType);
  }

  function addGenerated(target, name, bytes, sourceType) {
    const parent = path.join(generatedFiles(), crypto.randomUUID());
    fs.mkdirSync(parent, { recursive: true });
    const stored = path.join(parent, name);
    fs.writeFileSync(stored, bytes, { flag: 'wx' });
    return add(target, [stored], sourceType, { generated: true, name });
  }

  async function addConversation(input) {
    const content = typeof input.content === 'string' ? input.content.trim() : '';
    if (!content || Buffer.byteLength(content, 'utf8') > 2 * 1024 * 1024) throw Error('请粘贴不超过 2 MB 的对话正文。');
    const target = await authorize(input);
    const title = String(input.title || '').trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/[. ]+$/g, '').slice(0, 70);
    const name = '智能体对话-' + (title || new Date(now()).toISOString().slice(0, 10)) + '.md';
    return addGenerated(target, name, Buffer.from(content + '\n'), 'windows_teacher_agent_conversation');
  }

  async function take(target, sourceId) {
    const bytes = await screenshot(sourceId);
    if (config()?.deviceId !== target.deviceId) throw Error('主机连接已变化，截屏已停止。');
    const title = '屏幕截屏-' + new Date(now()).toISOString().replace(/[:.]/g, '-').slice(0, 23) + '.png';
    return addGenerated(target, title, bytes, 'windows_teacher_screen_capture');
  }

  async function startCapture(input, continuous) {
    if (capture) throw Error('当前已有截屏任务，请先结束采集。');
    const target = await authorize(input);
    if (capture) throw Error('当前已有截屏任务，请先结束采集。');
    const current = { target, sourceId: input.sourceId, count: 0, running: true };
    capture = current;
    try {
      await take(target, current.sourceId);
      current.count++;
    } catch (error) { stopCapture(); throw error; }
    finally { current.running = false; }
    if (!continuous) { stopCapture(); return state(input); }
    if (capture !== current) return state(input);
    current.timer = setInterval(async () => {
      if (capture !== current || current.running) return;
      if (current.count >= 20) { stopCapture(); return; }
      current.running = true;
      try {
        await take(target, current.sourceId);
        current.count++;
        if (current.count >= 20) stopCapture();
      } catch { stopCapture(); }
      finally { current.running = false; }
    }, 15000);
    return state(input);
  }

  function stopCapture() {
    if (capture?.timer) clearInterval(capture.timer);
    capture = undefined;
  }

  async function submit(input) {
    if (capture && captureStatus(input).matchesTarget) throw Error('请先结束截屏，再确认上传。');
    const target = await authorize(input);
    const pending = pendingFor(input);
    if (!pending.length || pending.some(item => !sameTarget(target, item))) throw Error('上传目标已变化，请重新添加资料。');
    const uploaded = await stageFiles(target, pending);
    const processed = new Set(pending.map(item => item.uploadId));
    writeDrafts(getDrafts().filter(item => !processed.has(item.uploadId)));
    return uploaded;
  }

  function discard(input) {
    const item = pendingFor(input).find(candidate => candidate.uploadId === input.id);
    if (item) writeDrafts(getDrafts().filter(candidate => candidate.uploadId !== item.uploadId));
    return state(input);
  }

  function folderEntries(folder) {
    return fs.readdirSync(folder, { withFileTypes: true }).filter(item => item.isFile() && isTerminalUploadFile(item.name))
      .map(item => {
        try {
          const candidate = path.join(folder, item.name);
          const stat = fs.lstatSync(candidate);
          return stat.isFile() && !stat.isSymbolicLink() ? { name: item.name, file: candidate, signature: fileSignature(stat) } : null;
        } catch { return null; }
      }).filter(Boolean);
  }

  async function configureAuto(input, folder) {
    const target = await authorize(input);
    if (!folder || !fs.lstatSync(folder).isDirectory() || fs.lstatSync(folder).isSymbolicLink()) throw Error('请选择本机普通文件夹。');
    const localRoot = path.resolve(root()).toLowerCase();
    const chosen = path.resolve(folder).toLowerCase();
    if (chosen === localRoot || chosen.startsWith(localRoot + path.sep)) throw Error('请选择教师端数据目录之外的文件夹。');
    const baseline = input.includeExisting === true ? [] : folderEntries(folder);
    const seen = Object.fromEntries(baseline.map(item => [item.name, item.signature]));
    const stable = { ...target, folder, enabled: true, seen, ruleId: crypto.randomUUID(), message: '' };
    atomicJson(autoFile(), stable);
    autoObservations = new Map();
    return state(input);
  }

  function disableAuto(input) {
    const saved = getAuto();
    if (saved && saved.deviceId === config()?.deviceId) atomicJson(autoFile(), { ...saved, enabled: false });
    autoObservations = new Map();
    return state(input);
  }

  function autoUploadId(rule, entry) {
    const hex = crypto.createHash('sha256').update(JSON.stringify([rule.ruleId, entry.name, entry.signature])).digest('hex').slice(0, 32);
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
  }

  async function tickAuto() {
    if (autoChecking) return autoChecking;
    autoChecking = (async () => {
      const rule = getAuto();
      if (!rule?.enabled || rule.deviceId !== config()?.deviceId || rule.hostId !== config()?.hostId) return;
      try {
        const entries = folderEntries(rule.folder);
        const incoming = entries.filter(item => !Object.hasOwn(rule.seen, item.name) || rule.seen[item.name] !== item.signature);
        const stable = incoming.filter(item => autoObservations.get(item.name) === item.signature).slice(0, 12);
        autoObservations = new Map(incoming.map(item => [item.name, item.signature]));
        if (!stable.length) return;
        const target = await authorize(rule);
        if (!sameTarget(rule, target)) {
          if (getAuto()?.ruleId === rule.ruleId) atomicJson(autoFile(), { ...rule, enabled: false, message: '主机资料已切换，请重新设置投递目标。' });
          return;
        }
        const latest = getAuto();
        if (latest?.ruleId !== rule.ruleId || !latest.enabled) return;
        const accepted = [];
        for (const item of stable) {
          const stat = fs.lstatSync(item.file);
          if (!stat.isFile() || stat.isSymbolicLink() || fileSignature(stat) !== item.signature) continue;
          await stageFiles(target, [{ ...item, uploadId: autoUploadId(rule, item), sourceType: 'windows_teacher_auto_delivery' }]);
          accepted.push(item);
          if (!getAuto()?.enabled || getAuto()?.ruleId !== rule.ruleId) break;
        }
        const after = getAuto();
        if (after?.ruleId === rule.ruleId && after.enabled) {
          const seen = { ...after.seen, ...Object.fromEntries(accepted.map(item => [item.name, item.signature])) };
          atomicJson(autoFile(), { ...after, seen, message: '' });
        }
      } catch (error) {
        const latest = getAuto();
        if (latest?.ruleId === rule.ruleId && latest.enabled && latest.message !== error.message) atomicJson(autoFile(), { ...latest, message: error.message });
      }
    })().finally(() => { autoChecking = undefined; });
    return autoChecking;
  }

  return { state, addFiles, addConversation, startCapture, stopCapture, submit, discard, configureAuto, disableAuto, tickAuto };
}

module.exports = { createTeacherCollection };
