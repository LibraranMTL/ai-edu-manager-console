'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {DatabaseSync}=require('node:sqlite');
const {createHealthIntake,digest}=require('../electron/health-intake.cjs');
const sid='student-archive',student={id:sid,name:'Student Example',birthDate:'2022-07-18'};
const bytes=Buffer.from('Record date: 2026-12-21\nHeight: 108 cm');
const actors=[{type:'admin'},{type:'student_session',studentId:sid,deviceId:'phone',sessionId:'session'},
 {type:'device',deviceId:'student',terminalMode:'personal',boundStudentId:sid},
 {type:'device',deviceId:'teacher',deviceRole:'teacher',allowedStudentIds:[sid]},
 {type:'device',deviceId:'wt',deviceRole:'windows_teacher',allowedStudentIds:[sid]}];
function lab(t,profile={...student}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'health-direct-archive-'));
 const service={ready:(_,k)=>k!=='semantic',active:()=>true,mirror:()=>{},provider:()=>({get:async()=>null})};
 const h=createHealthIntake({root,studentById:id=>id===sid?profile:null,hostId:()=> 'host',generation:()=> 'gen',recoveryActors:()=>actors,workService:service});
 h.grant(sid,'teacher',true);h.grant(sid,'wt',true);
 t.after(()=>{h.close();fs.rmSync(root,{recursive:true,force:true})});
 const submit=(op,b,actor,extra={})=>h.submit({sid,op,name:op+'.txt',bytes:b,actor:()=>actor,source:actor.deviceRole||actor.type,health:true,domain:'health',...extra});
 const tick=async(n=8)=>{for(let i=0;i<n;i++)await h.workTick()};
 return {root,h,submit,tick,profile};
}
test('explicitly targeted original is archived on host, both student routes and both teachers, no clinical evidence invented',async t=>{
 const {h,submit,tick}=lab(t);
 for(const [i,actor] of actors.entries()){
  const r=await submit('channel-'+i,bytes,actor);
  assert.equal(r.archiveStatus,i?'reused':'archived');assert(r.folder);assert.notEqual(r.digestionStatus,'completed');
 }
 await tick();
 const view=h.snapshot(sid);assert.equal(view.summary.assets,1);assert.equal(view.summary.awaitingDigest,1);assert.equal(view.summary.included,0);assert.equal(view.records.length,0);assert.equal(view.preschool.length,0);
 const item=h.listHealth(sid,{}).items[0];assert.equal(item.state,'archived');assert.equal(item.digestionStatus,'indicator_unresolved');
 const preview=await h.previewHealth(sid,{id:item.id,state:'archived'});assert(preview.actualPath.includes(path.sep+'raw'+path.sep));assert.equal(digest(fs.readFileSync(preview.actualPath)),digest(bytes));
 assert.throws(()=>h.original(sid,item.id));
 const conflict=await submit('conflict',Buffer.from('Student ID: SOMEONE-ELSE\nRecord date: 2026-12-21\nHeight: 120 cm'),actors[3]);
 assert.equal(conflict.archiveStatus,'held');assert.equal(conflict.digestionStatus,'identity_conflict');assert(conflict.heldFolder.includes('身份冲突原件'));
 const inferred=await submit('unclassified',Buffer.from('Record date: 2026-12-22\nWeight: 18 kg'),actors[0],{domain:'unclassified',source:'filesystem_discovery'});
 assert.equal(inferred.archiveStatus,'held');assert.equal(h.snapshot(sid).records.length,0);
});
test('previously accepted teacher receipt advances from held to raw automatically after restart-era proof migration',async t=>{
 const {h,root,submit,tick}=lab(t);
 const old=await submit('old-phone',bytes,actors[3],{domain:'auto'});assert.equal(old.archiveStatus,'held');
 const d=new DatabaseSync(path.join(root,'health.sqlite'));
 d.prepare("UPDATE ops SET meta=json_remove(meta,'$.designated') WHERE sid=? AND json_extract(meta,'$.op')='old-phone'").run(sid);d.close();
 await tick(12);
 const receipt=h.receipt(sid,actors[3],'old-phone');assert.equal(receipt.archiveStatus,'archived');assert.equal(receipt.indicatorStatus,'none');
 const view=h.snapshot(sid);assert.equal(view.summary.assets,1);assert.equal(view.summary.held,0);assert.equal(view.records.length,0);
 const item=h.listHealth(sid,{}).items[0],preview=await h.previewHealth(sid,{id:item.id,state:'archived'});
 assert.equal(digest(fs.readFileSync(preview.actualPath)),digest(bytes));
 assert.equal(fs.readdirSync(path.join(view.folder,'..','待归属原件')).length,0);
});
test('new identity evidence automatically digests a previously archived original and updates eligible measurements',async t=>{
 const profile={...student,birthDate:''};const {h,submit,tick}=lab(t,profile);
 const report=Buffer.from('Patient name: Student Example\nDOB: 2022-07-18\nRecord date: 2026-12-21\nHeight: 108 cm');
 const r=await submit('needs-birth',report,actors[0]);assert.equal(r.archiveStatus,'archived');assert.equal(h.snapshot(sid).records.length,0);
 await tick();profile.birthDate='2022-07-18';await tick(12);
 const v=h.snapshot(sid);assert.equal(v.records.length,1);assert.equal(v.records[0].fields.height.value,108);assert.equal(v.preschool.length,1);assert.equal(v.summary.awaitingDigest,0);
});

test('late explicit DOB conflict relocates the original to private isolation and a corrected profile restores the same bytes',async t=>{
 const profile={...student,birthDate:''};const {h,submit,tick}=lab(t,profile);
 const report=Buffer.from('Patient name: Student Example\nDOB: 2022-07-18\nRecord date: 2026-12-21\nHeight: 108 cm');
 const r=await submit('late-conflict',report,actors[0]);assert.equal(r.archiveStatus,'archived');
 const initial=await h.previewHealth(sid,{id:r.assetId,state:'archived'});assert(fs.existsSync(initial.actualPath));
 profile.birthDate='2022-07-19';await tick(12);
 const quarantined=h.listHealth(sid,{}).items[0];assert.equal(quarantined.state,'quarantine');
 const isolated=await h.previewHealth(sid,{id:r.assetId,state:'quarantine'});assert(isolated.actualPath.includes(path.sep+'quarantine'+path.sep));assert.equal(digest(fs.readFileSync(isolated.actualPath)),digest(report));assert(!fs.existsSync(initial.actualPath));
 profile.birthDate='2022-07-18';await tick(12);
 const v=h.snapshot(sid);assert.equal(v.records.length,1);assert.equal(v.records[0].fields.height.value,108);assert.equal(h.receipt(sid,actors[0],'late-conflict').archiveStatus,'archived');
 assert(fs.existsSync(initial.actualPath));assert.equal(digest(fs.readFileSync(initial.actualPath)),digest(report));
});

test('startup removes only redundant v7 retry for unchanged non-designated historical intake',async t=>{
 const {h,root,submit,tick}=lab(t);
 const r=await submit('legacy-discovery',bytes,actors[0],{source:'history'});assert.equal(r.archiveStatus,'held');
 h.snapshot(sid);
 const db=new DatabaseSync(path.join(root,'health.sqlite'));
 const op=db.prepare("SELECT k FROM ops WHERE sid=? AND json_extract(meta,'$.op')='legacy-discovery'").get(sid);
 const prior=db.prepare("SELECT * FROM health_work WHERE sid=? AND target LIKE ?").get(sid,'held-'+op.k+'-%');assert(prior);
 const owner=digest(JSON.stringify([digest(JSON.stringify([student.id,student.loginId||'',student.name||''])),student.birthDate||'']));
 const proof=digest(JSON.stringify(['identity-v7',owner,[],[],[]]));
 db.prepare("UPDATE health_work SET status='failed' WHERE id=?").run(prior.id);
 db.prepare('INSERT INTO health_work VALUES(?,?,?,?,?,?,?,?,?,?,?)').run('health-duplicate-test',sid,'ocr','held-'+op.k+'-'+proof,'gen','queued',0,Date.now(),Date.now(),'',1);
 await tick(3);
 assert.equal(db.prepare('SELECT status FROM health_work WHERE id=?').get('health-duplicate-test').status,'cancelled');
 assert.equal(db.prepare('SELECT status FROM health_work WHERE id=?').get(prior.id).status,'failed');
 assert.equal(h.snapshot(sid).summary.held,1);db.close();
});
