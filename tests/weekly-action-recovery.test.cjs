'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { planWeeklyActionRecovery, recoveryPatch, reportProviderCandidates, reportFailurePlan } = require('../electron/weekly-action-recovery.cjs');
const { reportInput, renderReportDraft } = require('../electron/learning-report-generation.cjs');
const { validateDailyActionDocument } = require('../electron/task-protocol.cjs');
const { recoveryPlan } = require('../electron/task-recovery-experience.cjs');
const task = () => ({ id: 'weekly-1', kind: 'weekly_action', sourceType: 'student', sourceId: 'student-a', status: 'waiting_result',
  adapterId: 'manual', executionId: 'manual-123', executionMode: 'manual', result: { status: 'manual_required', packet: { promptPath: 'old-command' } },
  attempt: 2, workKey: 'weekly:a:week', sourceVersion: 'source-v1', recoveryBudget: { executionAttempts: 2 },
  input: { studentId: 'student-a', date: '2026-12-14', weekStart: '2026-12-14', weekEnd: '2026-12-20', growthFingerprint: 'growth-v1',
    studentName: '合成学生', eligibleEvidenceIds: ['e1'], eligibleEvidence: [{ id: 'e1', status: 'confirmed', observation: '记录三组载荷数据。' }] },
  expectedOutput: { requiredSections: ['本周重点', '行动建议', '依据来源'] } });
const proof = () => ({ scopeValid: true, activeAttempt: false, draft: { exists: false }, published: { valid: false } });

test('a recent modified date cannot make an older cycle, other student or stale evidence current', () => {
  const { weeklyPublicationIsCurrent } = require('../electron/weekly-action-recovery.cjs');
  const content = '---\nstudent_id: s1\nweek_start: 2026-12-14\nweek_end: 2026-12-20\ngrowth_fingerprint: g1\nupdated: 2026-12-18\nstatus: published\n---\n';
  const input = { content, studentId: 's1', week: { start: '2026-12-14', end: '2026-12-20' }, growthFingerprint: 'g1' };
  assert.equal(weeklyPublicationIsCurrent(input), true);
  assert.equal(weeklyPublicationIsCurrent({ ...input, studentId: 's2' }), false);
  assert.equal(weeklyPublicationIsCurrent({ ...input, growthFingerprint: 'new-evidence' }), false);
  assert.equal(weeklyPublicationIsCurrent({ ...input, content: content.replace('week_start: 2026-12-14', 'week_start: 2026-12-07') }), false);
});

test('current verified artifacts take priority without issuing another request', () => {
  const t = task();
  assert.equal(planWeeklyActionRecovery(t, { ...proof(), draft: { exists: true, valid: true } }).action, 'reuse_draft');
  assert.equal(planWeeklyActionRecovery(t, { ...proof(), published: { valid: true } }).action, 'reuse_published');
  assert.equal(planWeeklyActionRecovery(t, { ...proof(), draft: { exists: true, valid: false } }).action, 'technical_wait');
  assert.equal(planWeeklyActionRecovery({ ...t, status: 'succeeded' }, proof()).action, 'keep');
});
test('exported manual packets require execution evidence; unknown, live and paused tasks never requeue', () => {
  assert.equal(planWeeklyActionRecovery(task(), proof()).action, 'technical_wait');
  const e = { ...proof(), manualResolution: 'not_executed' };
  for (const change of [{ recoveryState: 'unknown' }, { businessOutcome: 'execution_unknown' }, { executionPhase: 'started' },
    { automationSuspended: true }, { status: 'cancelled' }, { executorLocked: true }])
    assert.notEqual(planWeeklyActionRecovery({ ...task(), ...change }, e).action, 'requeue');
  for (const extra of [{ processAlive: true }, { activeAttempt: true }, { scopeValid: false }, { paused: true }])
    assert.notEqual(planWeeklyActionRecovery(task(), { ...e, ...extra }).action, 'requeue');
  assert.equal(planWeeklyActionRecovery(task(), { ...e, receipt: { exists: true } }).reason, 'existing_receipt_requires_validation');
});
test('verified manual closure preserves packet, identity and accumulated budget; replay cannot re-close it', () => {
  const t = task(), patch = recoveryPatch(t, { ...proof(), manualResolution: 'ended_without_result' }, '2026-12-18T13:00:00.000Z');
  const next = { ...t, ...patch };
  assert.equal(next.requestedExecutor, 'auto'); assert.equal(next.attempt, 2);
  assert.deepEqual(next.recoveryBudget, t.recoveryBudget); assert.equal(next.workKey, t.workKey); assert.equal(next.sourceVersion, t.sourceVersion);
  assert.deepEqual(next.weeklyRecovery.closedExecutions[0].result, t.result);
  assert.equal(next.weeklyRecovery.closedExecutions[0].executionId, t.executionId);
  assert.equal(planWeeklyActionRecovery(next, { ...proof(), manualResolution: 'ended_without_result' }).reason, 'already_recovered');
  assert.equal(planWeeklyActionRecovery({ ...next, status: 'running', executionPhase: 'started' }, proof()).action, 'technical_wait');
});
test('only confirmed ended requests may fail over; priority and retry counts survive restart', () => {
  const t = { ...task(), attempt: 2 }, at = Date.parse('2026-12-18T13:00:00Z');
  assert.equal(reportFailurePlan(t, { sent: true, received: false, providerId: 'llm-api', now: at }).action, 'reconcile');
  const retry = reportFailurePlan(t, { sent: false, received: false, stage: 'not_sent', providerId: 'llm-api', now: at });
  assert.equal(retry.action, 'retry');
  const restored = JSON.parse(JSON.stringify({ ...t, routeAttempts: retry.routeAttempts, weeklyRecovery: { providerFailures: retry.providerFailures } }));
  assert.deepEqual(reportProviderCandidates(restored, ['llm-api', 'codex', 'workbuddy'], at), ['codex', 'workbuddy']);
  assert.deepEqual(reportProviderCandidates(restored, ['llm-api', 'codex'], Date.parse(retry.retryAt)), ['codex']);
  assert.deepEqual(reportProviderCandidates(restored, ['llm-api', 'codex'], at + 900001), ['llm-api', 'codex']);
  assert.equal(reportFailurePlan({ ...t, attempt: 6 }, { sent: false, now: at }).action, 'technical_wait');
  assert.equal(reportFailurePlan(t, { sent: true, received: true, code: 'ENOSPC', now: at }).action, 'technical_wait');
});
test('weekly contract binds week and student, sanitizes planning context and satisfies daily validator in both languages', () => {
  for (const locale of ['zh-CN', 'en']) {
    const t = task(); t.input.reportLocale = locale;
    t.input.projects = [{ name: '合成学生项目', path: 'C:/private-original' }];
    const input = reportInput(t);
    assert.ok(!JSON.stringify(input).includes('private-original'));
    assert.ok(!JSON.stringify(input).includes('合成学生项目'));
    const result = { ...input.identity, sections: input.headings.map(heading => ({ heading, points: [{ text: locale === 'en' ? 'Repeat the load experiment.' : '复测承重实验。', evidenceIds: ['e1'] }] })) };
    const draft = renderReportDraft(input, result, '2026-12-18');
    assert.equal(validateDailyActionDocument(draft, { expectedDate: '2026-12-14', requiredSections: input.headings }).valid, true);
    assert.match(draft, /week_end: 2026-12-20/);
    assert.throws(() => renderReportDraft(input, { ...result, studentId: 'other' }, '2026-12-18'));
    assert.throws(() => reportInput({ ...t, input: { ...t.input, periodStart: '2026-12-07' } }));
  }
});
test('report technical wait does not instruct users to copy old commands', () => {
  const t = { ...task(), status: 'queued', capabilityWait: { nextRetryAt: '2026-12-18T13:02:00Z' } };
  const plan = recoveryPlan(t);
  assert.equal(plan.action, 'wait_for_provider'); assert.deepEqual(plan.userSteps, []);
  const presentation = require('../electron/task-read-model.cjs').taskPresentation({ ...t, capabilityWait: null, status: 'blocked', settlementState: 'technical_wait' });
  assert.equal(presentation.phaseLabel, '技术等待'); assert.equal(presentation.requiresUserAction, false);
});
test('a verified report retry wakes after its deadline without resetting its execution budget', () => {
  const { automaticTaskDispatchDecision } = require('../electron/task-auto-dispatch.cjs');
  const now = Date.parse('2026-12-18T13:00:00Z'), retryAt = new Date(now + 60000).toISOString();
  const t = { ...task(), status: 'queued', executor: 'llm-api', adapterId: 'llm-api', executionMode: 'automatic',
    executionPhase: 'settled', error: { code: 'NETWORK_ERROR' }, nextRetryAt: retryAt, scheduledAt: '',
    weeklyRecovery: { reportRetry: { executionId: 'manual-123', attempt: 2, nextRetryAt: retryAt, stopConfirmed: true } } };
  assert.equal(automaticTaskDispatchDecision(t, { now }).reason, 'report_retry_wait');
  assert.equal(automaticTaskDispatchDecision(JSON.parse(JSON.stringify(t)), { now: now + 60001 }).eligible, true);
  assert.equal(automaticTaskDispatchDecision({ ...t, executionPhase: 'unknown' }, { now: now + 60001 }).eligible, false);
  assert.equal(automaticTaskDispatchDecision({ ...t, executionId: 'changed' }, { now: now + 60001 }).eligible, false);
  assert.equal(t.attempt, 2);
  const restored = { ...task(), ...recoveryPatch(task(), { ...proof(), manualResolution: 'not_executed' }, new Date(now).toISOString()) };
  assert.equal(automaticTaskDispatchDecision(restored, { now }).eligible, true);
});
