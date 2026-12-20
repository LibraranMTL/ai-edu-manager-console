'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), vm = require('node:vm'), crypto = require('node:crypto');
const { createTaskStoreService } = require('../electron/task-store-service.cjs');
const { createTaskStoreWriter } = require('../electron/task-store-writer.cjs');
const recovery = require('../electron/weekly-action-recovery.cjs');

test('host recovers four isolated manual waits with durable archives, stale-preview protection and single-flight claims', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'weekly-host-recovery-'));
  const writer = createTaskStoreWriter();
  const file = path.join(root, 'tasks.json');
  const guard = createTaskStoreService({ request: (...args) => writer.request(...args), normalizeTask: value => value });
  t.after(() => { writer.close(); fs.rmSync(root, { recursive: true, force: true }); });
  await guard.initialize(file);
  const tasks = Array.from({ length: 4 }, (_, i) => ({ id: `weekly-fixture-${i}`, title: `合成周建议${i}`, kind: 'weekly_action', sourceType: 'student', sourceId: `s-${i}`,
    status: 'waiting_result', workKey: `weekly:s${i}:2026-12-14`, sourceVersion: `growth-${i}`, executionId: `manual-${i}`, adapterId: 'manual', executionMode: 'manual',
    attempt: 1, recoveryBudget: { executionAttempts: 0, deadlineAt: '2026-12-14T00:30:00Z' },
    result: { status: 'manual_required', packet: { promptPath: path.join(root, `old-${i}.txt`) } }, input: { date: '2026-12-14', weekStart: '2026-12-14', weekEnd: '2026-12-20' },
    expectedOutput: { draftPath: path.join(root, `draft-${i}.md`), publishPath: path.join(root, `publish-${i}.md`), requiredSections: ['行动建议'] } }));
  const protectedTask = { ...tasks[0], id: 'protected-unknown', workKey: 'protected-old-week', status: 'waiting_result', executionId: 'original-codex', adapterId: 'codex', executionMode: 'automatic', recoveryState: 'unknown' };
  await guard.upsertTaskBatch([...tasks, protectedTask]);
  const before = JSON.stringify(guard.read(file, { taskIds: [protectedTask.id] }).value.tasks[0]);
  const events = [];
  const context = vm.createContext({ require: name => name === './weekly-action-recovery.cjs' ? recovery : require('../electron/' + name.replace('./', '')),
    fs, path, crypto, taskDispatchPending: new Map(), weeklyActionRecoveryPending: new Set(), taskChildProcesses: new Map(),
    taskStoreGuard: guard, readTaskStore: selection => guard.read(file, selection).value,
    findStudentByKey: id => ({ id }), toHostStudent: value => value, checkLearningReportScope() {}, automaticStudentTaskBlocked: () => false,
    taskNow: () => '2026-12-18T13:00:00.000Z', taskAutomationEnabled: () => false,
    appendTaskEvent: (...args) => events.push(args) });
  const source = fs.readFileSync(path.join(__dirname, '../electron/main.cjs'), 'utf8');
  const start = source.indexOf('async function recoverWeeklyAction(');
  vm.runInContext(source.slice(start, source.indexOf('\n}', start) + 2), context);
  for (const task of tasks) {
    const unconfirmed = await context.recoverWeeklyAction({ taskId: task.id }, true);
    assert.equal(unconfirmed.action, 'technical_wait');
    const input = { taskId: task.id, manualResolution: 'not_executed' }; // Known fixture fact; never used against real tasks.
    let preview = await context.recoverWeeklyAction(input, true);
    if (task.id === tasks[0].id) {
      await guard.patchTask(task.id, { updatedAt: '2026-12-18T12:59:00Z' });
      assert.equal((await context.recoverWeeklyAction({ ...input, expectedRevision: preview.revision }, false)).code, 'TASK_STORE_CONFLICT');
      preview = await context.recoverWeeklyAction(input, true);
    }
    assert.equal(preview.action, 'requeue');
    const applied = await context.recoverWeeklyAction({ ...input, expectedRevision: preview.revision }, false);
    assert.equal(applied.applied, true);
    const next = guard.read(file, { taskIds: [task.id] }).value.tasks[0];
    assert.equal(next.status, 'queued'); assert.equal(next.requestedExecutor, 'auto'); assert.equal(next.attempt, 1);
    assert.deepEqual(next.weeklyRecovery.closedExecutions[0].result, task.result);
    assert.equal(next.recoveryBudget.deadlineAt, task.recoveryBudget.deadlineAt);
    assert.equal((await context.recoverWeeklyAction(input, true)).reason, 'already_recovered');
  }
  assert.equal(events.length, 4);
  const future = new Date(Date.now() + 60000).toISOString();
  await guard.patchTask(tasks[1].id, { nextRetryAt: future });
  assert.ok(!(await guard.listRunnableTasks({ limit: 20 })).tasks.some(item => item.id === tasks[1].id));
  assert.ok((await guard.listRunnableTasks({ limit: 20, includeDeferred: true })).tasks.some(item => item.id === tasks[1].id), 'restart must restore future report retry timers');
  const task = tasks[0];
  const request = { taskId: task.id, workKey: task.workKey, sourceVersion: task.sourceVersion, providerId: 'llm-api', sessionRunId: 'synthetic-session', dispatchOrigin: 'automatic', policyRevision: '1', profileId: 'learning_report_generation.v1' };
  const claims = await Promise.all([guard.claimTaskExecution(request), guard.claimTaskExecution(request)]);
  assert.equal(claims.filter(claim => claim.claimed).length, 1);
  assert.equal((await context.recoverWeeklyAction({ taskId: task.id }, true)).action, 'technical_wait');
  assert.equal(JSON.stringify(guard.read(file, { taskIds: [protectedTask.id] }).value.tasks[0]), before);
});
