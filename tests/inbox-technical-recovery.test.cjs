const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {createTechnicalRecovery,matchConversationReceipt}=require('../electron/inbox-technical-recovery.cjs');
const runtime=process.env.INBOX_TEST_RUNTIME || path.join(__dirname,'../electron/smart-inbox.cjs');
const {createSmartInbox}=require(runtime);const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const target={studentId:'s',type:'student',id:'',categoryId:''};
test('conversation receipts require all operation and scope fields and reject competing records',()=>{
 const item={id:'i',studentId:'s',operationId:'op',target,fingerprint:{sha256:'hash'},locator:JSON.stringify({assetId:'a',sourceScopeType:'student',sourceScopeId:'s'})};
 const d={id:'r',studentId:'s',assetId:'a',sourceScopeType:'student',sourceScopeId:'s',targetType:'student',targetId:'s',contentHash:'hash',intakeAssociation:{itemId:'i',operationId:'op'}};
 assert.equal(matchConversationReceipt(item,[d]).id,'r');
 for(const key of ['studentId','assetId','sourceScopeId','targetId','targetType','contentHash'])assert.throws(()=>matchConversationReceipt(item,[{...d,[key]:'wrong'}]));
 assert.throws(()=>matchConversationReceipt(item,[{...d,intakeAssociation:{itemId:'i',operationId:'wrong'}}]));assert.throws(()=>matchConversationReceipt(item,[d,d]));
});
async function fixture(t,status='pending',changes={},executionEvidence=null){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'inbox-recovery-')),directory=path.join(dir,'ledger'),folder=path.join(dir,'input');await fs.mkdir(folder);const copy=path.join(folder,'copy.md');await fs.writeFile(copy,'test content');
 const host={directory,forbiddenRoots:()=>[],automaticAllowed:()=>true,context:async()=>({studentId:'s',projects:[]}),validateTarget:async t=>{if(t.studentId!=='s')throw Error('scope');},changed:()=>{}};
 let engine=createSmartInbox(host);await engine.init();const source=await engine.updateSource({type:'folder',name:'fixture',folder,studentId:'s',enabled:true,automatic:true});await engine.close();
 const item={id:'a'.repeat(64),sourceId:source.id,studentId:'s',revision:1,status,name:'copy.md',locator:'copy.md',fingerprint:{sha256:sha('test content'),size:12},target,operationId:'op',receipt:{ok:true,path:copy,recordId:'r'},execution:status==='execution_unknown'?{stage:'possibly_sent'}:{stage:'host_committed'},executionId:'old-execution',analysisWork:{calls:2},manualLocked:false,...changes};
 await fs.writeFile(path.join(directory,'items',item.id+'.json'),JSON.stringify(item));engine=createSmartInbox(host);await engine.init();
 const service=createTechnicalRecovery({engine,backupRoot:path.join(dir,'backup'),authorize:async()=>{},receipt:async()=>item.receipt,enabled:async()=>true,execution:async()=>executionEvidence});
 t.after(async()=>{await engine.close();await fs.rm(dir,{recursive:true,force:true});});return {engine,service,item,dir};
}
test('verified pending delivery settles without copying and stale preview cannot replay',async t=>{
 const f=await fixture(t);const p=await f.service.preview({itemIds:[f.item.id]});assert.equal((await f.engine.detail(f.item.id)).status,'pending');
 const r=await f.service.recover({previewId:p.previewId,itemIds:[f.item.id]});assert.equal(r.results[0].status,'delivered');
 const after=await f.engine.detail(f.item.id);assert.equal(after.analysisWork.calls,2);assert.equal(after.executionId,'old-execution');
 const replay=await f.service.recover({previewId:p.previewId,itemIds:[f.item.id]});assert.equal(replay.results[0].outcome,'changed');
});
test('unknown execution retains history and blocks dispatch after delivery is verified',async t=>{
 const f=await fixture(t,'execution_unknown');const p=await f.service.preview({itemIds:[f.item.id]});await f.service.recover({previewId:p.previewId,itemIds:[f.item.id]});
 const after=await f.engine.detail(f.item.id);assert.equal(after.status,'delivered');assert.equal(after.technicalRecovery.deliveryVerified,true);assert.equal(after.technicalRecovery.executionWaiting,true);assert.equal(after.executionId,'old-execution');assert.equal(after.execution.stage,'possibly_sent');assert.equal(f.engine.hasPendingWork(),false);
 const next=await f.service.preview({itemIds:[f.item.id]});assert.equal(next.results.length,0);
});
test('changed or corrupted receipt is kept waiting and recovery switch prevents writes',async t=>{
 const f=await fixture(t);await fs.writeFile(f.item.receipt.path,'corrupt');const p=await f.service.preview({itemIds:[f.item.id]});assert.equal(p.results[0].actions.length,0);
 await f.engine.updateCleanupPolicy({technicalRecovery:false});const r=await f.service.recover({previewId:p.previewId,itemIds:[f.item.id]});assert.equal(r.results[0].outcome,'disabled');assert.equal((await f.engine.detail(f.item.id)).revision,1);
});
test('confirmed ended rejected execution settles a verified delivery and preserves its budget and history',async t=>{
 const f=await fixture(t,'execution_unknown',{execution:{stage:'result_rejected'}},{bound:true,ended:true});
 const p=await f.service.preview({itemIds:[f.item.id]});const done=await f.service.recover({previewId:p.previewId,itemIds:[f.item.id]});assert.equal(done.results[0].status,'delivered');
 const after=await f.engine.detail(f.item.id);assert.equal(after.executionId,'');assert.equal(after.executionHistory[0].executionId,'old-execution');assert.equal(after.analysisWork.calls,2);
});
test('manual locks and stale versions prevent state mutation',async t=>{
 const f=await fixture(t,'pending',{manualLocked:true});const p=await f.service.preview({itemIds:[f.item.id]});assert.equal(p.results[0].outcome,'protected');
 const row=(await f.engine.recoveryCandidates({itemIds:[f.item.id]}))[0];row.revision=0;
 const r=await f.engine.technicalRecovery(row,()=>{throw Error('must not inspect');},{apply:true});assert.equal(r.outcome,'changed');assert.equal((await f.engine.detail(f.item.id)).revision,1);
});
test('completed invalid legacy execution becomes technical recovery without dispatch and retains the analysis floor',async t=>{
 const f=await fixture(t,'execution_unknown',{receipt:null,target:null,operationId:'',analysisWork:null,attempts:2},{bound:true,ended:true,rejected:true,basis:'completed_invalid_workbuddy_stdout',analysisCallsFloor:2});
 const p=await f.service.preview({itemIds:[f.item.id]});
 const r=await f.service.recover({previewId:p.previewId,itemIds:[f.item.id]});
 const after=await f.engine.detail(f.item.id);assert.equal(after.status,'review');assert.equal(after.executionId,'');assert.equal(after.executionHistory[0].executionId,'old-execution');assert.equal(after.recoveryProbe.analysisCallsFloor,2);assert.equal(after.technicalRecovery.executionProof.basis,'completed_invalid_workbuddy_stdout');
 assert.notEqual(r.results[0].outcome,'waiting');
});
for (const reassigned of [false,true]) test('source index recovery preserves scope, entries and lifecycle; reassigned='+reassigned,async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'inbox-index-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const root=path.join(dir,'Agent知识管理','对话历史'),imports=path.join(root,'imports');await fs.mkdir(imports,{recursive:true});await fs.mkdir(path.join(root,'governance/assets'),{recursive:true});await fs.mkdir(path.join(root,'governance/interactions'),{recursive:true});
 const write=(f,x)=>fs.writeFile(f,JSON.stringify(x)),file=path.join(imports,'asset.md');await fs.writeFile(file,'original');const hash=sha('original');
 const old={imports:Array.from({length:230},(_,i)=>({assetId:'old'+i,hash:'oldhash'+i})),extracts:[{id:'extract'}]};const index=path.join(root,'conversation-index.json');await write(index,old);
 await write(path.join(root,'governance/assets/asset.json'),{id:'asset',studentId:'s',interactionId:'interaction',storedPath:file,contentHash:hash,size:8});await write(path.join(root,'governance/interactions/interaction.json'),{id:'interaction',studentId:'s',assetId:'asset',contentHash:hash});
 let session={studentId:'s',sessionId:'session',finalizedAt:'2026-12-01',conversationReceipt:{assetId:'asset',interactionId:'interaction',status:'stored'}},submission={status:'stored',receipt:{assetId:'asset',studentId:'s',scopeType:'student',scopeId:'s',interactionId:'interaction',status:'stored'}};
 const service=createTechnicalRecovery({engine:{},backupRoot:path.join(dir,'backup'),student:async()=>({id:'s',rootPath:dir}),sessions:async()=>[session],submissions:async()=>[submission]});
 const item={id:'i',studentId:reassigned?'corrected':'s',identity:'original',status:'review',fingerprint:{sha256:hash},locator:JSON.stringify({assetId:'asset',sourceScopeType:'student',sourceScopeId:'s'})},source={id:'source',revision:3,studentId:'s',type:'session'};
 if(reassigned){ item.studentConfirmation={studentId:'corrected',sourceId:'source',identity:'original',reassigned:true,sourceStudentId:'s',sourceRevision:3}; item.studentConfirmation.sourceRevision=2;assert.equal((await service.probe(item,source)).actions.length,0);item.studentConfirmation.sourceRevision=3;assert.deepEqual((await service.probe(item,source)).actions,['restore_index']); }
 session.materialLifecycleStatus='trashed';assert.equal((await service.probe(item,source)).actions.length,0);delete session.materialLifecycleStatus;
 submission.deletedAt='now';assert.equal((await service.probe(item,source)).actions.length,0);delete submission.deletedAt;
 await write(index,{...old,imports:[{assetId:'competing',hash},...old.imports]});assert.equal((await service.probe(item,source)).actions.length,0);await write(index,old);
 await write(index+'.recovery.lock',{pid:process.pid,policy:'inbox-technical-recovery-v1'});await assert.rejects(service.commitSource(item,source));assert.deepEqual(JSON.parse(await fs.readFile(index)),old);await fs.unlink(index+'.recovery.lock');
 await write(index+'.recovery.lock',{pid:2147483647,policy:'inbox-technical-recovery-v1'});
 await service.commitSource(item,source);const next=JSON.parse(await fs.readFile(index));assert.equal(next.imports.length,231);assert.deepEqual(next.imports.slice(1),old.imports);assert.deepEqual(next.extracts,old.extracts);await service.commitSource(item,source);assert.equal(JSON.parse(await fs.readFile(index)).imports.length,231);
 await fs.writeFile(file,'changed');assert.equal((await service.probe(item,source)).actions.length,0);assert.ok((await fs.readdir(path.join(dir,'backup'))).length);
});
