'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {quoteSelection}=require('../electron/inbox-quote-selection.cjs');
const {ROUTING_SCHEMA,validateSourceBoundSuggestion}=require('../electron/smart-inbox-policy.cjs');
const {referencedProject,confirmsReference}=require('../electron/inbox-project-evidence.cjs');
const {reviewedStages,stableScope}=require('../electron/inbox-project-evidence.cjs');
const {comparedWithoutTarget}=require('../electron/inbox-project-evidence.cjs');
test('complete negative comparison survives provider restart but not new evidence',()=>{
 const stage={result:{candidates:[],conflict:false,assessment:{kind:'other',checkedProjectIds:['p1','p2'],competingProjectIds:[]}}};
 const row={studentId:'a',fingerprint:{sha256:'hash'},execution:{stage:'host_committed',studentId:'a',sha256:'hash',workKey:'key'},
   routingRecoveryTrigger:'runtime',analysisWork:{key:'key',stages:{candidate_recall:stage,competition_review:stage}}};
 const scope=[{id:'p1'},{id:'p2'}];
 assert.equal(comparedWithoutTarget(row,scope),true);
 assert.equal(comparedWithoutTarget(row,[...scope,{id:'p3'}]),false);
 for(const change of [{routingRecoveryTrigger:'context'},{studentId:'b'},{fingerprint:{sha256:'new'}},{execution:{...row.execution,stage:'possibly_sent'}},{proposedTarget:{id:'p1'}}])assert.equal(comparedWithoutTarget({...row,...change},scope),false);
});
const projects=Array.from({length:12},(_,i)=>({id:'p'+i,name:'合成活动'+i+'项目',studentIds:['s'],categories:[]}));
const context={studentId:'s',projects,purpose:'competition_review'};
const body='请为合成活动1项目调整活动展示方案并制作学习展板。';
const choice=quoteSelection('[user]\n'+body,ROUTING_SCHEMA,context);
const checks=Object.fromEntries(projects.map(p=>[p.id,p.id==='p1'?'match':'exclude']));
const raw={conflict:false,sensitive:false,reason:'test',candidates:[{studentId:'s',id:'p1',type:'project',categoryId:'',reason:'test',score:.97,evidence:'Q01'}],
 assessment:{kind:'project',score:.96,studentId:'',tags:[],evidence:'Q01',subjectEvidence:'',competingProjectIds:[],projectChecks:checks}};
test('wire evidence is expanded only from current text before native validation',()=>{
 const result=choice.decode(raw);
 assert.equal(result.assessment.checkedProjectIds.length,12);
 assert.equal(result.conflict,false);
 assert.equal(result.candidates[0].evidence,body);
 assert.equal(raw.candidates[0].evidence,'Q01');
 assert.equal(validateSourceBoundSuggestion(result,context,body,true).candidates[0].id,'p1');
 assert.throws(()=>validateSourceBoundSuggestion(result,context,'另一篇记录',true));
 result.candidates[0].evidence='Q99';
 assert.throws(()=>validateSourceBoundSuggestion(result,context,body,true));
});
test('inconsistent, incomplete or uncertain comparisons cannot claim complete coverage',()=>{
 for(const projectChecks of [{p1:'match'},{...checks,p1:'exclude'},{...checks,p0:'uncertain'},{...checks,p0:'match'},{...checks,p2:'invented'}]){
   assert.equal(choice.decode({...raw,assessment:{...raw.assessment,projectChecks}}).conflict,true);
 }
 assert.equal(choice.decode({...raw,assessment:{...raw.assessment,checkedProjectIds:['p2']}}).conflict,true);
});
const root='D:\\试点\\合成活动1计划';
const request='请对"'+root+'\\说明.docx"进行修改完善。';
const roots=[{id:'p1',workspacePath:root}];
const scope=(content=request,overrides={},list=roots)=>referencedProject(JSON.stringify({schema:'edu-manager.agent-conversation-submission.v1',scopeType:'student',scopeId:'s',messages:[{role:'user',content}],...overrides}),projects,list,'s');
test('workspace requires authorized student, concrete user request and unique root',()=>{
 assert.equal(scope().projectId,'p1');
 for(const value of [scope(root),scope(request,{scopeId:'other'}),scope(request,{captureIncomplete:true}),scope(request,{messages:[{role:'assistant',content:request}]}),scope(request+'另一个项目'),scope(request+'合成活动3'),scope(request.replace('说明','..\\说明')),scope(request,{},[...roots,...roots]),scope(request.replace('计划','计划备份'))])assert.equal(value,null);
});
test('reference needs separate agreeing stages and cannot override conflicts',()=>{
 const result=choice.decode(raw),a={purpose:'candidate_recall',result},b={purpose:'classification',result};
 assert.ok(confirmsReference(scope(),[a,b],.85));
 for(const stages of [[a],[a,a],[a,{...b,result:{...result,conflict:true}}],[a,{...b,result:{...result,candidates:[]}}]])assert.equal(confirmsReference(scope(),stages,.85),false);
});
test('only specific checked rivals may be resolved after a complete, unanimous recall',()=>{
 const stages=['candidate_recall','classification','competition_review'].map(purpose=>({purpose,result:choice.decode(raw)}));
 for(const {result} of stages){result.assessment.evidence=request;result.candidates[0].categoryId='wall';}
 stages[0].result.assessment.competingProjectIds=['p3'];
 stages[2].result.assessment.checkedProjectIds=['p1','p3'];
 const run=xs=>reviewedStages(scope(),xs,projects,.85);
 assert.deepEqual(run(stages)[0].result.assessment.competingProjectIds,[]);
 assert.deepEqual(stages[0].result.assessment.competingProjectIds,['p3']);
 for(const mutate of [
   xs=>xs[2].result.assessment.checkedProjectIds.pop(),
   xs=>xs[0].result.assessment.checkedProjectIds.pop(),
   xs=>xs[0].result.conflict=true,
   xs=>xs[1].result.candidates[0].categoryId='other',
   xs=>xs[2].result.candidates[0].studentId='different',
   xs=>xs[2].result.assessment.score=.89,
 ]){const xs=structuredClone(stages);mutate(xs);assert.equal(run(xs),xs);}
});
test('resorting by project activity cannot reset the routing scope',()=>{
 const next={...context,projects:projects.toReversed().map(p=>({...p,recentActivityAt:'today'}))};
 assert.deepEqual(stableScope(context),stableScope(next));
 next.projects[0].name='changed';assert.notDeepEqual(stableScope(context),stableScope(next));
});
