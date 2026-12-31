'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {createHealthIntake,digest,extract}=require('../electron/health-intake.cjs');
const {loginIdChecksum}=require('../electron/student-terminal-session.cjs');
const sid='STU-004', actor=()=>({type:'admin'});
const sample=Buffer.from('Student ID: STU-004\nRecord date: 2026-12-21\nHeight: 108.4 cm\nWeight: 18.2 kg');
function laboratory(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'health-g1-'));
  const instances=[];
  t.after(()=>{for(const h of instances)h.close();fs.rmSync(dir,{recursive:true,force:true})});
  const open=label=>{
    const base=path.join(dir,label),student={id:sid,name:'Student A',birthDate:'2022-07-08',
      loginId:'S-2345-'+loginIdChecksum('2345'),rootPath:path.join(base,'education')};
    student.rawPath=path.join(student.rootPath,'raw');student.summaryPath=path.join(student.rootPath,'wiki');student.outputPath=path.join(student.rootPath,'outputs');
    for(const f of [student.rawPath,student.summaryPath,student.outputPath])fs.mkdirSync(f,{recursive:true});
    let materials=[],uploads=[],state={};
    const ports={readStudentsIndex:()=>[student],readStudentMaterials:()=>materials,readUploadRecords:()=>uploads,
      writeStudentMaterials:(s,v)=>materials=v,writeUploadRecords:v=>uploads=v,readStudentDigestState:()=>state,
      writeStudentDigestState:(s,v)=>state={...state,...v},checkDigest:()=>{},projectRoots:()=>[],
      assetStore:()=>({findByFingerprint:()=>null}),sanitizeName:n=>n,getRawDir:()=>student.rawPath,
      isAllowedUploadFile:()=>true,protectedRoots:()=>[student.rootPath],progress:()=>{},refresh:()=>{},
      reportBodies:()=>['old-body']};
    const h=createHealthIntake({root:path.join(base,'health'),studentById:id=>id===sid?student:null,
      hostId:()=>label,generation:()=>label,transferPorts:ports,
      educationRoots:()=>[student.rootPath],workService:{ready:(s,k)=>k!=='semantic',active:()=>true,mirror:()=>{},provider:()=>({get:async()=>null})}});
    instances.push(h);
    return {h,student,ports,get state(){return state},get materials(){return materials}};
  };
  const exports=path.join(dir,'exports');fs.mkdirSync(exports);
  return {dir,open,exports};
}
test('G1: domain gate before education intake, no inferred student, verified unassigned bytes and duplicate receipt',async t=>{
  const lab=laboratory(t),{h,student}=lab.open('source');
  const file=path.join(student.rawPath,'lesson.txt');fs.writeFileSync(file,sample);
  const gate=(id,req)=>h.screenCollection({file,name:'lesson.txt',sid:id,requestId:req,source:'filesystem_discovery'});
  const unknown=await gate('','unassigned');
  assert.equal(unknown.allowed,false);assert.equal(unknown.held,true);
  assert.equal(h.snapshot(sid).records.length,0);
  assert.deepEqual(fs.readFileSync(path.join(lab.dir,'source','health','unassigned',digest(sample)+'.input')),sample);
  const one=await gate(sid,'1'),two=await gate(sid,'2');
  assert.equal(one.allowed,false);assert.equal(two.receipt.archiveStatus,'reused');
  assert.equal(h.snapshot(sid).records.length,1);
  assert.deepEqual(fs.readFileSync(file),sample);
  await assert.rejects(h.transfer('export',sid,{scope:'education'},lab.exports),/education_boundary/);
  fs.writeFileSync(file,'ordinary history assignment');
  assert.equal((await gate(sid,'3')).allowed,true);
  assert.equal(h.snapshot(sid).records.length,1);
});
test('G1: processed education correction preserves exact bytes and invalidates published report',async t=>{
  const lab=laboratory(t),{h,student,ports}=lab.open('source');
  const file=path.join(student.rawPath,'wrong.txt');fs.writeFileSync(file,sample);
  const sha1=crypto.createHash('sha1').update(sample).digest('hex');
  ports.writeStudentMaterials(student,[{id:'m',studentId:sid,path:'wrong.txt',absolutePath:file,status:'processed',sha1,digestedAt:'2026-12-21'}]);
  ports.writeStudentDigestState(student,{status:'completed'});
  const result=await h.transfer('toHealth',sid,{},file);
  assert.equal(result.archived,1);assert.equal(fs.existsSync(file),false);
  assert.deepEqual(ports.readStudentMaterials(student),[]);
  assert.deepEqual(ports.readStudentDigestState(student).withdrawnReportBodies,['old-body']);
  const view=h.snapshot(sid);assert.deepEqual(h.original(sid,view.records[0].source),sample);
});
test('G1: private backup and restore independently verify target patient identity and recover after binding',async t=>{
  const lab=laboratory(t),src=lab.open('source'),dst=lab.open('destination');
  const {h}=src;
  const bind=target=>target.patientMap(sid,{action:'bind',revision:target.snapshot(sid).revision,facility:'Demo Hospital',patient:'PAT-123'});
  bind(h);
  const bytes=Buffer.from('Institution: Demo Hospital\nPatient ID: PAT-123\nStudent name: Student A\nDOB: 2022-07-08\nRecord date: 2026-12-21\nHeight: 108.4 cm');
  const received=await h.submit({sid,actor,op:'alias',name:'checkup.txt',bytes});
  assert.equal(received.archiveStatus,'archived');
  const backup=await h.transfer('export',sid,{scope:'health'},lab.exports);
  const corrupted=path.join(lab.exports,'corrupted.zip');
  const archive=fs.readFileSync(backup.output);
  fs.writeFileSync(corrupted,archive.subarray(0,Math.floor(archive.length/2)));
  await assert.rejects(dst.h.transfer('recover',sid,{},corrupted));
  assert.equal(dst.h.snapshot(sid).records.length,0);
  const restored=await dst.h.transfer('recover',sid,{},backup.output);
  assert.equal(restored.quarantine,1);assert.equal(dst.h.snapshot(sid).records.length,0);
  assert.deepEqual(dst.h.patientMap(sid,{action:'list'}),[]);
  bind(dst.h);
  for(let i=0;i<8&&!dst.h.snapshot(sid).records.length;i++)await dst.h.workTick();
  const view=dst.h.snapshot(sid);
  assert.equal(view.records.length,1);assert.equal(view.records[0].fields.height.value,108.4);
  assert.deepEqual(dst.h.original(sid,view.records[0].source),bytes);
});
test('G1: partial scan uses independently identified date, rejects cross-page identity and retains OCR punctuation',()=>{
  const student={id:sid,name:'Student A',birthDate:'2022-07-08'};
  const pages=[{pageNumber:1,method:'ocr'},{pageNumber:2,method:'ocr_failed'},{pageNumber:3,method:'ocr'}];
  const text='[PDF 第1页；ocr]\nStudent ID: STU-004\nRecord date: 2026 一 1 2 一 21\nHeight: 108 . 4 cm\n[PDF 第2页；ocr_failed]\n[PDF 第3页；ocr]\nWeight: 18.2 kg';
  const out=extract(text,student,{pages});
  assert.equal(out.fields.height.value,108.4);assert.equal(out.fields.weight,undefined);
  assert(!extract(text.replace('Weight:', 'Student ID: OTHER\nWeight:'),student,{pages}).fields);
});

test('G1: warm proof cannot authorize an altered source and unknown audio stays private',async t=>{
  const lab=laboratory(t),{h}=lab.open('source');
  const r=await h.submit({sid,actor,name:'checkup.txt',op:'check',bytes:sample});
  const marks=await h.warm(sid);
  const file=path.join(r.folder,r.assetId,r.filename);
  fs.writeFileSync(file,Buffer.from(sample.toString().replace('108.4','109.4')));
  assert.throws(()=>h.snapshot(sid,marks),/health_revision_changed/);
  await assert.rejects(h.warm(sid,true),/health_source_changed/);
  fs.writeFileSync(file,sample);
  const b=Buffer.concat([Buffer.from('RIFF'),Buffer.alloc(32)]);
  const audio=await h.submit({sid,actor,op:'audio',name:'record.wav',bytes:b,domain:'auto'});
  assert.equal(audio.archiveStatus,'held');
  assert.equal(h.snapshot(sid).records.length,1);
});
