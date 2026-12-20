'use strict';
const crypto = require('node:crypto');
const { taskExecutionUnresolved } = require('./task-recovery-policy.cjs');
const { frontmatterValue } = require('./report-auto-publication.cjs');

function weeklyPublicationIsCurrent({ content, studentId, week, growthFingerprint, weeklyKnowledgeFingerprint = '' }) {
  return frontmatterValue(content, 'student_id') === String(studentId)
    && frontmatterValue(content, 'week_start') === week.start
    && frontmatterValue(content, 'week_end') === week.end
    && Boolean(growthFingerprint) && frontmatterValue(content, 'growth_fingerprint') === String(growthFingerprint)
    && (!weeklyKnowledgeFingerprint || frontmatterValue(content, 'weekly_knowledge_fingerprint') === String(weeklyKnowledgeFingerprint));
}

function auditRevision(task, evidence) {
  return crypto.createHash('sha256').update(JSON.stringify({ task, evidence })).digest('hex');
}
function planWeeklyActionRecovery(task, evidence = {}) {
  const result = (action, reason) => ({ action, reason, revision: auditRevision(task, evidence) });
  if (task?.kind !== 'weekly_action' || task.sourceType !== 'student') return result('keep', 'wrong_task_kind');
  if (task.status === 'succeeded') return result('keep', 'already_completed');
  if (['cancelled', 'archived', 'suspended'].includes(task.status) || task.automationSuspended || evidence.paused)
    return result('keep', 'paused_or_cancelled');
  if (!evidence.scopeValid) return result('technical_wait', 'scope_changed');
  if (evidence.processAlive || evidence.activeAttempt) return result('technical_wait', 'active_execution');
  if (taskExecutionUnresolved(task) || task.businessOutcome === 'execution_unknown' || task.executionUnresolved === true || ['send_intent', 'started', 'unknown'].includes(task.executionPhase))
    return result('technical_wait', 'execution_unresolved');
  if (evidence.draft?.exists) return result(evidence.draft.valid ? 'reuse_draft' : 'technical_wait', evidence.draft.valid ? 'validated_current_draft' : 'existing_draft_invalid');
  if (evidence.published?.valid) return result('reuse_published', 'validated_current_publication');
  if (evidence.receipt?.exists) return result('technical_wait', 'existing_receipt_requires_validation');
  if (task.executorLocked) return result('keep', 'explicit_executor_lock');
  if (task.weeklyRecovery?.version === 1 && task.status === 'queued' && !task.executionId && task.requestedExecutor === 'auto')
    return result('keep', 'already_recovered');
  const manualPacket = task.executionMode === 'manual' && task.adapterId === 'manual'
    && /^manual-/.test(task.executionId || '') && task.result?.status === 'manual_required'
    && !task.executionProvenance?.externalRunRef;
  if (manualPacket) return result(['not_executed', 'ended_without_result'].includes(evidence.manualResolution)
    ? 'requeue' : 'technical_wait', ['not_executed', 'ended_without_result'].includes(evidence.manualResolution)
    ? 'manual_packet_closed_by_execution_evidence' : 'manual_distribution_unresolved');
  if (task.executionId && !['not_sent', 'settled'].includes(task.executionPhase)) return result('technical_wait', 'execution_unresolved');
  return result(['pending', 'approved', 'queued', 'blocked', 'failed', 'timed_out'].includes(task.status) ? 'requeue' : 'keep', 'no_inflight_execution');
}
function recoveryPatch(task, evidence, now) {
  const plan = planWeeklyActionRecovery(task, evidence);
  if (plan.action !== 'requeue') throw Object.assign(Error(plan.reason), { code: 'WEEKLY_RECOVERY_NOT_SAFE' });
  const previous = { executionId: task.executionId, adapterId: task.adapterId, executionMode: task.executionMode,
    startedAt: task.startedAt, result: task.result, provenance: task.executionProvenance,
    closedAt: now, resolution: evidence.manualResolution || 'durable_terminal', auditRevision: plan.revision };
  return { status: 'queued', statusGroup: 'active', executor: 'auto', requestedExecutor: 'auto', adapterId: '', executionId: '',
    executionMode: 'adapter', executionPhase: '', executionProvenance: null, result: null, startedAt: '', completedAt: '',
    lastHeartbeatAt: '', nextRetryAt: '', autoRetry: true, error: null, capabilityWait: null, resourceBlock: null,
    settlementState: null, businessOutcome: null,
    resourceDeferredAt: '', resourceRetryAt: '', resourceAdapterId: '', recoveryState: '', recoveryReason: '', retryRecovery: null,
    recoveryPlan: null, recoveryCheckedAt: now, updatedAt: now,
    weeklyRecovery: { ...task.weeklyRecovery, version: 1,
      closedExecutions: [...(task.weeklyRecovery?.closedExecutions || []), previous] },
    // attempt, recoveryBudget, workKey, sourceVersion and source input are preserved.
  };
}
function reportProviderCandidates(task, providers, now = Date.now()) {
  const attempts = task.weeklyRecovery?.providerFailures || [];
  const cooling = new Set(attempts.filter(row => Date.parse(row.retryAt) > now).map(row => row.adapterId));
  return providers.filter(id => !cooling.has(id));
}
function reportFailurePlan(task, { sent, received, stage, providerId, code, now = Date.now() }) {
  if (sent && !received && !['completed', 'rejected'].includes(stage)) return { action: 'reconcile', unknown: true };
  const attempts = Number(task.attempt || 0);
  const limit = Math.min(6, Number(task.maxAttempts || 3));
  const retryAt = new Date(now + (attempts < 2 ? 60_000 : 300_000)).toISOString();
  const entry = { reportGeneration: true, adapterId: providerId, stage: sent ? 'completed' : 'not_sent',
    code: String(code || 'REPORT_GENERATION_FAILED'), at: new Date(now).toISOString(), retryAt: new Date(now + 15 * 60_000).toISOString() };
  const scopeFailure = /^LEARNING_REPORT_(?:SCOPE|PATH|PUBLICATION|DRAFT|EVIDENCE)/.test(entry.code)
    || ['ENOSPC', 'EACCES', 'EPERM', 'EIO', 'TASK_STORE_CONFLICT', 'TASK_STORAGE_UNAVAILABLE'].includes(entry.code);
  const exhausted = attempts >= limit || Number(task.recoveryBudget?.executionAttempts || 0) >= Number(task.recoveryBudget?.limits?.executionAttempts || 3);
  return { action: exhausted || scopeFailure ? 'technical_wait' : 'retry',
    routeAttempts: [...new Set([...(task.routeAttempts || []), providerId].filter(Boolean))],
    providerFailures: [...(task.weeklyRecovery?.providerFailures || []), entry], retryAt, exhausted };
}
module.exports = { auditRevision, planWeeklyActionRecovery, recoveryPatch, reportProviderCandidates, reportFailurePlan, weeklyPublicationIsCurrent };
