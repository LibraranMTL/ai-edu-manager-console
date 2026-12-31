'use strict';
// Compare r21's clone + full digest path with the compact task path in fresh processes.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const crypto=require('node:crypto'),cp=require('node:child_process');
const {MATERIAL_SCHEMA}=require('../electron/project-material-contract.cjs');
const host=require('../electron/project-material-host.cjs');
const {projectTaskProjection}=require('../electron/task-source-projection.cjs');
const {digestIdempotencyKey}=require('../electron/digest-batch.cjs');
const mode=process.argv[2],root=process.argv[3];
const id='synthetic-project',project={id,managerPath:root,materialStorageMode:'workspace-v1'};
function original(){
 const state=host.projectMaterialDigestProjection(project,host.readProjectMaterialIndexSync(project));
 const files=state.pendingFiles.map(file=>({materialId:'project-'+crypto.createHash('sha1').update(id+'|'+file.relativePath).digest('hex').slice(0,20),...file}));
 return {pendingCount:state.pendingCount,submittedCount:state.submittedCount,status:state.status,registryRevision:state.registryRevision,
 taskDigestKey:digestIdempotencyKey({type:'project',id},files),digestBatchId:state.digestBatchId,updatedAt:state.updatedAt,lastDigestAt:state.lastDigestAt};
}
if(mode==='old'||mode==='compact'){
 const start=performance.now(),read=()=>mode==='old'?original():projectTaskProjection(project).digestState;
 const first=read(),cold=performance.now()-start;
 global.gc();
 const retained=process.memoryUsage().heapUsed;
 const warmStart=performance.now();
 assert.deepEqual(read(),first);
 const warm=performance.now()-warmStart;
 console.log(JSON.stringify({first,peakKiB:process.resourceUsage().maxRSS,retained,cold,warm}));
}else{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'edu-registry-probe-'));
 const source=path.join(dir,'project-materials','registry.json');
 fs.mkdirSync(path.dirname(source));
 const fd=fs.openSync(source,'wx'),count=52000;
 try{
  fs.writeSync(fd,JSON.stringify({schema:MATERIAL_SCHEMA,projectId:id,revision:42,categories:[],receipts:[],commits:[]}).slice(0,-1)+',"materials":[');
  for(let i=0;i<count;i++){
   const item={materialId:'material-'+i,projectId:id,version:1,sha256:i.toString(16).padStart(64,'0'),size:64,location:{kind:'workspace',rootId:'workspace',relativePath:'合成资料/'+i+'.md'},adoption:{state:'accepted'},processing:{state:i%127?'pending':'running'},availability:'available',annotation:'x'.repeat(1024)};
   fs.writeSync(fd,(i?',':'')+JSON.stringify(item));
  }
  fs.writeSync(fd,']}');
 }finally{fs.closeSync(fd);}
 const result={count,bytes:fs.statSync(source).size};
 try{
  for(const kind of ['old','compact'])result[kind]=JSON.parse(cp.execFileSync(process.execPath,['--expose-gc',__filename,kind,dir],{encoding:'utf8'}));
  assert.deepEqual(result.old.first,result.compact.first);
  assert.equal(result.compact.first.pendingCount,count);
  assert.ok(result.compact.peakKiB<result.old.peakKiB);
  console.log(JSON.stringify(result,null,2));
 }finally{fs.unlinkSync(source);fs.rmdirSync(path.dirname(source));fs.rmdirSync(dir);}
}
