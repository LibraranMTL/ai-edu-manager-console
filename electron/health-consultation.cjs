'use strict';
const {randomUUID}=require('node:crypto');
const {digest}=require('./health-intake.cjs');
const {reports}=require('./health-analysis.cjs');
const {requested}=require('./health-learning.cjs');
const {expertScopeFingerprint}=require('./cloud-report-runtime.cjs');
function learningSnapshot(lesson){
  if(!lesson?.published||!lesson.summary||!lesson.hash)return null;
  const content=JSON.stringify({type:'learning_report',learning:{revision:lesson.hash,summary:lesson.summary,kind:lesson.kind}},null,2);
  return {type:'learning_report',objectId:'learning_report',content,revisionId:digest(content),sources:[]};
}
function consultationManager({intake,cloud,learning,peekBinding}) {
  const sessions=new Map();
  const stale=()=>{throw Error('授权范围或资料已变化，请重新打开报告')};
  const windows=new Map();
  // UI summaries never become authorization payloads. Rebuild signed content from verified evidence.
  function metadata({type,objectId,revisionId,content}){
    const {learning,overview,analysis,observations,historical}=JSON.parse(content);
    return {type,objectId,revisionId,display:{
      learning:learning&&{kind:learning.kind},
      overview:overview&&{coverage:overview.coverage,conflicts:overview.conflicts,validDays:overview.validDays},
      analysis:analysis&&{matched:analysis.matched,tasks:analysis.tasks,advisory:analysis.advisory},
      historical:historical&&{days:historical.days.length,alignedDays:historical.alignedDays.length,pages:historical.pages.length,series:historical.trends.length,writebacks:historical.writebacks?.length||0},
      observations:observations?.map(({source,date})=>({source,date}))
    }};
  }
  async function snapshot(sid){
    const stamps=await intake.warm(sid);
    const view=intake.snapshot(sid,stamps);
    const fallback=view.reports?.length?null:learningSnapshot(learning(sid));
    const records=view.records.map(({source,date,relativePath,canRestore,assetId})=>({source,date,relativePath,canRestore,assetId}));
    return {...view,records,reports:(fallback?[fallback]:view.reports).map(metadata),consultations:intake.history(sid)};
  }
  function selected(sid,range,view=intake.consultationView(sid),only=null){
    const lesson=range?learning(sid,undefined,view.learningRecords||view.records,range):view.lesson;
    const list=reports(view,lesson,range,only);
    const fallback=!list.length&&!only&&learningSnapshot(lesson);
    if(fallback)list.push(fallback);
    return {view,lesson,list};
  }
  function document(sid,input,stamps){
    const range=requested(input.range);
    const {view,lesson,list}=selected(sid,range,intake.consultationView(sid,stamps),input.type==='learning_report'?null:[input.type]);
    const report=list.find(r=>r.type===input.type&&r.revisionId===input.revisionId);
    if(!report||view.revision!==input.revision)stale();
    return require('./health-report-document.cjs').render(report,view,input.language,lesson?.period);
  }
  function scope(sid,type,kind,range=null,stamps){
    if(type==='learning_report'){
      const lesson=learning(sid,kind),main=learningSnapshot(lesson);
      if(!main||lesson.kind!==kind)stale();
      return {main,choices:[main],lesson};
    }
    const {view,lesson,list}=selected(sid,range,intake.consultationView(sid,stamps));
    const main=list.find(r=>r.type===type);
    if(!main)stale();
    const sources=new Set(main.sources),choices=[main];
    if(['combined_report','health_summary','health_management_advice'].includes(type)){
      for(const r of list){
        if(r===main||!r.type.startsWith('health_')||!r.sources.length||!r.sources.every(id=>sources.has(id)))continue;
        choices.push(r);
      }
      if(type==='combined_report')choices.push(learningSnapshot(lesson));
    }
    const originals=new Map(),seen=new Set(),blocked=new Set(),byId=new Map();
    for(const row of view.records){
      byId.set(row.source,row);
      if(!sources.has(row.source)||row.pages?.some(p=>p.method==='ocr_failed')||
        row.issues?.some(i=>['date_unresolved','ambiguous_columns','oversize_row'].includes(i.reason)))
        blocked.add(row.assetId||row.source);
    }
    for(const id of sources){
      const r=byId.get(id);
      if(!r?.sha256)stale();
      const asset=r.assetId||id;
      // Do not expose the whole multi-visit attachment to a report scoped to just one visit.
      if(seen.has(asset)||blocked.has(asset))continue;
      seen.add(asset);
      originals.set(id,asset);
      choices.push({type:'original',objectId:id,revisionId:r.sha256,date:r.date,
        name:r.relativePath.split('/').at(-1),domain:'health'});
    }
    return {main,choices,lesson:type==='combined_report'?lesson:null,originals,physicalIds:[...new Set(view.records.filter(r=>sources.has(r.source)).map(r=>r.assetId||r.source))]};
  }
  function currentGrant(sid,g,stamps){
    const {main,choices}=scope(sid,g.type,g.learningKind,g.range,stamps);
    return main.revisionId===g.revisionId&&g.versions?.length&&g.versions.every(v=>
      choices.some(o=>o.objectId===v.objectId&&o.type===v.type&&o.revisionId===v.revisionId));
  }
  let running;
  function ownerRequest(g,action){
    const request={operationId:g.operationId};
    if(g.ownerScope)request.ownerScope=g.ownerScope;
    if(action==='revoke'&&g.ownerScope&&g.scopeFingerprint){
      request.cancelUnissued=true;
      request.scopeFingerprint=g.scopeFingerprint;
      request.expiresAt=g.expiresAt;
    }
    return request;
  }
  function verifyReceipt(g,r){
    if(!r||r.operationId!==g.operationId||r.expiresAt!==g.expiresAt||
      (g.scopeFingerprint&&r.scopeFingerprint!==g.scopeFingerprint)||
      typeof r.revoked!=='boolean'||(!r.cancelledBeforeIssue&&(typeof r.grantId!=='string'||!r.grantId))||
      (g.grantId&&r.grantId!==g.grantId)||r.cancelledBeforeIssue&&!r.revoked)stale();
    return r;
  }
  async function settle(sid,g,action,runtime){
    const r=verifyReceipt(g,await runtime.expertSnapshot(action,sid,ownerRequest(g,action)));
    if(action==='revoke'&&!r.revoked)stale();
    return intake.settleConsultation(sid,g.operationId,r);
  }
  // Never recreate a grant or transmit another snapshot in the reconciliation worker.
  async function sweep(){
    let revoked=0,pending=0,recovered=0;
    const checked=new Map();
    for(const {sid,grant:g} of intake.activeGrants()){
      if(sessions.get(g.operationId)?.busy)continue;
      let invalid=g.revokePending;
      if(!invalid)try{
        if(g.type!=='learning_report'&&!checked.has(sid))checked.set(sid,await intake.warm(sid,true));
        const stamps=checked.get(sid);
        if(sessions.get(g.operationId)?.busy)continue;
        invalid=!currentGrant(sid,g,stamps);
      }catch{invalid=true}
      if(invalid)intake.markRevocation(sid,g.operationId,false);
      try{
        const runtime=await cloud();
        if(sessions.get(g.operationId)?.busy)continue;
        const binding=runtime.getExpertConsultationDraft(sid).authorizationVersion;
        if(!invalid&&digest(binding||'')!==g.bindingDigest){
          invalid=true;
          intake.markRevocation(sid,g.operationId,false);
        }
        if(!invalid&&g.pending){
          try{
            const r=await settle(sid,g,'receipt',runtime);
            if(r?.revoked)revoked++;
            else if(r&&!r.pending)recovered++;
            else pending++;
            continue;
          }catch(e){
            if(e.status!==404)throw e;
            // The request did not commit. Fence the operation so a delayed copy cannot publish.
            sessions.delete(g.operationId);
            invalid=true;
            intake.markRevocation(sid,g.operationId,false);
          }
        }
        if(!invalid)continue;
        const r=await settle(sid,g,'revoke',runtime);
        if(!r?.revoked)throw Error('revocation not acknowledged');
        revoked++;
      }catch{pending++}
    }
    return {revoked,pending,...(recovered?{recovered}:{})};
  }
  function reconcile(){
    return running||=Promise.resolve().then(sweep).finally(()=>{running=null});
  }
  async function act(sid,action,input={}){
    if(action==='snapshot')return snapshot(sid);
    if(action==='reportCatalog'){
      const view=intake.consultationView(sid,await intake.warm(sid));
      if(view.revision!==input.revision)stale();
      const list=[];
      for(const type of ['health_checkup','health_trend','health_events','health_synthesis']){
        await new Promise(resolve=>setImmediate(resolve));
        list.push(...reports(view,view.lesson,null,[type]).map(metadata));
      }
      // Re-check the student and revision after yielding. Only a display projection crosses IPC.
      const fresh=intake.consultationView(sid,await intake.warm(sid));
      if(fresh.revision!==view.revision)stale();
      return list;
    }
    if(action==='readingsPage'){
      const view=intake.consultationView(sid,await intake.warm(sid));
      if(view.revision!==input.revision||!Number.isSafeInteger(input.offset)||input.offset<0)stale();
      return view.records.slice(input.offset,input.offset+25).map(({source,date,locations,issues})=>({source,date,locations,issues}));
    }
    if(action==='reportDocument')return document(sid,input,await intake.warm(sid));
    if(action==='periodReports'){
      const range=requested(input.range);
      const {view,list}=selected(sid,range,intake.consultationView(sid,await intake.warm(sid)));
      if(!range||view.revision!==input.revision)stale();
      for(const r of list)if(r.type!=='learning_report'){
        const key=JSON.stringify([sid,r.revisionId]);
        windows.delete(key);windows.set(key,range);
      }
      while(windows.size>96)windows.delete(windows.keys().next().value);
      return list.map(metadata);
    }
    if(action==='receipt'||action==='revoke'){
      const old=intake.history(sid).find(r=>r.operationId===input.operationId);
      if(!old)stale();
      if(old.revoked)return old;
      if(action==='revoke'){
        sessions.delete(old.operationId);
        intake.markRevocation(sid,old.operationId,false);
      }
      const runtime=await cloud();
      return settle(sid,old,action,runtime);
    }
    if(action==='cancel'){
      const c=sessions.get(input.operationId);
      if(c?.sid===sid){
        sessions.delete(input.operationId);
        // A failed acknowledgement is not proof that nothing was shared.
        if(intake.history(sid).some(g=>g.operationId===input.operationId&&!g.revoked)){
          intake.markRevocation(sid,input.operationId,false);
          void reconcile().catch(()=>{});
        }
      }
      return {cancelled:true};
    }
    if(action==='prepare'){
      const binding=await peekBinding?.(sid)||'';
      if(!/^\d{8}$/.test(input.code))stale();
      const range=windows.get(JSON.stringify([sid,input.revisionId]))||null;
      const {main,choices,lesson}=scope(sid,input.type,input.kind,range,input.type==='learning_report'?undefined:await intake.warm(sid));
      if(main.revisionId!==input.revisionId)stale();
      for(const [key,c] of sessions)if(!c.busy&&(c.expiresAt<=Date.now()||c.sid===sid))sessions.delete(key);
      const operationId=randomUUID(),expiresAt=Date.now()+30*60*1000;
      const versions=choices.map(({type,objectId,revisionId})=>({type,objectId,revisionId}));
      sessions.set(operationId,{sid,range,binding,code:input.code,versions,expiresAt,kind:lesson?.kind});
      // Never mutate a shared draft or resolve a remote recipient just to open the chooser.
      return {operationId,choices,canIssue:binding.endsWith(':confirmed'),recipient:'••••'+input.code.slice(-4),expiresAt};
    }
    if(action!=='issue'||input.consent!==true||!sessions.has(input.operationId))stale();
    const runtime=await cloud();
    const binding=runtime.getExpertConsultationDraft(sid).authorizationVersion;
    if(!binding?.endsWith(':confirmed'))stale();
    const c=sessions.get(input.operationId);
    if(!c||c.sid!==sid||action!=='issue'||c.binding!==binding||c.expiresAt<=Date.now()||
       input.consent!==true||!Array.isArray(input.selected)||!input.selected.includes(c.versions[0].objectId)||
       input.selected.length>16||c.busy)stale();
    const versions=c.versions.filter(o=>input.selected.includes(o.objectId));
    if(versions.length!==input.selected.length)stale();
    const previous=intake.history(sid).find(o=>o.operationId===input.operationId);
    if(previous&&(previous.revoked||previous.revokePending||JSON.stringify(previous.versions)!==JSON.stringify(versions)))stale();
    const validate=()=>{
      if(sessions.get(input.operationId)!==c||Date.now()>=c.expiresAt||
         runtime.getExpertConsultationDraft(sid).authorizationVersion!==binding)stale();
      const view=scope(sid,c.versions[0].type,c.kind,c.range);
      if(JSON.stringify(view.choices.map(({type,objectId,revisionId})=>({type,objectId,revisionId})))!==JSON.stringify(c.versions))stale();
      return view;
    };
    c.busy=true;
    try{
      validate();
      if(!c.recipient){
        const response=await runtime.expertSnapshot('resolve',sid,{binding,code:c.code});
        if(!response.recipient||response.contract!==2)stale();
        c.recipient=response.recipient;
        // The server may have a slightly different clock. Keep the authorized upper bound.
        const upper=Number.isSafeInteger(response.maxExpiresAt)?response.maxExpiresAt:Date.now()+29*60*1000;
        c.expiresAt=Math.min(c.expiresAt,upper);
        if(c.expiresAt<=Date.now())stale();
      }
      const {main,choices,lesson,originals,physicalIds}=validate();
      let size=0;
      const objects=versions.map(({type,objectId,revisionId})=>{
        const bytes=type==='original'?intake.original(sid,originals.get(objectId),20*1024*1024-size):
          Buffer.from(choices.find(r=>r.objectId===objectId).content);
        size+=bytes.length;
        if(!bytes.length||size>20*1024*1024||digest(bytes)!==revisionId)stale();
        return {type,objectId,revisionId,sha256:revisionId,data:bytes.toString('base64')};
      });
      const ownerScope=runtime.expertOwnerScope(sid);
      const payload={binding,ownerScope,objects,operationId:input.operationId,expiresAt:c.expiresAt,
        recipient:c.recipient,consent:true,purpose:'expert_interpretation',authorizationVersion:2,code:c.code};
      payload.scopeFingerprint=expertScopeFingerprint(ownerScope.cloudStudentId,payload);
      if(previous&&previous.scopeFingerprint&&previous.scopeFingerprint!==payload.scopeFingerprint)stale();
      const local={range:c.range,bindingDigest:digest(binding),ownerScope,scopeFingerprint:payload.scopeFingerprint,
        sourceIds:physicalIds||main.sources,versions,learningKind:c.kind,
        learningRevision:['combined_report','learning_report'].includes(main.type)?lesson.hash:null,
        operationId:input.operationId,type:main.type,recipient:c.recipient,expiresAt:c.expiresAt,
        revisionId:main.revisionId,selected:objects.map(o=>o.objectId),pending:true};
      intake.remember(sid,local);
      const r=await runtime.expertSnapshot('issue',sid,payload);
      const current=intake.history(sid).find(x=>x.operationId===input.operationId);
      try{
        verifyReceipt(local,r);
        if(!current||current.revokePending||current.revoked||r.revoked)stale();
        validate();
      }catch(e){
        intake.markRevocation(sid,input.operationId,false);
        c.busy=false;void reconcile().catch(()=>{});throw e;
      }
      intake.remember(sid,{...local,...r,pending:false});sessions.delete(input.operationId);
      return r;
    }finally{c.busy=false}
  }
  return {act,snapshot,reconcile,document};
}
module.exports={consultationManager,reports,learningSnapshot};
