'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const nav=require('../electron/career-navigation.cjs');
const {createAcademicReportDocument,reportMaterial}=require('../electron/academic-report-document.cjs');
const {readAcademicTerminal}=require('../electron/academic-terminal-read.cjs');

test('open uses the selected student ID, never rebinds a missing library, and checks the shell result',async()=>{
  const main=fs.readFileSync(path.join(__dirname,'../electron/main.cjs'),'utf8');
  const source=main.slice(main.indexOf('async function openStudentRawDir('),main.indexOf('function openProjectSpace('));
  const opened=[],created=[];
  const open=vm.runInNewContext('('+source+')',{
    readStudentsIndex:()=>['A','B','lost','fail'].map(id=>({id,name:'same',rawPath:'vault/'+id})),
    fs:{mkdirSync:p=>created.push(p),statSync:p=>({isDirectory:()=>p!=='vault/lost'})},
    shell:{openPath:async p=>{opened.push(p);return p==='vault/fail'?'failure':'';}}
  });
  assert.deepEqual(JSON.parse(await open('B')),{ok:true,path:'vault/B'});
  for(const id of ['missing','lost','fail'])assert.equal(JSON.parse(await open(id)).ok,false);
  assert.deepEqual(opened,['vault/B','vault/fail']);
  assert.deepEqual(created,[]);
});

function fixture(locale='zh-CN',selected=true){
  const day='2026-12-28';
  const item={id:'e1',materialId:'m1',sourceUri:'private-uri',sha256:'private-hash',reviewStatus:'approved',verified:true,
    effectiveDate:day,excerpt:'Documentation | first line\nsecond line with original wording <sample>'};
  const proof=selected?{levels:[item,...Array(12).fill(null)],fields:{role:item,hidden:{excerpt:'secret'}},groups:{15:item}}:null;
  const state=nav.navigationMetrics([{...item,kind:'evidence',table:'ani',pointId:72}],proof,day,true);
  return createAcademicReportDocument({type:'academic_navigation_report',student:{id:'S1',reportLocale:locale},
    view:{...state,assessed:true,projectProof:proof,scope:{asOf:day,term:'T1'},ruleVersion:nav.RULE_VERSION,
      columns:nav.COLUMNS,stageNames:nav.STAGES,groups:nav.GROUPS,milestones:nav.MILESTONES,requirements:nav.REQUIREMENTS}});
}
for(const locale of ['zh-CN','en'])test('report matrices use fixed IDs, descending stages, levels and language '+locale,()=>{
  const doc=fixture(locale);
  const rows=doc.content.split('\n').filter(l=>l.startsWith('| '));
  for(const [width,top] of [[6,67],[4,45]]){
    const matrix=rows.filter(l=>l.includes(' · ')&&l.split(' | ').length===width+1&&/\| \d+ · /.test(l));
    assert.equal(matrix.length,12);
    const ids=matrix.flatMap(row=>[...row.matchAll(/\| (\d+) · /g)].map(m=>Number(m[1])));
    assert.equal(ids[0],top);
    assert.deepEqual(ids.sort((a,b)=>a-b),Array.from({length:12*width},(_,i)=>i+1));
  }
  const first=rows.findIndex(l=>l.startsWith('| 13 | '));
  assert.deepEqual(rows.slice(first,first+13).map(l=>Number(l.split('|')[1])),Array.from({length:13},(_,i)=>13-i));
  assert.ok(doc.content.includes('Documentation \\| first line second line with original wording &lt;sample&gt;'));
  assert.equal(doc.reportLocale,locale);
  assert.equal(reportMaterial(doc).content,doc.content);
  assert.throws(()=>reportMaterial({...doc,content:doc.content+' '}));
});
test('terminal worksheets only expose the chosen frozen values and never copy a live student record',async()=>{
  const document=fixture('en');
  const result=await readAcademicTerminal(async args=>{
    assert.equal(args.reportId,'v2');assert.equal(args.studentId,'S1');
    return {ok:true,report:{document},unavailable:['e1']};
  },'S1',{module:'career',reportId:'v2'});
  assert.equal(result.worksheets.ani.points[71].status,'evidence');
  assert.equal(result.worksheets.projectProof.groups[15].reviewStatus,'approved');
  assert.deepEqual(result.unavailable,['e1']);
  assert.doesNotMatch(JSON.stringify(result),/secret|private-uri|private-hash|"snapshot"|"records"|"materialId"/);
});
test('unlinked projects still have a blank worksheet and old Markdown stays readable',async()=>{
  const document=fixture('zh-CN',false);
  assert.match(document.content,/尚未选择项目[\s\S]*13 \| 回报级/);
  const result=await readAcademicTerminal(async()=>({ok:true,report:{document:{...document,content:'older report'}}}),'S1',{module:'career',reportId:'v1'});
  assert.equal(result.worksheets,undefined);
  assert.equal(result.report.content,'older report');
});
