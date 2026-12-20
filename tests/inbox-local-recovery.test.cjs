'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {createLocalRecovery,failureKind}=require('../electron/inbox-local-recovery.cjs');
const {hashStableFile}=require('../electron/project-materials.cjs');
const {createSmartInbox}=require('../electron/smart-inbox.cjs');
test('scoped classification admits only a completed existing routing migration and selected students',()=>{
 const {SCHEMA,completedForScope}=require('../electron/ai-routing-migration.cjs');
 const journal={schema:SCHEMA,status:'completed',entries:[{kind:'student',id:'s',state:'done'}]};
 assert.equal(completedForScope(journal,['s']),true);assert.equal(completedForScope(journal,['other']),false);
 assert.equal(completedForScope({...journal,status:'waiting'},['s']),false);
 assert.equal(completedForScope({...journal,entries:[...journal.entries,{kind:'project',state:'retry'}]},['s']),false);
 assert.equal(completedForScope({},['s']),false);
});
const identity=s=>[s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs].join(':');
async function setup(t){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'local-recovery-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const file=path.join(dir,'evidence.txt');await fs.writeFile(file,'original evidence');
 const snap=path.join(dir,'snapshot.txt');await fs.copyFile(file,snap);
 const source={id:'source',studentId:'student',revision:2,enabled:true,automatic:true,type:'folder'};
 const item={id:'old',sourceId:source.id,studentId:'student',locator:'evidence.txt',name:'evidence.txt',status:'retry',revision:3,
  identity:identity(await fs.stat(file)),fingerprint:await hashStableFile(file),snapshotPath:snap,analysisWork:{calls:3},
  execution:{stage:'host_committed'},executionId:'previous-execution',suggestion:{evidence:'original evidence'}};
 const rows=new Map([[item.id,item]]);let writes=0;
 const host={now:()=>Date.now(),iso:()=>new Date().toISOString(),hash:hashStableFile,extractorVersion:'v1',stableAgeMs:0,maxBytes:1024,
  resolve:async()=>({path:file,stat:await fs.stat(file)}),allowed:()=>true,get:id=>rows.get(id),save:async row=>{writes++;rows.set(row.id,row);return row;}};
 return {dir,file,source,item,rows,host,get writes(){return writes;},recovery:createLocalRecovery(host)};
}
test('changed file metadata with identical bytes resumes without resetting analysis budget',async t=>{
 const f=await setup(t);const wait=await f.recovery.park(f.item,{code:'source_changed',message:'来源文件已变化，请重新扫描'});
 await fs.utimes(f.file,new Date(),new Date(Date.now()-10000));const result=await f.recovery.probe(wait,f.source);
 assert.equal(result.status,'pending');assert.equal(result.analysisWork.calls,3);assert.equal(result.executionId,'previous-execution');
 assert.equal(f.rows.size,1);assert.equal(result.fingerprint.sha256,f.item.fingerprint.sha256);
});
test('changed contents create a separate version without copying prior classification or execution',async t=>{
 const f=await setup(t);const wait=await f.recovery.park(f.item,{code:'source_changed',message:'changed'});await fs.writeFile(f.file,'different evidence');
 const result=await f.recovery.probe(wait,f.source);assert.equal(result.status,'ignored');assert.ok(result.supersededBy);
 const fresh=f.rows.get(result.supersededBy);assert.equal(fresh.status,'pending');assert.equal(fresh.attempts,0);
 assert.equal(fresh.execution,undefined);assert.equal(fresh.analysisWork,undefined);assert.equal(fresh.suggestion,undefined);
 assert.equal(result.executionId,'previous-execution');assert.equal(result.analysisWork.calls,3);
 await f.recovery.probe(result,f.source);assert.equal(f.rows.size,2);
});
test('unchanged empty OCR remains a technical wait, not a recurring extraction/model call',async t=>{
 const f=await setup(t);const wait=await f.recovery.park(f.item,{code:'empty_source',message:'未提取到正文，原文保留且不结算为已消化。'});
 assert.equal(wait.reasonCode,'extraction_incomplete');assert.equal(wait.nextRetryAt,'');const writes=f.writes;
 for(let n=0;n<5;n++)assert.equal((await f.recovery.probe(wait,f.source)).status,'review');
 assert.equal(f.writes,writes);f.host.extractorVersion='v2';assert.equal((await f.recovery.probe(wait,f.source)).status,'pending');
});
test('unknown execution, delivery receipt, registration operation or manual lock is never requeued',async t=>{
 const f=await setup(t);
 for(const patch of [{status:'execution_unknown'},{execution:{stage:'possibly_sent'}},{receipt:{ok:true}},{operationId:'in-flight'},{manualLocked:true}]){
  assert.equal(await f.recovery.park({...f.item,...patch},{code:'source_changed',message:'changed'}),null);
 }
 assert.equal(f.writes,0);
});
test('authority or a file change during verification stops source recovery',async t=>{
 const f=await setup(t);const wait=await f.recovery.park(f.item,{code:'source_changed',message:'changed'});await fs.writeFile(f.file,'changed bytes');f.host.allowed=()=>false;
 assert.equal(await f.recovery.probe(wait,f.source),wait);assert.equal(f.rows.size,1);
});
test('legacy retry messages are recognized without treating arbitrary failures as source changes',()=>{
 assert.equal(failureKind({message:'本地投递等待恢复：来源版本已变化，未投递旧建议'}),'source');
 assert.equal(failureKind({message:'network timeout'}),'');
});
test('engine parks legacy image retry once and does not dispatch or extract on later ticks',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'inbox-legacy-retry-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const folder=path.join(dir,'input');await fs.mkdir(folder);const file=path.join(folder,'photo.jpg');await fs.writeFile(file,'image bytes');
 const directory=path.join(dir,'ledger');let calls=0;
 const host={directory,stableAgeMs:0,forbiddenRoots:()=>[],automaticAllowed:()=>true,context:async()=>({studentId:'s',projects:[]}),
  extractorVersion:'v1',events:async()=>[],extract:async()=>{calls++;throw Error('must not extract');},classify:async()=>{throw Error('must not dispatch');}};
 let e=createSmartInbox(host);await e.init();const source=await e.updateSource({type:'folder',folder,studentId:'s',enabled:true,automatic:true});await e.close();
 const item={id:'a'.repeat(64),sourceId:source.id,studentId:'s',locator:'photo.jpg',name:'photo.jpg',identity:identity(await fs.stat(file)),
  fingerprint:await hashStableFile(file),status:'retry',revision:1,automationEligible:true,attempts:0,message:'本地投递等待恢复：未提取到正文，原文保留且不结算为已消化。'};
 await fs.writeFile(path.join(directory,'items',item.id+'.json'),JSON.stringify(item));e=createSmartInbox(host);t.after(()=>e.close());await e.init();
 await e.recoverLocalFailures([item.id]);const before=await fs.readFile(path.join(directory,'items',item.id+'.json'),'utf8');
 await e.recoverLocalFailures([item.id]);assert.equal((await e.detail(item.id)).status,'review');assert.equal(calls,0);
 assert.equal(await fs.readFile(path.join(directory,'items',item.id+'.json'),'utf8'),before);
});
