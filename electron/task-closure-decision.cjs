"use strict";
const { recoveryBudget } = require("./task-recovery-experience.cjs");
const { receiptReconcileDelay } = require("./task-auto-dispatch.cjs");
const { isTechnicalWait } = require("./smart-inbox-policy.cjs");
function classifyBatchClosure(itemStates = []) {
  const out = { automaticPending: 0, receiptPending: 0, executionUnknown: 0, deliveryReceiptPending: 0, technicalWaiting: 0, sourceUnavailable: 0, needsUserAction: 0, delivered: 0, ignored: 0, terminalFailed: 0, safeItemIds: [] };
  for (const item of itemStates) {
    if (item?.originalMissing) {
      out.sourceUnavailable++;
    } else if (item?.reasonCode === "awaiting_local_model" || item?.status === "review" && isTechnicalWait(item)) {
      out.technicalWaiting++;
    } else if (["pending", "retry"].includes(item?.status) && !item.receipt) {
      out.automaticPending++;
      if (item.id) out.safeItemIds.push(String(item.id));
    } else if (item?.status === "delivered") out.delivered++;
    else if (["ignored", "skipped_unsupported"].includes(item?.status)) out.ignored++;
    else if (item?.status === "review") out.needsUserAction++;
    else if (["failed_terminal", "failed"].includes(item?.status)) out.terminalFailed++;
    else {
      out.receiptPending++;
      if (item?.status === "execution_unknown") out.executionUnknown++;
      if (["delivery_reconcile", "archive_pending", "delivering"].includes(item?.status)) out.deliveryReceiptPending++;
    }
  }
  out.phase = out.automaticPending ? "automatic_pending" : out.receiptPending ? "receipt_pending" : out.needsUserAction || out.terminalFailed ? "needs_user_action" : out.technicalWaiting ? "technical_wait" : out.sourceUnavailable ? "source_unavailable" : out.delivered ? "completed" : "no_work";
  return out;
}
function intakeTaskResult(states, previous = {}, duplicateItems = []) {
  const closure = classifyBatchClosure(states);
  const { delivered, ignored, automaticPending, receiptPending, executionUnknown, deliveryReceiptPending, technicalWaiting, sourceUnavailable, needsUserAction, terminalFailed } = closure;
  const unresolved = automaticPending + receiptPending + technicalWaiting + sourceUnavailable + needsUserAction + terminalFailed;
  const summary = `投递 ${delivered} 份、忽略 ${ignored} 份；排队 ${automaticPending} 份、执行待核验 ${executionUnknown} 份、投递待核验 ${deliveryReceiptPending} 份、其他核对 ${receiptPending - executionUnknown - deliveryReceiptPending} 份、技术等待 ${technicalWaiting} 份、来源不可用 ${sourceUnavailable} 份、业务待确认 ${needsUserAction} 份、失败 ${terminalFailed} 份。`;
  return { ...previous, summary, structuredOutput: { ...previous.structuredOutput, delivered, ignored, closure, unresolved, duplicateItems }, validation: { ...previous.validation, valid: !unresolved && !duplicateItems.length } };
}
function projectIntakeBatches(tasks, items) {
  const claimed = /* @__PURE__ */ new Map();
  const ordered = tasks.slice().sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")) || String(a.id).localeCompare(String(b.id)));
  return ordered.map((task) => {
    const sourceId = task.input?.sourceId;
    const states = [], duplicateItems = [];
    const ids = [...new Set((task.input?.itemIds || []).map(String))];
    for (const id of ids) {
      const current = items.get(id);
      const item = current && String(current.sourceId) === String(sourceId) ? current : null;
      if (!item || ["delivered", "ignored", "skipped_unsupported"].includes(item.status)) {
        states.push(item);
        continue;
      }
      const key = JSON.stringify([sourceId, id]);
      if (claimed.has(key)) duplicateItems.push({ id, taskId: claimed.get(key) });
      else {
        claimed.set(key, task.id);
        states.push(item);
      }
    }
    const result = intakeTaskResult(states, task.result, duplicateItems);
    if (duplicateItems.length && !result.structuredOutput.unresolved) result.summary += " 剩余事项已并入关联批次。";
    return { id: task.id, result, executionId: task.executionId, ids };
  });
}
function reconcileAttemptPatch(task, attempt, now = Date.now()) {
  if (!["checked", "skipped_dependency", "query_failed"].includes(attempt?.disposition)) throw Error("Invalid reconciliation disposition");
  const budget = recoveryBudget(task, new Date(now).toISOString()), previous = task.reconcileAttempt || {};
  const failures = attempt.disposition === "checked" ? 0 : (Number(previous.queryFailures) || 0) + (attempt.disposition === "query_failed" ? 1 : 0);
  if (attempt.disposition === "checked") budget.receiptQueries = Math.min(budget.limits.receiptQueries, budget.receiptQueries + 1);
  const skips = attempt.disposition === "skipped_dependency" ? (Number(previous.dependencySkips) || 0) + 1 : 0;
  const exhausted = budget.receiptQueries >= budget.limits.receiptQueries || failures >= 6;
  const delay = attempt.disposition === "checked" ? receiptReconcileDelay(budget.receiptQueries) : [15e3, 3e4, 6e4, 18e4, 3e5][Math.min(4, Math.max(failures, skips) - 1)];
  return { recoveryBudget: budget, recoveryCheckedAt: attempt.disposition === "checked" ? new Date(now).toISOString() : task.recoveryCheckedAt || "", reconcileAttempt: { disposition: attempt.disposition, reason: String(attempt.reason || ""), queryFailures: failures, dependencySkips: skips, checkedAt: attempt.disposition === "checked" ? new Date(now).toISOString() : previous.checkedAt || "", lastAttemptAt: new Date(now).toISOString(), nextCheckAt: exhausted ? "" : new Date(now + delay).toISOString(), exhausted } };
}
module.exports = { classifyBatchClosure, intakeTaskResult, projectIntakeBatches, reconcileAttemptPatch };
