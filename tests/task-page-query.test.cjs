const test=require('node:test'),assert=require('node:assert/strict');
const {createTaskPageQuery}=require('../electron/task-page-query.cjs');
test('concurrent legacy reads coalesce; timeout does not issue more reads and late completion is reusable',async()=>{
 let count=0,finish;const reader=createTaskPageQuery({timeoutMs:15,request:()=>{count++;return new Promise(r=>finish=r)}});
 const [a,b]=await Promise.all([reader.read({},'legacy'),reader.read({},'legacy')]);assert.equal(a.code,'TASK_QUERY_TIMEOUT');assert.equal(b.ready,false);assert.equal(count,1);
 await reader.read({},'legacy');assert.equal(count,1);
 finish({ok:true,ready:true,tasks:[{id:'one'}]});await new Promise(r=>setImmediate(r));
 const stale=await reader.read({},'legacy');assert.equal(count,2);assert.equal(stale.snapshotStale,true);assert.equal(stale.tasks[0].id,'one');
 finish({ok:true,ready:true,tasks:[{id:'two'}]});
});
test('different queries never share cached rows; returned storage failure is not hidden',async()=>{
 let blocked=false;const reader=createTaskPageQuery({timeoutMs:10,request:async q=>blocked?new Promise(()=>{}):{ok:true,ready:true,tasks:[{id:q.studentId}]}});
 await reader.read({studentId:'a'});blocked=true;assert.equal((await reader.read({studentId:'b'})).ok,false);
 const fault=createTaskPageQuery({request:async()=>({ok:false,ready:false,message:'disk fault'})});assert.equal((await fault.read()).message,'disk fault');
});
