'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const score=require('../electron/development-scoring.cjs');
const {navigationMetrics}=require('../electron/career-navigation.cjs');
const {createAcademicsGrowthService}=require('../electron/academics-growth-service.cjs');
const rubric=require('../shared/development-rubric.json');
test('complete objective totals and PDF expectation boundaries',()=>{assert.equal(score.objectiveTotal([{id:'7a'},{id:'7b'}],[{dimensionId:'7a',level:7},{dimensionId:'7b',level:6}]),13);assert.equal(score.objectiveTotal([{id:'7a'},{id:'7b'}],[{dimensionId:'7a',level:7}]),null);assert.deepEqual([score.expected(rubric.objectiveExpectations['7'],48).low,score.expected(rubric.objectiveExpectations['7'],48).high],[11,15]);assert.equal(score.classify(11,{low:11,high:15}),'within');assert.equal(score.classify(16,{low:11,high:15}),'above');assert.equal(score.ageMonths('',new Date()),null);});
test('one source group cannot manufacture longitudinal support; absence is null',()=>{const d=rubric.dimensions.find(x=>x.id==='1a'),now=new Date('2026-12-09');const base={dimensionId:'1a',rubricVersion:rubric.version,sourceGroupId:'same',assistance:'independent',confidence:'high'};const s=score.scoreDimension(d,[{...base,id:'a',level:4,observedAt:'2026-11-10'},{...base,id:'b',level:6,observedAt:'2026-12-08'}],now);assert.equal(s.coverage.groups,1);assert.equal(s.confidence,'low');assert.equal(score.scoreDimension(d,[],now).level,null);});
test('navigation formula preserves 72/48 and continuous PMI baseline',()=>{const at='2026-01-01',records=[{table:'ani',pointId:1,kind:'evidence',sourceUri:'fixture://a',at},{table:'ani',pointId:1,kind:'plan',goal:'g',action:'a',due:'2027-01-01',at}];const n=navigationMetrics(records,null,'2026-12-09');assert.equal(n.ani.hits,1);assert.equal(n.ani.facts,1);assert.equal(n.ani.plans,1);assert.equal(n.ani.score,100/72);assert.equal(n.fei.total,48);assert.equal(n.lsi,null);const proof={verified:true,at};const full=navigationMetrics([],{levels:Array(13).fill(proof),fields:{name:proof,baseline:proof,qcd:proof},groups:Object.fromEntries(Array.from({length:12},(_,i)=>[i+4,proof]))},'2026-12-09');assert.equal(full.pmi.score,100);const gap=navigationMetrics([],{levels:[proof,null,proof],fields:{},groups:{}},'2026-12-09');assert.equal(gap.pmi.level,1);});
async function fixture(t,generate,profile={}){const root=fs.mkdtempSync(path.join(os.tmpdir(),'edu-growth-test-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));fs.mkdirSync(path.join(root,'raw'));const content=['2026-11-10 小禾表达感受后换了游戏。','2026-12-08 小禾表达感受后换了游戏。'];const materials=content.map((text,i)=>{const p=path.join(root,'raw',`${i}.txt`);fs.writeFileSync(p,text);return {id:'m'+i,studentId:'student-a',path:p,observedAt:text.slice(0,10),sourceGroupId:'activity-'+i};});const statuses=[];const service=createAcademicsGrowthService({now:()=>new Date('2026-12-09T12:00:00Z'),student:id=>id==='student-a'?{id,name:'虚构',birthDate:'2022-09-09',...profile}:null,directory:()=>root,rawRoot:()=>path.join(root,'raw'),materials:()=>materials,projects:()=>[],extract:async m=>({text:fs.readFileSync(m.path,'utf8')}),generate:generate|| (async ({input})=>({observations:[{dimensionId:'1a',level:6,excerpt:'小禾表达感受后换了游戏。',observedAt:input.material.observedAt,confidence:'high',assistance:'independent'}],navigation:[{table:'ani',pointId:1,excerpt:'小禾表达感受后换了游戏。'}],projectEvidence:[],_generation:{modelId:'fixture-model'}})),onJob:(_id,j)=>statuses.push(j.status)});return {service,root,materials,statuses};}
test('real file analysis automatically produces a versioned profile and deduplicates',async t=>{const f=await fixture(t);const q=await f.service.queue('student-a');assert.equal(q.queued,2);await f.service.wait('student-a');const view=await f.service.overview('student-a');assert.equal(view.observations.length,2);assert.equal(view.scores.find(x=>x.dimensionId==='1a').publication,'published');assert.equal(view.scores.find(x=>x.dimensionId==='1a').claim.publication.modelId,'fixture-model');assert.equal(view.navigation.ani.hits,0);assert.equal(view.navigation.ani.points[0].pending.length,2);assert.equal(view.objectives.find(o=>o.id==='1').total,null);assert.equal(view.objectives.some(o=>Number(o.id)>=24&&Number(o.id)<=36),false);assert.equal(view.objectives.length,25);assert.equal((await f.service.queue('student-a')).queued,0);assert.deepEqual(f.statuses,['queued','running','succeeded']);assert.ok(fs.existsSync(path.join(f.root,'academics-growth','current-profile.json')));});
test('withdrawn or changed sources no longer support official profile or navigation',async t=>{const f=await fixture(t);await f.service.queue('student-a');await f.service.wait('student-a');let v=await f.service.overview('student-a');await f.service.action({action:'correct',studentId:'student-a',observationId:v.observations[0].id});v=await f.service.overview('student-a');assert.equal(v.scores.find(x=>x.dimensionId==='1a').publication,'candidate');fs.writeFileSync(f.materials[1].path,'已变更的内容');v=await f.service.overview('student-a');assert.equal(v.observations.length,0);assert.equal(v.navigation.ani.hits,0);});
test('hallucinated quotation fails without changing observations or snapshot',async t=>{const f=await fixture(t,async()=>({observations:[{dimensionId:'1a',level:6,excerpt:'不存在的原文',observedAt:'2026-12-08',confidence:'high',assistance:'independent'}],navigation:[],projectEvidence:[]}));await f.service.queue('student-a');await f.service.wait('student-a');const v=await f.service.overview('student-a');assert.equal(v.observations.length,0);assert.equal(v.snapshots.length,0);assert.equal(v.jobs[0].status,'failed');});
test('cross-student API and project selection fail closed',async t=>{const f=await fixture(t);await assert.rejects(()=>f.service.overview('student-b'));await assert.rejects(()=>f.service.action({action:'save-navigation',studentId:'student-a',patch:{projectId:'other-project'}}));});
test('navigation planning is retained separately from evidence',async t=>{const f=await fixture(t);await f.service.action({action:'save-navigation',studentId:'student-a',patch:{goal:'阅读',plan:{table:'ani',pointId:1,goal:'共读',action:'每周共读',due:'2027-01-01'}}});const v=await f.service.overview('student-a');assert.equal(v.navigation.ani.plans,1);assert.equal(v.navigation.ani.facts,0);assert.equal(v.navigation.ani.score,0);});

test('source-bound quantification passes review once, is frozen in reports and disappears after source change',async t=>{
 const f=await fixture(t),id='student-a';
 const quantification={tool:'小禾表达',data:'感受后换',curve:'了游戏'};
 const input={action:'attach-navigation-evidence',studentId:id,detail:{table:'ani',id:37},materialId:'m1',excerpt:'小禾表达感受后换了游戏。',effectiveDate:'2026-12-08',quantification};
 await f.service.action({action:'save-navigation',studentId:id,patch:{scope:{term:'合成学期',asOf:'2026-12-09',stage:6,grade:10}}});
 await assert.rejects(()=>f.service.action({...input,quantification:{tool:'不存在的工具原文'}}),/原文/);
 await f.service.action(input);
 let v=(await f.service.action({action:'career-overview',studentId:id})).navigation;
 assert.equal(v.ani.reference.completed,0);
 const record=v.ani.points[36].pending[0];
 await f.service.action({action:'review-navigation',studentId:id,evidenceId:record.id,status:'approved'});
 const saved=await f.service.action({action:'save-career-report',studentId:id});
 assert.equal(saved.report.navigation.ani.reference.completed,1);
 assert.match(saved.report.document.content,/24/);assert.match(saved.report.document.content,/130/);
 await f.service.action(input);
 v=(await f.service.action({action:'career-overview',studentId:id})).navigation;
 assert.equal(v.ani.points[36].evidence.length,1);
 fs.writeFileSync(f.materials[1].path,'来源已经变化');
 v=(await f.service.action({action:'career-overview',studentId:id})).navigation;
 assert.equal(v.ani.reference.completed,0);
 const historical=await f.service.action({action:'career-report',studentId:id,reportId:saved.report.id});
 assert.equal(historical.report.navigation.ani.reference.completed,1);assert.ok(historical.unavailable.includes(record.id));
});
test('one failed source does not block other sources or subsequent automatic batches',async t=>{
 const f=await fixture(t,async ({input})=>{
  if(input.material.id==='m0')throw Error('转写不可用');
  return {observations:[],navigation:[{table:'ani',pointId:2,excerpt:'小禾表达感受后换了游戏。'}],projectEvidence:[]};
 });
 await f.service.queue('student-a');await f.service.wait('student-a');
 let v=await f.service.overview('student-a');assert.equal(v.jobs[0].status,'failed');assert.equal(v.jobs[0].completedHashes.length,1);assert.equal(v.jobs[0].materialErrors.length,1);assert.equal(v.navigation.ani.facts,0);assert.equal(v.navigation.ani.points[1].pending.length,1);
 const file=path.join(f.root,'raw','new.txt');fs.writeFileSync(file,'2026-12-09 小禾表达感受后换了游戏。');f.materials.push({id:'m2',studentId:'student-a',path:file,sourceGroupId:'new-activity'});
 assert.equal((await f.service.queue('student-a')).queued,1);await f.service.wait('student-a');v=await f.service.overview('student-a');assert.equal(v.jobs.at(-1).status,'succeeded');
 assert.equal((await f.service.action({action:'queue',studentId:'student-a'})).queued,1);await f.service.wait('student-a');
});

test('career scope, manual review, target deviation and frozen report stay consistent', async t => {
  const {service}=await fixture(t);
  const id='student-a',run=(action,props={})=>service.action({action,studentId:id,...props});
  assert.equal((await run('career-overview')).navigation.assessed,false);
  await service.queue(id);
  await service.wait(id);
  let view=(await run('career-overview')).navigation;
  const pending=view.ani.points[0].pending[0];
  assert.equal(view.ani.facts,0);
  await run('save-navigation',{revision:view.revision,patch:{
    scope:{term:'2026秋',asOf:'2026-12-09',stage:6,grade:10},
    target:{title:'阶段学习计划',due:'2026-12-31',grade:12,level:null,confirmed:true,
      items:[{table:'ani',pointId:1,due:'2026-12-08'},{table:'fei',pointId:1,due:'2026-12-12'}]},
  }});
  await assert.rejects(()=>run('review-navigation',{revision:view.revision,evidenceId:pending.id,status:'approved'}),/另一窗口/);
  await run('review-navigation',{evidenceId:pending.id,status:'approved'});
  const before=await run('save-career-report');
  assert.equal(before.report.navigation.ani.hits,1);
  assert.equal(before.report.navigation.progress.actual,50);
  assert.equal(before.report.navigation.progress.deviation,0);
  assert.equal((await run('save-career-report')).report.id,before.report.id);
  await run('review-navigation',{evidenceId:pending.id,status:'revoked'});
  const historical=await run('career-report',{reportId:before.report.id});
  assert.equal(historical.report.navigation.ani.hits,1);
  assert.deepEqual(historical.unavailable,[pending.id]);
  assert.equal((await run('career-overview')).navigation.progress.deviation,-50);
  assert.equal((await run('career-report',{reportId:'other-report'})).report,null);
});

test('stage report freezes report language, IDs, hashes and source withdrawal independently of the UI',async t=>{
 const f=await fixture(t,undefined,{reportLocale:'en'}),id='student-a';await f.service.queue(id);await f.service.wait(id);
 const saved=await f.service.action({studentId:id,action:'save-preschool-report',periodDays:90});
 assert.equal(saved.report.reportLocale,'en');assert.match(saved.report.content,/^# Preschool stage report/);assert.match(saved.report.content,/小禾表达感受后换了游戏/);
 assert.equal(saved.report.snapshot.objectives.length,25);assert.equal(saved.report.snapshot.objectives.some(o=>Number(o.id)>=24&&Number(o.id)<=36),false);
 assert.equal((await f.service.action({studentId:id,action:'save-preschool-report',periodDays:90})).report.id,saved.report.id);
 const {reportMaterial}=require('../electron/academic-report-document.cjs');assert.equal(reportMaterial(saved.report).category,'preschool_stage_report');
 assert.throws(()=>reportMaterial({...saved.report,content:saved.report.content+'changed'}),/变化/);
 const content=saved.report.content;await f.service.action({studentId:id,action:'correct',observationId:saved.report.references[0].id});
 const old=await f.service.action({studentId:id,action:'preschool-report',reportId:saved.report.id});assert.equal(old.report.content,content);assert.ok(old.unavailable.length);
 assert.equal((await f.service.action({studentId:id,action:'categorized-reports'})).materials.length,0);
});
test('terminal projections provide only allowlisted read data and preserve report language',async t=>{
 const f=await fixture(t),id='student-a';await f.service.queue(id);await f.service.wait(id);
 const {readAcademicTerminal}=require('../electron/academic-terminal-read.cjs');const action=input=>f.service.action(input);
 const data=await readAcademicTerminal(action,id,{module:'preschool',action:'correct'});
 assert.equal(data.readOnly,true);assert.equal(data.jobs,undefined);assert.equal(data.events,undefined);
 assert.doesNotMatch(JSON.stringify(data),/sourceUri|sha256|sourceGroupId|reviewedBy|modelId/);
 assert.equal(data.objectives.length,25);
 await assert.rejects(()=>readAcademicTerminal(action,'other-student'),/学生/);
 await assert.rejects(()=>readAcademicTerminal(action,id,{module:'write'}),/Unsupported/);
});
