'use strict';

const FOLLOW_CENTER = Object.freeze({ mode: 'follow_center' });
function normalizeAiRouting(value) {
  if (value == null) return { ...FOLLOW_CENTER };
  if (value.mode === 'follow_center') return { ...FOLLOW_CENTER };
  if (value.mode === 'fixed' && typeof value.providerId === 'string' && value.providerId.trim()) {
    return { mode: 'fixed', providerId: value.providerId.trim() };
  }
  throw Object.assign(new Error('任务执行方式无效，请重新选择。'), { code: 'INVALID_AI_ROUTING' });
}
function applyAiRouting(policy, owner, lockedProvider = '') {
  // Missing fields retain legacy compatibility until the host migration runs.
  if (!owner?.aiRouting && !lockedProvider) return policy;
  const routing = normalizeAiRouting(owner?.aiRouting);
  const provider = lockedProvider || (routing.mode === 'fixed' ? routing.providerId : '');
  const allowed = policy.global ? policy.providers || [] : [policy.primary, ...policy.fallbacks || []].filter(Boolean);
  const providers = policy.enabled ? (provider ? allowed.filter(id => id === provider) : allowed) : [];
  return { ...policy, global: true, primary: providers[0] || '', fallbacks: providers.slice(1), providers,
    desktopHandoff: provider ? false : policy.desktopHandoff,
    routingMode: lockedProvider ? 'task_locked' : routing.mode, fixedProvider: provider };
}
function isUnsentTask(task) {
  return !task.executorLocked && ['pending', 'queued', 'approved', 'blocked', 'failed', 'timed_out'].includes(task.status)
    && !task.executionId && !task.adapterId && !task.startedAt && !task.result
    && !['unknown', 'possibly_sent', 'sent', 'accepted'].includes(task.executionPhase)
    && !['unknown', 'execution_unknown'].includes(task.recoveryState)
    && !task.input?.materialExecution && !task.input?.digestBatchId
    && !task.input?.digestBatch?.batchId;
}
function requestedForTask(task, owner, requested = '') {
  if (['manual', 'manual_copy', 'confirm', 'internal', 'rule'].includes(requested)) return requested;
  if (task.executorLocked) return String(requested && !['auto', 'smart'].includes(requested) ? requested : task.requestedExecutor || task.executor || '');
  if (owner?.aiRouting && isUnsentTask(task)) return 'auto';
  return requested;
}
module.exports = { FOLLOW_CENTER, normalizeAiRouting, applyAiRouting, isUnsentTask, requestedForTask };
