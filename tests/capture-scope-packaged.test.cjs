const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module');
const ts=require('typescript'),stage=path.join(process.env.LOCALAPPDATA,'AI-Education-Manager/recovery-stage/r8-teacher-r7-capture-scope'),load=createRequire(path.join(stage,'electron/main.cjs'));
const main=fs.readFileSync(path.join(stage,'electron/main.cjs'),'utf8'),ast=ts.createSourceFile('main.cjs',main,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
function code(name){const rows=[];function visit(n){if(ts.isFunctionDeclaration(n)&&n.name?.text===name)rows.push(n);ts.forEachChild(n,c=>{visit(c)})}visit(ast);assert.equal(rows.length,1,name);return main.slice(rows[0].getStart(ast),rows[0].end);}
function root(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'capture-package-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;}
test('actual packaged lifecycle ingress preserves full source only after scope/turn checks, then exports complete original',t=>{
 const dir=root(t),cap=load('./agent-lifecycle-capture.cjs'),store=load('./agent-memory-v1.cjs').createAgentMemoryStore({rootDir:path.join(dir,'memory'),resolveSettings:()=>({automationEnabled:true,allowedAgents:['codex']})});let archived;
 const descriptor={defaults:{scopeId:'s'},authentication:{grantId:'grant'},lifecycleCapture:{enabled:true,captureEpoch:'epoch',authorizedAt:'2026-01-01T00:00:00Z',allowedAgents:['codex']}};
 const ctx={require:load,path,app:{getPath:()=>dir},normalizeLifecycleEnvelope:cap.normalizeLifecycleEnvelope,codexTurnAllowed:cap.codexTurnAllowed,captureEpochMatches:cap.captureEpochMatches,lifecycleCaptureAllowed:cap.lifecycleCaptureAllowed,
 globalConversationCaptureAuthorized:()=>true,findStudentByKey:id=>id==='s'?{id}:null,studentConversationCaptureBlocked:()=>false,safeReadJson:()=>descriptor,agentKnowledgeDescriptorPath:()=>'',activeAgentKnowledgeDescriptorPath:()=>'',agentMemoryStore:()=>store,
 activeLifecycleSession:(st,scope,event)=>st.readSession(scope.studentId,event.sessionId),startLifecycleSession:(st,scope,event)=>st.startSession({...scope,sessionId:event.sessionId,agentId:'codex'}).session,
 AGENT_CONVERSATION_SUBMISSION_SCHEMA:'edu-manager.agent-conversation-submission.v1',persistAgentConversationSubmission:(input,options)=>{archived=JSON.parse(ctx.conversationSubmissionContent(load('./agent-conversation-submission.cjs').normalizeAgentConversationSubmission(input,options)));return{receipt:{status:'stored'}}}};
 vm.createContext(ctx);vm.runInContext(['processAgentLifecycleEnvelope','applyNormalizedLifecycleEvent','finalizeStoredLifecycleSession','conversationSubmissionContent'].map(code).join('\n'),ctx);
 const raw='测试完整授权正文。'.repeat(4000),base={sourceAgent:'codex',scopeId:'s',grantId:'grant',captureEpoch:'epoch',capturedAt:'2026-12-03T00:00:00Z',payload:{session_id:'native',turn_id:'turn',hook_event_name:'UserPromptSubmit',prompt:raw}};
 const denied=ctx.processAgentLifecycleEnvelope({...base,captureEpoch:'old'});assert.equal(denied.discard,true,JSON.stringify(denied));assert.equal(fs.existsSync(path.join(dir,'agent-memory-v1/capture-sources')),false);
 const unpaired=ctx.processAgentLifecycleEnvelope({...base,payload:{...base.payload,hook_event_name:'Stop',last_assistant_message:raw}});assert.equal(unpaired.ignored,true,JSON.stringify(unpaired));assert.equal(fs.existsSync(path.join(dir,'agent-memory-v1/capture-sources')),false);
 ctx.processAgentLifecycleEnvelope(base);ctx.processAgentLifecycleEnvelope({...base,payload:{...base.payload,hook_event_name:'SessionEnd'}});
 assert.equal(archived.messages[0].content,raw);assert.equal(archived.captureIncomplete,false);assert.equal(load('./agent-capture-integrity.cjs').complete(raw,archived.messages[0].captureIntegrity),true);
});
test('actual packaged write preview stamps host approval revision and rejects revocation without changing old receipts',async t=>{
 const dir=root(t),project={id:'p',name:'shared',studentIds:['s','other'],status:'active'},auth={type:'agent_grant',grantId:'g',allowedStudentIds:['s'],allowedProjectIds:['p'],capabilities:['material:upload','project:read']};
 const policy=load('./shared-project-delivery-policy.cjs').createSharedProjectDeliveryPolicy({file:path.join(dir,'policy.json'),project:()=>project,student:id=>({id,status:'active'})});
 const writes=load('./agent-write-intents.cjs');let db={},response;
 const ctx={getProjectMetadata:()=>project,normalizeProjectMetadata:p=>p,sharedProjectDeliveryPolicy:()=>policy,sharedProjectApproved:(s,p,r)=>policy.allowed(s,p,r),
 agentControlStore:()=>({read:()=>({global:{enabled:true}})}),authorizeCapability:load('./agent-capability-contract.cjs').authorizeCapability,findStudent:()=>({id:'s'}),isStudentAllowed:(_r,id)=>auth.allowedStudentIds.includes(id),CAPABILITIES:load('./agent-capability-contract.cjs').CAPABILITIES,
 requireAuth:()=>true,parseJsonBody:async()=>({name:'material.upload',input:{studentId:'s',projectId:'p',filename:'a.md',contentBase64:'YQ=='},idempotencyKey:'once'}),previewIntent:writes.previewIntent,readAgentWriteIntents:()=>db,writeAgentWriteIntents:v=>{db=v},appendHostTimeline:()=>{},publicIntent:x=>x,sendJson:(_r,status,value)=>{response={status,value}}};
 vm.createContext(ctx);vm.runInContext(['agentWriteAuthorization','agentIntentScopeAllowed','sharedProjectIntentApproved','stampSharedProjectIntent','handleAgentWritePreview'].map(code).join('\n'),ctx);
 await ctx.handleAgentWritePreview({authContext:auth},{});assert.equal(response.status,403);assert.equal(db.intents,undefined);
 policy.update({studentId:'s',projectId:'p',enabled:true,expectedRevision:0},true);await ctx.handleAgentWritePreview({authContext:auth},{});assert.equal(response.status,200);assert.equal(db.intents.length,1);const intent=db.intents[0];assert.equal(intent.sharedProjectPolicyRevision,1);assert.equal(ctx.agentIntentScopeAllowed({authContext:auth},intent),true);
 await ctx.handleAgentWritePreview({authContext:auth},{});assert.equal(db.intents.length,1);
 policy.update({studentId:'s',projectId:'p',enabled:false,expectedRevision:1},true);assert.equal(ctx.agentIntentScopeAllowed({authContext:auth},intent),false);
 policy.update({studentId:'s',projectId:'p',enabled:true,expectedRevision:2},true);assert.equal(ctx.agentIntentScopeAllowed({authContext:auth},intent),false);
});
