'use strict';

const { classifyBatchClosure, intakeTaskResult } = require('./task-closure-decision.cjs');

// This path only projects verified registrations onto interrupted task views.
// It cannot dispatch work or modify an inbox item.
async function completedIntakeProof(task, items, engine) {
  if (task.kind !== 'smart_material_intake' || task.status !== 'failed' || task.adapterId !== 'internal'
    || task.recoveryState !== 'host_confirmed_stopped' || task.error?.code !== 'INTERNAL_EXECUTION_INTERRUPTED'
    || !task.executionId || !task.input?.sourceId || !items.length || items.length > 20
    || task.input.itemIds?.length !== items.length || new Set(task.input.itemIds).size !== items.length
    || !items.every((i,n)=>i?.id===task.input.itemIds[n] && i.sourceId===task.input.sourceId && i.status==='delivered'
      && !i.manualLocked && !i.originalMissing && i.automatic && i.receipt?.ok && i.operationId && i.target?.type==='project'
      && i.deliveryAttempt?.operationId===i.operationId && i.deliveryAttempt?.sha256===i.fingerprint?.sha256
      && i.target.studentId===i.studentId && i.receipt.studentId===i.studentId && i.target.id===i.receipt.projectId)
    || new Set(items.map(i=>i.operationId)).size!==items.length) return null;
  for (const i of items) if (!await engine.verifyIntakeReceipt(i)) return null;
  return items.map(i=>({id:i.id,revision:i.revision,operationId:i.operationId,recordId:i.receipt.recordId,sha256:i.fingerprint.sha256}));
}

// Only restore the waiting view. No item is dispatched, delivered or marked
// successful here; the inbox retains ownership of its original receipts.
function intakeRecoveryPatch(task, items, now = new Date().toISOString(), proof = null) {
  const ids = task.input?.itemIds;
  if (task.kind !== 'smart_material_intake' || task.status !== 'failed'
    || task.adapterId !== 'internal' || task.recoveryState !== 'host_confirmed_stopped'
    || task.error?.code !== 'INTERNAL_EXECUTION_INTERRUPTED' || !task.executionId
    || !task.input?.sourceId || !Array.isArray(ids) || !ids.length
    || new Set(ids.map(String)).size !== ids.length || !Array.isArray(items) || items.length !== ids.length) return null;
  const allowed = new Set(['review', 'execution_unknown', 'delivery_reconcile', 'delivered', 'ignored', 'skipped_unsupported']);
  if (items.some((item, i) => !item || String(item.id) !== String(ids[i])
    || String(item.sourceId) !== String(task.input.sourceId) || !allowed.has(item.status))) return null;
  const closure = classifyBatchClosure(items);
  if (closure.phase==='completed' && closure.delivered===items.length && proof?.length===items.length &&
      items.every((i,n)=>i.receipt?.ok && i.operationId && i.fingerprint?.sha256 && i.receipt.recordId && proof[n]?.id===i.id
        && proof[n].operationId===i.operationId && proof[n].revision===i.revision && proof[n].recordId===i.receipt.recordId && proof[n].sha256===i.fingerprint.sha256)) {
    const result=intakeTaskResult(items,task.result);
    result.intakeRecovery={previousError:task.error,executionId:task.executionId,checkedAt:now,proof};
    result.structuredOutput.itemStates=items.map(i=>({id:i.id,status:i.status,receipt:true,reasonCode:'',originalMissing:false}));
    return {status:'succeeded',settlementState:'settled',businessOutcome:'completed',recoveryState:'intake_items_reconciled',
      recoveryReason:'original_receipts_verified',recoveryCheckedAt:now,completedAt:now,nextRetryAt:'',autoRetry:false,
      retryRecovery:null,error:null,result,updatedAt:now};
  }
  // Completed batches need their own receipt validation; unfinished automatic
  // work must not be resumed implicitly by this recovery.
  if (!['receipt_pending', 'needs_user_action'].includes(closure.phase)) return null;
  const summary = `原批次待处理：需确认 ${closure.needsUserAction} 份，回执核对 ${closure.receiptPending} 份；已投递 ${closure.delivered} 份、忽略 ${closure.ignored} 份。`;
  return {
    status: 'reviewing', settlementState: closure.phase,
    businessOutcome: closure.receiptPending ? 'awaiting_receipt' : 'needs_user_action',
    recoveryState: 'intake_items_reconciled', recoveryReason: 'original_item_states_checked', recoveryCheckedAt: now,
    completedAt: '', nextRetryAt: '', autoRetry: false, retryRecovery: null,
    error: null,
    result: { ...(task.result || {}), summary, intakeRecovery: { previousError: task.error, executionId: task.executionId, checkedAt: now },
      structuredOutput: { ...(task.result?.structuredOutput || {}), closure },
      validation: { ...(task.result?.validation || {}), valid: false } }, updatedAt: now,
  };
}

module.exports = { intakeRecoveryPatch, completedIntakeProof };
