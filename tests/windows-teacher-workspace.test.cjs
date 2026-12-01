'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { createTeacherCollection } = require('../electron/windows-teacher-collection.cjs');

test('production teacher read adapter keeps archive detail, growth evidence and scoped host projections', async () => {
  const filename = require.resolve('../electron/windows-teacher-host.cjs');
  const nativeRequire = createRequire(filename);
  const hostModule = { exports: {} };
  let createOptions;
  const stubs = {
    electron: { ipcMain: { handle() {} } },
    './windows-teacher-service.cjs': { createTeacherService: input => { createOptions = input; return {}; } },
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    module: hostModule, require: name => Object.hasOwn(stubs, name) ? stubs[name] : nativeRequire(name),
    Buffer, URL, __dirname: path.dirname(filename),
  }, { filename });
  function send(response, state, value) { response.writeHead(state).end(JSON.stringify(value)); }
  const archivePath = '学习/探索 #1.md';
  hostModule.exports.attachWindowsTeacherHost({
    root: 'unused',
    app: { on() {} },
    archives: (_req, res) => send(res, 200, { ok: true, folder: 'private', files: [{ id: 'private absolute path', path: archivePath, name: '合成档案' }] }),
    archiveFile: (_req, res, studentId, query) => {
      assert.equal(studentId, 'a');
      assert.equal(query.searchParams.get('path'), archivePath);
      send(res, 200, { ok: true, content: '# 正文' });
    },
    growth: (_req, res) => send(res, 200, { ok: true, summary: { evidenceCount: 1 }, abilities: [{ name: '能力' }], recentEvidence: [{ title: '证据' }] }),
    projectReport: (_req, res, project, student) => {
      assert.equal(project, 'p');
      assert.equal(student, 'a');
      send(res, 200, { ok: true, content: '# 项目报告', status: 'published' });
    },
    weeklyGrowth: (_req, res, week, student) => {
      assert.equal(student, 'a');
      send(res, 200, week ? { ok: true, week, mimeType: 'image/png', imageBase64: Buffer.from('unexpected image').toString('base64') }
        : { ok: true, weeks: ['2026-W49'] });
    },
    planning: (_req, res, kind, student) => {
      assert.equal(student, 'a');
      send(res, 200, { ok: true, current: { kind } });
    },
  });
  const read = (section, item = '', project = '') => createOptions.read({ url: '/' }, 'a', section, item, project, ['a'], 'teacher');
  assert.deepEqual(JSON.parse(JSON.stringify((await read('archives')).files)), [{ name: '合成档案', path: archivePath }]);
  assert.equal((await read('archive-file', archivePath)).content, '# 正文');
  assert.equal((await read('archives', archivePath)).content, '# 正文');
  assert.equal((await read('growth')).growth.recentEvidence[0].title, '证据');
  assert.equal((await read('project-report', '', 'p')).status, 'published');
  assert.equal((await read('guidance')).current.kind, 'guidance');
  assert.equal((await read('topics')).current.kind, 'topics');
  assert.equal((await read('competitions')).current.kind, 'competitions');
  assert.equal((await read('growth-weeks')).weeks[0], '2026-W49');
  await assert.rejects(read('growth-image', '2026-W49'), { code: 'WEEKLY_IMAGE_UNAVAILABLE' });
});

test('collection drafts and watched files remain bound to their student and project', async t => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'teacher-collection-'));
  const folder = path.join(base, 'watch');
  fs.mkdirSync(folder);
  const appRoot = path.join(base, 'app');
  const existing = path.join(folder, 'existing.txt');
  fs.writeFileSync(existing, 'exclude initial contents');
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  let config = null;
  let generation = 'generation1';
  const received = [];
  const collection = createTeacherCollection({
    root: () => appRoot, config: () => config,
    authorize: async input => ({ hostId: config.hostId, deviceId: config.deviceId, dataGeneration: generation,
      studentId: input.studentId, projectId: input.projectId, studentName: input.studentId }),
    stageFiles: (target, files) => { received.push({ target, files }); return received; },
    screenshot: async () => Buffer.from('Synthetic capture'),
  });
  t.after(() => collection.stopCapture());
  assert.equal(collection.state({ studentId: 'a', projectId: '' }).auto, null);
  config = { deviceId: 'teacher-1', hostId: 'host-1' };
  const a = { studentId: 'a', projectId: 'project-a' };
  const b = { studentId: 'b', projectId: '' };
  await collection.addConversation({ ...a, title: '比较进度', content: '# 模拟对话' });
  await collection.startCapture({ ...a, sourceId: 'screen:qa:0' }, true);
  assert.equal(collection.state(a).capture.active, true);
  await assert.rejects(collection.submit(a), /先结束截屏/);
  collection.stopCapture();
  assert.deepEqual(collection.state(a).files.map(item => item.sourceType),
    ['windows_teacher_agent_conversation', 'windows_teacher_screen_capture']);
  assert.equal(collection.state(b).files.length, 0);
  await collection.submit(a);
  assert.equal(received[0].target.projectId, 'project-a');
  assert.equal(path.basename(received[0].files[0].file), '智能体对话-比较进度.md');
  await collection.configureAuto(a, folder);
  const added = path.join(folder, 'new.txt');
  fs.writeFileSync(added, 'auto');
  await collection.tickAuto();
  assert.equal(received.length, 1);
  assert.equal(collection.state(b).auto.studentName, 'a');
  await collection.tickAuto();
  await collection.tickAuto();
  assert.equal(received.length, 2);
  assert.equal(received[1].files[0].file, added);
  assert.equal(received[1].files[0].sourceType, 'windows_teacher_auto_delivery');
  assert.equal(received[1].target.studentId, 'a');
  assert.equal(received[1].target.projectId, 'project-a');
  generation = 'generation2';
  fs.writeFileSync(path.join(folder, 'new-after-migration.txt'), 'must not move to a new generation');
  await collection.tickAuto();
  await collection.tickAuto();
  assert.equal(received.length, 2);
  assert.equal(collection.state(a).auto.enabled, false);
});
