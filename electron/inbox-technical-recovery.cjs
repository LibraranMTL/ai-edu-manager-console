'use strict';
const fs = require('node:fs/promises'), path = require('node:path'), crypto = require('node:crypto');
const sync = require('node:fs');
const VERSION = 'inbox-technical-recovery-v2';
const P = require('./smart-inbox-policy.cjs');
const digest = b => crypto.createHash('sha256').update(b).digest('hex');
const inside = (root, file) => { const r=path.relative(path.resolve(root),path.resolve(file)); return r && !path.isAbsolute(r) && r!=='..' && !r.startsWith('..'+path.sep); };
async function regular(file) {
  const absolute=path.resolve(file); let current=path.parse(absolute).root;
  for(const bit of absolute.slice(current.length).split(path.sep).filter(Boolean)){current=path.join(current,bit);if((await fs.lstat(current)).isSymbolicLink())throw Error('路径含链接');}
  const stat=await fs.stat(absolute);if(!stat.isFile())throw Error('证据不是普通文件');return stat;
}
async function read(file) {const s=await regular(file);if(s.size>32*1024*1024)throw Error('证据超过读取上限');return JSON.parse((await fs.readFile(file,'utf8')).replace(/^\uFEFF/,''));}
async function fingerprint(file){const a=await regular(file),hash=crypto.createHash('sha256');for await(const chunk of sync.createReadStream(file,{highWaterMark:256*1024}))hash.update(chunk);const b=await regular(file);if(a.size!==b.size||a.mtimeMs!==b.mtimeMs||a.ino!==b.ino)throw Error('证据读取期间变化');return hash.digest('hex');}
const invalidLife=x=>!x||x.deletedAt||x.trashedAt||['deleted','trashed'].includes(x.status)||['deleted','trashed'].includes(x.materialLifecycleStatus)||['deleted','trashed'].includes(x.lifecycleStatus);
function matchConversationReceipt(item,records){
  const loc=JSON.parse(item.locator);
  const matches=records.filter(d=>!invalidLife(d)&&d.assetId===loc.assetId&&d.studentId===item.studentId
    &&d.sourceScopeType===loc.sourceScopeType&&d.sourceScopeId===loc.sourceScopeId
    &&d.targetType===item.target?.type&&String(d.targetId)===String(item.target.id||item.target.studentId)
    &&d.contentHash===item.fingerprint.sha256&&d.intakeAssociation?.itemId===item.id
    &&d.intakeAssociation?.operationId===item.operationId);
  if(matches.length!==1)throw Error('投递登记缺失或存在竞争登记');return matches[0];
}
function createTechnicalRecovery(h){
  let cursor='',busy=false;const previews=new Map();
  async function sourceEvidence(item,source){
    if(!['session','history'].includes(source.type))return null;
    const loc=JSON.parse(item.locator);if(loc.sourceScopeType!=='student'||loc.sourceScopeId!==source.studentId||!P.studentScopeMatches(item,source))throw Error('来源范围或主体更正证据不支持自动恢复');
    const subject=await h.student(item.studentId);if(!subject||subject.archived||subject.status==='archived')throw Error('资料主体不可用');
    const student=await h.student(source.studentId);if(!student||student.archived||student.status==='archived')throw Error('来源学生不可用');
    const root=path.join(student.rootPath,'Agent知识管理','对话历史'),indexFile=path.join(root,'conversation-index.json'),index=await read(indexFile);
    const indexed=(index.imports||[]).filter(x=>x.assetId===loc.assetId);if(indexed.length>1||indexed.some(invalidLife))throw Error('索引冲突或会话已回收');
    const asset=await read(path.join(root,'governance/assets',loc.assetId+'.json'));
    if(!inside(path.join(root,'imports'),asset.storedPath))throw Error('会话原件路径越界');
    const interaction=await read(path.join(root,'governance/interactions',asset.interactionId+'.json'));
    if(invalidLife(asset)||invalidLife(interaction)||asset.studentId!==source.studentId||interaction.studentId!==source.studentId||interaction.assetId!==loc.assetId||asset.id!==loc.assetId||asset.contentHash!==item.fingerprint.sha256||interaction.contentHash!==item.fingerprint.sha256||await fingerprint(asset.storedPath)!==item.fingerprint.sha256)throw Error('原件、资产或交互证据不一致');
    if(indexed.length&&(indexed[0].hash!==item.fingerprint.sha256||path.resolve(indexed[0].path)!==path.resolve(asset.storedPath)))throw Error('索引与资产不一致');
    if(!indexed.length&&(index.imports||[]).some(x=>x.hash===item.fingerprint.sha256))throw Error('相同指纹索引存在竞争关联');
    const sessions=await h.sessions(source.studentId,loc.assetId),submissions=await h.submissions(loc.assetId);
    if(sessions.length!==1||submissions.length!==1)throw Error('会话或存储回执缺失／不唯一');
    const session=sessions[0],submission=submissions[0],receipt=submission.receipt;
    if(invalidLife(session)||!session.finalizedAt||session.conversationReceipt?.status!=='stored'||session.conversationReceipt?.interactionId!==asset.interactionId
      ||session.studentId!==source.studentId||session.conversationReceipt?.assetId!==loc.assetId
      ||invalidLife(submission)||submission.status!=='stored'||receipt?.status!=='stored'||receipt.studentId!==source.studentId||receipt.scopeType!=='student'||receipt.scopeId!==source.studentId||receipt.interactionId!==asset.interactionId)throw Error('存在删除记录、活动会话或存储范围不一致');
    if(session.conversationReceipt.submissionId!==receipt.submissionId||session.conversationReceipt.idempotencyKey!==receipt.idempotencyKey)throw Error('会话与提交回执不一致');
    return {indexFile,asset,interaction,indexed:!!indexed.length,session};
  }
  async function probe(item,source){
    const result={actions:[],blocked:[]};
    if(item.status==='execution_unknown'){
      try{const evidence=await h.execution?.(item);result.execution=evidence||null;
        if(evidence?.bound&&evidence.ended&&(item.execution?.stage==='result_rejected'||evidence.rejected===true)){
          result.executionSettled=true;result.actions.push('settle_rejected_execution');
        }else result.blocked.push(evidence?.bound?'已找到绑定资料的返回结果；旧执行结束和结果合法性仍待核验。':'尚无完整的旧执行结果与结束证据；保持等待，不重新派发。');
      }catch(e){result.blocked.push(e.message);}
    }
    if(item.receipt||item.operationId){try{
      const receipt=await h.receipt(item);if(!receipt)throw Error('未找到完整投递登记');
      if(await fingerprint(receipt.path)!==item.fingerprint.sha256)throw Error('副本指纹不一致');
      result.receipt=receipt;result.actions.push('verify_delivery');
    }catch(e){result.blocked.push(e.message);}}
    if(!item.receipt&&!item.operationId&&['review','pending','retry'].includes(item.status))try{
      const evidence=await sourceEvidence(item,source);
      if(evidence&&(!evidence.indexed||item.originalMissing)){result.source=evidence;result.actions.push(evidence.indexed?'verify_source':'restore_index');}
    }catch(e){result.blocked.push(e.message);}
    return result;
  }
  async function commitSource(item,source){
    const evidence=await sourceEvidence(item,source);if(!evidence)return false;if(evidence.indexed)return true;
    const {indexFile,asset,interaction,session}=evidence,lock=indexFile+'.recovery.lock';let fd;
    try{
      try{fd=await fs.open(lock,'wx');}catch(error){
        if(error.code!=='EEXIST')throw error;
        const owner=await read(lock);if(!Number.isSafeInteger(owner.pid)||owner.pid<=0)throw Error('索引恢复锁缺少可核验所有者');
        let dead=false;try{process.kill(owner.pid,0);}catch(e){if(e.code==='ESRCH')dead=true;else throw e;}
        if(!dead)throw Error('索引正在由其他恢复操作占用');await fs.unlink(lock);fd=await fs.open(lock,'wx');
      }
      await fd.writeFile(JSON.stringify({pid:process.pid,policy:VERSION}));
      // Re-read lifecycle and index evidence under the per-index lock.
      const fresh=await sourceEvidence(item,source);if(fresh.indexed)return true;
      const bytes=await fs.readFile(indexFile),index=JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));
      const entry={type:'import',id:interaction.id,interactionId:interaction.id,assetId:asset.id,path:asset.storedPath,sourcePath:asset.sourcePath,tool:interaction.tool,importedAt:asset.importedAt,hash:asset.contentHash,size:asset.size,messageCount:interaction.messageCount,sourceType:'authorized_lifecycle',sourceSessionId:session.sessionId,capturedSessionStartedAt:'',routingDisposition:'',sourceUrl:'',recovery:{policyVersion:VERSION,itemId:item.id,restoredAt:new Date().toISOString()}};
      const backup=path.join(h.backupRoot,digest(bytes)+'.index.json');await fs.mkdir(h.backupRoot,{recursive:true});await fs.writeFile(backup,bytes,{flag:'wx'}).catch(e=>{if(e.code!=='EEXIST')throw e;});
      const tmp=indexFile+'.recovery-'+crypto.randomUUID()+'.tmp';await fs.writeFile(tmp,JSON.stringify({...index,imports:[entry,...index.imports],updatedAt:new Date().toISOString()},null,2),{flag:'wx'});
      if(!bytes.equals(sync.readFileSync(indexFile))){sync.unlinkSync(tmp);throw Error('索引版本变化');}sync.renameSync(tmp,indexFile);return true;
    }finally{if(fd){await fd.close();await fs.unlink(lock);}}
  }
  async function visit(selection,apply,automatic=false){return h.engine.technicalRecovery(selection,async(item,source)=>{
    await h.authorize(item,source,{apply:!!apply,automatic:!!automatic});const proof=await probe(item,source);
    if(apply&&proof.source)await commitSource(item,source);
    return {actions:proof.actions,blocked:proof.blocked,receipt:proof.receipt||null,sourceVerified:!!proof.source,executionSettled:!!proof.executionSettled,executionProof:proof.execution||null};
  },{apply,automatic});}
  async function preview(input={}){
    const selected=await h.engine.recoveryCandidates(input);const results=[];
    for(const row of selected){results.push(await visit(row,false));await new Promise(r=>setImmediate(r));}
    const previewId=crypto.randomUUID(),expiresAt=Date.now()+15*60_000;previews.set(previewId,{selected,expiresAt});for(const[id,p]of previews)if(p.expiresAt<Date.now())previews.delete(id);
    return {previewId,expiresAt,results};
  }
  async function recover(input={}){
    const p=previews.get(input.previewId);if(!p||p.expiresAt<Date.now())throw Error('恢复预览已过期');
    if(!Array.isArray(input.itemIds)||!input.itemIds.length||input.itemIds.length>20||new Set(input.itemIds).size!==input.itemIds.length||input.itemIds.some(id=>!p.selected.some(x=>x.id===id)))throw Error('恢复范围无效');
    const results=[];for(const row of p.selected.filter(x=>input.itemIds.includes(x.id))){results.push(await visit(row,true));await new Promise(r=>setImmediate(r));}return {results};
  }
  async function background(){if(busy||!await h.enabled())return;busy=true;try{const rows=await h.engine.recoveryCandidates({after:cursor,limit:20}),start=Date.now();if(!rows.length){cursor='';return;}for(const row of rows){if(Date.now()-start>=2000)break;cursor=row.id;await visit(row,true,true);await new Promise(r=>setImmediate(r));}}finally{busy=false;}}
  return {preview,recover,background,probe,commitSource,sourceEvidence};
}
module.exports={createTechnicalRecovery,VERSION,fingerprint,read,inside,matchConversationReceipt};
