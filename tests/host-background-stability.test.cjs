'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { EventEmitter } = require('node:events');
const { createTaskSourceQueue } = require('../electron/task-source-queue.cjs');
const { projectTaskProjection } = require('../electron/task-source-projection.cjs');
const { digestIdempotencyKey } = require('../electron/digest-batch.cjs');
const host = require('../electron/project-material-host.cjs');
const { MATERIAL_SCHEMA } = require('../electron/project-material-contract.cjs');
const { attachHostExitDiagnostics } = require('../electron/host-exit-diagnostics.cjs');
const { createProjectReportStore } = require('../electron/project-report-state.cjs');
const { buildProjectReportSnapshot, sha256 } = require('../electron/project-report-snapshot.cjs');
function temp(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'edu-stability-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
test('a mark during a failing read and 1000 subsequent marks retain the deadline, with independent wakeups',async()=>{
  let now=0, calls=[], timer, fail=true;
  const q=createTaskSourceQueue({now:()=>now,setTimer:(callback,delay)=>(timer={callback,delay}),clearTimer:()=>{timer=null;},
    processSource:async entry=>{
      calls.push(entry.sourceRevision);
      if(fail&&entry.sourceId==='busy'){q.mark('project','busy','changed','in-flight'); throw Error('unstable');}
    }});
  q.mark('project','busy','changed','first');
  await q.drain();
  assert.equal(timer.delay,30000);
  for(let i=0;i<1000;i++){now+=10;q.mark('project','busy','change','r'+i);await q.drain();}
  assert.deepEqual(calls,['first']);
  q.mark('student','other','changed','student');
  assert.equal(timer.delay,2000);
  await q.drain();
  assert.deepEqual(calls,['first','student']);
  assert.equal(timer.delay,20000);
  for(const delay of [60000,120000,240000,300000,300000]){
    now=q.pending()[0].readyAt;
    await q.drain();
    assert.equal(timer.delay,delay);
  }
  assert.equal(calls[2],'r999');
  fail=false;
  now+=300000;
  q.mark('project','busy','changed','last');
  await q.drain();
  assert.equal(calls.at(-1),'last');
  assert.equal(q.size(),0);
  assert.equal(timer,null);
  q.close();
});
test('persist failure keeps the newest revision, close prevents queued work',async()=>{
  let calls=0;
  const q=createTaskSourceQueue({now:()=>0,persist:async()=>{q.mark('project','p','update','v2');throw Error('busy');},processSource:async()=>calls++});
  q.mark('project','p','change','v1');await q.drain();
  assert.equal(q.pending()[0].sourceRevision,'v2');
  assert.equal(q.pending()[0].readyAt,30000);
  q.close();await q.drain();assert.equal(calls,0);
});
function fixture(t) {
  const project={id:'proj',managerPath:temp(t),materialStorageMode:'workspace-v1'};
  const file=path.join(project.managerPath,'project-materials','registry.json');
  fs.mkdirSync(path.dirname(file));
  const materials=Array.from({length:12},(_,i)=>({materialId:'id-'+i,projectId:project.id,version:1,
    sha256:Math.floor(i/2).toString(16).padStart(64,'a'),size:1,location:{kind:'workspace',rootId:'demo',relativePath:'资料/'+i+'.txt'},
    adoption:{state:'accepted'},availability:'available',processing:{state:'pending'}}));
  materials[1].processing.state='running';
  materials[3].processing.state='unsupported';
  materials[4].adoption.state='candidate';
  materials[5].recordKind='system_generated';
  materials[6].availability='missing';
  materials[7].availability='unavailable';
  materials[8].processing={state:'completed',processedVersion:1};
  materials[11].processing.pipelineVersion='new';
  const index={schema:MATERIAL_SCHEMA,projectId:project.id,revision:1,materials,categories:[],receipts:[],commits:[{committedAt:'2026-01-01'}]};
  const save=()=>fs.writeFileSync(file,JSON.stringify(index));
  save();return {project,file,index,save};
}
test('compact and full reads agree for duplicate content, pipelines, pending/failed/running and missing sources',t=>{
  const {project,index,save}=fixture(t);
  const legacy=host.projectMaterialDigestProjection(project,index),state=projectTaskProjection(project).digestState;
  for(const key of ['status','pendingCount','submittedCount','lastDigestAt','updatedAt','digestBatchId','registryRevision'])assert.equal(state[key],legacy[key]);
  assert.equal(state.taskDigestKey,digestIdempotencyKey({type:'project',id:project.id},legacy.pendingFiles));
  assert.ok(!state.pendingFiles);
  state.pendingCount=-1;
  assert.equal(projectTaskProjection(project).digestState.pendingCount,legacy.pendingCount);
  index.revision=22;index.materials=[];save();
  const next=projectTaskProjection(project);
  assert.equal(next.digestState.pendingCount,0);assert.equal(next.digestState.registryRevision,22);
  assert.equal(next.digestState.taskDigestKey,'project_digest:proj:idle');
  index.materials=[{}];save();
  assert.throws(()=>projectTaskProjection(project));
});
test('reject an actual registry replacement mid-read and never cache the rejected snapshot',t=>{
  const {file,index,save,project}=fixture(t),read=fs.readFileSync;
  let changed=false;
  t.mock.method(fs,'readFileSync',function(p,...args){
    const data=read(p,...args);
    if(path.resolve(p)===file&&!changed){changed=true;index.revision=202;save();}
    return data;
  });
  assert.throws(()=>projectTaskProjection(project),{code:'TASK_SOURCE_CHANGED'});
  assert.equal(projectTaskProjection(project).digestState.registryRevision,202);
});
test('report reads share a frozen view; edits operate on independent copies and changed versions invalidate it',t=>{
  const {project,index,save}=fixture(t),a=host.readProjectReportRegistrySync(project);
  assert.equal(host.readProjectReportRegistrySync(project),a);
  assert.throws(()=>{a.materials[0].processing.state='failed';},TypeError);
  const writable=host.readProjectMaterialIndexSync(project);
  writable.materials[0].processing.state='failed';
  assert.equal(a.materials[0].processing.state,'pending');
  index.revision=212;save();
  assert.notEqual(host.readProjectReportRegistrySync(project),a);
});
test('same scheduled evidence at a later time reuses the original snapshot but a changed payload still fails',async t=>{
  const {project,index}=fixture(t);
  const store=createProjectReportStore({dbPath:path.join(project.managerPath,'reports.sqlite3')});
  try {
  const scope={projectId:project.id,actorRole:'system',actorId:'timer'};
  const snap=await buildProjectReportSnapshot({projectId:project.id,loadProject:()=>project,loadRegistry:()=>index});
  const key=sha256(['project-report-snapshot',project.id,snap.inputFingerprint,snap.authorizationVersion].join('\n'));
  const saved=store.saveSnapshot(scope,snap,key), generation=store.state().generation;
  const repeat={...snap,asOf:new Date(Date.parse(snap.asOf)+10000).toISOString()};
  assert.equal(store.saveSnapshot(scope,repeat,key).asOf,saved.asOf);
  assert.equal(store.state().generation,generation);
  assert.throws(()=>store.saveSnapshot(scope,{...repeat,evidence:[]},key),{code:'project_report_commit_conflict'});
  } finally { store.close(); }
});
function session(directory,primary=true) {
  const app=new EventEmitter(),runtime=Object.assign(new EventEmitter(),{pid:42}),events=[];
  const life=attachHostExitDiagnostics({directory,primary,app,runtime,log:(type,_,fields)=>events.push({type,...fields})});
  return {app,runtime,events,life};
}
test('normal deferred quit is logged exactly once with reason and exit code; child exits do not end the session',t=>{
  const dir=temp(t),{app,runtime,events,life}=session(dir);
  const win=new EventEmitter();life.watchWindow(win);win.emit('unresponsive');win.emit('responsive');
  app.emit('child-process-gone',{}, {type:'GPU',reason:'crashed',exitCode:5});
  app.emit('host-exit-context','migration_recovery');
  app.emit('host-quit-accepted');app.emit('host-quit-accepted');app.emit('will-quit');app.emit('quit',{},7);runtime.emit('exit',0);
  assert.equal(events.filter(e=>e.type==='quit_requested').length,1);
  assert.equal(events.filter(e=>e.type==='host_exit').length,1);
  assert.equal(events.at(-1).exitCode,7);assert.equal(events.at(-1).reason,'migration_recovery');
  assert.equal(events.find(e=>e.type==='child_process_gone').exitCode,5);
  assert.ok(!fs.existsSync(path.join(dir,'host-session.json')));
});
test('an interrupted session survives a secondary launch and is reported once with unknown exit code',t=>{
  const dir=temp(t),first=session(dir);
  first.runtime.emit('uncaughtExceptionMonitor',Error('test'),'uncaughtException');
  session(dir,false).runtime.emit('exit',0);
  const second=session(dir),incident=second.events.find(e=>e.type==='previous_run_incomplete');
  assert.equal(incident.lastPhase,'exception_observed');assert.equal(incident.exitCode,null);
  second.runtime.emit('exit',4);
  assert.equal(second.events.at(-1).exitCode,4);
  assert.ok(!session(dir).events.some(e=>e.type==='previous_run_incomplete'));
});
