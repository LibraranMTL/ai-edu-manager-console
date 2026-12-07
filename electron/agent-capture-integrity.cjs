'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const SCHEMA='edu-manager.capture-integrity.v1',MAX_SOURCE_BYTES=4*1024*1024;
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
function complete(content,proof){return proof?.schema===SCHEMA&&proof.complete===true
 &&proof.originalChars===content.length&&proof.storedChars===content.length
 &&proof.originalSha256===hash(content)&&proof.storedSha256===hash(content);}
function capture(value,previous,limit){
 const raw=String(value??'').trim(),content=raw.slice(0,limit);
 const bound=previous?.schema===SCHEMA&&previous.storedChars===raw.length&&previous.storedSha256===hash(raw);
 const originalChars=bound?previous.originalChars:raw.length,originalSha256=bound?previous.originalSha256:hash(raw);
 return{content,captureIntegrity:{schema:SCHEMA,originalChars,originalSha256,storedChars:content.length,storedSha256:hash(content),
  complete:content===raw&&(!previous||bound&&previous.complete===true),
  reason:content!==raw?'size_limit':previous&&!bound?'integrity_mismatch':bound&&!previous.complete?'upstream_incomplete':'',
  ...(bound&&previous.source?{source:previous.source}:{})}};
}
function regular(file,allowMissing=false){let cur=path.parse(path.resolve(file)).root;for(const p of path.resolve(file).slice(cur.length).split(path.sep).filter(Boolean)){
 cur=path.join(cur,p);try{const s=fs.lstatSync(cur);if(s.isSymbolicLink())throw Error('Capture source path contains a link');}catch(e){if(allowMissing&&e.code==='ENOENT')return;throw e;}}
}
function sourcePath(root,studentId,id){if(!/^[a-f0-9]{64}$/.test(id))throw Error('Invalid capture source ID');return path.join(root,hash(String(studentId)),id+'.json');}
function saveSource(root,{studentId,sessionId,eventId,captureEpoch,role,content,nativeSessionId=''}){
 if(!studentId||!sessionId||!eventId||!captureEpoch||!['user','assistant'].includes(role))throw Error('Capture source binding missing');
 content=String(content??'').trim();if(Buffer.byteLength(content)>MAX_SOURCE_BYTES)throw Error('Capture source exceeds local evidence limit');
 const contentHash=hash(content),id=hash(JSON.stringify([studentId,sessionId,eventId,captureEpoch,role,contentHash]));
 const ref={id,studentId,sessionId,eventId,captureEpoch,role,contentHash,nativeSessionId};const file=sourcePath(root,studentId,id);
 regular(file,true);fs.mkdirSync(path.dirname(file),{recursive:true});regular(path.dirname(file));
 const document=JSON.stringify({schema:'edu-manager.capture-source.v1',...ref,content});
 if(Buffer.byteLength(document)>MAX_SOURCE_BYTES)throw Error('Capture source exceeds local evidence limit');
 try{fs.writeFileSync(file,document,{flag:'wx',mode:0o600});}catch(e){if(e.code!=='EEXIST')throw e;regular(file);if(fs.readFileSync(file,'utf8')!==document)throw Error('Capture source conflict');}
 return ref;
}
function recoverSource(root,ref,expected){
 for(const key of ['studentId','sessionId','eventId','captureEpoch','role'])if(!expected[key]||ref?.[key]!==expected[key])throw Error('Capture source scope mismatch');
 const file=sourcePath(root,expected.studentId,ref.id);regular(file);const stat=fs.statSync(file);if(!stat.isFile()||stat.size>MAX_SOURCE_BYTES+8192)throw Error('Invalid capture source file');
 const doc=JSON.parse(fs.readFileSync(file,'utf8'));for(const key of ['id','studentId','sessionId','eventId','captureEpoch','role','contentHash'])if(doc[key]!==ref[key])throw Error('Capture source reference mismatch');
 if(doc.schema!=='edu-manager.capture-source.v1'||typeof doc.content!=='string'||hash(doc.content)!==ref.contentHash||!doc.content.startsWith(String(expected.prefix||'')))throw Error('Capture source bytes changed');
 return doc.content;
}
function attachSource(event,rawEnvelope,root){
 if(event?.action!=='append'||!['user','assistant'].includes(event.message?.role))return event;
 const p=rawEnvelope.payload||{},raw=event.message.role==='user'?(p.prompt||p.user_message||p.content||p.event?.content||'')
  :(p.last_assistant_message||p.assistant_response||p.content||p.event?.content||(p.event?.assistantTexts||[]).join('\n\n'));
 const ref=saveSource(root,{studentId:event.scopeId,sessionId:event.sessionId,eventId:event.eventId,captureEpoch:event.captureEpoch,role:event.message.role,content:raw,nativeSessionId:event.nativeSessionId});
 const data=capture(raw,null,20000);data.captureIntegrity.source=ref;
 event.message={...event.message,...data};return event;
}
function expandMessages(root,session,limit=1000000){
 let total=0;return(session.messages||[]).map(m=>{let content=m.content;
  if(m.captureIntegrity?.source){const ref=m.captureIntegrity.source;
   content=recoverSource(root,ref,{studentId:session.studentId,sessionId:ref.sessionId,eventId:m.eventId,captureEpoch:ref.captureEpoch,role:m.role,prefix:m.content});
   if(session.sessionId!==ref.sessionId&&!session.sessionId.startsWith(ref.sessionId+'-continuation-'))throw Error('Capture source session mismatch');
  }
  if((total+=content.length)>limit)throw Error('Full capture exceeds submission limit; source retained');
  const result=capture(content,m.captureIntegrity?.source?null:m.captureIntegrity,limit);
  if(!m.captureIntegrity&&content.length>=20000){result.captureIntegrity.complete=false;result.captureIntegrity.reason='legacy_source_missing';}
  if(m.captureIntegrity?.source)result.captureIntegrity.source=m.captureIntegrity.source;
  return{messageId:m.eventId,role:m.role,occurredAt:m.occurredAt,...result};
 });
}
module.exports={SCHEMA,MAX_SOURCE_BYTES,capture,complete,saveSource,recoverSource,attachSource,expandMessages};
