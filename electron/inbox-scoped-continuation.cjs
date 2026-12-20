"use strict";
const P=require('./smart-inbox-policy.cjs');
function scopedPlan(request,source,items,now,allowed=()=>true,mayRun=()=>true){
 if(!source||!source.enabled||!source.automatic||source.detached||request?.sourceId!==source.id||!Array.isArray(request.items)||!request.items.length||request.items.length>20)return null;
 if(request.expiresAt!==undefined&&(!Number.isFinite(Date.parse(request.expiresAt))||Date.parse(request.expiresAt)<=now))return null;
 if(request.sourceRevision!==undefined&&request.sourceRevision!==source.revision)return null;
 const ids=request.items.map(x=>x.id);if(new Set(ids).size!==ids.length||ids.some(id=>!/^[a-f0-9]{64}$/.test(id)))return null;
 const queued=source.resumeItemIds||[];if(queued.length&&(queued.length!==ids.length||queued.some(id=>!ids.includes(id))))return null;
 const pending=[];
 for(const row of request.items){
  const item=items.get(row.id);
  if(!item||item.sourceId!==source.id||item.studentId!==row.studentId||!row.sha256||item.fingerprint?.sha256!==row.sha256||!Number.isSafeInteger(row.revision)||item.revision<row.revision||!P.studentScopeMatches(item,source))return null;
  if(['delivered','ignored'].includes(item.status))continue;
  if(item.manualLocked||item.originalMissing||item.technicalRecovery?.deliveryVerified||!allowed(item.studentId)||!mayRun(item))return null;
  if(item.status==='execution_unknown'||['analyzing','delivering','delivery_reconcile'].includes(item.status))return null;
  if(['pending','retry'].includes(item.status)){
   if(item.receipt||item.operationId||item.execution&&!['host_committed','not_sent'].includes(item.execution.stage))return null;
   const at=item.nextRetryAt?Date.parse(item.nextRetryAt):now;if(!Number.isFinite(at))return null;pending.push(at);
  }else if(item.status==='archive_pending'){
   if(!item.receipt||!item.operationId)return null;
   if(Number(item.reconcileAttempts||0)>=3)continue;
   const at=item.nextReconcileAt?Date.parse(item.nextReconcileAt):now;if(!Number.isFinite(at))return null;pending.push(at);
  }
 }
 if(!pending.length)return null;
 return {ids,bind:queued.length===0,delay:Math.max(0,Math.min(...pending)-now),key:P.digest([request.sourceId,source.revision,request.items])};
}
module.exports={scopedPlan};
