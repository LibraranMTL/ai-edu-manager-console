'use strict';
// Interrupt only this test's disposable child process at a real write boundary.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createHealthIntake}=require('../electron/health-intake.cjs');
const {spawnSync}=require('node:child_process');
const sid='STU-004', actor=()=>({type:'device',deviceId:'teacher-01',deviceRole:'teacher',allowedStudentIds:[sid]});
const open=root=>createHealthIntake({root,studentById:id=>({id}),hostId:()=> 'test',generation:()=> 'test-generation'});
const bytes=Buffer.from('Student ID: STU-004\nRecord date: 2026-12-21\nHeight: 108.4 cm');
const input={bytes,sid,actor,op:'one-op',name:'sample.txt'};
if(process.argv[2]==='interrupt'){
 const db=open(process.argv[3]),point=process.argv[4];
 db.grant(sid,actor().deviceId,true);
 const {DatabaseSync}=require('node:sqlite'),prepare=DatabaseSync.prototype.prepare,rename=fs.renameSync;
 DatabaseSync.prototype.prepare=function(q){
  const stmt=prepare.call(this,q);
  if((point==='journal'&&q.startsWith('INSERT INTO ops'))||(point==='transaction'&&q.startsWith('UPDATE ops SET')))
   return {run:(...args)=>{stmt.run(...args);process.exit(79)}};
  return stmt;
 };
 fs.renameSync=function(a,b){rename(a,b);if(point==='file'&&b.endsWith('sample.txt'))process.exit(79)};
 db.submit(input).then(()=>process.exit(point==='response'?79:3)).catch(()=>process.exit(2));
}else for(const point of ['journal','file','transaction','response'])test('reopen production intake after process exit at '+point,async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'crash-intake-'));
 const child=spawnSync(process.execPath,[__filename,'interrupt',root,point],{timeout:12000,windowsHide:true});
 assert.equal(child.status,79,child.stderr?.toString());
 const db=open(root);
 t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true})});
 const r=await db.recoverReceipt(sid,actor,input.op);
 assert.equal(r.archiveStatus,'archived');assert.deepEqual(db.receipt(sid,actor(),input.op),r);
 const v=db.snapshot(sid);assert.equal(v.records.length,1);assert.equal(v.receipts.length,1);
 assert.deepEqual(db.original(sid,v.records[0].source),bytes);
 assert.equal(fs.readdirSync(v.folder,{recursive:true,withFileTypes:true}).filter(f=>f.isFile()).length,1);
 db.grant(sid,actor().deviceId,false);await assert.rejects(db.recoverReceipt(sid,actor,input.op));
 db.grant(sid,actor().deviceId,true);await assert.rejects(db.recoverReceipt(sid,actor,input.op),/health_scope_changed/);
});
