'use strict';
const crypto=require('node:crypto');
const types=new Set(['learning_report','health_summary','health_management_advice','health_checkup','health_trend','health_events','health_synthesis','combined_report','original']);
const limit=20*1024*1024;
function createExpertSnapshots({db,now,digest,atomic,requireDevice,requireGrant,fail,audit,requireStudentCapacity}){
  db.exec("CREATE TABLE IF NOT EXISTS expert_snapshots (id TEXT PRIMARY KEY,issuer TEXT NOT NULL,sid TEXT NOT NULL,recipient TEXT NOT NULL,operation TEXT NOT NULL,scope TEXT NOT NULL,manifest TEXT NOT NULL,payload TEXT,expires INTEGER NOT NULL,revoked INTEGER,UNIQUE(issuer,operation));"+
    "CREATE INDEX IF NOT EXISTS expert_recipient ON expert_snapshots(recipient,expires);"+
    "CREATE TRIGGER IF NOT EXISTS expert_grant_removed AFTER UPDATE ON grants WHEN OLD.scope='report.write' AND (NEW.revoked_at IS NOT NULL OR NEW.enabled=0 OR NEW.created_at<>OLD.created_at) BEGIN UPDATE expert_snapshots SET revoked=1,payload=NULL WHERE issuer=OLD.device_id AND sid=OLD.student_id; END;"+
    "CREATE TRIGGER IF NOT EXISTS expert_grant_deleted AFTER DELETE ON grants WHEN OLD.scope='report.write' BEGIN UPDATE expert_snapshots SET revoked=1,payload=NULL WHERE issuer=OLD.device_id AND sid=OLD.student_id; END;"+
    "CREATE TRIGGER IF NOT EXISTS expert_device_removed AFTER UPDATE OF revoked_at ON devices WHEN NEW.revoked_at IS NOT NULL BEGIN UPDATE expert_snapshots SET revoked=1,payload=NULL WHERE issuer=OLD.id OR recipient=OLD.id; END;");
  db.exec("CREATE TABLE IF NOT EXISTS expert_cancellations (issuer TEXT NOT NULL,operation TEXT NOT NULL,sid TEXT NOT NULL,scope TEXT NOT NULL,expires INTEGER NOT NULL,PRIMARY KEY(issuer,operation))");
  const get=(q,...a)=>db.prepare(q).get(...a);
  const guard=(ok,status=403)=>{if(!ok)fail(status,'专家解读授权不可用')};
  const tickets=new Map();
  const row=id=>get('SELECT * FROM expert_snapshots WHERE id=?',String(id));
  function purge(){
    db.prepare('UPDATE expert_snapshots SET payload=NULL WHERE expires<=? AND payload IS NOT NULL').run(now());
    for(const [k,t] of tickets)if(t.end<=now())tickets.delete(k);
  }
  function permitted(issuer,sid){
    requireGrant(issuer,sid,'report.write');
    guard(get('SELECT 1 FROM devices WHERE id=? AND revoked_at IS NULL',issuer));
  }
  function recipient(code,sid){
    guard(typeof code==='string'&&/^[0-9]{8}$/.test(code),400);
    const r=get("SELECT p.device_id id FROM pairings p JOIN devices d ON d.id=p.device_id WHERE p.code_hash=? AND p.consumed_at IS NULL AND p.expires_at>? AND d.kind='viewer' AND d.revoked_at IS NULL",digest(code),now());
    guard(r&&!get("SELECT 1 FROM grants WHERE device_id=? AND student_id=? AND scope='cloud_document.read' AND revoked_at IS NULL",r.id,sid));
    return r.id;
  }
  function resolve(token,{studentId,code}){
    const source=requireDevice(token,'source').id;
    permitted(source,studentId);
    return {recipient:recipient(code,studentId),contract:2,maxExpiresAt:now()+30*60*1000};
  }
  const receipt=r=>({grantId:r.id,operationId:r.operation,scopeFingerprint:r.scope,expiresAt:r.expires,revoked:!!r.revoked});
  // Derive the allowed references from the exact selected bytes, never from
  // client-declared categories or sibling objects in the upload.
  function validateScope(objects){
    const hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
    const parse=item=>{
      guard(item.objectId===item.type,400);
      let report;
      try{report=JSON.parse(Buffer.from(item.data,'base64').toString('utf8'))}catch{guard(false,400)}
      guard(report&&report.type===item.type,400);
      if(['combined_report','learning_report'].includes(item.type)){
        const l=report.learning;
        guard(l&&hash(l.revision)&&['stage','profile','changes','daily'].includes(l.kind)&&typeof l.summary==='string'&&l.summary.trim().length>0);
        guard(Object.keys(l).every(k=>['revision','kind','summary'].includes(k)));
      }else guard(!report.learning&&!report.analysis);
      if(item.type==='learning_report'){
        guard(Object.keys(report).every(k=>['type','learning'].includes(k)));
        return report;
      }
      guard(hash(report.revision)&&Array.isArray(report.observations)&&report.observations.length);
      const ids=new Set();
      for(const r of report.observations){
        guard(r&&hash(r.source)&&hash(r.sourceHash)&&!ids.has(r.source));
        ids.add(r.source);
      }
      if(item.type==='health_synthesis')guard(ids.size>=2);
      if(item.type==='combined_report')guard(Array.isArray(report.analysis?.pairs)&&
        report.analysis.pairs.every(p=>ids.has(p.source)));
      return report;
    };
    const main=parse(objects[0]);
    if(main.type==='learning_report'){guard(objects.length===1);return}
    const sources=new Map(main.observations.map(r=>[r.source,r.sourceHash]));
    for(const item of objects.slice(1)){
      if(item.type==='original'){guard(sources.get(item.objectId)===item.sha256);continue}
      const report=parse(item);
      if(item.type==='learning_report'){
        guard(main.type==='combined_report'&&JSON.stringify(report.learning)===JSON.stringify(main.learning));
      }else{
        guard(['health_summary','combined_report','health_management_advice'].includes(main.type)&&item.type.startsWith('health_')&&
          report.revision===main.revision&&report.observations.every(r=>sources.get(r.source)===r.sourceHash));
      }
    }
  }
  function issue(token,b){
    const issuer=requireDevice(token,'source').id;
    const {studentId:sid,recipient:to,operationId:op,objects,expiresAt:expires,authorizationVersion,purpose}=b;
    guard(typeof sid==='string'&&typeof to==='string'&&typeof op==='string'&&/^[a-zA-Z0-9:_-]{8,160}$/.test(op),400);
    permitted(issuer,sid);
    guard(b.consent===true&&purpose==='expert_interpretation'&&authorizationVersion===2&&Number.isSafeInteger(expires)&&expires>now()&&expires<=now()+30*60*1000);
    guard(Array.isArray(objects)&&objects.length>0&&objects.length<=16&&objects[0]?.type!=='original',400);
    let total=0;
    const ids=new Set();
    const selected=objects.map(item=>{
      const {type,objectId,revisionId,sha256,data}=item;
      guard(types.has(type)&&typeof objectId==='string'&&/^[a-z0-9:_-]{1,160}$/i.test(objectId)&&!ids.has(objectId),400);
      ids.add(objectId);
      guard(typeof data==='string'&&typeof revisionId==='string'&&revisionId===sha256,400);
      const bytes=Buffer.from(data,'base64');
      total+=bytes.length;
      guard(bytes.length&&total<=limit&&bytes.toString('base64')===data&&digest(bytes)===sha256,400);
      return {type,objectId,revisionId,sha256};
    });
    validateScope(objects);
    const manifest=JSON.stringify({studentId:sid,recipient:to,purpose,expiresAt:expires,authorizationVersion,objects:selected});
    const hash=digest(manifest);
    guard(hash===b.scopeFingerprint,409);
    purge();
    return atomic(()=>{
      guard(!get('SELECT 1 FROM expert_cancellations WHERE issuer=? AND operation=?',issuer,op),409);
      const prev=get('SELECT * FROM expert_snapshots WHERE issuer=? AND operation=?',issuer,op);
      if(prev){guard(prev.scope===hash&&!prev.revoked&&prev.payload,409);return receipt(prev)}
      guard(recipient(b.code,sid)===to);
      requireStudentCapacity(sid,Math.ceil(total*4/3));
      const id=crypto.randomUUID();
      guard(db.prepare('UPDATE pairings SET consumed_at=? WHERE code_hash=? AND consumed_at IS NULL AND expires_at>?').run(now(),digest(b.code),now()).changes===1);
      db.prepare('INSERT INTO expert_snapshots VALUES(?,?,?,?,?,?,?,?,?,NULL)').run(id,issuer,sid,to,op,hash,manifest,JSON.stringify(objects.map(o=>o.data)),expires);
      audit(issuer,'expert.create',sid,id);
      return {grantId:id,operationId:op,scopeFingerprint:hash,expiresAt:expires,revoked:false};
    });
  }
  function owner(token,b,revoke){
    const issuer=requireDevice(token,'source').id;
    const {operationId:op,studentId:sid}=b;
    guard(typeof op==='string'&&/^[a-zA-Z0-9:_-]{8,160}$/.test(op)&&typeof sid==='string'&&sid.length<=96,400);
    purge();
    return atomic(()=>{
      const existing=get('SELECT * FROM expert_snapshots WHERE issuer=? AND operation=?',issuer,op);
      if(existing){
        guard(existing.sid===sid,404);
        if(revoke&&!existing.revoked){
          db.prepare('UPDATE expert_snapshots SET revoked=1,payload=NULL WHERE id=?').run(existing.id);
          audit(issuer,'expert.revoke',existing.sid,existing.id);
        }
        return receipt(row(existing.id));
      }
      let cancelled=get('SELECT * FROM expert_cancellations WHERE issuer=? AND operation=?',issuer,op);
      if(!cancelled&&revoke&&b.cancelUnissued===true){
        guard(/^[a-f0-9]{64}$/.test(b.scopeFingerprint||'')&&Number.isSafeInteger(b.expiresAt)&&b.expiresAt<=now()+30*60*1000,400);
        // A cancellation is restricted to this authenticated issuer and operation.
        // Reserve the operation even when the issue request has not reached the server.
        db.prepare('INSERT INTO expert_cancellations VALUES(?,?,?,?,?)').run(issuer,op,sid,b.scopeFingerprint,b.expiresAt);
        cancelled=get('SELECT * FROM expert_cancellations WHERE issuer=? AND operation=?',issuer,op);
        audit(issuer,'expert.cancel',sid,op);
      }
      guard(cancelled&&cancelled.sid===sid,404);
      return {grantId:null,operationId:op,scopeFingerprint:cancelled.scope,expiresAt:cancelled.expires,revoked:true,cancelledBeforeIssue:true};
    });
  }
  function resolveRead(viewer,id){
    const r=row(id);
    guard(r&&r.recipient===viewer&&!r.revoked&&r.expires>now()&&r.payload&&digest(r.manifest)===r.scope);
    permitted(r.issuer,r.sid);
    const m=JSON.parse(r.manifest);
    guard(m.authorizationVersion===2&&m.purpose==='expert_interpretation'&&m.recipient===viewer&&m.studentId===r.sid&&m.expiresAt===r.expires);
    return {r,m};
  }
  function read(token,action,q){
    const viewer=requireDevice(token,'viewer').id;
    purge();
    if(action==='list'){
      const grants=[];
      for(const {id} of db.prepare('SELECT id FROM expert_snapshots WHERE recipient=? AND revoked IS NULL AND expires>? ORDER BY rowid DESC').all(viewer,now())){
        try{const {r,m}=resolveRead(viewer,id);grants.push({...receipt(r),...m})}catch(e){if(e.status!==403)throw e}
      }
      return {grants};
    }
    if(action==='redeem'){
      const ticket=tickets.get(q.ticket);
      guard(ticket&&ticket.viewer===viewer&&ticket.end>now());
      tickets.delete(q.ticket);q=ticket.scope;
    }
    const {r,m}=resolveRead(viewer,q.grantId);
    guard(q.studentId===r.sid&&q.purpose===m.purpose);
    const index=m.objects.findIndex(o=>o.objectId===q.objectId&&o.revisionId===q.revisionId&&o.sha256===q.sha256&&o.type===q.type);
    guard(index>=0);
    if(action==='link'){
      const ticket=crypto.randomUUID();
      guard(tickets.size<5000,429);
      const end=Math.min(r.expires,now()+30000);
      tickets.set(ticket,{viewer,scope:{...q},end});return {ticket,expiresAt:end};
    }
    guard(['preview','download','redeem'].includes(action),400);
    const data=JSON.parse(r.payload)[index];
    guard(digest(Buffer.from(data,'base64'))===q.sha256);
    audit(viewer,'expert.'+action,r.sid,r.id);
    return {...m.objects[index],data};
  }
  purge();
  return {resolve,issue,owner,read,purge};
}
module.exports={createExpertSnapshots};
