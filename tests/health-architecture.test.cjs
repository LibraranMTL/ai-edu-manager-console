'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {DatabaseSync}=require('node:sqlite');
const {createSpaces}=require('../electron/health-space.cjs');
const {createHealthIntake}=require('../electron/health-intake.cjs');

test('student scan preferences survive restart and disabled polling preserves manual source access',async t=>{
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'health-scan-'));
 const root=path.join(base,'root'),source=path.join(base,'source');
 fs.mkdirSync(root);fs.mkdirSync(source);
 const file=path.join(base,'db.sqlite');
 let db=new DatabaseSync(file);
 const student={id:'scan-stu',name:'Synthetic student',loginId:'scan-stu'};
 const make=()=>createSpaces({db,root,active:()=>student,freeze:()=> 'guard'});
 let spaces=make();
 t.after(()=>{db.close();fs.rmSync(base,{recursive:true,force:true})});
 assert.equal(spaces.info(student.id).scanInterval,3600000);
 let state=await spaces.configure(student.id,'bindSource',{version:0},source);
 assert.equal(state.scanInterval,3600000);
 for(const interval of [300000,3600000,86400000,604800000,0]){
   state=await spaces.configure(student.id,'scanInterval',{version:state.version,interval});
   assert.equal(state.scanInterval,interval);
 }
 db.prepare('UPDATE health_bindings SET due=0 WHERE sid=?').run(student.id);
 assert.equal(spaces.due(),undefined);
 assert.equal(spaces.sourceFor(student.id).source,source);
 db.close();db=new DatabaseSync(file);spaces=make();
 assert.equal(spaces.info(student.id).scanInterval,0);
 assert.equal(spaces.due(),undefined);
 await assert.rejects(spaces.configure(student.id,'scanInterval',{version:state.version,interval:123}));
 state=await spaces.configure(student.id,'scanInterval',{version:state.version,interval:86400000});
 spaces.scanResult(student.id,'current','sig');
 const ms=spaces.binding(student.id).due-Date.now();
 assert(ms>86399000&&ms<=86400000);
});
test('annual review extracts the compiled Synthesis and a separately versioned advice report is published',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'health-architecture-'));
 const sid='DEMO-001',student={id:sid,name:'Synthetic student',birthDate:'2000-01-01'};
 const h=createHealthIntake({root,studentById:id=>id===sid?student:null,hostId:()=> 'local',generation:()=> 'gen'});
 t.after(()=>{h.close();fs.rmSync(root,{recursive:true,force:true})});
 for(const [op,date,height] of [['a','2025-09-01','160'],['b','2026-09-01','161']]){
  await h.submit({sid,op,name:op+'.txt',actor:()=>({type:'admin'}),bytes:Buffer.from('Student ID: '+sid+'\nRecord date: '+date+'\nHeight: '+height+' cm')});
 }
 const snapshot=h.snapshot(sid);
 const annual=snapshot.wiki.annualReviews;
 assert.deepEqual(annual.years,['2026','2025']);
 assert(annual.items.some(item=>item.sourceId==='Synthesis/timeline'&&item.years.includes('2026')));
 assert(!snapshot.wiki.pages.some(p=>p.id.startsWith('Synthesis/annual-')));
 const advice=snapshot.reports.find(r=>r.type==='health_management_advice');
 assert(advice);
 assert.equal(JSON.parse(advice.content).management.last,'2026-09-01');
 assert.equal(snapshot.reportRefresh.health_management_advice.revision,advice.revisionId);
 assert.equal(h.snapshot(sid).reports.find(r=>r.type==='health_management_advice').revisionId,advice.revisionId);
 assert(fs.existsSync(path.join(root,'students',sid,'健康','outputs','health_management_advice.html')));
});

test('annual extraction retains original Synthesis statements and separates cross-year and undated context',()=>{
 const {extractAnnualReviews}=require('../electron/health-synthesis-annual.cjs');
 const main={id:'legacy/annual',topic:'Synthesis',title:'年度健康综述',legacy:true,status:'current',authorized:true,body:[
 '## 核心信息','- Topic A','  - 2023-01-05 first record','  - 2025-01-04 and 2026-02-05 comparable records',
 '  - undated context','## 风险与不确定性','- general limitation','## 来源','- 2029-01-01 source file'].join('\n')};
 const updated={id:'Synthesis/legacy-overlay',topic:'Synthesis',title:'增量更新',overlayOf:main.id,status:'current',body:'2027-02-03 new evidence'};
 const mistaken={id:'Synthesis/annual-2024',topic:'Synthesis',title:'2024 年度综述',status:'current',body:'2024-01-01 wrong generated content'};
 const result=extractAnnualReviews([main,updated,mistaken]);
 assert.deepEqual(result.years,['2027','2026','2025','2023']);
 assert(result.items.some(p=>p.text==='2023-01-05 first record'&&p.context==='Topic A'&&p.sourceId===main.id));
 assert(result.items.some(p=>p.comparison&&p.years.join(',')==='2025,2026'));
 assert(result.items.some(p=>p.text==='undated context'&&p.years.length===0));
 assert(!result.items.some(p=>p.text.includes('wrong generated')||p.text.includes('source file')));
});
test('explicit compatible reference intervals identify high and low, uncertain ranges remain unclassified',()=>{
 const {reportedReference,referenceStatus}=require('../electron/health-indicators.cjs');
 const p=(text,value,extra={})=>({valid:true,eligible:true,value,references:[reportedReference(text,'U','legacy')],...extra});
 assert.equal(referenceStatus(p('3~5',2),'U'),'low');
 assert.equal(referenceStatus(p('3~5',6),'U'),'high');
 assert.equal(referenceStatus(p('3~5',5),'U'),'within');
 assert.equal(referenceStatus(p('<5',5),'U'),'high');
 assert.equal(referenceStatus(p('≤5',5),'U'),'within');
 assert.equal(referenceStatus(p('3~5',6,{op:'<'}),'U'),'unknown');
 assert.equal(referenceStatus(p('(条件 A 0~3; 条件 B 0~5)',6),'U'),'unknown');
 assert.equal(referenceStatus(p('3~5',6,{eligible:false}),'U'),'unknown');
 assert.equal(referenceStatus(p('3~5',6),'mg/L'),'unknown');
});
