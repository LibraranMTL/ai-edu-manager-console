const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const I=require('../electron/agent-capture-integrity.cjs'),{normalizeLifecycleEnvelope}=require('../electron/agent-lifecycle-capture.cjs');
const {createAgentMemoryStore}=require('../electron/agent-memory-v1.cjs');
const {normalizeAgentConversationSubmission}=require('../electron/agent-conversation-submission.cjs');
const Content=require('../electron/smart-inbox-content.cjs');
function fixture(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'capture-integrity-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;}
function envelope(content){return{sourceAgent:'codex',scopeId:'s',captureEpoch:'epoch',grantId:'grant',payload:{hook_event_name:'UserPromptSubmit',session_id:'native',turn_id:'turn',prompt:content}};}
test('a long authorized event survives lifecycle, bounded session and full submission without losing bytes',t=>{
 const root=fixture(t),raw='本机完整来源。'.repeat(6000),input=envelope(raw),event=normalizeLifecycleEnvelope(input);assert.equal(event.message.content.length,20000);
 I.attachSource(event,input,path.join(root,'sources'));const store=createAgentMemoryStore({rootDir:path.join(root,'memory')});
 store.startSession({studentId:'s',sessionId:event.sessionId,agentId:'codex'});store.appendMessages({studentId:'s',sessionId:event.sessionId,messages:[{...event.message,eventId:event.eventId}]});
 const session=store.readSession('s',event.sessionId);assert.equal(session.messages[0].captureIntegrity.complete,false);
 const expanded=I.expandMessages(path.join(root,'sources'),session);assert.equal(expanded[0].content,raw);assert.equal(I.complete(raw,expanded[0].captureIntegrity),true);
 const sub=normalizeAgentConversationSubmission({sessionId:event.sessionId,sourceAgent:'codex',scopeType:'student',scopeId:'s',messages:expanded},{lifecycleCapture:true});
 assert.equal(sub.captureIncomplete,false);assert.equal(sub.messages[0].content,raw);
 assert.equal(Content.assessContent({text:JSON.stringify(sub),name:'conversation.md',sourceType:'session'}).action,'classify');
 const again=I.attachSource(normalizeLifecycleEnvelope(input),input,path.join(root,'sources'));assert.deepEqual(again.message.captureIntegrity.source,event.message.captureIntegrity.source);
});
test('legacy caps and dropped session messages stay incomplete, including after saturation replay',t=>{
 const root=fixture(t),session={studentId:'s',sessionId:'lifecycle-old',messages:[{eventId:'e',role:'user',content:'x'.repeat(20000)}]};
 assert.equal(I.expandMessages(root,session)[0].captureIntegrity.complete,false);
 const sub=normalizeAgentConversationSubmission({sessionId:session.sessionId,sourceAgent:'codex',messages:session.messages},{lifecycleCapture:true});assert.equal(sub.captureIncomplete,true);
 const store=createAgentMemoryStore({rootDir:path.join(root,'store')});store.startSession({studentId:'s',sessionId:'one',agentId:'codex'});
 for(let n=0;n<3;n++)store.appendMessages({studentId:'s',sessionId:'one',messages:[{eventId:String(n),role:'user',content:'x'.repeat(20000)}]});
 assert.equal(store.appendMessages({studentId:'s',sessionId:'one',messages:[{eventId:'0',role:'user',content:'x'.repeat(20000)}]}).truncated,false);
 store.appendMessages({studentId:'s',sessionId:'one',messages:[{eventId:'new',role:'user',content:'extra'}]});assert.equal(store.readSession('s','one').captureIncomplete,true);
});
test('source recovery refuses changed scope, epoch, content, session-prefix collision and links',t=>{
 const root=fixture(t),event=normalizeLifecycleEnvelope(envelope('source content'));I.attachSource(event,envelope('source content'),root);const ref=event.message.captureIntegrity.source;
 const expected={studentId:'s',sessionId:event.sessionId,eventId:event.eventId,captureEpoch:'epoch',role:'user',prefix:'source'};
 for(const key of ['studentId','sessionId','eventId','captureEpoch','role'])assert.throws(()=>I.recoverSource(root,ref,{...expected,[key]:'wrong'}));
 assert.throws(()=>I.expandMessages(root,{studentId:'s',sessionId:event.sessionId+'-imposter',messages:[{...event.message,eventId:event.eventId}]}));
 const file=path.join(root,require('node:crypto').createHash('sha256').update('s').digest('hex'),ref.id+'.json');const original=fs.readFileSync(file);
 const doc=JSON.parse(original);doc.content='changed';fs.writeFileSync(file,JSON.stringify(doc));assert.throws(()=>I.recoverSource(root,ref,expected));fs.writeFileSync(file,original);
 const backup=file+'.original';fs.renameSync(file,backup);try{fs.symlinkSync(backup,file);assert.throws(()=>I.recoverSource(root,ref,expected));}catch(e){if(e.code!=='EPERM')throw e;}
});
test('over-limit full sources are kept and never silently submitted as complete',t=>{
 const root=fixture(t),input=envelope('x'.repeat(1000001)),event=normalizeLifecycleEnvelope(input);I.attachSource(event,input,root);
 assert.throws(()=>I.expandMessages(root,{studentId:'s',sessionId:event.sessionId,messages:[{...event.message,eventId:event.eventId}]}),/limit/);
 assert.equal(fs.readdirSync(path.join(root,require('node:crypto').createHash('sha256').update('s').digest('hex'))).length,1);
});
