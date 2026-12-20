'use strict';

function retainedAnalysisCalls(item) {
  return Math.max(0, Number(item.analysisWork?.calls) || 0,
    Number(item.recoveryProbe?.analysisCallsFloor) || 0,
    item.analysisWork ? 0 : Number(item.attempts) || 0);
}

// These are host execution records, never claims extracted from a document.
// A closed CLI alone does not settle a cancelled/network-failed remote run.
function executionEvidence(item, raw, rawExecutionId = '') {
  const e = item.execution, b = item.blockReason || {};
  const sourceBound = !!item.executionId && !!e && !!item.fingerprint?.sha256
    && e.sha256 === item.fingerprint.sha256 && e.studentId === item.studentId;
  const attemptBound = sourceBound && !!e.attemptId && b.attemptId === e.attemptId
    && b.providerId === e.providerId;
  const rawBound = sourceBound && rawExecutionId === item.executionId
    && raw?.itemId === item.id && raw.studentId === item.studentId
    && raw.sha256 === item.fingerprint.sha256 && raw.purpose === e.purpose
    && raw.contextHash === e.contextHash;
  if (rawBound && e.stage === 'result_rejected' && b.resultReceived === true
    && b.category !== 'security') {
    return { bound: true, ended: true, rejected: true,
      basis: 'bound_returned_result', analysisCallsFloor: retainedAnalysisCalls(item) };
  }
  const completedInvalidWorkBuddy = attemptBound && e.providerId === 'workbuddy'
    && ['possibly_sent', 'result_rejected'].includes(e.stage)
    && !!e.qualificationKey && b.code === 'AGENT_RESULT_INVALID'
    && (!b.validationCode || b.validationCode === 'AGENT_RESULT_INVALID')
    && b.processExitConfirmed === true && b.category !== 'security'
    && (!b.diagnosticOrigin || b.diagnosticOrigin === 'invalid_stdout')
    && /^WorkBuddy (?:返回内容不是有效 JSON|最终结果不是有效结构化 JSON)[：:]/.test(b.message || '');
  if (completedInvalidWorkBuddy) {
    return { bound: true, ended: true, rejected: true,
      basis: 'completed_invalid_workbuddy_stdout',
      analysisCallsFloor: Math.max(1, retainedAnalysisCalls(item)) };
  }
  return { bound: !!rawBound, ended: false, rejected: false,
    basis: rawBound ? 'return_requires_review' : 'missing_bound_result' };
}

module.exports = { executionEvidence, retainedAnalysisCalls };
