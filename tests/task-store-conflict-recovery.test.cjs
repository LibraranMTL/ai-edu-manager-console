const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const runtime=process.env.EDU_TASK_TEST_RUNTIME||path.join(__dirname,'../electron');
const {createTaskStoreWriter}=require(path.join(runtime,'task-store-writer.cjs'));
const {createTaskStoreService}=require(path.join(runtime,'task-store-service.cjs'));
const {createTaskIoClient}=require(path.join(runtime,'task-io-client.cjs'));
const {detectCodexAuthorization}=require(path.join(runtime,'agent-authorization-detection.cjs'));
async function fixture(t){const root=await fs.mkdtemp(path.join(os.tmpdir(),'task-conflict-recovery-')),file=path.join(root,'tasks.json');await fs.writeFile(file,JSON.stringify({tasks:[{id:'a',status:'running',executionId:'run-a',sourceId:'s',lastHeartbeatAt:'2026-12-03T00:00:00.000Z'}],runtime:{},history:[]}));
 const worker=createTaskIoClient(),outside=createTaskStoreWriter();let faults=0;
 const service=createTaskStoreService({request:(...args)=>worker.request(...args),onFault:()=>faults++});await service.initialize(file);
 t.after(async()=>{await worker.close();await outside.close();await fs.rm(root,{recursive:true,force:true});});
 return {service,worker,outside,file,faults:()=>faults};}
test('real Worker conflict refreshes state, rejects queued stale updates and keeps dispatch barrier',async t=>{
 const f=await fixture(t);const draft=f.service.read(f.file).value;draft.tasks[0].title='stale';
 await f.worker.request(f.file,'store_patch',{id:'a',patch:{title:'authoritative'}});
 f.service.write(f.file,draft);const queued=f.service.read(f.file).value;queued.tasks[0].status='succeeded';f.service.write(f.file,queued);
 let dispatch=0;await assert.rejects(f.service.flush().then(()=>dispatch++),{code:'TASK_STORE_CONFLICT'});
 assert.equal(dispatch,0);assert.equal(f.faults(),0);assert.equal(f.service.status(),null);assert.equal(f.service.read(f.file).value.tasks[0].title,'authoritative');assert.equal(f.service.read(f.file).value.tasks[0].status,'running');
 const fresh=f.service.read(f.file).value;fresh.tasks[0].description='fresh change';f.service.write(f.file,fresh);await f.service.flush();
 assert.equal((await f.worker.request(f.file,'detail',{id:'a'})).task.description,'fresh change');
});
test('two SQLite writers cannot overwrite a newer task using stale global revision',async t=>{
 const f=await fixture(t);const before=await f.outside.request(f.file,'store_open');
 await f.worker.request(f.file,'store_patch',{id:'a',patch:{status:'succeeded'}});
 await assert.rejects(f.outside.request(f.file,'store_delta',{expectedRevision:before.revision,upserts:[{id:'a',status:'running'}]}),{code:'TASK_STORE_CONFLICT'});
 assert.equal((await f.worker.request(f.file,'detail',{id:'a'})).task.status,'succeeded');
});
test('row revision rejects stale business fields even when a rejected claim advanced the known ledger revision',async t=>{
 const f=await fixture(t);await f.worker.request(f.file,'store_patch',{id:'a',patch:{title:'authoritative'}});
 const claim=await f.service.claimTaskExecution({taskId:'a',executionId:'not-repeated'});assert.equal(claim.claimed,false);
 const stale=f.service.read(f.file).value;stale.tasks[0].description='stale row';f.service.write(f.file,stale);
 await assert.rejects(f.service.flush(),{code:'TASK_STORE_CONFLICT'});assert.equal(f.faults(),0);
 assert.equal(f.service.read(f.file).value.tasks[0].title,'authoritative');
});
test('progress merges into latest execution without advancing claim revisions or reviving terminal work',async t=>{
 const f=await fixture(t);const before=await f.worker.request(f.file,'detail',{id:'a'}),info=await f.worker.request(f.file,'store_open');
 await f.worker.request(f.file,'store_patch',{id:'a',patch:{title:'new title'}});
 f.service.writeProgress(f.file,[{taskId:'a',executionId:'run-a',lastHeartbeatAt:'2026-12-03T00:00:03.000Z',status:'pending'}]);await f.service.flush();
 const fresh=await f.worker.request(f.file,'detail',{id:'a'});assert.equal(fresh.task.title,'new title');assert.equal(fresh.task.status,'running');assert.equal(fresh.task.lastHeartbeatAt,'2026-12-03T00:00:03.000Z');
 const revision=(await f.worker.request(f.file,'store_open')).revision;
 await f.worker.request(f.file,'store_progress',{entries:[{taskId:'a',executionId:'run-a',fields:{lastHeartbeatAt:'2026-12-03T00:00:04.000Z'}}]});
 assert.equal((await f.worker.request(f.file,'store_open')).revision,revision);
 await f.worker.request(f.file,'store_patch',{id:'a',patch:{status:'succeeded'}});
 await f.worker.request(f.file,'store_progress',{entries:[{taskId:'a',executionId:'run-a',fields:{lastHeartbeatAt:'2026-12-03T00:00:05.000Z'}}]});
 const last=await f.worker.request(f.file,'detail',{id:'a'});assert.equal(last.task.status,'succeeded');assert.equal(last.task.lastHeartbeatAt,'2026-12-03T00:00:04.000Z');
});
test('authorization status retries only fresh persistence; model probe runs once',async t=>{
 const f=await fixture(t);let probes=0,writes=0,external;
 const result=await detectCodexAuthorization({confirmed:true,acquire:()=>()=>{},refreshCapabilities:async()=>({codex:{available:true,authorized:true,exePath:'fixture'}}),probe:async()=>{probes++;return{passed:true};},
  persistCircuit: update=>f.service.updateCircuit('codex',previous=>{
    writes++;if(writes===1)external=f.worker.request(f.file,'store_patch',{id:'a',patch:{title:'concurrent status'}});return update(previous);
  })});
 await external;assert.equal(result.ok,true);assert.equal(probes,1);assert.equal(writes,2);assert.equal(f.service.read(f.file).value.runtime.circuits.codex.phase,'closed');assert.equal(f.service.read(f.file).value.tasks[0].title,'concurrent status');
});
test('worker reports revision conflicts as retryable state conflicts rather than snapshot read failures',async t=>{
 const f=await fixture(t),r=await f.worker.request(f.file,'store_delta',{expectedRevision:-1,upserts:[]});
 assert.equal(r.ok,false);assert.equal(r.code,'TASK_STORE_CONFLICT');assert.equal(r.retryable,true);assert.equal(r.operation,'store_delta');assert.doesNotMatch(r.message,/快照读取失败/);
});
