'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { intakeRecoveryPatch } = require('../electron/task-intake-recovery.cjs');
const { reconcileInterruptedExecutions } = require('../electron/task-recovery-policy.cjs');
const { planTaskRecovery } = require('../electron/task-backlog-recovery.cjs');
const { completedIntakeProof } = require('../electron/task-intake-recovery.cjs');

const task = { id: 'batch', kind: 'smart_material_intake', status: 'failed', adapterId: 'internal',
  executionMode: 'internal', executionId: 'run', recoveryState: 'host_confirmed_stopped',
  error: { code: 'INTERNAL_EXECUTION_INTERRUPTED' }, input: { sourceId: 'source', itemIds: ['a', 'b'] } };
test('review and unknown receipt stay attached to original batch across restart', () => {
  const items = [{ id: 'a', sourceId: 'source', status: 'review' }, { id: 'b', sourceId: 'source', status: 'execution_unknown' }];
  const patch = intakeRecoveryPatch(task, items, '2026-11-16T00:00:00Z');
  assert.equal(patch.status, 'reviewing'); assert.equal(patch.settlementState, 'receipt_pending');
  assert.equal(patch.autoRetry, false); assert.equal(patch.result.validation.valid, false);
  const restored = { ...task, ...patch }; reconcileInterruptedExecutions({ tasks: [restored] }, new Set());
  assert.equal(restored.status, 'reviewing'); assert.equal(restored.executionId, 'run');
  assert.equal(restored.result.structuredOutput.closure.receiptPending, 1);
  assert.equal(planTaskRecovery(restored, {}).action, 'no_change');
});
test('missing, mismatched, pending and fully finished items cannot trigger recovery', () => {
  const a = { id: 'a', sourceId: 'source', status: 'review' };
  assert.equal(intakeRecoveryPatch(task, [a]), null);
  for (const b of [{ id: 'b', sourceId: 'other', status: 'review' }, { id: 'b', sourceId: 'source', status: 'pending' }])
    assert.equal(intakeRecoveryPatch(task, [a, b]), null);
  assert.equal(intakeRecoveryPatch(task, [{ ...a, status: 'delivered' }, { id: 'b', sourceId: 'source', status: 'ignored' }]), null);
  assert.equal(intakeRecoveryPatch({ ...task, input: { ...task.input, itemIds: ['a', 'a'] } }, [a, a]), null);
});
for(const phase of ['technical_wait','source_unavailable'])test('offline recovery keeps intake '+phase,()=>{
 const row={...task,status:'reviewing',error:null,recoveryState:'',settlementState:phase,result:{structuredOutput:{closure:{phase}}}};
 reconcileInterruptedExecutions({tasks:[row]},new Set());
 assert.equal(row.status,'reviewing');assert.equal(row.settlementState,phase);
});
test('only complete, current receipt proofs can repair a stopped intake view',async()=>{
 const items=['a','b'].map(id=>({id,status:'delivered',sourceId:'source',studentId:'s',automatic:true,revision:3,
   operationId:id,deliveryAttempt:{operationId:id,sha256:id},fingerprint:{sha256:id},receipt:{ok:true,recordId:id,studentId:'s',projectId:'p'},target:{type:'project',id:'p',studentId:'s'}}));
 const engine={verifyIntakeReceipt:async i=>i.id==='a'};
 assert.equal(await completedIntakeProof(task,items,engine),null);
 engine.verifyIntakeReceipt=async()=>true;
 const proof=await completedIntakeProof(task,items,engine);
 const result=intakeRecoveryPatch(task,items,'now',proof);
 assert.equal(result.status,'succeeded');assert.equal(result.autoRetry,false);assert.equal(result.result.structuredOutput.delivered,2);
 assert.equal(result.result.intakeRecovery.previousError.code,'INTERNAL_EXECUTION_INTERRUPTED');
 assert.equal(intakeRecoveryPatch(task,items,'now',null),null);
 const changed=structuredClone(items);changed[0].revision++;
 assert.equal(intakeRecoveryPatch(task,changed,'now',proof),null);
 for(const alter of [i=>i.receipt.studentId='other',i=>i.operationId='other',i=>i.receipt.projectId='other',i=>i.manualLocked=true,i=>i.status='execution_unknown']){
   const copy=structuredClone(items);alter(copy[1]);assert.equal(await completedIntakeProof(task,copy,engine),null);
 }
});
