'use strict';
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const runtime=process.env.EDU_TASK_TEST_RUNTIME||path.resolve(__dirname,'../electron');
const {createTaskIoClient}=require(path.join(runtime,'task-io-client.cjs'));
const {createTaskStoreService}=require(path.join(runtime,'task-store-service.cjs'));
const base='D:/AI-Education-Manager/acceptance/task-store-recovery-20261203',file=path.join(base,'real-ledger-copy/tasks.json');
async function main(){const worker=createTaskIoClient();let faults=0;const service=createTaskStoreService({request:(...args)=>worker.request(...args),onFault:()=>faults++});
 try{await service.initialize(file);const initial=service.read(file).value,ids=initial.tasks.map(x=>x.id).sort();const task=initial.tasks.find(x=>x.status==='succeeded');assert.ok(task);
   const stale=service.read(file,{taskIds:[task.id]}).value;stale.tasks[0].description='stale-copy-only';
   const expected='authoritative-copy-only-'+Date.now();await worker.request(file,'store_patch',{id:task.id,patch:{description:expected}});
   service.write(file,stale);let conflict=false;try{await service.flush();}catch(error){assert.equal(error.code,'TASK_STORE_CONFLICT');conflict=true;}assert.equal(conflict,true);assert.equal(faults,0);assert.equal(service.status(),null);
   assert.equal(service.read(file,{taskIds:[task.id]}).value.tasks[0].description,expected);
   await service.updateCircuit('copy-only-diagnostic',previous=>({...previous,verified:true,checkedAt:new Date().toISOString()}));await service.flush();
   const final=service.read(file).value;assert.deepEqual(final.tasks.map(x=>x.id).sort(),ids);assert.equal(final.tasks.filter(t=>t.status==='running').length,initial.tasks.filter(t=>t.status==='running').length);
   const report={at:new Date().toISOString(),copyOnly:true,taskCount:ids.length,staleWriteRejected:true,refreshedAfterConflict:true,faults,allTaskIdsPreserved:true,subsequentMetadataCommitSucceeded:true,agentCalls:0,dispatches:0};fs.writeFileSync(path.join(base,'real-copy-verification.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }finally{await worker.close();}}
main().catch(error=>{console.error(error);process.exitCode=1;});
