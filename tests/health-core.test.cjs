'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http');
const {createHealthIntake,digest,extract}=require('../electron/health-intake.cjs');
const {createUploadGateway}=require('../electron/health-gateway.cjs');
const {createCaptureInbox}=require('../electron/capture-inbox.cjs');
const {terminalUploadAcknowledgement}=require('../electron/terminal-upload.cjs');
const id='STU-004',student={id,name:'Student A',birthDate:'2022-07-08'};
const sample=Buffer.from('Student ID: STU-004\nRecord date: 2026-12-21\nHeight: 107.3 cm\nWeight: 18.2 kg');
const admin=()=>({type:'admin'}),teacher={type:'device',deviceId:'t1',deviceRole:'teacher',allowedStudentIds:[id]};
function setup(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'health-'));
 const open=()=>createHealthIntake({root,studentById:k=>k===id?student:null,hostId:()=> 'r21',generation:()=> 'gen',runtimeRoot:process.env.PDF_RUNTIME});
 let db=open();t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true})});
 const submit=(op,bytes=sample,actor=admin,name='file.txt')=>db.submit({sid:id,name,actor,bytes,op});
 return {root,submit,get db(){return db},restart(){db.close();db=open()}};
}
test('B1 B5 B6 immutable archive, held mismatch, revision repair, duplicate, conflict and withdrawal',async t=>{
 const c=setup(t),first=await c.submit('one');
 assert.equal(first.archiveStatus,'archived');
 const v=c.db.snapshot(id);assert.equal(v.preschool[0].fields.height.value,107.3);
 fs.writeFileSync(path.join(v.folder,'../wiki/current.json'),'115.7');c.restart();
 assert.equal(c.db.snapshot(id).records[0].fields.height.value,107.3);
 assert(!fs.readFileSync(path.join(v.folder,'../wiki/current.json'),'utf8').includes('115.7'));
 const {DatabaseSync}=require('node:sqlite');
 const altered=new DatabaseSync(path.join(c.root,'health.sqlite'));
 altered.exec("UPDATE assets SET facts=replace(facts,'107.3','115.7')");altered.close();
 assert.throws(()=>c.db.snapshot(id),/health_facts_changed/);
 assert.equal((await c.db.restore(id)).preschool[0].fields.height.value,107.3);
 assert.deepEqual(c.db.receipt(id,admin(),'one'),first);
 assert.equal((await c.submit('two',sample,admin,'renamed.txt')).archiveStatus,'reused');
 assert.equal(c.db.snapshot(id).revision,v.revision);
 await assert.rejects(c.submit('one',Buffer.from('another')));
 assert.equal((await c.submit('bad',Buffer.from(sample.toString().replace(id,'STU-002')))).folder,null);
 const other=await c.submit('extra',Buffer.from(sample.toString().replace('107.3','111.2')));
 assert(c.db.snapshot(id).records.every(r=>r.fields.height.conflict));
 c.db.withdraw(id,other.assetId);assert(!c.db.snapshot(id).records[0].fields.height.conflict);
 assert.throws(()=>c.db.receipt(id,admin(),'extra'));
 const raw=path.join(first.folder,first.assetId,first.filename);
 fs.writeFileSync(raw,'changed');assert.throws(()=>c.db.original(id,first.assetId));
});
test('B2 domain ownership and teacher health permission rechecked',async t=>{
 const c=setup(t);
 await assert.rejects(c.submit('a',sample,()=>teacher));
 c.db.grant(id,'t1',true);
 let calls=0;
 await assert.rejects(c.submit('a',sample,()=>{if(++calls===2)c.db.grant(id,'t1',false);return teacher}));
 assert.equal(c.db.snapshot(id).records.length,0);
 assert.equal(await c.submit('lesson',Buffer.from('Learning tasks: 17/20')),null);
 await assert.rejects(c.db.submit({sid:id,actor:admin,op:'p',project:true,name:'lesson.txt',bytes:sample}));
 await assert.rejects(c.submit('loop',Buffer.from('<!-- edu-health-output:test -->')));
 assert.equal(extract('学生编号: STU-004\n体检日期: 2026-12-21\n身高: 109 cm\n体重: 18',student).fields.weight,undefined);
});
test('host capture and four remote profiles share one asset via real loopback and r21 receipt checks',async t=>{
 const c=setup(t),edu=path.join(c.root,'ordinary');
 const inbox=createCaptureInbox({resolveStudentDir:async()=>edu,routePrivate:(sid,x)=>c.submit('host',x.bytes),deliver:()=>assert.fail()});
 const b=process.env.HEALTH_FIXTURES?fs.readFileSync(path.join(process.env.HEALTH_FIXTURES,'checkup.pdf')):sample;
 const incoming=await inbox.receive(id,{name:'checkup.pdf',bytes:b,sourceChannel:'share',sourceEventId:'original'});
 assert.equal(incoming.privateReceipt.archiveStatus,'archived');assert.equal((await inbox.listStored(id)).length,0);
 const actors=[{type:'device',terminalMode:'personal',boundStudentId:id,deviceId:'w'},teacher,
 {type:'student_session',sessionId:'a',deviceId:'m',studentId:id},{...teacher,deviceRole:'windows_teacher',deviceId:'tw'}];
 for(const d of ['t1','tw'])c.db.grant(id,d,true);
 const send=(r,n,x)=>{r.writeHead(n);r.end(JSON.stringify(x))};let ordinary=0;
 const gateway=createUploadGateway({service:()=>c.db,authorize:(req,res)=>!!(req.authContext=actors[req.headers.who]),
 auth:req=>actors[req.headers.who],generation:()=>true,currentGeneration:()=> 'gen',send,allowed:()=>{},link:()=>{},
 read:async req=>{let parts=[];for await(const chunk of req)parts.push(chunk);return Buffer.concat(parts)},
 education:async(req,res)=>{ordinary++;const chunks=[];for await(const b of req)chunks.push(b);send(res,200,{lesson:Buffer.concat(chunks).toString()})},
 queryEducation:(_,res)=>send(res,404,{})});
 const server=http.createServer((req,res)=>{const url=new URL(req.url,'http://localhost');return req.method==='POST'?gateway.upload(req,res,id,url):gateway.receipt(req,res,url)});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));t.after(()=>server.close());
 const fetchOne=(who,op,body)=>fetch('http://127.0.0.1:'+server.address().port+'/?targetType=student&targetId='+id+'&studentId='+id+'&filename=material.pdf&uploadId='+op,{headers:{who:String(who)},body,method:body?'POST':'GET'});
 for(let i=0;i<4;i++){
  const op='receipt'+i;
  for(const [source,body] of [['upload',b],['query',undefined]]){
   const r=await (await fetchOne(i,op,body)).json();
   assert.equal(r.archiveStatus,'reused',JSON.stringify(r));assert.equal(r.folder,id+'/健康/raw');assert(!r.assetId&&!r.filename);
   const a=terminalUploadAcknowledgement({studentId:id,target:{type:'student',id},hostId:'r21',dataGeneration:'gen',size:b.length,sha256:digest(b),uploadId:op},r,{source});
   assert(a.ok,a.code);
  }
 }
 assert.equal(c.db.snapshot(id).receipts.length,5);assert.equal(c.db.snapshot(id).records.length,1);
 assert.equal((await fetchOne(3,'receipt1')).status,404);c.db.grant(id,'t1',false);
 assert.equal((await fetchOne(1,'receipt1')).status,403);
 assert.equal(ordinary,0);
 assert.equal((await(await fetchOne(0,'ordinary',Buffer.from('Lesson 1'))).json()).lesson,'Lesson 1');assert.equal(ordinary,1);
});
test('Windows OCR, scanned and embedded PDF, identity error, partial and blur',{skip:!process.env.HEALTH_FIXTURES},async t=>{
 const c=setup(t);
 for(const name of ['checkup.pdf','synthetic-checkup-photo.jpg','synthetic-checkup-scan.pdf','synthetic-checkup-blurred.jpg','synthetic-checkup-id-conflict.pdf','synthetic-checkup-missing-unit.pdf']){
  const r=await c.submit(name,fs.readFileSync(path.join(process.env.HEALTH_FIXTURES,name)),admin,name);
  t.diagnostic(name+' '+r.archiveStatus+' '+r.reason);
  if(/conflict/.test(name))assert.equal(r.archiveStatus,'held');
  else if(/blurred/.test(name)){
   // The source has a visibly masked height but a legible ID, date and weight.
   assert.equal(r.archiveStatus,'archived');assert.equal(r.reason,'partial');
   const m=c.db.snapshot(id).records.find(x=>x.source===r.assetId);
   assert.equal(m.date,'2026-12-22');assert(!m.fields.height);assert.equal(m.fields.weight.value,18.6);
  }
  else{
   assert.equal(r.archiveStatus,'archived');
   const m=c.db.snapshot(id).records.find(x=>x.source===r.assetId);
   assert.equal(m.fields.height.value,name.includes('missing')?109.2:108.4);
   if(name.includes('missing'))assert(!m.fields.weight);else assert.equal(m.fields.weight.value,18.2);
  }
 }
});

test('P0 compressed medical document, unsupported binary, ordinary DOCX and project refusal',async t=>{
 const JSZip=require('node:module').createRequire(require.resolve('exceljs'))('jszip');
 const c=setup(t);
 async function doc(text){
  const zip=new JSZip();
  zip.file('word/document.xml','<w:document xmlns:w="urn:word"><w:body><w:p><w:r><w:t>'+text+'</w:t></w:r></w:p></w:body></w:document>');
  return zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
 }
 const health=await doc('体检资料 学生编号: STU-004 检查日期: 2026-10-20 身高: 108 cm');
 assert.equal((await c.submit('1',health,admin,'lesson.docx')).archiveStatus,'archived');
 assert.equal(await c.submit('2',await doc('History homework'),admin,'lesson.docx'),null);
 for(const [name,b] of [['mixed.bin',health],['unknown.docx',Buffer.from('bad')],['file.txt',Buffer.from([1,0,3])]]){
   const r=await c.submit(name,b,admin,name);
   assert.equal(r.archiveStatus,'held');assert.equal(r.folder,null);
   await assert.rejects(c.db.submit({actor:admin,op:'project'+name,name,bytes:b,project:true}),{status:422});
 }
 assert.equal(c.db.snapshot(id).records.length,1);
});
test('P0 canonical education and health roots cannot alias through a junction',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'h-domain-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const child=path.join(root,'edu'),alias=path.join(root,'alias');
 fs.mkdirSync(child);
 fs.symlinkSync(child,alias,'junction');
 assert.throws(()=>createHealthIntake({root:path.join(alias,'private'),educationRoots:()=>[child]}),/health_root_link/);
 assert.throws(()=>createHealthIntake({root:child,educationRoots:()=>[path.join(alias,'sub')]}),/health_root_overlap/);
 assert(!fs.existsSync(path.join(child,'health.sqlite')));
});
