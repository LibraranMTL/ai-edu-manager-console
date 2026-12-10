'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createServer } = require('node:http');
const { mkdtemp, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createConnectorStore } = require('../electron/external-agent-connector.cjs');
const { createExternalGateway } = require('../electron/external-agent-host.cjs');
const { run } = require('../electron/doubao-pilot-cli.cjs');

const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');

test('existing Doubao fixed connection can adopt policy scope without changing its credential', async t => {
  const root = await mkdtemp(join(tmpdir(), 'edu-doubao-upgrade-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const connectors = createConnectorStore(join(root, 'policy.json'), { students: () => [{ id: 's1' }, { id: 's2' }], projects: () => [] });
  await connectors.action('savePolicy', { preset: 'full', accessMode: 'all_authorized_students', revision: 0, confirmed: true });
  const { token, connectionId } = await connectors.action('createDoubaoConnection', { label: 'old Doubao', studentId: 's1', archiveOverwrite: true, confirmed: true });
  const old = await connectors.open(token, 'old-chat');
  assert.equal(old.studentId, 's1');
  assert.equal(old.capabilities.includes('archive:write'), true);
  await assert.rejects(connectors.action('adoptPolicyScope', { connectionId, expectedFixedStudentId: 's1' }), { code: 'CONSENT_REQUIRED' });
  await connectors.action('adoptPolicyScope', { connectionId, expectedFixedStudentId: 's1', confirmed: true });
  assert.throws(() => connectors.sessionAuth(token, 'old-chat', old.contextRevision), { code: 'CONTEXT_CHANGED' });
  const fresh = await connectors.open(token, 'old-chat');
  assert.equal(fresh.accessMode, 'all_authorized_students');
  assert.equal(fresh.capabilities.includes('archive:write'), false);
  assert.deepEqual(connectors.directory(token, fresh.sessionId, fresh.contextRevision).map(s => s.studentId), ['s1', 's2']);
  assert.equal(connectors.snapshot().connections.find(c => c.connectionId === connectionId).scopeMode, 'policy');
});

test('new Doubao read connection uses authorized student directory and rejects unscoped or revoked queries', async t => {
  const root = await mkdtemp(join(tmpdir(), 'edu-doubao-policy-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const students = [{ id: 's1', name: '合成甲' }, { id: 's2', name: '合成乙' }];
  const connectors = createConnectorStore(join(root, 'policy.json'), { students: () => students, projects: () => [] });
  await connectors.action('savePolicy', { preset: 'read', accessMode: 'all_authorized_students', revision: 0, confirmed: true });
  const connection = await connectors.action('createDoubaoConnection', { label: 'Doubao policy scope', scopeMode: 'policy', confirmed: true });
  assert.equal(connectors.snapshot().connections.find(c => c.connectionId === connection.connectionId).fixedStudentId, undefined);
  const gateway = createExternalGateway({ connectors, invoke: async ({ authContext }, _name, input) => {
    assert.equal(authContext.studentId, input.studentId);
    const row = { uri: `edu://student/${input.studentId}/knowledge/synthetic.md`, excerpt: '合成编号 HB-42' };
    return { ok: true, result: { resources: [row], items: [row] }, freshness: 'local' };
  } });
  const server = createServer(async (request, response) => {
    let raw = '';
    for await (const chunk of request) raw += chunk;
    try { response.end(JSON.stringify(await gateway(request.headers.authorization.slice(7), JSON.parse(raw)))); }
    catch (error) { response.writeHead(403).end(JSON.stringify({ ok: false, code: error.code })); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const credentialFile = join(root, 'credential'), configPath = join(root, 'connection.json');
  await writeFile(credentialFile, connection.token);
  await writeFile(configPath, JSON.stringify({ endpoint: `http://127.0.0.1:${server.address().port}/api/agent/connector`, credentialFile }));
  const cli = (command, value) => run(configPath, command, value === undefined ? undefined : encode(value));
  const opened = await cli('open', { sessionId: 'policy-chat' });
  assert.equal(opened.accessMode, 'all_authorized_students');
  assert.equal(opened.bindingRequired, false);
  const scope = { sessionId: opened.sessionId, contextRevision: opened.contextRevision };
  const directory = await cli('students', scope);
  assert.equal(directory.ok, true, JSON.stringify(directory));
  assert.deepEqual(directory.students.map(s => s.studentId), ['s1', 's2']);
  assert.equal((await cli('query', { ...scope, targetStudentId: 's2', question: '合成编号' })).items[0].source, 'edu://student/s2/knowledge/synthetic.md');
  assert.equal((await cli('query', { ...scope, question: '合成编号' })).code, 'TARGET_STUDENT_REQUIRED');
  assert.equal((await cli('query', { ...scope, targetStudentId: 's3', question: '合成编号' })).code, 'STUDENT_SCOPE_DENIED');
  await connectors.action('connection', { connectionId: connection.connectionId, status: 'revoked' });
  assert.equal((await cli('query', { ...scope, targetStudentId: 's2', question: '合成编号' })).code, 'CONNECTION_INACTIVE');
});

test('Doubao reads one fixed student over loopback and exposes only projected results', async t => {
  const root = await mkdtemp(join(tmpdir(), 'edu-doubao-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const students = [{ id: 's1' }, { id: 's2' }];
  const projects = [{ id: 'p1', studentIds: ['s1'] }, { id: 'p2', studentIds: ['s2'] }];
  const storePath = join(root, 'policy.json');
  let connectors = createConnectorStore(storePath, { students: () => students, projects: () => projects });
  await connectors.action('savePolicy', { preset: 'full', accessMode: 'all_authorized_students', revision: 0, confirmed: true });
  const existing = await connectors.action('createConnection', { hostType: 'workbuddy', label: 'existing' });
  const dock = { label: '豆包电脑版', studentId: 's1', confirmed: true };
  const { token, connectionId } = await connectors.action('createDoubaoConnection', dock);
  await assert.rejects(connectors.action('createDoubaoConnection', dock), { code: 'DOUBAO_CONNECTION_EXISTS' });
  students.push({ id: 'new' });
  const audits = [];
  let releasePending;
  let markStarted;
  const started = new Promise(resolve => { markStarted = resolve; });
  const gateway = () => createExternalGateway({
    connectors, audit: event => audits.push(event),
    invoke: async ({ authContext }, name, input) => {
      assert.equal(authContext.studentId, 's1');
      assert.equal(input.studentId, 's1');
      if (input.question === 'pending') await new Promise(resolve => { releasePending = resolve; markStarted(); });
      const resource = { uri: 'edu://student/s1/evidence/synthetic', excerpt: '证据'.repeat(300), relativePath: 'private/notes.md', name: '合成来源', title: '合成任务', status: 'completed' };
      const rows = input.question === 'empty' ? [] : [resource];
      return { ok: true, result: { resources: rows, items: rows, prompt: 'private' }, freshness: 'local' };
    },
  });
  const server = createServer(async (request, response) => {
    let payload = '';
    for await (const chunk of request) payload += chunk;
    try { response.end(JSON.stringify(await gateway()(request.headers.authorization.slice(7), JSON.parse(payload)))); }
    catch (error) { response.writeHead(403).end(JSON.stringify({ ok: false, code: error.code })); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const credentialFile = join(root, 'credential'), configPath = join(root, 'connection.json');
  await writeFile(credentialFile, token);
  await writeFile(configPath, JSON.stringify({ endpoint: `http://127.0.0.1:${server.address().port}/api/agent/connector`, credentialFile }));
  const cli = (command, value) => run(configPath, command, value === undefined ? undefined : encode(value));
  assert.equal((await cli('health')).status, 'authorized');
  const sessionId = 'synthetic-one';
  const session = await cli('open', { sessionId });
  assert.equal(session.studentId, 's1');
  assert.equal(session.accessMode, 'session_bound');
  const scope = { sessionId, contextRevision: session.contextRevision, targetStudentId: 's1' };
  const result = await cli('query', { ...scope, question: '合成证据' });
  assert.deepEqual(result.items, [{ source: 'edu://student/s1/evidence/synthetic', excerpt: '证据'.repeat(240) }]);
  assert.equal((await cli('archive', scope)).items[0].name, '合成来源');
  assert.equal((await cli('tasks', scope)).items[0].status, 'completed');
  assert.equal((await cli('query', { ...scope, question: 'empty' })).outcome, 'no_evidence');
  assert.equal((await cli('archive', { ...scope, targetStudentId: 'new' })).code, 'STUDENT_SCOPE_DENIED');
  assert.equal((await cli('archive', { ...scope, projectId: 'p2' })).code, 'PROJECT_SCOPE_DENIED');
  assert.equal((await cli('tasks', { ...scope, contextRevision: 0 })).code, 'CONTEXT_CHANGED');
  await assert.rejects(gateway()(token, { action: 'submit', ...scope }), { code: 'CAPABILITY_DENIED' });
  await assert.rejects(gateway()(token, { action: 'invoke', name: 'report.read', ...scope }), { code: 'CAPABILITY_DENIED' });
  assert.ok(connectors.auth(existing.token).capabilities.includes('material:upload'));
  connectors = createConnectorStore(storePath, { students: () => students, projects: () => projects });
  assert.equal((await cli('archive', scope)).ok, true);
  assert.ok(audits.some(event => event.operation === 'knowledge.query' && event.studentId === 's1'));
  assert.ok(!JSON.stringify(audits).includes('合成证据'));
  const pending = cli('query', { ...scope, question: 'pending' });
  await started;
  await connectors.action('connection', { connectionId, status: 'revoked' });
  releasePending();
  assert.equal((await pending).code, 'CONNECTION_INACTIVE');
  assert.equal((await cli('health')).code, 'CONNECTION_INACTIVE');
  assert.ok(connectors.auth(existing.token));
  await new Promise(resolve => server.close(resolve));
  assert.equal((await cli('health')).code, 'HOST_OFFLINE');
});

test('Doubao archive rewrite is separately authorized, scoped and denied after revoke', async t => {
  const root = await mkdtemp(join(tmpdir(), 'edu-doubao-edit-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const connectors = createConnectorStore(join(root, 'policy.json'), { students: () => [{ id: 's1' }, { id: 's2' }], projects: () => [] });
  await connectors.action('savePolicy', { preset: 'full', revision: 0, confirmed: true });
  const { token, connectionId } = await connectors.action('createDoubaoConnection', { label: 'Doubao edit', studentId: 's1', archiveOverwrite: true, confirmed: true });
  assert.ok(connectors.auth(token).capabilities.includes('archive:write'));
  assert.equal(connectors.auth(token).capabilities.includes('material:upload'), false);
  let writes = 0;
  const gateway = createExternalGateway({ connectors,
    invoke: async (_, name) => ({ ok: true, result: name === 'archive.read' ? { uri: 'edu://student/s1/archive/record.md', content: 'before', sha256: 'a'.repeat(64), bytes: 6 } : {} }),
    writer: { submit: async (_, body) => { writes++; assert.equal(body.name, 'archive.replace'); return { ok: true, intent: { status: 'completed' } }; }, status: async () => ({ ok: true, intent: { status: 'completed' } }) },
  });
  const server = createServer(async (request, response) => {
    let payload = '';
    for await (const part of request) payload += part;
    try { response.end(JSON.stringify(await gateway(request.headers.authorization.slice(7), JSON.parse(payload)))); }
    catch (error) { response.writeHead(403).end(JSON.stringify({ ok: false, code: error.code })); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const credentialFile = join(root, 'credential'), configPath = join(root, 'connection.json');
  await writeFile(credentialFile, token);
  await writeFile(configPath, JSON.stringify({ endpoint: `http://127.0.0.1:${server.address().port}/api/agent/connector`, credentialFile }));
  const cli = (command, body) => run(configPath, command, body === undefined ? undefined : encode(body));
  const opened = await cli('open', { sessionId: 'edit' });
  const scope = { sessionId: 'edit', contextRevision: opened.contextRevision, targetStudentId: 's1' };
  assert.equal((await cli('read', { ...scope, path: 'record.md' })).content, 'before');
  assert.equal((await cli('replace', { ...scope, path: 'record.md', expectedSha256: 'a'.repeat(64), content: 'after', idempotencyKey: 'one' })).intent.status, 'completed');
  assert.equal(writes, 1);
  assert.equal((await cli('replace', { ...scope, targetStudentId: 's2', path: 'record.md', expectedSha256: 'a'.repeat(64), content: 'bad', idempotencyKey: 'two' })).code, 'STUDENT_SCOPE_DENIED');
  await connectors.action('connection', { connectionId, status: 'revoked' });
  assert.equal((await cli('read', { ...scope, path: 'record.md' })).code, 'CONNECTION_INACTIVE');
});
