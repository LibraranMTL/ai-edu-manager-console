'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { resolvePolicy, providersFor, dispatchAgent } = require('../electron/agent-control-plane.cjs');
const { requestedForTask, normalizeAiRouting, isUnsentTask } = require('../electron/ai-task-routing.cjs');
const { migrateAiRouting, restoreAiRouting } = require('../electron/ai-routing-migration.cjs');
const { createProjectStateStore } = require('../electron/project-state-store.cjs');
const registry = require('../electron/ai-executor-registry.cjs').executorRegistry();
const digest = 'digest_host_mediated.v1';
const store = { policies: {}, global: { enabled: true, version: 4, order: ['llm-api', 'workbuddy', 'codex'], desktopHandoff: true } };
const student = { id: 's1', agentTool: 'workbuddy', aiRouting: { mode: 'follow_center' } };
function policy(owner = student, profile = digest, project, locked = '') {
  return resolvePolicy(store, { studentId: owner.id, projectId: project?.id }, profile, owner, project, registry, locked);
}

test('student and project manual/automatic dispatch select LLM API before their associated tool', async () => {
  for (const project of [undefined, { id: 'p', agentTool: 'codex', aiRouting: { mode: 'follow_center' } }]) {
    for (const requested of ['workbuddy', 'auto']) {
      const task = { status: 'pending', input: {} };
      const calls = [];
      const result = await dispatchAgent({ policy: policy(student, digest, project), profile: digest,
        requested: requestedForTask(task, project || student, requested),
        attempt: async id => { calls.push(id); return { ok: true }; }, record: async () => {} });
      assert.equal(result.ok, true); assert.deepEqual(calls, ['llm-api']);
    }
  }
});
test('all five contracts inherit order, fixed routes constrain providers, task locks override within global permissions', () => {
  for (const profile of Object.keys(require('../electron/ai-executor-registry.cjs').PROFILES)) {
    assert.equal(providersFor(policy(student, profile), profile)[0], 'llm-api');
  }
  const fixed = { ...student, aiRouting: { mode: 'fixed', providerId: 'codex' } };
  assert.deepEqual(providersFor(policy(fixed), digest), ['codex']);
  assert.deepEqual(providersFor(policy(fixed, digest, undefined, 'llm-api'), digest), ['llm-api']);
  const disabled = structuredClone(store); disabled.global.disabledProviders = ['llm-api'];
  const llmFixed = { ...student, aiRouting: { mode: 'fixed', providerId: 'llm-api' } };
  assert.deepEqual(providersFor(resolvePolicy(disabled, {}, digest, llmFixed, null, registry), digest), []);
  disabled.global.enabled = false;
  assert.deepEqual(providersFor(resolvePolicy(disabled, {}, digest, student, null, registry), digest), []);
  assert.deepEqual(providersFor(resolvePolicy({ policies: {} }, {}, digest, student, null, registry), digest), []);
  assert.throws(() => normalizeAiRouting({ mode: 'fixed' }), /无效/);
});
test('only pre-send failures fall through; fixed, accepted and unknown results never dispatch a second provider', async () => {
  for (const [owner, response, expected] of [
    [student, { ok: false, code: 'AGENT_UNAVAILABLE', stage: 'not_sent' }, ['llm-api', 'workbuddy']],
    [student, { ok: false, code: 'EXECUTION_UNRESOLVED', stage: 'unknown' }, ['llm-api']],
    [{ ...student, aiRouting: { mode: 'fixed', providerId: 'llm-api' } }, { ok: false, code: 'AGENT_UNAVAILABLE', stage: 'not_sent' }, ['llm-api']],
  ]) {
    const calls = [];
    await dispatchAgent({ policy: policy(owner), profile: digest, requested: 'auto', record: async () => {},
      attempt: async id => { calls.push(id); return calls.length === 1 ? response : { ok: true }; } });
    assert.deepEqual(calls, expected);
  }
});
test('running, receipts, unknown executions and user locks retain their identities', () => {
  for (const extra of [{ status: 'running', executionId: 'x' }, { status: 'waiting_result' },
    { recoveryState: 'unknown' }, { executionId: 'old' }, { input: { materialExecution: { batchId: 'b', phase: 'committing' } } },
    { input: { digestBatchId: 'b' } }, { executorLocked: true }]) {
    const task = { id: 't', status: 'pending', requestedExecutor: 'codex', ...extra };
    const before = structuredClone(task);
    assert.equal(isUnsentTask(task), false);
    assert.equal(requestedForTask(task, student, 'codex'), 'codex');
    assert.deepEqual(task, before);
  }
});

test('real project SQLite and student JSON migration resumes per record and preserves sources, pauses, receipts and later fixed choices', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-ai-routing-'));
  const projects = createProjectStateStore({ dbPath: path.join(root, 'projects.sqlite3') });
  t.after(() => { projects.close(); fs.rmSync(root, { recursive: true, force: true }); });
  projects.initialize();
  projects.upsert({ id: 'p1', name: 'Archived', status: 'archived', agentTool: 'workbuddy', studentIds: ['s1'], assetIds: ['asset1'], stagingItems: [{ id: 'st1', status: 'collected' }] });
  const studentFile = path.join(root, 'students.json');
  const rows = [student, { id: 's2', agentTool: 'codex', activityStatus: 'paused', disabledPeriodicTaskGroups: ['learning_reports'] }].map(row => { const r = structuredClone(row); delete r.aiRouting; return r; });
  fs.writeFileSync(studentFile, JSON.stringify(rows));
  const tasks = [{ status: 'waiting_result', executionId: 'keep', adapterId: 'codex', result: { receipt: 'keep' } }];
  const tasksBefore = JSON.stringify(tasks), before = projects.get('p1');
  let fail = true;
  const options = { directory: path.join(root, 'migration'),
    list: kind => kind === 'project' ? projects.listMetadata() : JSON.parse(fs.readFileSync(studentFile)),
    get: (kind, id) => kind === 'project' ? projects.getMetadata(id) : JSON.parse(fs.readFileSync(studentFile)).find(row => row.id === id),
    patch: async (kind, id, patch, record) => {
      if (kind === 'project') { if (fail) { fail = false; throw Object.assign(Error('busy'), { code: 'SQLITE_BUSY' }); } projects.patchProjectMetadata(id, patch, record.revision); }
      else { const current = JSON.parse(fs.readFileSync(studentFile)); fs.writeFileSync(studentFile, JSON.stringify(current.map(row => row.id === id ? { ...row, ...patch } : row))); }
    } };
  assert.equal((await migrateAiRouting(options)).status, 'waiting');
  assert.equal((await migrateAiRouting(options)).status, 'completed');
  const after = projects.get('p1');
  assert.deepEqual(after.aiRouting, { mode: 'follow_center' });
  for (const key of ['agentTool', 'status', 'studentIds', 'assetIds', 'stagingItems']) assert.deepEqual(after[key], before[key]);
  const migrated = JSON.parse(fs.readFileSync(studentFile));
  for (let i = 0; i < rows.length; i++) { const copy = { ...migrated[i] }; delete copy.aiRouting; assert.deepEqual(copy, rows[i]); }
  projects.patchProjectMetadata('p1', { aiRouting: { mode: 'fixed', providerId: 'codex' } });
  await migrateAiRouting(options);
  assert.equal(projects.getMetadata('p1').aiRouting.providerId, 'codex');
  assert.equal(JSON.stringify(tasks), tasksBefore);
  const backup = JSON.parse(fs.readFileSync(path.join(root, 'migration/before.json')));
  assert.equal(backup.entries.find(row => row.id === 'p1').before.agentTool, 'workbuddy');
  assert.equal(backup.entries.find(row => row.id === 'p1').before.aiRouting, null);
  const restored = await restoreAiRouting(options);
  assert.equal(restored.filter(row => row.state === 'restored').length, 2);
  assert.equal(projects.getMetadata('p1').aiRouting.providerId, 'codex');
  assert.equal(JSON.parse(fs.readFileSync(studentFile))[1].activityStatus, 'paused');
});

test('interruption after a record write resumes without rewriting it or replacing the before-image', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-routing-crash-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const row = { id: 'crash-student', agentTool: 'workbuddy', goal: 'keep' };
  let writes = 0;
  const options = { directory, list: kind => kind === 'student' ? [row] : [], get: () => row,
    patch: (_, __, patch) => { writes++; Object.assign(row, patch); }, afterWrite: () => { throw Error('simulated process interruption'); } };
  assert.equal((await migrateAiRouting(options)).status, 'waiting');
  const before = fs.readFileSync(path.join(directory, 'before.json'), 'utf8');
  assert.equal((await migrateAiRouting(options)).status, 'completed');
  assert.equal(writes, 1);
  assert.equal(fs.readFileSync(path.join(directory, 'before.json'), 'utf8'), before);
  assert.equal(row.goal, 'keep');
});

test('cold-cache probe completion cannot let a lower-priority provider jump ahead of LLM API', async () => {
  const { createDispatchCapabilityGate } = require('../electron/agent-capability-readiness.cjs');
  let release;
  const gate = createDispatchCapabilityGate({ probe: async id => id === 'llm-api' ? await new Promise(resolve => { release = resolve; }) : { state: 'available' } });
  try {
    const request = { providers: ['llm-api', 'workbuddy'], profileId: digest, configRevision: 'routing-fixture', strictOrder: true };
    assert.equal(gate.ensureReady(request).decision, 'wait');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(gate.ensureReady(request).decision, 'wait');
    release({ state: 'available' });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(gate.ensureReady(request).providerId, 'llm-api');
  } finally { gate.close(); }
});
