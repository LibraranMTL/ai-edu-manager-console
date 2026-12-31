'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {extract,createHealthIntake,digest}=require('../electron/health-intake.cjs');
const {normalizeNames,profileNameKeys}=require('../electron/student-identity.cjs');
const sid='student-1';
const person={id:sid,name:'测试学生',birthDate:'2022-07-18',englishName:'Zhao Li Ying',formerNames:'曾用名',otherNames:'Alternative Person'};
const report=(name,date='18/07/2022',extra='')=>`Patient name: ${name}\nDOB: ${date}\n${extra}Exam date: 2026-12-21\nHeight: 107.3 cm`;
const origin={allowIdentityEnrollment:true};
test('registered names, distinct names, independent date and conflicting identity',()=>{
  for(const name of ['Zhao Liying','Li Ying Zhao','Zhao, Li-Ying','曾用名','Alternative Person'])
    assert.equal(extract(report(name),person,origin).fields.height.value,107.3,name);
  assert.equal(extract(report('Zhao Li Ying','July 18, 2022'),person,origin).fields.height.value,107.3);
  assert.equal(extract(report('Zhao Li Ying','19/07/2022'),person,origin).identityConflict,true);
  assert.equal(extract(report('Other Person'),person,origin).identityConflict,true);
  assert.equal(extract(report('Zhao Li Ying','18/07/2022','Student ID: OTHER\n'),person,origin).identityConflict,true);
  assert.equal(extract('Patient name: Zhao Li Ying\nExam date: 2026-12-21\nHeight: 107.3 cm',person,origin).fields,undefined);
  assert.equal(extract(report('Zhao Li Ying','07/08/2022'),{...person,birthDate:'2022-07-08'},origin).fields,undefined);
  assert.equal(extract('Institution: Demo Hospital\nPatient ID: P-123\nExam date: 2026-12-21\nHeight: 107.3 cm',person,origin,()=> 'matched').fields.height.value,107.3);
  assert.equal(normalizeNames({},person).englishName,person.englishName);
  assert.equal(normalizeNames({englishName:''},person).englishName,'');
  assert(profileNameKeys(person).includes('LIYINGZHAO'));
});
test('teacher receipt recovers after profile update without replay, revoked grant and wrong patient stay held',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'health-identity-'));
  const student={...person,englishName:''};
  const teacher={type:'device',deviceId:'teacher-1',deviceRole:'teacher',allowedStudentIds:[sid]};
  const revoked={...teacher,deviceId:'revoked-teacher'};
  const h=createHealthIntake({root,studentById:id=>id===sid?student:null,hostId:()=> 'host',generation:()=> 'gen',
    recoveryActors:()=>[teacher,revoked],workService:{ready:(s,k)=>k!=='semantic',active:()=>true,mirror:()=>{},provider:()=>({get:async()=>null})}});
  t.after(()=>{h.close();fs.rmSync(root,{recursive:true,force:true})});
  h.grant(sid,teacher.deviceId,true);h.grant(sid,revoked.deviceId,true);
  const bytes=Buffer.from(report('Li Ying Zhao'));
  const submit=(op,body,actor)=>h.submit({sid,op,name:op+'.txt',bytes:body,actor:()=>actor,health:true,domain:'health'});
  const held=await submit('held',bytes,teacher);
  assert.equal(held.archiveStatus,'held');assert(held.heldFolder);
  const other=await submit('wrong',Buffer.from(report('Other Person')),teacher);assert.equal(other.archiveStatus,'held');
  const denied=await submit('denied',Buffer.from(report('Zhao Li Ying').replace('107.3','108.0')),revoked);assert.equal(denied.archiveStatus,'held');
  h.grant(sid,revoked.deviceId,false);
  assert.equal(h.snapshot(sid).records.length,0);
  student.englishName=person.englishName;
  for(let i=0;i<12;i++){h.maintainOne();await h.workTick()}
  const view=h.snapshot(sid);assert.equal(view.records.length,1);
  assert.equal(view.records[0].fields.height.value,107.3);
  assert.equal(h.receipt(sid,teacher,'held').archiveStatus,'archived');
  assert.equal(h.receipt(sid,teacher,'wrong').archiveStatus,'held');
  assert.throws(()=>h.receipt(sid,revoked,'denied'));
  assert.equal(digest(h.original(sid,view.records[0].source)),digest(bytes));
  assert.equal(view.preschool.length,1);
  student.englishName='';assert.equal(h.snapshot(sid).records.length,0);
});

test('host, student session, personal terminal and both teacher roles use one registered identity',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'health-identity-channels-'));
  const actors=[{type:'admin'}, {type:'student_session',studentId:sid,deviceId:'student-device',sessionId:'session'},
    {type:'device',deviceId:'personal',terminalMode:'personal',boundStudentId:sid},
    {type:'device',deviceId:'android-teacher',deviceRole:'teacher',allowedStudentIds:[sid]},
    {type:'device',deviceId:'windows-teacher',deviceRole:'windows_teacher',allowedStudentIds:[sid]}];
  const h=createHealthIntake({root,studentById:id=>id===sid?person:null,hostId:()=> 'host',generation:()=> 'gen'});
  t.after(()=>{h.close();fs.rmSync(root,{recursive:true,force:true})});
  h.grant(sid,'android-teacher',true);h.grant(sid,'windows-teacher',true);
  const bytes=Buffer.from(report('Zhao, Li-Ying'));
  for(const [i,actor] of actors.entries()){
    const receipt=await h.submit({sid,op:'channel-'+i,name:'report.txt',bytes,actor:()=>actor,health:true,domain:'health'});
    assert.equal(receipt.archiveStatus,i?'reused':'archived');
  }
  const view=h.snapshot(sid);assert.equal(view.records.length,1);assert.equal(view.preschool.length,1);
  assert.equal(view.summary.assets,1);
});
