'use strict';
const fs=require('node:fs'),fsp=fs.promises,path=require('node:path'),crypto=require('node:crypto'),readline=require('node:readline');
const I=require('./agent-capture-integrity.cjs');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const VERSION='bound-native-capture-recovery-v1';
function visibleText(text,role){return(role==='assistant'?String(text).replace(/\s*<oai-mem-citation>[\s\S]*?<\/oai-mem-citation>\s*$/,''):String(text)).trim();}
async function regular(file){let p=path.parse(path.resolve(file)).root;for(const bit of path.resolve(file).slice(p.length).split(path.sep).filter(Boolean)){p=path.join(p,bit);if((await fsp.lstat(p)).isSymbolicLink())throw Error('来源路径包含链接');}const s=await fsp.stat(file);if(!s.isFile())throw Error('来源不是普通文件');return s;}
function stamp(s){return [s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs].join(':');}
async function findNativeLog(root,id){
 if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))throw Error('原生会话编号无效');
 const list=async dir=>{let cur=path.parse(path.resolve(dir)).root;for(const bit of path.resolve(dir).slice(cur.length).split(path.sep).filter(Boolean)){cur=path.join(cur,bit);const stat=await fsp.lstat(cur);if(stat.isSymbolicLink()||!stat.isDirectory())throw Error('原生日志目录越界或包含链接');}return fsp.readdir(dir);};
 let count=0;for(const year of await list(root)){if(!/^\d{4}$/.test(year))continue;for(const month of await list(path.join(root,year))){if(!/^\d{2}$/.test(month))continue;for(const day of await list(path.join(root,year,month))){if(!/^\d{2}$/.test(day))continue;for(const name of await list(path.join(root,year,month,day))){if(++count>100000)throw Error('原生日志目录超过本轮核验范围');if(name.startsWith('rollout-')&&name.endsWith('-'+id+'.jsonl')){const file=path.join(root,year,month,day,name);await regular(file);return file;}}}}}
 throw Error('未找到绑定的原生会话日志');
}
async function prepareCaptureRecovery({item,source,evidence,nativeRoot,sourceRoot}){
 if(!['session','history'].includes(source.type)||!evidence?.session?.finalizedAt||item.receipt||item.operationId||item.manualLocked||!['review','retry'].includes(item.status))throw Error('资料状态或采集结束证据不支持来源恢复');
 if(item.execution&&!['host_committed','not_sent'].includes(item.execution.stage))throw Error('先核验现有执行');
 const bytes=await fsp.readFile(item.snapshotPath);if(hash(bytes)!==item.fingerprint.sha256)throw Error('原快照发生变化');
 const doc=JSON.parse(bytes);if(doc.schema!=='edu-manager.agent-conversation-submission.v1'||doc.sourceAgent!=='codex'||doc.captureIncomplete!==true||doc.scopeId!==source.studentId||!doc.workspacePath)throw Error('来源不是可核验的本机Codex会话');
 const original=[];let nativeId,parentId;
 for(const m of doc.messages||[]){const ref=m.captureIntegrity?.source;if(!ref||ref.studentId!==source.studentId)throw Error('缺少原始采集引用');
  nativeId??=ref.nativeSessionId;parentId??=ref.sessionId;if(ref.nativeSessionId!==nativeId||ref.sessionId!==parentId||!(doc.sessionId===parentId||doc.sessionId.startsWith(parentId+'-continuation-')))throw Error('原始会话引用不一致');
  const content=I.recoverSource(sourceRoot,ref,{studentId:source.studentId,sessionId:ref.sessionId,eventId:ref.eventId,captureEpoch:ref.captureEpoch,role:m.role,prefix:m.content});original.push({role:m.role,hash:hash(visibleText(content,m.role)),at:Date.parse(m.occurredAt)});
 }
 if(!original.length||original.some(m=>!Number.isFinite(m.at)))throw Error('原始消息时间缺失');
 const start=Math.min(...original.map(m=>m.at)),end=Date.parse(evidence.session.finalizedAt);if(!Number.isFinite(end)||end<start)throw Error('采集时间范围无效');
 const file=await findNativeLog(nativeRoot,nativeId),before=await regular(file);if(before.size>512*1024*1024)throw Error('原生会话日志超过恢复上限');
 const stream=fs.createReadStream(file),digest=crypto.createHash('sha256');stream.on('data',b=>digest.update(b));let metadata=false,number=0,maxTime=0,total=0;const messages=[];
 for await(const line of readline.createInterface({input:stream,crlfDelay:Infinity})){
  number++;if(number%100===0)await new Promise(r=>setImmediate(r));if(line.length>16*1024*1024)throw Error('原生日志行超过恢复上限');
  const time=line.match(/^\{"timestamp":"([^"]+)"/)?.[1],ms=Date.parse(time);if(Number.isFinite(ms))maxTime=Math.max(maxTime,ms);
  if(!metadata){const r=JSON.parse(line);if(r.type==='session_meta'){if(r.payload?.id!==nativeId||path.resolve(r.payload.cwd||'').toLowerCase()!==path.resolve(doc.workspacePath).toLowerCase())throw Error('原生日志身份或工作目录不匹配');metadata=true;}}
  if(!Number.isFinite(ms)||ms<start-2000||ms>end)continue;const r=JSON.parse(line),p=r.payload||{};
  if(r.type!=='response_item'||p.type!=='message'||!['user','assistant'].includes(p.role)||p.role==='assistant'&&p.phase!=='final_answer')continue;
  const content=visibleText((p.content||[]).filter(c=>['input_text','output_text','text'].includes(c.type)).map(c=>c.text||'').join('\n'),p.role);
  if(!content||p.role==='user'&&/^<(?:environment_context|turn_aborted)>[\s\S]*<\/(?:environment_context|turn_aborted)>$/.test(content))continue;
  total+=content.length;if(messages.length>=1000||total>1000000||Buffer.byteLength(content)>I.MAX_SOURCE_BYTES-8192)throw Error('完整来源超过本轮恢复范围');
  messages.push({role:p.role,content,occurredAt:time,nativeLine:number,contentHash:hash(content)});
 }
 if(!metadata||maxTime<end||stamp(await regular(file))!==stamp(before))throw Error('原生日志覆盖不完整或读取期间变化');
 let cursor=-1;for(const old of original){const index=messages.findIndex((m,n)=>n>cursor&&m.role===old.role&&m.contentHash===old.hash&&Math.abs(Date.parse(m.occurredAt)-old.at)<=2000);if(index<0)throw Error('原始采集内容不能按顺序完整核对');cursor=index;}
 const proofDigest=hash(JSON.stringify([VERSION,item.id,item.fingerprint.sha256,nativeId,start,end,messages.map(m=>[m.role,m.occurredAt,m.contentHash])]));
 const parts=[];let part=[],chars=0;for(const m of messages){const n=Math.min(m.content.length,20000);if(part.length&&(part.length>=300||chars+n>60000)){parts.push(part);part=[];chars=0;}part.push(m);chars+=n;}if(part.length)parts.push(part);
 return{version:VERSION,itemId:item.id,itemRevision:item.revision,sha256:item.fingerprint.sha256,sourceId:source.id,sourceRevision:source.revision,studentId:item.studentId,sourceStudentId:source.studentId,sourceNodeId:evidence.session.sourceNodeId||'',parentId,nativeId,workspacePath:doc.workspacePath,repositoryPath:doc.repositoryPath||'',title:doc.title||'Codex会话',nativeFile:file,nativeStamp:stamp(before),nativeSha256:digest.digest('hex'),window:{start:new Date(start).toISOString(),end:new Date(end).toISOString()},originalMessages:original.length,messages,parts,proofDigest};
}
function createCaptureRecovery(h){
 const previews=new Map();
 async function preview(input){const {item,source}=await h.load(input.id);await h.authorize(item,source,{apply:false});const evidence=await h.sourceEvidence(item,source),plan=await prepareCaptureRecovery({item,source,evidence,nativeRoot:h.nativeRoot,sourceRoot:h.sourceRoot});const previewId=crypto.randomUUID(),expiresAt=Date.now()+15*60000;previews.set(previewId,{plan,expiresAt});for(const[id,p]of previews)if(p.expiresAt<Date.now())previews.delete(id);return{previewId,expiresAt,id:item.id,originalMessages:plan.originalMessages,recoveredMessages:plan.messages.length,parts:plan.parts.length,proofDigest:plan.proofDigest};}
 async function recover(input){const saved=previews.get(input.previewId);if(!saved||saved.expiresAt<Date.now())throw Error('来源恢复预览已过期');const p=saved.plan;return h.restore(p,async(item,source)=>{await h.authorize(item,source,{apply:true});await h.sourceEvidence(item,source);if(stamp(await regular(p.nativeFile))!==p.nativeStamp)throw Error('原生日志版本变化，请重新核验');const parts=[];for(let n=0;n<p.parts.length;n++){await h.authorize(item,source,{apply:true});parts.push(await h.stagePart(p,n));}const derived=await h.register(p,parts);return{version:VERSION,proofDigest:p.proofDigest,nativeId:p.nativeId,nativeSha256:p.nativeSha256,originalMessages:p.originalMessages,recoveredMessages:p.messages.length,parts,derived};});}
 return{preview,recover};
}
module.exports={VERSION,prepareCaptureRecovery,createCaptureRecovery,visibleText,findNativeLog};
