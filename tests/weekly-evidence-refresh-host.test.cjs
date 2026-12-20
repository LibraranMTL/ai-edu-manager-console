'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { createTaskStoreService } = require('../electron/task-store-service.cjs');
const { createTaskStoreWriter } = require('../electron/task-store-writer.cjs');
const recovery = require('../electron/weekly-action-recovery.cjs');

test('host refreshes a settled all-insufficient report once, archives old result, and preserves unknown work', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'weekly-evidence-refresh-'));
  const writer = createTaskStoreWriter();
  const file = path.join(root, 'task-state.sqlite3');
  const guard = createTaskStoreService({ request: (...args) => writer.request(...args), normalizeTask: value => value });
  t.after(() => { writer.close(); fs.rmSync(root, { recursive: true, force: true }); });
  await guard.initialize(file);
  const report = path.join(root, 'report.md'), draft = path.join(root, 'draft.md');
  const old = '---\nstudent_id: student-a\nweek_start: 2026-12-14\nweek_end: 2026-12-20\ngrowth_fingerprint: growth-a\nstatus: published\n---\n\n## 本周重点\n\n资料不足。\n';
  fs.writeFileSync(report, old);
  fs.writeFileSync(draft, old.replace('published', 'pending_review'));
  const task = { id: 'weekly-fixture', title: '合成周建议', kind: 'weekly_action', sourceType: 'student', sourceId: 'student-a',
    status: 'succeeded', workKey: 'weekly:student-a:2026-12-14', sourceVersion: 'growth-a',
    executionId: 'ended-first', executionPhase: 'settled', adapterId: 'llm-api', executionMode: 'automatic',
    attempt: 1, recoveryBudget: { executionAttempts: 1, limits: { executionAttempts: 3 } },
    result: { status: 'completed', receipt: 'first' }, input: { growthFingerprint: 'growth-a', weeklyKnowledgeFingerprint: '' },
    expectedOutput: { draftPath: draft, publishPath: report, requiredSections: ['本周重点'] } };
  const unknown = { ...task, id: 'protected-unknown', status: 'waiting_result', executionId: 'unknown-first', executionPhase: 'unknown' };
  await guard.upsertTaskBatch([task, unknown]);
  const unknownBefore = JSON.stringify(guard.read(file, { taskIds: [unknown.id] }).value.tasks[0]);
  const candidate = { ...task, input: { ...task.input, weeklyKnowledgeFingerprint: 'new-fingerprint', weeklyKnowledgeEvidence: [{ id: 'weekly-knowledge-1' }] },
    idempotencyKey: 'weekly:student-a:2026-12-14:new-fingerprint' };
  const events = [];
  const context = vm.createContext({ fs, path, crypto,
    require: name => name === './weekly-action-recovery.cjs' ? recovery : require('../electron/' + name.replace('./', '')),
    weeklyActionRecoveryPending: new Set(), taskDispatchPending: new Map(), taskChildProcesses: new Map(),
    taskStoreGuard: guard, readTaskStore: selection => guard.read(file, selection).value,
    findStudentByKey: id => ({ id }), toHostStudent: value => value,
    buildWeeklyActionTask: () => candidate,
    taskExecutionUnresolved: () => false,
    automaticStudentTaskBlocked: () => false,
    taskWeekRange: () => ({ start: '2026-12-14', end: '2026-12-20' }),
    validateReportAutoPublication: () => ({ valid: true }), evidenceMarkers: () => [],
    studentAiManagerDir: () => path.join(root, '.ai-manager'),
    taskNow: () => '2026-12-18T14:00:00.000Z', taskAutomationEnabled: () => false,
    appendTaskEvent: (...args) => events.push(args) });
  const source = fs.readFileSync(path.join(__dirname, '../electron/main.cjs'), 'utf8');
  const start = source.indexOf('async function refreshWeeklyEvidence(');
  vm.runInContext(source.slice(start, source.indexOf('\n}', start) + 2), context);
  let preview = await context.refreshWeeklyEvidence({ taskId: task.id }, true);
  assert.equal(preview.action, 'refresh');
  await guard.patchTask(task.id, { updatedAt: '2026-12-18T13:59:00Z' });
  assert.equal((await context.refreshWeeklyEvidence({ taskId: task.id, expectedRevision: preview.revision }, false)).code, 'TASK_STORE_CONFLICT');
  preview = await context.refreshWeeklyEvidence({ taskId: task.id }, true);
  const applied = await context.refreshWeeklyEvidence({ taskId: task.id, expectedRevision: preview.revision }, false);
  assert.equal(applied.applied, true);
  const next = guard.read(file, { taskIds: [task.id] }).value.tasks[0];
  assert.equal(next.status, 'queued');
  assert.equal(next.attempt, 1);
  assert.equal(next.recoveryBudget.executionAttempts, 1);
  assert.equal(next.weeklyRecovery.priorPublications[0].result.receipt, 'first');
  assert.equal(fs.readFileSync(applied.reportBackup, 'utf8'), old);
  assert.equal(fs.existsSync(draft), false);
  assert.equal(fs.existsSync(applied.draftBackup), true);
  assert.equal((await context.refreshWeeklyEvidence({ taskId: task.id }, true)).action, 'keep');
  assert.equal(JSON.stringify(guard.read(file, { taskIds: [unknown.id] }).value.tasks[0]), unknownBefore);
  assert.equal(events.length, 1);
});
