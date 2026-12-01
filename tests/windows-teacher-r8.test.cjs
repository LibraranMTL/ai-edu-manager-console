'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomBytes, randomUUID } = require('node:crypto');
const { createTeacherService, PREFIX } = require('../electron/windows-teacher-service.cjs');
const { callHost, createIdentity } = require('../electron/windows-teacher-tls.cjs');
const { manage } = require('../electron/windows-teacher-agent-install.cjs');
const { tools } = require('../electron/windows-teacher-mcp.cjs');

const secret = () => randomBytes(32).toString('hex');

test('HTTPS teacher device can only query current scoped students, with immediate revocation and distinct read-only sessions', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-teacher-test-'));
  const records = ['a', 'b', 'c'].map(id => ({ id, name: id.toUpperCase() }));
  const invocations = [];
  let block, entered;
  const host = createTeacherService({
    root, address: '127.0.0.1', port: 0, discovery: false,
    protect: value => value, unprotect: value => value, ready: () => true,
    identity: () => ({ hostId: 'test-r8', dataGeneration: 'g1' }),
    students: () => records, projects: () => [
      { id: 'pa', studentIds: ['a'] }, { id: 'shared', studentIds: ['a', 'c'] },
    ],
    read: (req, student) => ({ ok: true, student }),
    async query(id, name, input, projects) {
      invocations.push({ id, name, input, projects });
      entered?.();
      if (block) await block;
      return { ok: true, source: 'edu://student/' + id };
    },
    upload(req, res, url, target) { res.end(JSON.stringify({ ok: true, target })); },
  });
  t.after(async () => { await host.stop(); fs.rmSync(root, { recursive: true, force: true }); });
  await host.start();
  const address = 'https://127.0.0.1:' + host.snapshot().port;
  const invite = host.makeInvite(address);
  const connection = { address, cert: invite.cert, token: secret() };
  const id = 'win-teacher-' + randomUUID();
  const get = (suffix, opts) => callHost(connection, PREFIX + suffix, opts);
  const query = (action, data = {}) => get('/agent', { body: { action, ...data } });
  assert.equal((await get('/health')).hostId, 'test-r8');
  await assert.rejects(callHost({ ...connection, cert: createIdentity().cert }, PREFIX + '/health'));
  await assert.rejects(get('/students'), { code: 'DEVICE_UNAUTHORIZED' });
  const pair = { proof: connection.token, hostId: invite.hostId, deviceId: id, name: 'QA teacher', invitation: invite.invitation };
  assert.equal((await get('/pair', { body: pair })).status, 'pending');
  await assert.rejects(get('/pair', { body: { ...pair, deviceId: 'win-teacher-' + randomUUID(), proof: secret() } }), { code: 'INVITATION_EXPIRED' });
  await assert.rejects(get('/students'), { code: 'DEVICE_PENDING' });
  assert.deepEqual([ (await get('/status')).protocol, (await get('/status')).status ], [1, 'pending']);
  host.update(id, { scope: 'selected', studentIds: ['a', 'b'], agent: true });
  assert.deepEqual((await get('/students')).students.map(s => s.studentId), ['a', 'b']);
  assert.deepEqual((await get('/student/a/projects')).projects.map(p => p.id), ['pa']);
  await assert.rejects(get('/student/a/project-files/shared'), { code: 'PROJECT_SCOPE_DENIED' });
  await assert.rejects(get('/upload?studentId=c&uploadId=' + randomUUID()), { code: 'STUDENT_SCOPE_DENIED' });
  assert.equal((await get('/upload?studentId=a&projectId=pa&uploadId=' + randomUUID())).target.studentId, 'a');

  const old = await query('open');
  await assert.rejects(query('queryMany', { ...old, name: 'student.overview', studentIds: ['a', 'c'] }), { code: 'STUDENT_SCOPE_DENIED' });
  assert.equal(invocations.length, 0);
  const found = await query('queryMany', { ...old, name: 'knowledge.query', studentIds: 'all', input: { question: 'compare' } });
  assert.deepEqual(found.results.map(item => item.result.source), ['edu://student/a', 'edu://student/b']);
  assert.equal(found.results[0].omittedMixedProjects, true);
  assert.deepEqual(invocations[0].projects, ['pa']);
  await assert.rejects(query('query', { ...old, name: 'material.upload', studentId: 'a' }), { code: 'READ_CAPABILITY_REQUIRED' });
  host.update(id, { scope: 'all', agent: true });
  records.push({ id: 'd', name: 'D' });
  assert.equal((await get('/students')).students.length, 4);
  await assert.rejects(query('students', old), { code: 'AGENT_SESSION_REQUIRED' });

  const current = await query('open');
  let release;
  block = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { entered = resolve; });
  const check = assert.rejects(query('query', { ...current, studentId: 'a', name: 'student.overview' }), { code: 'AGENT_SCOPE_CHANGED' });
  await started;
  host.update(id, { scope: 'all', agent: false });
  release();
  await check;
  await assert.rejects(query('open'), { code: 'AGENT_DISABLED' });
  host.update(id, { revoke: true });
  await assert.rejects(get('/status'), { code: 'DEVICE_UNAUTHORIZED' });
});

test('teacher MCP installs, repairs and removes only its entry in Codex and WorkBuddy', t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-teacher-mcp-test-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const root = path.join(home, 'bridge');
  const codex = path.join(home, '.codex', 'config.toml');
  const buddy = path.join(home, '.workbuddy', 'mcp.json');
  fs.mkdirSync(path.dirname(codex));
  fs.mkdirSync(path.dirname(buddy));
  const originalToml = 'model = "test"\n[mcp_servers.other]\ncommand = "other.exe"\n';
  const originalJson = { mcpServers: { other: { command: 'other.exe' } }, preserve: true };
  fs.writeFileSync(codex, originalToml);
  fs.writeFileSync(buddy, JSON.stringify(originalJson));
  for (const provider of ['codex', 'workbuddy']) {
    const options = { home, provider, root, command: 'Teacher.exe' };
    assert.equal(manage(options, 'inspect').configured, false);
    assert.equal(manage(options, 'install').restartRequired, true);
    assert.equal(manage(options, 'install').restartRequired, false);
    assert.equal(manage(options, 'inspect').configured, true);
    const relocated = { ...options, command: 'Teacher repaired.exe' };
    assert.equal(manage(relocated, 'inspect').configured, false);
    assert.equal(manage(relocated, 'install').restartRequired, true);
    manage(relocated, 'remove');
  }
  assert.equal(fs.readFileSync(codex, 'utf8'), originalToml);
  assert.deepEqual(JSON.parse(fs.readFileSync(buddy, 'utf8')), originalJson);
  fs.writeFileSync(codex, originalToml + '[mcp_servers.ai-education-teacher]\ncommand = "manual.exe"\n');
  assert.throws(() => manage({ home, provider: 'codex', root, command: 'Teacher.exe' }, 'install'), /同名/);
  assert.ok(tools.every(item => item.annotations.readOnlyHint));
});
