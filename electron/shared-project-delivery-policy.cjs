'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const digest=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function createSharedProjectDeliveryPolicy({file,project,student,now=()=>new Date().toISOString()}){
 function read(){try{const v=JSON.parse(fs.readFileSync(file,'utf8'));if(v.schema!=='edu-manager.shared-project-delivery.v1'||!Number.isSafeInteger(v.revision)||!Array.isArray(v.entries))throw Error('Invalid shared project policy');return v;}catch(e){if(e.code==='ENOENT')return{schema:'edu-manager.shared-project-delivery.v1',revision:0,entries:[]};throw e;}}
 function binding(studentId,projectId){const s=student(studentId),p=project(projectId),members=[...new Set((p?.studentIds||[]).map(String))].sort();
  if(!s||s.archived||['archived','paused','inactive'].includes(s.status)||!p||['sealed','archived'].includes(p.status)||members.length<2||!members.includes(String(studentId)))throw Error('Shared project target is unavailable');
  return digest([String(studentId),String(projectId),members,p.workspacePath||'',p.managerPath||'']);}
 function entry(studentId,projectId){return read().entries.find(e=>e.studentId===String(studentId)&&e.projectId===String(projectId));}
 function allowed(studentId,projectId,expectedRevision){try{const e=entry(studentId,projectId);return Boolean(e?.enabled===true&&e.binding===binding(studentId,projectId)&&(expectedRevision===undefined||e.revision===expectedRevision));}catch{return false;}}
 function update({studentId,projectId,enabled,expectedRevision},hostConfirmed){
  if(hostConfirmed!==true||typeof enabled!=='boolean')throw Error('Explicit host confirmation required');const v=read();if(v.revision!==expectedRevision)throw Error('Shared project settings changed');
  const signature=binding(studentId,projectId),old=entry(studentId,projectId);const next={studentId:String(studentId),projectId:String(projectId),enabled,binding:signature,revision:(old?.revision||0)+1,confirmedAt:now()};
  const entries=v.entries.filter(e=>e.studentId!==next.studentId||e.projectId!==next.projectId).concat(next);if(entries.length>1000)throw Error('Too many shared project approvals');
  const result={...v,revision:v.revision+1,entries};fs.mkdirSync(path.dirname(file),{recursive:true});const tmp=file+'.'+crypto.randomUUID()+'.tmp';fs.writeFileSync(tmp,JSON.stringify(result,null,2),{flag:'wx',mode:0o600});fs.renameSync(tmp,file);return result;
 }
 return{read,entry,allowed,update};
}
module.exports={createSharedProjectDeliveryPolicy};
