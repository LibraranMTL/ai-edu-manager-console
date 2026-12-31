'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHttpServer}=require('../cloud-report-service/http.cjs');
const {createCloudReportRuntime}=require('../electron/cloud-report-runtime.cjs');
const {consultationManager}=require('../electron/health-consultation.cjs');
const {createHealthIntake,digest}=require('../electron/health-intake.cjs');
function key(){return crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1',publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}})}
async function setup(t){
 const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'r21-service-')),credential=crypto.randomUUID()+crypto.randomUUID();
 let offset=0,app,base;
 async function start(){
  app=createHttpServer({dataDir,adminToken:credential,now:()=>Date.now()+offset});
  await new Promise(ok=>app.server.listen(0,'127.0.0.1',ok));
  base='http://127.0.0.1:'+app.server.address().port;
 }
 await start();
 let cleanup; t.after(async()=>{cleanup?.();await app.close();fs.rmSync(dataDir,{recursive:true,force:true})});
 const sourceKey=key(),s=app.service,adminToken=s.loginAdmin(credential).sessionToken;
 const src=s.registerSource(adminToken,sourceKey.publicKey),sid=s.createStudent(adminToken,'A').id;
 s.allowWrite(adminToken,src.deviceId,sid);
 const viewer=()=>{const pair=key();return {...app.service.createPairing('',pair.publicKey),...pair}};
 const target=viewer(),other=viewer();
 const host=path.join(dataDir,'local');fs.mkdirSync(host);
 const id='STU-004';
 fs.writeFileSync(path.join(host,'cloud-report-state.json'),JSON.stringify({version:1,serverUrl:base,sourceDeviceId:src.deviceId,sourcePrivateKey:sourceKey.privateKey,sourceToken:src.deviceToken,
 bindings:{[id]:{sourceDeviceId:src.deviceId,cloudStudentId:sid,enabled:true,serverVerifiedAt:11}}}));
 const runtime=createCloudReportRuntime({dataDir:host,protect:x=>x,unprotect:x=>x,resolveReportDir:()=>'',resolveStudentProfile:()=>({displayName:'A'})});
 await runtime.load();
 let online=true,published=true,archived=false,lessonVersion='Lesson A';
 const learning=()=>({published,summary:'17/20',hash:digest(lessonVersion),kind:'stage',period:{start:'2026-12-01',end:'2026-12-21'}});
 const openIntake=()=>createHealthIntake({root:path.join(host,'health'),studentById:k=>({id:k,archived}),hostId:()=> 'host',generation:()=> 'gen',learning});
 let intake=openIntake();
 const submit=value=>intake.submit({sid:id,op:'m'+value,name:'measure.txt',bytes:Buffer.from('Student ID: '+id+'\nRecord date: 2026-12-21\nExam context: check-up\nHeight: '+value+' cm'),actor:()=>({type:'admin'})});
 await submit(107.3);
 const manager=()=>consultationManager({intake,cloud:async()=>{if(!online)throw Error('offline');return runtime},
  learning,peekBinding:()=>runtime.getExpertConsultationDraft(id).authorizationVersion});
 const {act,snapshot}=manager();
 const prepare=async(v=target)=>{
   const m=(await snapshot(id)).reports.find(x=>x.type==='combined_report');
   return act(id,'prepare',{code:typeof v==='string'?v:v.pairingCode,type:m.type,revisionId:m.revisionId});
 };
 async function get(action,scope={},who=target,status=200){
  const route='/v2/expert/'+action+(Object.keys(scope).length?'?'+new URLSearchParams(scope):'');
  const ts=String(Date.now()+offset),nonce=crypto.randomBytes(18).toString('base64url');
  const signature=crypto.sign('sha256',Buffer.from(['GET',route,ts,nonce].join('\n')),who.privateKey).toString('base64url');
  const r=await fetch(base+route,{headers:{authorization:'Bearer '+who.deviceToken,'x-cloud-device-id':who.deviceId,'x-cloud-timestamp':ts,'x-cloud-nonce':nonce,'x-cloud-signature':signature}});
  const body=await r.json();assert.equal(r.status,status,JSON.stringify(body).slice(0,100));return body;
 }
 cleanup=()=>{runtime.close();intake.close()};
 return {manager,online:v=>online=v,publish:v=>published=v,archive:v=>archived=v,lesson:v=>lessonVersion=v,learning,sid,src,adminToken,host,base,get service(){return app.service},id,get intake(){return intake},act,submit,target,other,prepare,get,viewer,runtime,advance:ms=>offset+=ms,restartHost:()=>{intake.close();intake=openIntake();return manager()},get dataDir(){return dataDir},
 restart:async()=>{await app.close();await start()}};
}
test('signed HTTP R8: draft, consent, one main + two reports + one original, revoke, single-use link',async t=>{
 const {act,id,prepare,target,other,get,service,sid}=await setup(t);
 const {choices,operationId}=await prepare();
 assert(choices.some(r=>r.type==='health_summary')&&choices.some(r=>r.type==='health_checkup')&&choices.some(r=>r.type==='original'));
 const selected=['combined_report','health_summary','health_checkup',choices.find(r=>r.type==='original').objectId];
 await assert.rejects(act(id,'issue',{operationId,selected}));
 await assert.rejects(act(id,'issue',{operationId,consent:true,selected:selected.slice(1)}));
 await assert.rejects(act(id,'issue',{operationId,consent:true,selected:[...selected,'hidden']}));
 assert.equal((await get('list')).grants.length,0);
 const result=await act(id,'issue',{operationId,selected,consent:true});
 const q=await act(id,'receipt',{operationId});assert.equal(q.scopeFingerprint,result.scopeFingerprint);
 const list=(await get('list')).grants;assert.equal(list.length,1);
 assert.equal(list[0].objects.length,4);
 assert.throws(()=>service.listHealthRecords(target.deviceToken,sid));
 for(const o of list[0].objects){
   const data={...o,studentId:sid,purpose:'expert_interpretation',grantId:q.grantId};
   assert.equal(digest(Buffer.from((await get('preview',data)).data,'base64')),o.sha256);
   await get('download',data,other,403);
   for(const action of ['preview','download','link']){
    for(const change of [{revisionId:'V2'},{sha256:digest('v2')},{studentId:'wrong'},{purpose:'ordinary'}])await get(action,{...data,...change},target,403);
   }
   const {ticket}=await get('link',data);
   await get('redeem',{ticket},other,403);await get('redeem',{ticket});await get('redeem',{ticket},target,403);
 }
 const original={...list[0].objects[3],studentId:sid,purpose:'expert_interpretation',grantId:q.grantId};
 const {ticket}=await get('link',original);await act(id,'revoke',{operationId});
 await get('redeem',{ticket},target,403);await get('preview',original,target,403);assert.equal((await get('list')).grants.length,0);
});
test('changed preview is refused; new same-object revision cannot broaden the issued version after restart',async t=>{
 const c=await setup(t);const old=await c.prepare();
 const issue=p=>c.act(c.id,'issue',{operationId:p.operationId,selected:['combined_report'],consent:true});
 await c.submit(111.2);await assert.rejects(issue(old));
 const p=await c.prepare(),r=await issue(p);await c.submit(111.5);
 const next=await c.prepare(c.other);await issue(next);
 await c.restart();
 const current=(await c.get('list')).grants[0];assert.equal(current.objects.length,1);
 assert.equal(current.objects[0].revisionId,p.choices[0].revisionId);
 const scope={...current.objects[0],purpose:'expert_interpretation',studentId:c.sid,grantId:r.grantId};
 await c.get('download',scope);
 const newer=next.choices[0].revisionId;assert.notEqual(newer,p.choices[0].revisionId);
 await c.get('preview',{...scope,revisionId:newer,sha256:newer},c.target,403);
 c.advance(1860000);await c.get('download',scope,c.target,403);assert.equal((await c.get('list')).grants.length,0);
});
test('cancel and source permission withdrawal fail closed',async t=>{
 const c=await setup(t);let p=await c.prepare();
 await c.act(c.id,'cancel',{operationId:p.operationId});assert.equal((await c.get('list')).grants.length,0);
 p=await c.prepare();
 await c.act(c.id,'issue',{operationId:p.operationId,consent:true,selected:['combined_report']});
 c.service.revokeDevice(c.adminToken,c.src.deviceId);
 assert.equal((await c.get('list')).grants.length,0);
});

test('original cloud pairing and receiving runtime read only chosen bytes; repeat receipt does not recreate a consultation',async t=>{
 const c=await setup(t);
 const receiver=createCloudReportRuntime({dataDir:path.join(c.host,'receiver'),protect:x=>x,unprotect:x=>x,resolveReportDir:()=>''});
 try{
  const code=await receiver.createPairing(c.base);
  const p=await c.prepare(code);
  const ack=await c.act(c.id,'issue',{operationId:p.operationId,consent:true,selected:['combined_report']});
  const {grants}=await receiver.expertReceived('list');
  assert.equal(grants.length,1);assert.equal(grants[0].objects.length,1);
  const o={...grants[0].objects[0],grantId:ack.grantId,studentId:c.sid};
  assert((await receiver.expertReceived('preview',o)).toString().includes('17/20'));
  assert.equal(digest(await receiver.expertReceived('download',o)),o.sha256);
  assert.equal((await c.act(c.id,'receipt',{operationId:p.operationId})).grantId,ack.grantId);
  assert.equal(c.service.db.prepare('select count(*) n from expert_snapshots').get().n,1);
  await c.act(c.id,'revoke',{operationId:p.operationId});
  await assert.rejects(receiver.expertReceived('preview',o));
 }finally{receiver.close()}
});

test('R8 source withdrawal queues while offline and a new worker voids outstanding tickets',async t=>{
 const c=await setup(t),{operationId}=await c.prepare();
 const ack=await c.act(c.id,'issue',{operationId,consent:true,selected:['combined_report']});
 const grant=(await c.get('list')).grants[0];
 const scope={...grant.objects[0],purpose:'expert_interpretation',studentId:c.sid,grantId:ack.grantId};
 const {ticket}=await c.get('link',scope);
 assert.deepEqual(await c.manager().reconcile(),{revoked:0,pending:0});
 c.online(false);
 c.intake.withdraw(c.id,c.intake.snapshot(c.id).records[0].source);
 assert.equal((await c.manager().reconcile()).pending,1);
 assert.equal(c.intake.history(c.id)[0].revokePending,true);
 c.online(true);
 const worker=c.manager();
 const first=worker.reconcile();assert.equal(first,worker.reconcile());
 assert.equal((await first).revoked,1);
 assert.equal(c.intake.history(c.id)[0].revoked,true);
 await c.get('redeem',{ticket},c.target,403);
 await c.get('download',scope,c.target,403);
 assert.equal(c.service.db.prepare('select count(*) n from expert_snapshots where payload is not null').get().n,0);
});
test('R8 unpublishing learning evidence revokes combined scope and explicit offline revoke retries',async t=>{
 const c=await setup(t);
 for(const cause of ['unpublish','manual']){
   c.publish(true);
   const {operationId}=await c.prepare(c.viewer());
   await c.act(c.id,'issue',{operationId,selected:['combined_report'],consent:true});
   if(cause==='unpublish')c.publish(false);
   else{
     c.online(false);
     await assert.rejects(c.act(c.id,'revoke',{operationId}));
     assert(c.intake.history(c.id)[0].revokePending);
     c.online(true);
   }
   assert.equal((await c.manager().reconcile()).revoked,1);
   assert(c.intake.history(c.id)[0].revoked);
 }
});


test('G2 lost successful issue acknowledgement is reconciled after host restart without uploading again',async t=>{
 const c=await setup(t),p=await c.prepare(),real=c.runtime.expertSnapshot;
 c.runtime.expertSnapshot=async(action,...args)=>{
   const result=await real(action,...args);
   if(action==='issue')throw Error('simulated response loss after commit');
   return result;
 };
 await assert.rejects(c.act(c.id,'issue',{operationId:p.operationId,selected:['combined_report'],consent:true}),/response loss/);
 assert(c.intake.history(c.id)[0].pending);
 assert.equal(c.service.db.prepare('SELECT count(*) n FROM expert_snapshots').get().n,1);
 c.runtime.expertSnapshot=real;
 const worker=c.restartHost();
 await worker.reconcile();
 const entry=c.intake.history(c.id)[0];
 assert.equal(entry.pending,false);
 assert.equal(entry.grantId,(await c.get('list')).grants[0].grantId);
 assert.equal(c.service.db.prepare('SELECT count(*) n FROM expert_snapshots').get().n,1);
});
test('G2 uncommitted request can be cancelled after restart and delayed issue cannot resurrect it',async t=>{
 const c=await setup(t),p=await c.prepare(),real=c.runtime.expertSnapshot;
 let delayed;
 c.runtime.expertSnapshot=async(action,...args)=>{
   if(action==='issue'){delayed=args;throw Error('simulated request loss before commit')}
   return real(action,...args);
 };
 await assert.rejects(c.act(c.id,'issue',{operationId:p.operationId,selected:['combined_report'],consent:true}),/request loss/);
 c.runtime.expertSnapshot=real;
 const worker=c.restartHost();
 await worker.act(c.id,'revoke',{operationId:p.operationId});
 assert.equal(c.intake.history(c.id)[0].revoked,true);
 await assert.rejects(real('issue',...delayed));
 assert.equal((await c.get('list')).grants.length,0);
});
test('G2 standalone learning and health reports have separately frozen versions and deny cross-domain objects',async t=>{
 const c=await setup(t),{learningSnapshot}=require('../electron/health-consultation.cjs');
 const original=learningSnapshot(c.learning());
 const prepare=(viewer,type,revisionId,kind)=>c.act(c.id,'prepare',{code:viewer.pairingCode,type,revisionId,kind});
 const p=await prepare(c.target,'learning_report',original.revisionId,'stage');
 assert.deepEqual(p.choices.map(x=>x.type),['learning_report']);
 const ack=await c.act(c.id,'issue',{operationId:p.operationId,selected:['learning_report'],consent:true});
 const list=(await c.get('list')).grants;
 assert.equal(list.length,1);assert.equal(list[0].objects.length,1);
 const object={...list[0].objects[0],grantId:ack.grantId,studentId:c.sid,purpose:'expert_interpretation'};
 assert.equal(digest(Buffer.from((await c.get('download',object)).data,'base64')),original.revisionId);
 await c.get('preview',{...object,type:'health_summary',objectId:'health_summary'},c.target,403);
 const health=(await c.manager().snapshot(c.id)).reports.find(x=>x.type==='health_summary');
 const h=await prepare(c.other,'health_summary',health.revisionId);
 assert(!h.choices.some(x=>x.type==='learning_report'||x.type==='combined_report'));
 await c.act(c.id,'issue',{operationId:h.operationId,selected:['health_summary'],consent:true});
 assert.equal((await c.get('list',{},c.other)).grants[0].objects.length,1);
 c.lesson('Lesson B');
 await c.manager().reconcile();
 assert.equal((await c.get('list')).grants.length,0);
 assert.equal((await c.get('list',{},c.other)).grants.length,1);
});
test('G2 old cloud cannot accept a new v2 grant and no health bytes are sent on resolve failure',async t=>{
 const c=await setup(t),p=await c.prepare();
 const real=global.fetch;
 let issued=0;
 global.fetch=async(input,options)=>{
   const url=String(input);
   if(url.endsWith('/health'))return new Response(JSON.stringify({expertSnapshotVersion:1}),{status:200});
   if(url.endsWith('/v2/expert/issue'))issued++;
   return real(input,options);
 };
 try{
   await assert.rejects(c.act(c.id,'issue',{operationId:p.operationId,selected:['combined_report'],consent:true}));
   assert.equal(issued,0);
   assert.equal(c.intake.history(c.id).length,0);
 }finally{global.fetch=real}
});
test('G2 slightly lagging cloud clock still accepts bounded version authorization',async t=>{
 const c=await setup(t);c.advance(-20000);
 const p=await c.prepare();
 const result=await c.act(c.id,'issue',{operationId:p.operationId,selected:['combined_report'],consent:true});
 assert.equal(result.revoked,false);
 assert(result.expiresAt<=Date.now()-20000+30*60*1000);
});


test('G2 all six health reports and the combined report retain exact ranges and object hashes',async t=>{
 const c=await setup(t);
 for(const [op,date,value] of [['m2','2026-12-20','106.4'],['m3','2026-12-19','104.2']]){
   await c.intake.submit({sid:c.id,op,name:'checkup.txt',bytes:Buffer.from('Student ID: '+c.id+'\nRecord date: '+date+'\nExam context: check-up\nHeight: '+value+' cm\nHealth event: synthetic observation'),actor:()=>({type:'admin'})});
 }
 const manager=c.manager(),view=await manager.snapshot(c.id);
 const types=['health_summary','health_management_advice','health_checkup','health_trend','health_events','health_synthesis','combined_report'];
 const catalog=[...view.reports,...await manager.act(c.id,'reportCatalog',{revision:view.revision})];
 assert.deepEqual(catalog.map(x=>x.type).sort(),types.slice().sort());
 for(const type of types){
   const viewer=c.viewer(),r=catalog.find(o=>o.type===type);
   const p=await manager.act(c.id,'prepare',{type,revisionId:r.revisionId,code:viewer.pairingCode});
   assert.equal(p.choices[0].revisionId,r.revisionId);
   const ack=await manager.act(c.id,'issue',{operationId:p.operationId,selected:[type],consent:true});
   const grant=(await c.get('list',{},viewer)).grants[0];
   assert.deepEqual(grant.objects.map(o=>o.type),[type]);
   const object={...grant.objects[0],grantId:ack.grantId,studentId:c.sid,purpose:'expert_interpretation'};
   const bytes=Buffer.from((await c.get('download',object,viewer)).data,'base64');
   assert.equal(digest(bytes),r.revisionId);
   await c.get('download',{...object,objectId:'original',type:'original'},viewer,403);
   if(type!=='combined_report')assert.equal(JSON.parse(bytes).learning,undefined);
 }
 const range={start:'2026-12-20',end:'2026-12-20'};
 const filtered=await manager.act(c.id,'periodReports',{range,revision:view.revision});
 const r=filtered.find(x=>x.type==='health_summary');
 const viewer=c.viewer(),p=await manager.act(c.id,'prepare',{type:r.type,revisionId:r.revisionId,code:viewer.pairingCode});
 assert.equal(p.choices.filter(x=>x.type==='original').length,1);
 const ack=await manager.act(c.id,'issue',{operationId:p.operationId,selected:[r.type],consent:true});
 const grant=(await c.get('list',{},viewer)).grants[0];
 const bytes=Buffer.from((await c.get('preview',{...grant.objects[0],grantId:ack.grantId,studentId:c.sid,purpose:'expert_interpretation'},viewer)).data,'base64');
 assert.deepEqual(JSON.parse(bytes).range,range);
 assert(JSON.parse(bytes).observations.every(o=>o.date==='2026-12-20'));
});

test('G2 cloud student rebind revokes the original remote student scope',async t=>{
 const c=await setup(t),p=await c.prepare();
 const result=await c.act(c.id,'issue',{operationId:p.operationId,selected:['combined_report'],consent:true});
 const original=(await c.get('list')).grants[0];
 const second=c.service.createStudent(c.adminToken,'Synthetic second student').id;
 c.service.allowWrite(c.adminToken,c.src.deviceId,second);
 const stateFile=path.join(c.host,'cloud-report-state.json');
 const state=JSON.parse(fs.readFileSync(stateFile,'utf8'));
 state.bindings[c.id].cloudStudentId=second;
 state.bindings[c.id].serverVerifiedAt=Date.now();
 fs.writeFileSync(stateFile,JSON.stringify(state));await c.runtime.load();
 assert.equal((await c.manager().reconcile()).revoked,1);
 assert.equal((await c.get('list')).grants.length,0);
 await c.get('download',{...original.objects[0],studentId:c.sid,grantId:result.grantId,purpose:'expert_interpretation'},c.target,403);
 assert.equal(c.service.db.prepare('SELECT count(*) n FROM expert_snapshots WHERE sid=?').get(second).n,0);
});

test('G2 wrong acknowledgement cannot settle locally and is revoked by original operation',async t=>{
 const c=await setup(t),p=await c.prepare(),real=c.runtime.expertSnapshot;
 c.runtime.expertSnapshot=async(action,...args)=>{
   const result=await real(action,...args);
   return action==='issue'?{...result,scopeFingerprint:digest('wrong manifest')}:result;
 };
 await assert.rejects(c.act(c.id,'issue',{operationId:p.operationId,selected:['combined_report'],consent:true}));
 c.runtime.expertSnapshot=real;
 await c.manager().reconcile();
 assert.equal(c.intake.history(c.id)[0].revoked,true);
 assert.equal((await c.get('list')).grants.length,0);
});

test('G2 cloud backup excludes transient expert report bodies and restore does not reactivate permits',async t=>{
 const c=await setup(t),p=await c.prepare();
 await c.act(c.id,'issue',{operationId:p.operationId,selected:['combined_report'],consent:true});
 const {createBackup,verifyBackup,restoreBackup}=require('../cloud-report-service/backup.cjs');
 const {DatabaseSync}=require('node:sqlite');
 const backup=path.join(c.dataDir,'../'+path.basename(c.dataDir)+'-backup');
 const restored=backup+'-restored';
 t.after(()=>{fs.rmSync(backup,{recursive:true,force:true});fs.rmSync(restored,{recursive:true,force:true})});
 await createBackup(c.dataDir,backup);await verifyBackup(backup);
 for(const dir of [backup]){
   const db=new DatabaseSync(path.join(dir,'cloud-reports.sqlite'),{readOnly:true});
   try{assert.equal(db.prepare('SELECT count(*) n FROM expert_snapshots WHERE payload IS NOT NULL').get().n,0)}
   finally{db.close()}
 }
 assert.equal((await c.get('list')).grants.length,1);
 await restoreBackup(backup,restored);
 const db=new DatabaseSync(path.join(restored,'cloud-reports.sqlite'),{readOnly:true});
 try{
   assert.equal(db.prepare('SELECT count(*) n FROM expert_snapshots WHERE revoked IS NULL OR payload IS NOT NULL').get().n,0);
   assert.equal(db.prepare("SELECT count(*) n FROM devices WHERE id<>'admin_local' AND revoked_at IS NULL").get().n,0);
 }finally{db.close()}
});


test('G2 archived local student still has its existing remote disclosure revoked and settled',async t=>{
 const c=await setup(t),p=await c.prepare();
 await c.act(c.id,'issue',{operationId:p.operationId,selected:['combined_report'],consent:true});
 c.archive(true);
 const result=await c.manager().reconcile();
 assert.equal(result.revoked,1);
 assert.equal((await c.get('list')).grants.length,0);
 c.archive(false);
 assert.equal(c.intake.history(c.id)[0].revoked,true);
 assert.equal(c.intake.history(c.id)[0].revokePending,false);
});

test('G2 signed replay, forged proof, concurrent retry and same-operation scope changes are rejected',async t=>{
 const c=await setup(t),p=await c.prepare(),real=c.runtime.expertSnapshot;
 let captured;
 c.runtime.expertSnapshot=async(action,...args)=>{
   if(action==='issue')captured=args;
   return real(action,...args);
 };
 const result=await c.act(c.id,'issue',{operationId:p.operationId,selected:['combined_report'],consent:true});
 c.runtime.expertSnapshot=real;
 const [first,second]=await Promise.all([real('issue',...captured),real('issue',...captured)]);
 assert.equal(first.grantId,result.grantId);assert.equal(second.grantId,result.grantId);
 assert.equal(c.service.db.prepare('SELECT count(*) n FROM expert_snapshots').get().n,1);
 const changed={...captured[1],scopeFingerprint:digest('changed')};
 await assert.rejects(real('issue',captured[0],changed));
 const route='/v2/expert/list',timestamp=String(Date.now()),nonce=crypto.randomBytes(18).toString('base64url');
 const headers={authorization:'Bearer '+c.target.deviceToken,'x-cloud-device-id':c.target.deviceId,
   'x-cloud-timestamp':timestamp,'x-cloud-nonce':nonce,
   'x-cloud-signature':crypto.sign('sha256',Buffer.from(['GET',route,timestamp,nonce].join('\n')),c.target.privateKey).toString('base64url')};
 assert.equal((await fetch(c.base+route,{headers})).status,200);
 assert.equal((await fetch(c.base+route,{headers})).status,401);
 const n=crypto.randomBytes(18).toString('base64url');
 const forged={...headers,'x-cloud-nonce':n,'x-cloud-signature':crypto.sign('sha256',Buffer.from(['GET',route,timestamp,n].join('\n')),c.other.privateKey).toString('base64url')};
 assert.equal((await fetch(c.base+route,{headers:forged})).status,401);
 await c.act(c.id,'revoke',{operationId:p.operationId});
 await assert.rejects(real('issue',...captured));
 assert.equal((await c.get('list')).grants.length,0);
});


test('G2 cloud downgrade between resolve and issue prevents sending selected bytes',async t=>{
 const c=await setup(t),p=await c.prepare(),real=c.runtime.expertSnapshot,originalFetch=global.fetch;
 let downgrade=false,issued=0;
 c.runtime.expertSnapshot=async(action,...args)=>{
   const result=await real(action,...args);
   if(action==='resolve')downgrade=true;
   return result;
 };
 global.fetch=async(input,options)=>{
   const url=String(input);
   if(downgrade&&url.endsWith('/health'))return new Response(JSON.stringify({expertSnapshotVersion:1}),{status:200});
   if(url.endsWith('/v2/expert/issue'))issued++;
   return originalFetch(input,options);
 };
 try{
   await assert.rejects(c.act(c.id,'issue',{operationId:p.operationId,selected:['combined_report'],consent:true}));
   assert.equal(issued,0);
   assert.equal(c.service.db.prepare('SELECT count(*) n FROM expert_snapshots').get().n,0);
 }finally{global.fetch=originalFetch;c.runtime.expertSnapshot=real}
});

test('G2 filtered multi-visit report excludes the full original containing an unselected date',async t=>{
 const c=await setup(t);
 const bytes=Buffer.from('Student ID: '+c.id+'\nRecord date: 2026-12-18\nHeight: 106 cm\nRecord date: 2026-12-19\nHeight: 107 cm');
 const received=await c.intake.submit({sid:c.id,op:'multi-date',name:'multi.txt',bytes,actor:()=>({type:'admin'})});
 assert.equal(received.archiveStatus,'archived');
 const view=await c.manager().snapshot(c.id);
 const manager=c.manager(),range={start:'2026-12-18',end:'2026-12-18'};
 const filtered=await manager.act(c.id,'periodReports',{range,revision:view.revision});
 const r=filtered.find(x=>x.type==='health_summary');
 assert(r);
 const p=await manager.act(c.id,'prepare',{type:r.type,revisionId:r.revisionId,code:c.target.pairingCode});
 assert(!p.choices.some(x=>x.type==='original'));
 const result=await manager.act(c.id,'issue',{operationId:p.operationId,selected:['health_summary'],consent:true});
 const grant=(await c.get('list')).grants[0];
 const report=JSON.parse(Buffer.from((await c.get('preview',{...grant.objects[0],grantId:result.grantId,studentId:c.sid,purpose:'expert_interpretation'})).data,'base64'));
 assert.equal(report.observations.length,1);assert.equal(report.observations[0].date,range.start);
});
