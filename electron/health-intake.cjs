'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {indicatorSignal}=require('./health-indicators.cjs');
const {preschool}=require('./health-evidence.cjs');
const { DatabaseSync } = require('node:sqlite');
const { ageMonths } = require('./development-scoring.cjs');
const digest = b => crypto.createHash('sha256').update(b).digest('hex');
const check = (ok,status=403,code='health_access_denied') => {
  if (!ok) throw Object.assign(new Error(code),{status,code});
};
function canonical(dir){
  const missing=[];
  let current=path.resolve(dir);
  while(!fs.existsSync(current)){
    const parent=path.dirname(current);
    if(parent===current)return path.resolve(dir);
    missing.unshift(path.basename(current));current=parent;
  }
  return path.join(fs.realpathSync.native(current),...missing);
}
function checkedDirectory(root,...parts) {
  let current=root;
  for(const part of ['',...parts]){
    check(!part || (!/[<>:"/\\|?*\x00-\x1f]|[ .]$/.test(part) && !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part)),400,'invalid_health_scope');
    current=path.join(current,part);
    fs.mkdirSync(current,{recursive:true,mode:0o700});
    const stat=fs.lstatSync(current);
    check(!stat.isSymbolicLink()&&stat.isDirectory());
  }
  return current;
}
function put(file,b) {
  const tmp=file+'.'+crypto.randomUUID()+'.part';
  try {
    fs.writeFileSync(tmp,b,{flag:'wx',flush:true,mode:0o600});
    fs.renameSync(tmp,file);
  } finally {fs.rmSync(tmp,{force:true})}
}
function verifyFile(file,hash) {
  const stat=fs.lstatSync(file);
  check(stat.isFile()&&stat.nlink===1,409,'health_source_path');
  const fd=fs.openSync(file,'r'),h=crypto.createHash('sha256'),buf=Buffer.allocUnsafe(Math.min(stat.size||1,256*1024));
  try{
    for(let n;(n=fs.readSync(fd,buf,0,buf.length,null));)h.update(buf.subarray(0,n));
    check(h.digest('hex')===hash,409,'health_source_changed');
  }finally{fs.closeSync(fd)}
}
function readVerified(file,hash) {
  check(fs.existsSync(file)&&fs.lstatSync(file).isFile(),410,'health_source_missing');
  const b=fs.readFileSync(file);
  check(digest(b)===hash,409,'health_source_changed');
  return b;
}
const medical=/(?:饮食记录|运动记录|睡眠记录|作息记录|用药记录|剂量|药品名称|用法用量|复查计划|用药变化|就诊机构|就诊科室|就诊原因|检查场景|空腹状态|检查机构|就诊类型|风险提示|主诉|diet record|exercise record|sleep record|medications?|medication change|recheck plan|dosage|dose|visit reason|visit type|exam context|fasting status|chief complaint)[ \t]*[:：]|患者编号|Patient[ _-]?ID|动作观察|活动观察|行为观察|运动观察|过敏史|家族史|用药[:：]|干预措施|motor observation|activity observation|health event|medication:|allergies:|体检|体格检查|健康档案|病历|诊断|医疗|化验|检验报告|接种|健康事件|病史|医院|门诊|验光|检验科|免疫记录|住院|处方|病情|血常规|血压|身高\s*[:：]|体重\s*[:：]|视力检查|health[ _-]?(record|report|check)|check[ -]?up|medical|clinic|vaccin|height\s*:|weight\s*:|blood pressure/i;
const image=/\.(jpe?g|png|bmp|webp|tiff?)$/i;
async function inspect(file,name,b,hash,runtimeRoot) {
  const size=fs.statSync(file).size;
  const pdf=b.subarray(0,5).toString()==='%PDF-', picture=image.test(name)||b[0]===255&&b[1]===216||b.subarray(1,4).toString()==='PNG';
  if(pdf){
    const tail=Buffer.alloc(Math.min(size,512)),fd=fs.openSync(file,'r');
    try{fs.readSync(fd,tail,0,tail.length,size-tail.length)}finally{fs.closeSync(fd)}
    if(tail.includes('<!-- edu-health-output:'))return {text:'<!-- edu-health-output:pdf -->',opaque:false};
  }
  if(!pdf&&!picture){
    const format=path.extname(name).slice(1).toLowerCase();
    if(['docx','xlsx','pptx','ofd'].includes(format)){
      if(size>b.length)return {text:'',opaque:true};
      const result=await require('./project-material-extract.cjs').runDocumentWorker({path:file,size,sha256:hash},format,{timeoutMs:30000});
      // A successful text extraction cannot rule out a medical image in a container.
      const embedded=/\/(?:media|embeddings)\/|\.jpeg\b|\.png\b|\.jpg\b/i.test(b.toString('latin1'));
      return {text:format==='xlsx'?require('./health-layout.cjs').spreadsheetRows(result.text||''):result.text||'',opaque:embedded||!result.text?.trim()||!!result.truncated};
    }
    const packed=/^(?:504b0304|504b0506|504b0708|52617221|377abcaf|1f8b|d0cf11e0)/.test(b.subarray(0,4).toString('hex'));
    const text=b.subarray(0,4*1024*1024).toString('utf8');
    const unsupported=/^(zip|7z|rar|gz|tar|bz2|doc|xls|ppt|docm|pptm|xlsm|rtf|odt|ods|heic|heif|dcm)$/.test(format);
    return {text,opaque:unsupported||packed||b.includes(0)||text.includes('\uFFFD')||b.length>4*1024*1024};
  }
  const {runImageOcr,acquireExtractionSlot}=require('./project-material-extract.cjs');
  const input={path:file,size,sha256:hash,healthPages:true};
  const release=await acquireExtractionSlot();
  try{
    const result=pdf?await require('./project-material-pdf.cjs').runPdfWorker(input,{runtimeRoot,imageRunner:runImageOcr,timeoutMs:30000}):await runImageOcr(input,{});
    return {text:result.text||'',pages:result.pages||[],method:pdf?'pdf':'ocr',opaque:!result.text?.trim()||!!result.truncated};
  }finally{release()}
}
const accountFingerprint=student=>digest(JSON.stringify([student.id,student.loginId||'',student.name||'']));
const facilityKey=(facility,patient)=>digest(JSON.stringify([facility.trim().normalize('NFKC'),patient.trim().normalize('NFKC')]));
const {nameKey,profileNameKeys,dateCandidates}=require('./student-identity.cjs');
function legacyNameKeys(value){
  const words=String(value||'').normalize('NFKC').trim().toUpperCase().split(/\s+/);
  check(words.length===2&&words.every(word=>/^[A-Z]{1,40}$/.test(word)),400,'invalid_health_identity_alias');
  return [...new Set([words.join(''),[words[1],words[0]].join('')])].sort();
}
function conversationContext(text){
  if(typeof text!=='string'||!text.trimStart().startsWith('{')||text.length>4*1024*1024)return false;
  try{return JSON.parse(text.trimStart()).schema==='edu-manager.agent-conversation-submission.v1'}catch{return false}
}
function extract(text,student,origin={},mapped=()=>false) {
  if(conversationContext(text))return {reason:'conversation_context_only'};
  const plain=text.normalize('NFKC').replace(/\r\n?/g,'\n').replace(/\bDate of Birth\b/gi,'DOB')
    .replace(/(Student[ _-]?ID|学生编号|学生ID|学号|学生姓名|Student name|姓名|出生日期|医疗机构|医院名称|患者编号|病历号|Patient ID|Institution|DOB|Record date|Exam date|采样日期|检测日期|检验日期|检查日期|体检日期|检查时间)[ ]*(?:[|=]|\t+)[ \t]*/gi,'$1: ');
  const values=pattern=>Array.from(plain.matchAll(new RegExp(pattern+'[ \\t]*:[ \\t]*([^\\s,，;；]+)','gi')),m=>m[1]);
  const ids=values('(?:Student[ _-]?ID|学生编号|学生ID|学号)').map(v=>v.split('|')[0]);
  const idMarkers=plain.match(/(?:Student[ _-]?ID|学生编号|学生ID|学号)[ \t]*:?/gi)||[];
  if(ids.some(id=>![String(student.id),String(student.loginId||'')].includes(id)))return {reason:'identity_unresolved',identityConflict:true};
  if(ids.length!==idMarkers.length||ids.some(v=>!v))return {reason:'identity_unresolved'};
  const nameMarkers=plain.match(/(?:Student name|Patient name|学生姓名|姓名|^\s*Name(?=[ \t]*:))/gmi)||[];
  const names=Array.from(plain.matchAll(/(?:Student name|Patient name|学生姓名|姓名|^\s*Name)[ \t]*:[ \t]*([^\r\n;；|]+?)(?=[ \t]+(?:学生编号|学号|Student ID|出生日期|DOB|体检日期|Record date|检查日期|性别|年龄|科室|病历号|患者编号|Gender|Sex|Age)\s*:|[\r\n;；|]|$)/gmi),m=>m[1].trim());
  const birthMarkers=plain.match(/\bDOB\b|出生日期|\bBirth date\b/gi)||[];
  const dobs=Array.from(plain.matchAll(/(?:\bDOB\b|出生日期|\bBirth date\b)[ \t]*:?[ \t]*([^\r\n|;；]+?)(?=[ \t]+(?:Patient ID|Student ID|Record date|Exam date|Age|Sex|Gender|姓名|性别|年龄|体检日期|检查日期)\s*:|[\r\n|;；]|$)/gi),m=>dateCandidates(m[1].trim()));
  const registered=profileNameKeys(student);
  const alternateNames=origin.legacyAttestation&&Array.isArray(origin.legacyNameKeys)?origin.legacyNameKeys:[];
  const usedAlternate=[...new Set(names.map(nameKey).filter(n=>n!==nameKey(student.name)))];
  const profileUsed=usedAlternate.filter(n=>registered.includes(n));
  const legacyUsed=usedAlternate.filter(n=>!registered.includes(n)&&alternateNames.includes(n));
  if(usedAlternate.some(n=>!registered.includes(n)&&!alternateNames.includes(n))||
     student.birthDate&&dobs.some(c=>c.length&&!c.includes(student.birthDate)))return {reason:'identity_unresolved',identityConflict:true};
  // Ambiguous or unreadable birth dates cannot support a name match.
  if(names.length!==nameMarkers.length||dobs.length!==birthMarkers.length||dobs.some(c=>c.length!==1)||dobs.length&&!student.birthDate)return {reason:'identity_unresolved'};
  const facility=[...new Set(Array.from(plain.matchAll(/^(?:医疗机构|医院名称|Institution|Hospital)[ \t]*:[ \t]*([^|\n]{1,120})$/gmi),m=>m[1].trim()))];
  const patients=[...new Set(values('(?:患者编号|病历号|Patient ID)').map(v=>v.split('|')[0]))];
  const alias=facility.length===1&&patients.length===1?facilityKey(facility[0],patients[0]):'';
  if(patients.some(v=>!v)||(plain.match(/患者编号|病历号|Patient ID/gi)||[]).length!==values('(?:患者编号|病历号|Patient ID)').length||
     patients.length>1||facility.length>1)return {reason:'identity_unresolved'};
  const mappedIdentity=!!alias&&mapped(alias)==='matched';
  const strongIdentity=!!origin.allowIdentityEnrollment&&names.length>0&&dobs.length>0&&!!student.birthDate;
  const attestedIdentity=!!origin.legacyAttestation&&names.length>0&&!!student.birthDate;
  if(ids.length&&!ids.every(id=>[String(student.id),String(student.loginId||'')].includes(id))||alias&&mapped(alias)==='conflict')
    return {reason:'identity_unresolved',identityConflict:true};
  if(legacyUsed.length&&!(strongIdentity||mappedIdentity&&student.birthDate))return {reason:'identity_unresolved'};
  if(!ids.length&&!strongIdentity&&!attestedIdentity&&!(mappedIdentity&&student.birthDate))return {reason:'identity_unresolved'};
  const pages=origin.pages||[];
  const partial=pages.some(p=>p.method==='ocr_failed');
  // Keep global identity checks above. On partial scans a readable page must also
  // carry its own matching identity and date; never borrow either across a gap.
  const body=partial?plain.split(/(?=^\[PDF 第\d+页;)/m).map(part=>{
    const first=part.split('\n')[0];
    const owns=/(?:Student[ _-]?ID|学生编号|学生ID|学号)[ \t]*:/i.test(part)||
      /(?:Student name|Patient name|学生姓名|姓名)[ \t]*:/i.test(part)&&(
        strongIdentity&&/(?:DOB|出生日期)[ \t]*:/i.test(part)||
        !!alias&&mapped(alias)==='matched'&&/(?:患者编号|病历号|Patient ID)[ \t]*:/i.test(part)&&
        /(?:医疗机构|医院名称|Institution|Hospital)[ \t]*:/i.test(part));
    return !first.includes('ocr_failed')&&owns&&
      /(?:Record date|Exam date|采样日期|检测日期|检验日期|检查日期|体检日期|检查时间)\s*:/i.test(part)?part:part.replace(/^(\[PDF 第\d+页;[a-z+_-]+\])|[^\n]/g,(m,header)=>header||' ');
  }).join(''):plain;
  // A document identifier may link a clearer copy of a page. Neither a similar
  // filename nor the student's name can establish that relationship.
  const refs=new Set(values('(?:体检报告编号|报告编号|报告号|Report[ _-]?(?:ID|Number|No[.]?))').map(v=>v.split('|')[0]));
  const ref=refs.size===1?[...refs][0]:'';
  const reportRef=/^[A-Za-z0-9][A-Za-z0-9._/-]{5,79}$/.test(ref)&&ref!==String(student.id)&&ref!==student.loginId?
    digest(JSON.stringify([student.id,ref])):null;
  const parsed=require('./health-exams.cjs').extractExams(body,student.birthDate,origin,reportRef?{reportRef}:{});
  if(!parsed)return {reason:'unreadable'};
  return {...parsed,...(dobs.length?{verifiedBirth:student.birthDate}:{}),account:accountFingerprint(student),
    ...((!ids.length||usedAlternate.length)&&alias&&mapped(alias)==='matched'?{alias}:{}),
    ...(!ids.length&&attestedIdentity&&!strongIdentity&&!mappedIdentity?{legacyAttestation:origin.legacyAttestation,verifiedBirth:student.birthDate}:{}),
    ...(legacyUsed.length?{legacyAttestation:origin.legacyAttestation,verifiedBirth:student.birthDate,legacyNameKeys:legacyUsed}:{}),
    ...(profileUsed.length?{profileIdentityKeys:profileUsed}:{}),
    ...(!ids.length&&alias&&strongIdentity&&mapped(alias)==='unknown'?{bindingCandidate:alias}:{})};
}
function createHealthIntake({root,studentById,hostId,generation,runtimeRoot,educationRoots=()=>[],onChange=()=>{},learning=()=>null,workService=null,transferPorts=null,recoveryActors=()=>[]}) {
  root=path.resolve(root);
  function isolated(){
    check(canonical(root).toLowerCase()===root.toLowerCase(),409,'health_root_link');
    for(const dir of educationRoots().filter(Boolean)){
      const a=canonical(dir).toLowerCase()+path.sep,b=root.toLowerCase()+path.sep;
      check(!a.startsWith(b)&&!b.startsWith(a),409,'health_root_overlap');
    }
  }
  isolated();checkedDirectory(root);
  for(const suffix of ['','-wal','-shm','-journal']){
    const file=path.join(root,'health.sqlite'+suffix);
    if(fs.existsSync(file))check(fs.lstatSync(file).isFile()&&fs.statSync(file).nlink===1);
  }
  const db=new DatabaseSync(path.join(root,'health.sqlite'));
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS grants(sid TEXT,device TEXT,PRIMARY KEY(sid,device));'+
    'CREATE TABLE IF NOT EXISTS assets(id TEXT PRIMARY KEY,sid TEXT,hash TEXT,name TEXT,facts TEXT,active INTEGER DEFAULT 1,UNIQUE(sid,hash));'+
    'CREATE TABLE IF NOT EXISTS ops(k TEXT PRIMARY KEY,sid TEXT,hash TEXT,meta TEXT); CREATE TABLE IF NOT EXISTS heads(sid TEXT PRIMARY KEY,revision TEXT);');
  db.exec('CREATE TABLE IF NOT EXISTS health_report_refresh(sid TEXT,type TEXT,revision TEXT,checked INTEGER,PRIMARY KEY(sid,type))');
  db.exec('CREATE TABLE IF NOT EXISTS consultations(sid TEXT,op TEXT,entry TEXT,PRIMARY KEY(sid,op))');
  db.exec('CREATE TABLE IF NOT EXISTS health_quarantine(sid TEXT,id TEXT,PRIMARY KEY(sid,id))');
  db.exec("CREATE TABLE IF NOT EXISTS health_receiving(k TEXT PRIMARY KEY,sid TEXT,hash TEXT,meta TEXT,attempt INTEGER DEFAULT 0,due INTEGER DEFAULT 0);"+
    "CREATE TABLE IF NOT EXISTS health_permission_epochs(sid TEXT,device TEXT,epoch INTEGER NOT NULL,PRIMARY KEY(sid,device));"+
    "CREATE INDEX IF NOT EXISTS health_pending_ops ON ops(json_extract(meta,'$.archiveStatus'),json_extract(meta,'$.local'))");
  db.exec('CREATE TABLE IF NOT EXISTS education_media_scope(scope TEXT PRIMARY KEY)');
  db.exec('CREATE INDEX IF NOT EXISTS health_ops_hash ON ops(hash);CREATE INDEX IF NOT EXISTS health_asset_hash ON assets(hash)');
  db.exec('CREATE TABLE IF NOT EXISTS health_retired(sid TEXT,asset TEXT,PRIMARY KEY(sid,asset))');
  const one=(q,...p)=>db.prepare(q).get(...p);
  db.exec('CREATE TABLE IF NOT EXISTS fact_seals(asset TEXT PRIMARY KEY,seal TEXT NOT NULL)');
  db.exec('CREATE TABLE IF NOT EXISTS health_patient_map(k TEXT PRIMARY KEY,sid TEXT,owner TEXT,issued INTEGER)');
  db.exec('CREATE TABLE IF NOT EXISTS health_legacy_attestations(sid TEXT,hash TEXT,snapshot TEXT,owner TEXT,issued INTEGER,PRIMARY KEY(sid,hash,snapshot))');
  if(!db.prepare('PRAGMA table_info(health_legacy_attestations)').all().some(c=>c.name==='name_keys'))
    db.exec("ALTER TABLE health_legacy_attestations ADD COLUMN name_keys TEXT NOT NULL DEFAULT '[]'");
  const mappingOwner=s=>digest(JSON.stringify([accountFingerprint(s),s.birthDate||'']));
  function resolveFacts(text,s,origin){
    return extract(text,s,origin,k=>{
      const row=one('SELECT * FROM health_patient_map WHERE k=?',k);
      return !row?'unknown':row.sid===String(s.id)&&row.owner===mappingOwner(s)?'matched':'conflict';
    });
  }
  function bindVerifiedPatient(s,facts){
    if(!facts.bindingCandidate)return;
    const k=facts.bindingCandidate;
    check(facts.verifiedBirth===s.birthDate&&!!s.birthDate,409,'health_identity_changed');
    const existing=one('SELECT * FROM health_patient_map WHERE k=?',k);
    check(!existing||existing.sid===String(s.id)&&existing.owner===mappingOwner(s),409,'health_identity_changed');
    if(!existing)db.prepare('INSERT INTO health_patient_map VALUES(?,?,?,?)').run(k,s.id,mappingOwner(s),Date.now());
    facts.alias=k;
    delete facts.bindingCandidate;
  }
  function designatedReceipt(r){
    return r.declaredHealth&&(r.designated===true||r.designated===undefined&&['host','admin','device','student_session','teacher','windows_teacher'].includes(r.source));
  }
  function archiveOnlyFacts(student,facts,reason=facts?.reason){
    return {archiveOnly:true,account:accountFingerprint(student),reason:reason==='unreadable'?'unreadable':'indicator_unresolved',
      digestionStatus:reason==='unreadable'?'unreadable':'indicator_unresolved'};
  }
  function mayArchiveOriginal(r,facts){
    return designatedReceipt(r)&&!facts?.identityConflict&&!['conversation_context_only','generated_output','identity_conflict'].includes(facts?.reason);
  }
  function scheduleIdentityRecovery(sid){
    const s=active(sid);
    const bindings=db.prepare('SELECT k FROM health_patient_map WHERE sid=? AND owner=? ORDER BY k').all(sid,mappingOwner(s));
    const sources=db.prepare('SELECT hash,snapshot,name_keys FROM health_legacy_attestations WHERE sid=? AND owner=? ORDER BY hash,snapshot').all(sid,mappingOwner(s))
      .map(({hash,snapshot,name_keys})=>name_keys==='[]'?{hash,snapshot}:{hash,snapshot,name_keys});
    const basis=[mappingOwner(s),profileNameKeys(s),bindings.map(x=>x.k),sources];
    const proof=digest(JSON.stringify(['identity-v7',...basis]));
    const priorProof=digest(JSON.stringify(['identity-v6',...basis]));
    for(const row of db.prepare("SELECT k,hash,meta FROM ops WHERE sid=? AND json_extract(meta,'$.archiveStatus')='held' AND json_extract(meta,'$.reason') IN ('identity_unresolved','awaiting_receipt','unreadable','date_unresolved','identity_conflict') AND json_extract(meta,'$.declaredHealth')=1").all(sid)){
      const r=JSON.parse(row.meta);
      const designated=designatedReceipt(r);
      if(!designated){
        // Direct-archive policy does not change historical import identity. Cancel only
        // the duplicate job created by the first v7 build for this same proof.
        db.prepare("UPDATE health_work SET status='cancelled',reason='scope_changed',dirty=1 WHERE sid=? AND kind='ocr' AND target=? AND status IN ('queued','deferred')").run(sid,'held-'+row.k+'-'+proof);
      }
      if(r.owner===accountFingerprint(s)&&r.stage&&!r.heldCopyChecked){
        const copy=heldCopy(sid,row.k,r,row.hash);
        if(copy){r.heldCopyChecked=true;db.prepare('UPDATE ops SET meta=? WHERE k=? AND meta=?').run(JSON.stringify(r),row.k,row.meta)}
      }
      if(r.owner===accountFingerprint(s)&&(!r.birth||r.birth===s.birthDate||designatedReceipt(r))&&(r.local||recoveryActor(sid,row.k,r))&&!one("SELECT 1 FROM health_work WHERE sid=? AND kind='ocr' AND (target=? OR target LIKE ?) AND status IN ('queued','running','deferred')",sid,'held-'+row.k,'held-'+row.k+'-%'))work.schedule(sid,'ocr','held-'+row.k+'-'+(designated?proof:priorProof));
    }
    for(const row of db.prepare("SELECT a.id FROM assets a WHERE sid=? AND json_extract(facts,'$.archiveOnly')=1 AND (active=1 OR EXISTS(SELECT 1 FROM health_quarantine q WHERE q.sid=a.sid AND q.id=a.id))").all(sid)){
      if(!one("SELECT 1 FROM health_work WHERE sid=? AND kind='ocr' AND target LIKE ? AND status IN ('queued','running','deferred')",sid,'archived-'+row.id+'-%'))
        work.schedule(sid,'ocr','archived-'+row.id+'-'+proof);
    }
  }
  function seal(row){return digest(JSON.stringify([row.sid,row.id,row.hash,row.facts]))}
  const spaces=require('./health-space.cjs').createSpaces({db,root,ports:transferPorts,active,checkedDirectory,freeze,files:{flush:sid=>files.flush(sid)}});
  const folder=spaces.folder;
  const relocating=new Set();
  function enabled(sid){
    check(!relocating.has(sid),409,'transfer_busy');
    let ready;
    try{ready=spaces.available(sid)}catch{check(false,409,'health_location_offline')}
    check(ready,403,'health_paused');
  }
  function active(sid){
    isolated();const s=studentById(sid);
    check(s&&String(s.id)===sid&&!s.archived&&s.status!=='archived'&&sid.length>0&&sid.length<=150);
    check(!/^(?:\.{1,2}|.*[. ])$|[\\/:*?"<>|\x00-\x1f]/.test(sid),400,'invalid_health_scope');
    return s;
  }
  function access(sid,a){
    const student=active(sid);enabled(sid);
    check(a&&(a.type==='admin'||a.type==='student_session'&&String(a.studentId)===sid||
      a.type==='device'&&(['teacher','windows_teacher'].includes(a.deviceRole)?(!a.allowedStudentIds||a.allowedStudentIds.map(String).includes(sid))&&one('SELECT 1 FROM grants WHERE sid=? AND device=?',sid,a.deviceId):
        a.terminalMode==='personal'&&a.boundStudentId===sid)));
    return student;
  }
  function key(a,sid,op){
    const identity=[generation(),sid,a.type,a.deviceId||''];
    const legacy=digest(JSON.stringify([...identity,a.sessionId||'',op]));
    if(a.type!=='student_session'||!a.deviceId)return legacy;
    // Only the durable receipt survives sign-in. Authorization is live on every read.
    if(one('SELECT 1 FROM ops WHERE k=? UNION ALL SELECT 1 FROM health_receiving WHERE k=? LIMIT 1',legacy,legacy))return legacy;
    return digest(JSON.stringify(['student-receipt-v2',...identity,op]));
  }
  function permissionEpoch(sid,a){
    return a.type==='device'&&['windows_teacher','teacher'].includes(a.deviceRole)?
      one('SELECT epoch FROM health_permission_epochs WHERE sid=? AND device=?',sid,a.deviceId)?.epoch||0:0;
  }
  function freeze(sid,actor){
    const student=active(sid);
    return digest(JSON.stringify([key(actor,sid,'freeze'),actor.sessionId||'',accountFingerprint(student),student.birthDate||'',permissionEpoch(sid,actor),spaces.binding(sid).version]));
  }
  function recoveryActor(sid,k,r){
    if(r.local)return {type:'admin'};
    if(r.admissionGeneration&&r.admissionGeneration!==generation())return null;
    for(const actor of recoveryActors(sid,r.actorRef)){
      try{
        access(sid,actor);
        if(key(actor,sid,r.op)===k&&(r.epoch===undefined||r.epoch===permissionEpoch(sid,actor)))return actor;
      }catch{/* Revoked or changed scopes cannot resume. */}
    }
    return null;
  }
  function namesStillValid(s,facts){
    return !facts?.profileIdentityKeys?.some(key=>!profileNameKeys(s).includes(key));
  }
  function quarantineFile(row){return path.join(checkedDirectory(root,'quarantine',row.sid,row.id),row.name)}
  function fileFor(row){
    check(/^[a-f0-9]{64}$/.test(row.id)&&row.name===path.basename(row.name)&&!/[\\/:]|[. ]$/.test(row.name),409,'health_source_path');
    if(one('SELECT 1 FROM health_quarantine WHERE sid=? AND id=?',row.sid,row.id)){const isolated=quarantineFile(row);if(regular(isolated))return isolated}
    return spaces.original(row.sid,row.id,row.hash)||path.join(folder(row.sid,'raw',row.id),row.name);
  }
  function regular(file){
    try{const s=fs.lstatSync(file);check(s.isFile()&&s.nlink===1,409,'health_file_link');return true}
    catch(e){if(e.code==='ENOENT')return false;throw e}
  }
  const linkedPending=new Set(),educationClear=new Map();
  const verifiedFiles=new Map(),warming=new Map();
  let closed=false,migrationPaused=false;
  function stamp(stat,hash){
    check(stat.isFile()&&Number(stat.nlink)===1,409,'health_source_path');
    return [hash,stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join(':');
  }
  function warm(sid,force=false){
    active(sid);enabled(sid);
    const binding=freeze(sid,{type:'admin'});
    const request=binding+(force?':strict':':display');
    if(warming.has(request))return warming.get(request);
    const rows=db.prepare('SELECT sid,id,name,hash FROM assets WHERE sid=? AND active=1 ORDER BY id').all(sid);
    const task=(async()=>{
      const stamps=new Map();
      for(const row of rows){
        check(!closed,409,'cancelled');
        const file=fileFor(row);
        const before=stamp(await fs.promises.lstat(file,{bigint:true}),row.hash);
        if(force||verifiedFiles.get(file)!==before){
          const hash=crypto.createHash('sha256');
          for await(const chunk of fs.createReadStream(file,{highWaterMark:256*1024}))hash.update(chunk);
          check(hash.digest('hex')===row.hash&&stamp(await fs.promises.lstat(file,{bigint:true}),row.hash)===before,409,'health_source_changed');
          verifiedFiles.set(file,before);
          if(verifiedFiles.size>4096)verifiedFiles.delete(verifiedFiles.keys().next().value);
        }
        stamps.set(file,before);
      }
      check(!closed&&binding===freeze(sid,{type:'admin'}),409,'health_revision_changed');
      return stamps;
    })().finally(()=>warming.delete(request));
    warming.set(request,task);
    return task;
  }
  let maintenanceCursor='',intakeCursor='',intakeJobsReconciled=false;
  const legacyKnowledge=require('./health-legacy-knowledge.cjs');
  db.exec('CREATE TABLE IF NOT EXISTS health_legacy_source_status(sid TEXT,sha TEXT,detail TEXT,PRIMARY KEY(sid,sha));'+
    'CREATE TABLE IF NOT EXISTS health_external_heads(sid TEXT PRIMARY KEY,root TEXT,owner TEXT,snapshot TEXT,at INTEGER);'+
    'CREATE TABLE IF NOT EXISTS health_legacy_digests(sid TEXT,sha TEXT,owner TEXT,snapshot TEXT,detail TEXT,seal TEXT,PRIMARY KEY(sid,sha));');
  function digestDetail(sid,sha,owner,snapshot){
    const row=one('SELECT * FROM health_legacy_digests WHERE sid=? AND sha=? AND owner=? AND snapshot=?',sid,sha,owner,snapshot);
    if(row&&row.seal===digest(JSON.stringify([sid,sha,owner,snapshot,row.detail])))return JSON.parse(row.detail);
  }
  function legacyStatuses(sid,student,legacy,verified){
    if(!legacy)return;
    const owner=mappingOwner(student),sourceStates=[];
    for(const item of verified){
      const name=path.basename(item.name).normalize('NFKC').toLowerCase();
      const summaries=legacy.pages.filter(p=>p.topic==='Summaries'&&(p.archive===item.snapshot||legacy.externalSnapshot===p.archive)&&
        (p.links.some(l=>l.sha256===item.hash)||p.markdown.normalize('NFKC').toLowerCase().includes(name)));
      const points=legacy.trends.flatMap(s=>s.points.filter(p=>p.links.some(l=>l.sha256===item.hash&&l.origin==='legacy')));
      const prior=digestDetail(sid,item.hash,owner,item.snapshot);
      const detail={sha:item.hash,receipt:item.receipt,name:item.name,snapshot:item.snapshot,ownership:item.blocked||prior?.outcome==='conflict'?'conflict':item.attested?'confirmed':'unresolved',
        originalHash:'verified',verification:item.activeSource?'original_evidence':item.blocked||prior?.outcome==='conflict'?'conflict':'independent_pending',
        digestion:summaries.length||points.length?'existing':prior?.outcome||'pending',summaries:summaries.map(p=>({id:p.id,title:p.title,status:p.status})),trendPoints:points.length};
      if(prior){detail.digestPage='legacy/digest/'+item.hash;
        const markdown=prior.markdown;
        legacy.pages.push({id:detail.digestPage,signature:digest(markdown),archive:item.snapshot,
          path:'Summaries/edu-manager-digest-'+item.hash+'.md',title:path.basename(item.name),topic:'Summaries',
          status:'needs-review',legacy:true,derived:true,authorized:false,created:'',updated:prior.at,date:null,
          links:[{name:item.name,receipt:item.receipt,sha256:item.hash,attested:item.attested,blocked:item.blocked}],related:[],body:markdown,markdown});
      }
      sourceStates.push(detail);
    }
    legacy.sourceStates=sourceStates;
    legacy.version=digest(JSON.stringify([legacy.version,sourceStates,legacy.pages.filter(p=>p.derived).map(p=>p.signature)]));
  }
  function reconcileLegacy(sid,legacy){
    db.prepare('DELETE FROM health_legacy_source_status WHERE sid=?').run(sid);
    const save=db.prepare('INSERT OR REPLACE INTO health_legacy_source_status VALUES(?,?,?)');
    for(const state of legacy?.sourceStates||[]){
      save.run(sid,state.sha,JSON.stringify(state));
      if(spaces.mount(sid)&&state.ownership==='confirmed'&&state.digestion==='pending'&&state.verification==='independent_pending')
        work.schedule(sid,'ocr','legacy-digest-'+state.sha);
    }
  }
  async function digestLegacy(sid,sha,guard){
    const s=active(sid),owner=mappingOwner(s);
    const hit=one('SELECT detail FROM health_legacy_source_status WHERE sid=? AND sha=?',sid,sha);
    check(hit,410,'cancelled');
    const state=JSON.parse(hit.detail);
    check(state.ownership==='confirmed'&&state.originalHash==='verified'&&spaces.mount(sid),409,'cancelled');
    if(state.digestion!=='pending')return;
    const file=spaces.original(sid,null,sha),bytes=readVerified(file,sha);
    let origin=await inspect(file,path.basename(state.name),bytes,sha,runtimeRoot).catch(()=>({text:'',opaque:true}));
    if((origin.opaque||!origin.text?.trim())&&image.test(state.name)){
      const native=await require('./project-material-extract.cjs').runImageOcr({path:file,size:bytes.length,sha256:sha,healthPages:true},{forceNative:true}).catch(()=>null);
      if(native?.text?.trim())origin={...native,opaque:false,method:'native-ocr'};
    }
    guard();check(mappingOwner(active(sid))===owner,409,'cancelled');readVerified(file,sha);
    const attestation=one('SELECT name_keys FROM health_legacy_attestations WHERE sid=? AND hash=? AND snapshot=? AND owner=?',sid,sha,state.snapshot,owner);
    check(attestation,409,'cancelled');
    const facts=resolveFacts(origin.text||'',s,{...origin,legacyAttestation:state.snapshot,legacyNameKeys:JSON.parse(attestation.name_keys)});
    const conflict=!!facts.identityConflict||facts.reason==='identity_conflict';
    const readable=!conflict&&!!origin.text?.trim();
    const outcome=conflict?'conflict':readable?'extracted':'unreadable';
    const at=new Date().toISOString();
    const safeText=readable?origin.text.slice(0,24000).replace(/\x00/g,''):'';
    const markdown=['<!-- edu-health-output:legacy-digest -->','# '+path.basename(state.name),'',
      '原件清单归属已确认 / Ownership attested','SHA-256 '+sha,'来源 / Source: '+state.name,
      '独立原件核验 / Independent verification: '+(conflict?'identity conflict':'pending'),
      '自动消化 / Automatic digest: '+outcome,'时间 / Date: '+at,'',
      '## 原件识别文本 / Extracted source text','',
      readable?'以下为原件机器识别文本，仅供追溯。未经独立身份及字段核验的内容不计入健康指标或学前评估。':'原件保留。识别失败或存在身份冲突，自动隔离本次内容。',
      '',safeText].join('\n');
    const detail=JSON.stringify({outcome,at,markdown});
    db.prepare('INSERT OR REPLACE INTO health_legacy_digests VALUES(?,?,?,?,?,?)').run(sid,sha,owner,state.snapshot,detail,digest(JSON.stringify([sid,sha,owner,state.snapshot,detail])));
    // Normal original recovery remains the only route to independent observations.
    if(!conflict&&state.receipt&&one("SELECT 1 FROM ops WHERE sid=? AND k=? AND json_extract(meta,'$.archiveStatus')='held'",sid,state.receipt)){
      try{await recoverHeld(sid,state.receipt,guard)}catch{/* The digest and independent verification are separate. */}
    }
    publish(sid);
  }
  function legacyContext(sid,student,records){
    const home=folder(sid);
    if(!fs.existsSync(path.join(home,'history','legacy')))return null;
    const authorized=new Set(db.prepare('SELECT DISTINCT snapshot FROM health_legacy_attestations WHERE sid=? AND owner=?').all(sid,mappingOwner(student)).map(r=>r.snapshot));
    const sourceRows=db.prepare("SELECT h.name,h.hash,json_extract(h.detail,'$.legacySnapshot') AS snapshot,o.k,o.meta FROM health_history h JOIN ops o ON o.sid=h.sid AND o.hash=h.hash AND json_extract(o.meta,'$.op')=json_extract(h.detail,'$.op') WHERE h.sid=? AND json_extract(h.detail,'$.legacySnapshot') IS NOT NULL").all(sid);
    const verified=[],activeSources=new Set(records.map(r=>r.assetId||r.source));
    for(const row of sourceRows){
      const meta=JSON.parse(row.meta);
      try{
        let receipt=row.k,activeSource=false;
        if(meta.archiveStatus==='held')verifyFile(spaces.original(sid,null,row.hash)||stagedPath(row.k,meta),row.hash);
        else if(['archived','reused'].includes(meta.archiveStatus)&&meta.assetId){
          const asset=one('SELECT * FROM assets WHERE sid=? AND id=?',sid,meta.assetId);
          check(asset);verifyFile(fileFor(asset),row.hash);receipt=meta.assetId;
          activeSource=activeSources.has(asset.id);
        }else continue;
        const blocked=!!meta.facts?.identityConflict||!!(meta.assetId&&(one('SELECT 1 FROM health_quarantine WHERE sid=? AND id=?',sid,meta.assetId)||one('SELECT 1 FROM health_retired WHERE sid=? AND asset=?',sid,meta.assetId)));
        const attested=!blocked&&!!one('SELECT 1 FROM health_legacy_attestations WHERE sid=? AND hash=? AND snapshot=? AND owner=?',sid,row.hash,row.snapshot,mappingOwner(student));
        verified.push({name:row.name,hash:row.hash,snapshot:row.snapshot,receipt,attested:!blocked&&(attested||activeSource),
          activeSource:!blocked&&activeSource,blocked});
      }catch{/* A broken link is shown as unresolved and cannot support derived report evidence. */}
    }
    for(const snapshot of new Set(sourceRows.map(r=>r.snapshot))){
      const expected=new Set(sourceRows.filter(r=>r.snapshot===snapshot).map(r=>r.hash));
      const accepted=new Set(verified.filter(r=>r.snapshot===snapshot&&r.activeSource).map(r=>r.hash));
      if(expected.size&&expected.size===accepted.size)authorized.add(snapshot);
    }
    const historicalHashes=new Set(db.prepare("SELECT DISTINCT hash FROM health_history WHERE sid=? AND json_extract(detail,'$.legacySnapshot') IS NOT NULL").all(sid).map(r=>r.hash));
    const mount=spaces.mount(sid);
    const selected=mount&&one('SELECT snapshot FROM health_external_heads WHERE sid=? AND root=? AND owner=?',sid,mount.root,mappingOwner(student))?.snapshot;
    const mappings=verified.slice();
    if(selected){
      // Exact original bytes and ownership carry over; the new external
      // snapshot is not itself an identity attestation.
      for(const r of verified)mappings.push({...r,snapshot:selected});
      for(const r of records){
        const asset=one('SELECT name FROM assets WHERE sid=? AND id=?',sid,r.assetId||r.source);
        if(asset&&r.sha256&&!mappings.some(m=>m.snapshot===selected&&m.hash===r.sha256))
          mappings.push({name:asset.name,hash:r.sha256,snapshot:selected,receipt:r.assetId||r.source,attested:true,activeSource:true});
      }
      const names=new Map();
      for(const original of db.prepare('SELECT rel,sha FROM health_vault_originals WHERE sid=?').all(sid)){
        const name=path.basename(original.rel).normalize('NFKC').toLowerCase();
        if(!names.has(name))names.set(name,new Set());
        names.get(name).add(original.sha);
      }
      for(const item of mappings.filter(m=>m.snapshot===selected))
        if((names.get(path.basename(item.name).normalize('NFKC').toLowerCase())?.size||0)>1){item.attested=false;item.blocked=true}
      if(mappings.some(m=>m.snapshot===selected&&m.attested))authorized.add(selected);
    }
    const legacy=legacyKnowledge.load(home,records,mappings,authorized,historicalHashes,selected);
    if(legacy&&selected)legacy.externalSnapshot=selected;
    legacyStatuses(sid,student,legacy,verified);return legacy;
  }
  const files=require('./health-publication.cjs').publicationFiles({db,folder,spaces,regular,put,digest,check});
  const wiki=require('./health-wiki.cjs').createWiki({db,folder,...files});
  const work=require('./health-work.cjs').createHealthWork({db,service:workService,publish,repair,notify:onChange,learning,generation});
  const library=require('./health-library.cjs').createLibrary({db,active,spaces,fileFor,stagedPath,inspect,runtimeRoot,work});
  function guardedPublish(sid,operation=null){
    const job=work.schedule(sid,'publish',crypto.randomUUID());
    const view=publish(sid,operation);
    work.complete(job);
    return view;
  }
  function publish(sid,operation=null){
    active(sid);enabled(sid);
    const previous=one('SELECT revision FROM heads WHERE sid=?',sid)?.revision;
    const result=files.run(sid,()=>compile(sid,operation));
    if((!operation||['maintenance','overview'].includes(operation.type))&&result.revision!==previous)try{onChange(sid,result.revision)}catch{}
    return result;
  }
  // A lookup cannot activate a new reading, change identity or write raw evidence into the cache.
  function backfillText(student,view,assets,filter,coverage){
    const Q=require('./health-wiki-query.cjs'),C=require('./health-wiki-compiler.cjs');
    const start=performance.now(),found=[],seen=new Set();
    let used=0,limited=false;
    const candidates=view.records.filter(r=>r.canRestore&&r.date&&r.date>=filter.from&&(!filter.to||r.date<=filter.to))
      .sort((a,b)=>b.date.localeCompare(a.date));
    for(const r of candidates){
      const id=r.assetId||r.source;
      if(seen.has(id))continue;
      if(seen.size>=3||performance.now()-start>=250){limited=true;break}
      const asset=assets.get(id);
      if(!asset||!/\.(txt|csv|md|tsv)$/i.test(asset.name)){limited=true;continue}
      const file=fileFor(asset),stat=fs.lstatSync(file);
      check(stat.isFile()&&stat.nlink===1,409,'health_source_path');
      if(stat.size>256*1024||used+stat.size>512*1024){limited=true;continue}
      seen.add(id);used+=stat.size;
      const text=readVerified(file,asset.hash).toString('utf8');
      if(/[\u0000\uFFFD\f]|<!-- edu-health-output:/.test(text))continue;
      if(performance.now()-start>=250){limited=true;break}
      const facts=resolveFacts(text,student,{method:'text',lookupOnly:true});
      if(performance.now()-start>=250){limited=true;break}
      if(!facts.fields||facts.account!==accountFingerprint(student))continue;
      for(const block of facts.exams||[facts]){
        const linked=candidates.find(x=>(x.assetId||x.source)===id&&x.date===block.date);
        if(!linked)continue;
        if(block.notes?.length>=256)limited=true;
        // Only explicit labelled statements. Never fill missing numeric values from text search.
        found.push({...linked,fields:{},event:'',notes:block.notes||[]});
      }
    }
    const selected=Q.select(found,filter);
    const scan={files:seen.size,bytes:used,limited};
    if(!selected.rows.length)return {found:false,revision:view.revision,coverage,scan,reason:'no_match'};
    const rows=selected.rows.map(r=>C.project(r,filter.keys));
    return {found:true,revision:view.revision,scan,coverage:{total:selected.total,shown:rows.length,missing:selected.missing.map(Q.name)},
      detail:{id:'',title:filter.keys.map(Q.name).join(' · '),body:rows.map(C.describe).join('\n\n'),status:'needs-review',
        sources:rows.map(p=>({source:p.source,path:p.path,sha256:p.ref.sha256,date:p.ref.date,notes:p.ref.notes}))}};
  }
  function compile(sid,operation){
    const student=active(sid);
    const rows=db.prepare('SELECT * FROM assets WHERE sid=? AND active=1 ORDER BY id').all(sid);
    const lookup=['page','query'].includes(operation?.type);
    const records=rows.flatMap(r=>{
      check(one('SELECT seal FROM fact_seals WHERE asset=?',r.id)?.seal===seal(r),409,'health_facts_changed');
      if(!lookup){
        const file=fileFor(r);
        if(operation?.stamps)check(operation.stamps.get(file)===stamp(fs.lstatSync(file,{bigint:true}),r.hash),409,'health_revision_changed');
        else verifyFile(file,r.hash);
      }
      const facts=JSON.parse(r.facts);
      if(facts.archiveOnly)return [];
      const {account,exams,alias,verifiedBirth,legacyAttestation,legacyNameKeys:usedNames,profileIdentityKeys:_profileIdentityKeys,...evidence}=facts;
      const attestation=legacyAttestation&&one('SELECT name_keys FROM health_legacy_attestations WHERE sid=? AND hash=? AND snapshot=? AND owner=?',sid,r.hash,legacyAttestation,mappingOwner(student));
      if(!namesStillValid(student,facts)||(verifiedBirth&&verifiedBirth!==student.birthDate)||
         (alias&&!one('SELECT 1 FROM health_patient_map WHERE sid=? AND k=? AND owner=?',sid,alias,mappingOwner(student)))||
         (legacyAttestation&&(!attestation||usedNames?.some(name=>!JSON.parse(attestation.name_keys).includes(name))))){
        check(!lookup&&operation?.type!=='consultation',409,'health_identity_changed');
        db.prepare('UPDATE assets SET active=0 WHERE sid=? AND id=?').run(sid,r.id);
        db.prepare('INSERT OR IGNORE INTO health_quarantine VALUES(?,?)').run(sid,r.id);
        for(const {sid:owner,grant} of api.activeGrants())if(owner===sid&&(!grant.sourceIds||grant.sourceIds.includes(r.id)))
          api.markRevocation(sid,grant.operationId,false);
        work.invalidate(sid);
        return [];
      }
      return (exams||[evidence]).map(block=>{
        const source=exams?digest(JSON.stringify([r.id,'exam',block.date])):r.id;
        const birth=student.birthDate;
        const months=birth&&Number.isFinite(Date.parse(birth))&&new Date(birth).toISOString().slice(0,10)===birth?ageMonths(birth,block.date):null;
        return {source,sha256:r.hash,relativePath:'raw/'+r.id+'/'+r.name,...block,months,canRestore:account===accountFingerprint(student),
          ...(exams?{assetId:r.id,pages:facts.pages}:{})};
      });
    });
    const groups=new Map();
    for(const r of records)for(const [field,v] of Object.entries(r.fields)){
      const k=r.date+'-'+field;
      if(!groups.has(k))groups.set(k,new Set());
      groups.get(k).add(v.value);
    }
    for(const r of records)for(const [field,v] of Object.entries(r.fields))v.conflict=groups.get(r.date+'-'+field).size>1;
    let legacy=null,legacyUnavailable=false;
    try{legacy=legacyContext(sid,student,records)}catch{legacyUnavailable=true}
    require('./health-issue-reconciliation.cjs').resolveIssues(records,legacy);
    const revision=digest(JSON.stringify(['health-wiki-v1',sid,student.birthDate||null,records,
      ...(legacy?[legacy.version]:legacyUnavailable?['historical_snapshot_unavailable']:[])]));
    const view={studentId:sid,revision,records};
    Object.defineProperty(view,'legacy',{value:legacy});
    const learningRecords=legacy?records.concat(legacy.trends.flatMap(s=>s.points.filter(p=>p.valid&&p.eligible&&p.origin!=='original').map(p=>({date:p.date,event:'Historical derived reading',fields:{}})))):records;
    Object.defineProperty(view,'learningRecords',{value:learningRecords});
    if(lookup){
      check(operation.revision===revision&&one('SELECT revision FROM heads WHERE sid=?',sid)?.revision===revision,409,'health_revision_changed');
      const assets=new Map(rows.map(r=>[r.id,r])),verified=new Set();
      const verify=r=>{
        const id=r.assetId||r.source;
        if(verified.has(id))return;
        const asset=assets.get(id);
        check(asset&&asset.hash===r.sha256,409,'health_facts_changed');
        verifyFile(fileFor(asset),asset.hash);verified.add(id);
      };
      if(operation.type==='page'&&String(operation.id).startsWith('legacy/')){
        const page=legacy?.pages.find(p=>p.id===operation.id);
        check(page,410,'health_source_missing');
        const change=legacy.writebacks.find(u=>u.base.id===page.id);
        const writeback=change?wiki.lookup(view,{type:'page',id:change.id},verify):null;
        if(writeback)check(writeback.overlayOf===page.id&&writeback.legacyBase.sha256===page.signature,409,'health_revision_changed');
        return {...legacyKnowledge.detail(page),...(writeback?{writeback}: {})};
      }
      if(operation.type==='page'&&typeof operation.id==='string'&&operation.id.startsWith('Queries/topic-')){
        let lesson=null;
        try{lesson=learning(sid,undefined,records)}catch{}
        check(work.linked(view,lesson,true),409,'health_revision_changed');
      }
      return wiki.lookup(view,operation,verify,(filter,coverage)=>operation.wikiFirst?{found:false,revision,coverage,reason:'no_match'}:backfillText(student,view,assets,filter,coverage));
    }
    let lesson=null;
    if(learningRecords.length||legacy?.authorized.length||operation?.type==='consultation')try{lesson=learning(sid,undefined,learningRecords)}catch{/* A missing education source cannot block a private archive. */}
    Object.defineProperty(view,'lesson',{value:lesson});
    if(operation?.type==='consultation'){
      check(!one('SELECT 1 FROM health_changes WHERE sid=?',sid)&&
        one('SELECT revision FROM heads WHERE sid=?',sid)?.revision===revision,409,'health_not_published');
      view.semantic=work.linked(view,lesson,true);
      return view;
    }
    reconcileLegacy(sid,legacy);
    library.reconcile(view);
    view.semantic=work.linked(view,lesson);
    view.preschool=preschool(records,view.semantic);
    if(operation?.revision&&operation.revision!==revision)throw Error('健康证据版本已更新，请刷新。');
    const compiled=wiki.publish(student,view,operation?.type==='maintenance');
    // The private semantic cache has its own learning fingerprint. Do not persist
    // learning excerpts in the health-only current.json or general knowledge stores.
    const payload=JSON.stringify({studentId:sid,revision,records,preschool:view.preschool});
    const overlays=new Map(compiled.index.pages.filter(p=>p.overlayOf).map(p=>[p.overlayOf,p]));
    view.wiki={...compiled.index,annualReviews:require('./health-synthesis-annual.cjs').extractAnnualReviews([...(legacy?.pages||[]),...compiled.synthesis]),legacyPages:legacy?.pages.filter(p=>p.topic!=='Documents').map(p=>{
      const writeback=overlays.get(p.id);
      return {...legacyKnowledge.descriptor(p),...(writeback?{writeback:{id:writeback.id,signature:writeback.signature,
        status:writeback.status,dates:writeback.updateDates,count:writeback.sources.length}}: {})};
    })||[],
      legacyDocuments:legacy?.pages.filter(p=>p.topic==='Documents').map(legacyKnowledge.descriptor)||[],
      legacyQuality:legacy?.quality,legacyUnavailable};
    const outputs=folder(sid,'outputs');
    const summary=path.join(outputs,'health_summary.md');
    const hasSummary=regular(summary);
    if(hasSummary)check(fs.readFileSync(summary,'utf8').startsWith('<!-- edu-health-output:health_summary -->'),409,'health_output_collision');
    const reports=require('./health-analysis.cjs').reports(view,lesson,null,['health_summary','combined_report','health_events','health_management_advice']);
    Object.defineProperty(view,'publishedReports',{value:reports.filter(r=>r.type!=='health_events')});
    const combined=path.join(outputs,'combined_report.md');
    if(regular(combined))check(fs.readFileSync(combined,'utf8').startsWith('<!-- edu-health-output:combined_report -->'),409,'health_output_collision');
    for(const [type,file] of [['health_summary',summary],['combined_report',combined],['health_events',path.join(outputs,'health_events.md')],['health_management_advice',path.join(outputs,'health_management_advice.md')]]){
      const report=reports.find(r=>r.type===type);
      if(report){
        const data=require('./health-report-document.cjs').markdown(report);
        const versionDir=folder(sid,'outputs','versions',type,report.revisionId);
        if(!regular(path.join(versionDir,'report.json')))files.put(path.join(versionDir,'report.json'),report.content);
        if(!regular(path.join(versionDir,'report.md')))files.put(path.join(versionDir,'report.md'),data);
        if(!fs.existsSync(file)||fs.readFileSync(file,'utf8')!==data)files.put(file,data);
        const html=path.join(outputs,type+'.html'),renderer=require('./health-report-document.cjs');
        const rendered=renderer.render(report,view,'zh',lesson?.period);
        if(regular(html))check(fs.readFileSync(html,'utf8').startsWith('<!doctype html><!-- edu-health-output:'+type+' -->'),409,'health_output_collision');
        files.put(html,rendered);
        if(!regular(path.join(versionDir,'report.html')))files.put(path.join(versionDir,'report.html'),rendered);
        if(!regular(path.join(versionDir,'report.en.html')))files.put(path.join(versionDir,'report.en.html'),renderer.render(report,view,'en',lesson?.period));
        if(spaces.mount(sid))for(const [ext,content] of [['md',data],['html',rendered],['en.html',renderer.render(report,view,'en',lesson?.period)]])
          require('./health-vault-mirror.cjs').output({sid,spaces,files,regular,check},type+'.'+ext,content);
      }else{
        if(regular(file))check(fs.readFileSync(file,'utf8').startsWith('<!-- edu-health-output:'+type+' -->'),409,'health_output_collision');
        files.remove(file);
        const html=path.join(outputs,type+'.html');if(regular(html)&&fs.readFileSync(html,'utf8').includes('<!-- edu-health-output:'+type+' -->'))files.remove(html);
        if(spaces.mount(sid))for(const ext of ['md','html','en.html'])
          require('./health-vault-mirror.cjs').output({sid,spaces,files,regular,check},type+'.'+ext,null);
      }
    }
    const now=Date.now(),month=new Date(now).toISOString().slice(0,7);
    const reportRefresh={};
    for(const type of ['combined_report','health_management_advice']){
      const report=reports.find(r=>r.type===type),previous=one('SELECT * FROM health_report_refresh WHERE sid=? AND type=?',sid,type);
      if(!report){db.prepare('DELETE FROM health_report_refresh WHERE sid=? AND type=?').run(sid,type);continue}
      const checked=!previous||previous.revision!==report.revisionId||new Date(previous.checked).toISOString().slice(0,7)!==month?now:previous.checked;
      if(checked!==previous?.checked)db.prepare('INSERT OR REPLACE INTO health_report_refresh VALUES(?,?,?,?)').run(sid,type,report.revisionId,checked);
      reportRefresh[type]={checked,revision:report.revisionId};
    }
    view.reportRefresh=reportRefresh;
    if(spaces.mount(sid))require('./health-vault-mirror.cjs').wiki({sid,spaces,files,regular,check,db,view,legacy});
    const current=path.join(folder(sid,'wiki'),'current.json');
    regular(current);regular(path.join(folder(sid,'wiki'),'events.jsonl'));
    if(one('SELECT revision FROM heads WHERE sid=?',sid)?.revision!==revision||!fs.existsSync(current)||fs.readFileSync(current,'utf8')!==payload){
      files.put(current,payload);
      files.append(path.join(folder(sid,'wiki'),'events.jsonl'),JSON.stringify({revision,at:Date.now(),action:'publish'})+'\n',{mode:0o600});
      db.prepare('INSERT OR REPLACE INTO heads VALUES(?,?)').run(sid,revision);
    }
    return view;
  }
  function assetIndicator(records,asset){
    const states=records.filter(r=>(r.assetId||r.source)===asset).map(indicator);
    return !states.length||states.every(s=>s==='none')?'none':states.every(s=>s==='published')?'published':'partial';
  }
  function indicator(record){
    if(!record?.date)return 'none';
    const values=Object.values(record.fields||{});
    if(!values.some(v=>!v.conflict))return 'none';
    return record.issues?.length||values.some(x=>x.conflict)?'partial':'published';
  }
  function stagedPath(k,r){
    check(/^[a-f0-9]{64}$/.test(k)&&(!r.stage||/^[a-f0-9-]{36}\.[a-z0-9]{1,8}$/i.test(r.stage)),409,'invalid_health_stage');
    return path.join(checkedDirectory(root,'controlled'),r.stage||k+'.input');
  }
  // Keep the private staging file authoritative. An independently verified copy in
  // the student's health home is visible to the host and outside raw/wiki/outputs.
  function heldCopy(sid,k,r,hash){
    if(!r.declaredHealth||r.archiveStatus!=='held'||r.name!==path.basename(r.name)||/[\\/:]|[. ]$/.test(r.name))return null;
    try{
      const staged=stagedPath(k,r),kind=r.heldFolderKind||(r.facts?.identityConflict?'身份冲突原件':'待归属原件'),dir=folder(sid,kind,k);
      const file=path.join(dir,r.name);
      if(!regular(file)){
        verifyFile(staged,hash);
        const tmp=file+'.'+crypto.randomUUID()+'.part';
        try{
          fs.copyFileSync(staged,tmp,fs.constants.COPYFILE_EXCL);
          verifyFile(tmp,hash);
          fs.renameSync(tmp,file);
        }finally{fs.rmSync(tmp,{force:true})}
      }
      verifyFile(file,hash);
      r.heldFolderKind=kind;
      return file;
    }catch{return null}
  }
  function clearHeldCopy(sid,k,r,hash){
    if(r.name!==path.basename(r.name)||/[\\/:]|[. ]$/.test(r.name))return;
    try{
      const dir=folder(sid,r.heldFolderKind||'待归属原件',k),file=path.join(dir,r.name);
      if(regular(file)){verifyFile(file,hash);fs.unlinkSync(file)}
      if(!fs.readdirSync(dir).length)fs.rmdirSync(dir);
    }catch{/* A changed or offline copy must never be silently deleted. */}
  }
  function finish(row,a) {
    const {sid,hash,k}=row; access(sid,a);
    const r=JSON.parse(row.meta);
    check(r.archiveStatus!=='retired',410,'health_withdrawn');
    check(key(a,sid,r.op)===k&&(r.epoch===undefined||r.epoch===permissionEpoch(sid,a)),409,'health_scope_changed');
    if(r.owner)
      check(r.owner===accountFingerprint(active(sid))&&r.birth===(active(sid).birthDate||''),409,'student_changed');
    let job,indicatorStatus='none';
    if(r.assetId&&one('SELECT 1 FROM health_quarantine WHERE sid=? AND id=?',sid,r.assetId)){
      const asset=one('SELECT * FROM assets WHERE sid=? AND id=?',sid,r.assetId);
      check(asset,410,'health_source_missing');readVerified(fileFor(asset),hash);
      return {ok:true,status:'received_verified',receiptStatus:'received_verified',archiveStatus:'held',digestionStatus:'identity_conflict',indicatorStatus:'none',reason:JSON.parse(asset.facts).identityConflict?'identity_conflict':'identity_unresolved',
        studentId:sid,targetId:sid,targetType:'student',uploadId:r.op,receiptId:r.op,clientRequestId:r.op,
        hostId:hostId(),dataGeneration:generation(),size:r.size,sha256:hash,receipt:{size:r.size,sha256:hash},folder:null};
    }
    const staged=stagedPath(k,r);
    const wasHeld=r.archiveStatus==='held'||r.heldCopyChecked;
    if(r.archiveStatus==='held'){
      verifyFile(staged,hash);
      if(!r.heldCopyChecked&&heldCopy(sid,k,r,hash)){r.heldCopyChecked=true;db.prepare('UPDATE ops SET meta=? WHERE k=?').run(JSON.stringify(r),k)}
      // A remote operation advances only with a live receipt actor or a host-
      // reconstructed actor whose device, scope, operation key and epoch still match.
      if(r.recovered&&namesStillValid(active(sid),r.recovered.facts)&&(!r.recovered.facts.alias||one('SELECT 1 FROM health_patient_map WHERE sid=? AND k=? AND owner=?',sid,r.recovered.facts.alias,mappingOwner(active(sid))))&&r.owner===accountFingerprint(active(sid))&&r.birth===(active(sid).birthDate||'')&&
        r.recovered.seal===digest(JSON.stringify([hash,sid,r.recovered.facts]))&&key(a,sid,r.op)===k){
        r.assetId=digest(JSON.stringify([sid,'health',hash]));
        r.archiveStatus='pending';r.facts=r.recovered.facts;r.reason=r.facts.reason;delete r.recovered;
        db.prepare('UPDATE ops SET meta=? WHERE k=?').run(JSON.stringify(r),k);
      }
    }
    if(r.archiveStatus==='held'&&one("SELECT 1 FROM health_work WHERE sid=? AND kind='ocr' AND (target=? OR target LIKE ?) AND status IN ('queued','running','deferred')",sid,'held-'+k,'held-'+k+'-%'))indicatorStatus='pending';
    if(r.archiveStatus!=='held'){
      const existing=one('SELECT * FROM assets WHERE id=? AND sid=?',r.assetId,sid);
      check(!existing||existing.active,410,'health_withdrawn');
      const f=fileFor(existing||{sid,id:r.assetId,name:r.name});
      if(r.archiveStatus==='pending'){
        if(!namesStillValid(active(sid),r.facts)||r.facts.alias&&!one('SELECT 1 FROM health_patient_map WHERE sid=? AND k=? AND owner=?',sid,r.facts.alias,mappingOwner(active(sid)))){
          if(!regular(staged)){
            verifyFile(f,hash);
            fs.copyFileSync(f,staged,fs.constants.COPYFILE_EXCL);
          }
          verifyFile(staged,hash);
          r.archiveStatus='held';r.reason='identity_unresolved';r.assetId=null;r.facts={reason:r.reason};
          row.meta=JSON.stringify(r);
          db.prepare('UPDATE ops SET meta=? WHERE k=?').run(row.meta,k);
          return finish(row,a);
        }
        if(!regular(f)){
          const tmp=f+'.'+k+'.part';
          if(regular(tmp)){
            try{verifyFile(tmp,hash)}catch{
              verifyFile(staged,hash);
              fs.unlinkSync(tmp);
            }
          }
          if(!regular(tmp)){
            verifyFile(staged,hash);
            fs.copyFileSync(staged,tmp,fs.constants.COPYFILE_EXCL);
          }
          verifyFile(tmp,hash);
          const fd=fs.openSync(tmp,'r+');
          try{fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
          fs.renameSync(tmp,f);
        }
        verifyFile(f,hash);
        db.exec('BEGIN IMMEDIATE');
        try{
          if(!existing)db.prepare('INSERT INTO assets(id,sid,hash,name,facts) VALUES(?,?,?,?,?)').run(r.assetId,sid,hash,r.name,JSON.stringify(r.facts));
          if(!existing){
            const row=one('SELECT * FROM assets WHERE id=?',r.assetId);
            db.prepare('INSERT INTO fact_seals VALUES(?,?)').run(r.assetId,seal(row));
          }
          if(existing&&JSON.parse(existing.facts).archiveOnly&&!r.facts.archiveOnly){
            const next=JSON.stringify(r.facts);
            check(one('SELECT seal FROM fact_seals WHERE asset=?',existing.id)?.seal===seal(existing),409,'health_facts_changed');
            db.prepare('UPDATE assets SET facts=? WHERE sid=? AND id=?').run(next,sid,existing.id);
            db.prepare('INSERT OR REPLACE INTO fact_seals VALUES(?,?)').run(existing.id,seal({...existing,facts:next}));
            db.prepare("UPDATE ops SET meta=json_set(meta,'$.reason',?) WHERE sid=? AND json_extract(meta,'$.assetId')=?").run(r.facts.reason,sid,existing.id);
            work.invalidate(sid);
          }
          if(!existing&&r.facts.pages?.some(p=>p.method==='ocr_failed'))work.schedule(sid,'ocr',r.assetId);
          job=work.schedule(sid,'publish',k);
          r.archivedFolder=folder(sid,'raw');
          r.archivedAt=Date.now();
          r.archiveStatus=existing?'reused':'archived';
          delete r.facts;
          db.prepare('UPDATE ops SET meta=? WHERE k=?').run(JSON.stringify(r),k);
          db.exec('COMMIT');
        }catch(e){db.exec('ROLLBACK');throw e}
      }else {check(existing,410);verifyFile(f,hash)}
      if(wasHeld)clearHeldCopy(sid,k,r,hash);
      scheduleIdentityRecovery(sid);
      try{if(regular(staged))fs.rmSync(staged)}catch{/* A duplicate staged copy does not invalidate the verified raw file. */}
      try{
        const view=publish(sid);
        indicatorStatus=assetIndicator(view.records,r.assetId);
        work.complete(job);
      }catch{
        // The original and its receipt committed together. Only retry publication.
        indicatorStatus='pending';
        if(!job)work.schedule(sid,'publish',k);
      }
    }
    const local=a.type==='admin';
    const currentAsset=r.assetId&&one('SELECT facts FROM assets WHERE sid=? AND id=?',sid,r.assetId);
    const currentFacts=currentAsset?JSON.parse(currentAsset.facts):r.facts;
    const digestionStatus=r.archiveStatus==='held'?(currentFacts?.identityConflict?'identity_conflict':'indicator_unresolved'):
      currentFacts?.archiveOnly?(one("SELECT 1 FROM health_work WHERE sid=? AND target LIKE ? AND status IN ('queued','running','deferred')",sid,'archived-'+r.assetId+'-%')?'pending':currentFacts.digestionStatus):
      indicatorStatus==='partial'?'partial':indicatorStatus==='pending'?'pending':'completed';
    if(digestionStatus==='pending'&&currentFacts?.archiveOnly)indicatorStatus='pending';
    return {ok:true,status:'received_verified',receiptStatus:'received_verified',archiveStatus:r.archiveStatus,digestionStatus,indicatorStatus,reason:currentFacts?.reason||r.reason,
      studentId:sid,targetId:sid,targetType:'student',uploadId:r.op,receiptId:r.op,clientRequestId:r.op,
      hostId:hostId(),dataGeneration:generation(),size:r.size,sha256:hash,receipt:{size:r.size,sha256:hash},
      folder:r.assetId?(local?r.archivedFolder||folder(sid,'raw'):sid+'/健康/raw'):null,
      ...(r.archiveStatus==='held'&&r.heldCopyChecked?{heldFolder:local?folder(sid,r.heldFolderKind||'待归属原件',k):sid+'/健康/'+(r.heldFolderKind||'待归属原件')}:{}),...local?{assetId:r.assetId,source:r.source,filename:r.name}:{}};
  }
  const queues=new Map();
  function serial(sid,run){
    const task=(queues.get(sid)||Promise.resolve()).then(run);
    const tail=task.catch(()=>{}).finally(()=>{if(queues.get(sid)===tail)queues.delete(sid)});
    queues.set(sid,tail);
    // Resolve only after releasing this operation's queue slot.
    return task.finally(()=>tail);
  }
  let cursor=0,mirrorCursor='',receivingCursor=0;
  function resumeOne(){
    const pending=one("SELECT DISTINCT sid FROM health_changes WHERE sid>? ORDER BY sid LIMIT 1",mirrorCursor);
    mirrorCursor=pending?.sid||'';
    if(pending&&(!workService||workService.ready(pending.sid,'publish')))try{active(pending.sid);enabled(pending.sid);files.flush(pending.sid);onChange(pending.sid,null)}catch{}
    const row=one("SELECT rowid,* FROM ops WHERE rowid>? AND json_extract(meta,'$.local')=1 AND json_extract(meta,'$.archiveStatus')='pending' ORDER BY rowid LIMIT 1",cursor);
    cursor=row?.rowid||0;
    if(row&&!queues.has(row.sid)&&api.healthAvailable(row.sid)&&(!workService||workService.ready(row.sid,'publish'))){
      const meta=JSON.parse(row.meta);
      if((meta.recoveryAttempts||0)<3&&(!meta.retryAfter||meta.retryAfter<=Date.now())){
        try{finish(row,{type:'admin'})}catch{
          meta.recoveryAttempts=(meta.recoveryAttempts||0)+1;
          meta.retryAfter=Date.now()+(meta.recoveryAttempts===1?15000:60000);
          db.prepare('UPDATE ops SET meta=? WHERE k=? AND meta=?').run(JSON.stringify(meta),row.k,row.meta);
        }
      }
    }
    const next=one("SELECT rowid,* FROM health_receiving WHERE sid NOT IN (SELECT sid FROM health_bindings WHERE enabled=0) AND json_extract(meta,'$.local')=1 AND attempt<3 AND due<=? ORDER BY (rowid<=?),rowid LIMIT 1",Date.now(),receivingCursor);
    receivingCursor=next?.rowid||0;
    if(next&&!queues.has(next.sid)&&api.healthAvailable(next.sid)&&(!workService||workService.ready(next.sid,'ocr'))){
      db.prepare('UPDATE health_receiving SET attempt=attempt+1,due=? WHERE k=?').run(Date.now()+(next.attempt?60000:15000),next.k);
      void serial(next.sid,()=>resumeInspection(next,()=>({type:'admin'}))).catch(()=>{});
    }
  }
  async function resumeInspection(row,actor){
    const m=JSON.parse(row.meta),a=actor(),student=active(row.sid);
    check(a&&key(a,row.sid,m.op)===row.k&&m.epoch===permissionEpoch(row.sid,a)&&
      accountFingerprint(student)===m.owner&&(student.birthDate||'')===m.birth,409,'health_scope_changed');
    const file=stagedPath(row.k,m);
    verifyFile(file,row.hash);
    const bytes=Buffer.alloc(Math.min(m.size,/\.(docx|xlsx|pptx|ofd)$/i.test(m.name)?16*1024*1024:4*1024*1024+1));
    const fd=fs.openSync(file,'r');
    try{check(fs.readSync(fd,bytes,0,bytes.length,0)===bytes.length,409,'health_source_changed')}
    finally{fs.closeSync(fd)}
    const spool={file,bytes,size:m.size,hash:row.hash,retained:true};
    try{return await processOne({sid:row.sid,actor,bytes,spool,resuming:true,op:m.op,name:m.name,source:m.source,health:m.health,domain:m.domain})}
    finally{if(!spool.retained)fs.rmSync(file,{force:true})}
  }
  function privateSignal(hash,name,text){
    return medical.test(name)||medical.test(text)||indicatorSignal(text)||/health event|体 检|身 高|体 重/i.test(text)||
      !!one('SELECT 1 FROM assets a WHERE hash=? AND NOT EXISTS (SELECT 1 FROM health_retired r WHERE r.asset=a.id AND r.sid=a.sid)',hash)||
      !!one("SELECT 1 FROM ops WHERE hash=? AND json_extract(meta,'$.archiveStatus')='held'",hash);
  }
  async function processOne({sid,actor,op,name,bytes,health=false,source='host',project=false,spool,domain='auto',resuming=false,frozen}){
    const student=project?null:active(sid),a=actor();
    check(a&&op&&op.length<=180&&Buffer.isBuffer(bytes)&&bytes.length,400,'invalid_upload');
    if(frozen)check(freeze(sid,a)===frozen,409,'health_scope_changed');
    const hash=spool?.hash||digest(bytes),k=key(a,sid,op);
    const prior=one('SELECT * FROM ops WHERE k=?',k);
    if(prior){check(!project,409);check(prior.hash===hash,409,'upload_id_content_conflict');return finish(prior,a)}
    const pending=one('SELECT * FROM health_receiving WHERE k=?',k);
    if(pending&&!resuming){
      const frozen=JSON.parse(pending.meta);
      check(!project&&pending.hash===hash&&!!frozen.health===!!health&&frozen.domain===domain,409,'upload_id_content_conflict');
      return resumeInspection(pending,actor);
    }
    const epoch=permissionEpoch(sid,a);
    const ext=path.extname(name).toLowerCase();
    const stage=checkedDirectory(root,'controlled');
    const temp=spool?.file||path.join(stage,crypto.randomUUID()+(/^\.[a-z0-9]{1,8}$/.test(ext)?ext:'.bin'));
    let result,retained=false;
    try{
      if(!spool)put(temp,bytes);
      if(!project){
        if(health)access(sid,a);
        if(!resuming){
          const state={op,source,receivedAt:Date.now(),name:path.basename(name),size:spool?.size||bytes.length,health,domain,epoch,
            stage:path.basename(temp),owner:accountFingerprint(student),birth:student.birthDate||'',local:a.type==='admin'};
          db.prepare('INSERT INTO health_receiving(k,sid,hash,meta) VALUES(?,?,?,?)').run(k,sid,hash,JSON.stringify(state));
        }
        retained=true;
        if(spool)spool.retained=true;
      }
      try{result=await inspect(temp,name,bytes,hash,runtimeRoot)}
      catch(error){result={text:'',opaque:true,retryable:!['unsupported_encryption','unsupported','extraction_limit','invalid_document'].includes(error.code)}}
      const {text,opaque}=result;
      const known=one('SELECT 1 FROM assets a WHERE hash=? AND NOT EXISTS (SELECT 1 FROM health_retired r WHERE r.asset=a.id AND r.sid=a.sid)',hash);
      const generated=/<!--\s*edu-health-|^pageId:|^sourceAssetIdsAndVersions:/mi.test(text);
      const healthSignal=health||generated||privateSignal(hash,name,text);
      // Unclassified media cannot be cleared by a generic file name.
      const media=/^\.(?:mp3|mp4|m4a|mov|wav|avi|mkv|webm|ogg|aac|flac)$/i.test(ext)&&
        (/^(?:ID3|RIFF|OggS|fLaC)/.test(bytes.subarray(0,4).toString())||bytes.subarray(4,8).toString()==='ftyp'||['1a45dfa3','fffb','fff1','fff9'].some(x=>bytes.subarray(0,4).toString('hex').startsWith(x)));
      const mediaName=/^\.(?:mp3|mp4|m4a|mov|wav|avi|mkv|webm|ogg|aac|flac)$/i.test(ext);
      const unresolved=(mediaName?(!media||domain!=='education'):opaque)||result.pages?.some(p=>p.method==='ocr_failed');
      const current=actor();
      check(current&&current.sessionId===a.sessionId&&key(current,sid,op)===k);
      if(!healthSignal&&!unresolved){
        if(media&&!project&&domain==='education')
          db.prepare('INSERT OR IGNORE INTO education_media_scope VALUES(?)').run(digest(JSON.stringify([generation(),sid,accountFingerprint(student),hash])));
        if(!project)db.prepare('DELETE FROM health_receiving WHERE k=?').run(k);
        retained=false;
        if(spool)spool.retained=false;
        return null;
      }
      check(!project,422,'health_requires_student_target');
      const live=access(sid,current);
      check(epoch===permissionEpoch(sid,current),409,'health_scope_changed');
      check(live.loginId===student.loginId&&live.name===student.name&&live.birthDate===student.birthDate,409,'student_changed');
      check(!generated,422,'generated_output');
      const facts=opaque||mediaName?{reason:'unreadable'}:resolveFacts(text,live,{...result,allowIdentityEnrollment:!!health||domain==='health'||current.type==='admin'&&source==='history'});
      if(facts.fields&&(image.test(name)||ext==='.pdf')&&!(facts.exams||[facts]).some(f=>f.date&&(f.event||f.notes?.length||Object.keys(f.fields).length||f.issues?.some(i=>i.key)))){
        if(facts.reason!=='date_unresolved')facts.reason='unreadable';
        delete facts.fields;
      }
      const designated=domain==='health'&&!['history','bound_folder','smart_inbox','filesystem_discovery','education_batch'].includes(source);
      const archiveOnly=!facts.fields&&mayArchiveOriginal({declaredHealth:!!health||domain==='health',designated},facts);
      const storedFacts=archiveOnly?archiveOnlyFacts(live,facts):designated&&facts.identityConflict?{...facts,reason:'identity_conflict'}:facts;
      const assetId=facts.fields||archiveOnly?digest(JSON.stringify([sid,'health',hash])):null;
      const safe=path.basename(name).replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(-100);
      const meta={op,receivedAt:pending?JSON.parse(pending.meta).receivedAt||Date.now():Date.now(),size:spool?.size||bytes.length,source,assetId,declaredHealth:!!health||domain==='health',name:/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)|[ .]$/i.test(safe)?'original.bin':safe||'original.bin',
        archiveStatus:assetId?'pending':'held',reason:storedFacts.reason,facts:storedFacts,designated};
      meta.stage=path.basename(temp);meta.epoch=epoch;
      const retry=!assetId&&facts.reason==='unreadable'&&(image.test(name)||ext==='.pdf')&&
        (result.retryable||result.pages?.some(p=>p.method==='ocr_failed'));
      Object.assign(meta,{owner:accountFingerprint(live),birth:live.birthDate||'',local:current.type==='admin',admissionGeneration:generation(),
        actorRef:{type:current.type,deviceId:current.deviceId,deviceRole:current.deviceRole,studentId:current.studentId,sessionId:current.sessionId}});
      db.exec('BEGIN IMMEDIATE');
      try{
        if(facts.fields)bindVerifiedPatient(live,facts);
        db.prepare('INSERT INTO ops VALUES(?,?,?,?)').run(k,sid,hash,JSON.stringify(meta));
        db.prepare('DELETE FROM health_receiving WHERE k=?').run(k);
        if(retry)work.schedule(sid,'ocr','held-'+k);
        db.exec('COMMIT');
        retained=true;
        if(spool)spool.retained=true;
      }catch(e){db.exec('ROLLBACK');throw e}
      if(!assetId||known||archiveOnly)try{onChange(sid,null)}catch{}
      return finish({k,sid,hash,meta:JSON.stringify(meta)},current);
    }catch(e){
      // Denied requests and generated output are never accepted for a later retry.
      if(retained&&[403,422].includes(e.status)&&!one('SELECT 1 FROM ops WHERE k=?',k)){
        db.prepare('DELETE FROM health_receiving WHERE k=?').run(k);
        retained=false;
        if(spool)spool.retained=false;
      }
      throw e;
    }finally{if(!retained&&!spool)fs.rmSync(temp,{force:true})}
  }
  async function recoverHeld(sid,k,guard){
    const row=one('SELECT * FROM ops WHERE k=? AND sid=?',k,sid);
    check(row,410,'cancelled');
    const r=JSON.parse(row.meta),student=active(sid);
    const actor=recoveryActor(sid,k,r);
    const mayEnroll=!!actor&&r.declaredHealth;
    if(!actor)return;
    check(r.owner===accountFingerprint(student)&&(r.birth===(student.birthDate||'')||mayEnroll&&(!r.birth&&!!student.birthDate||designatedReceipt(r))),409,'cancelled');
    if(r.recovered&&!namesStillValid(student,r.recovered.facts)){delete r.recovered;r.reason='identity_unresolved';row.meta=JSON.stringify(r);db.prepare('UPDATE ops SET meta=? WHERE k=?').run(row.meta,k)}
    if(r.archiveStatus!=='held'||r.recovered){
      if(actor){
        const liveActor=recoveryActor(sid,k,r);
        if(!liveActor)return;
        const receipt=finish(row,liveActor);
        if(receipt.assetId&&['archived','reused'].includes(receipt.archiveStatus)&&transfers){
          db.prepare("UPDATE health_history SET asset=?,detail=json_set(detail,'$.status',?) WHERE sid=? AND hash=? AND json_extract(detail,'$.op')=?")
            .run(receipt.assetId,receipt.archiveStatus,sid,row.hash,r.op);
        }
      }
      return;
    }
    const control=checkedDirectory(root,'controlled'),file=stagedPath(k,r);
    const bytes=readVerified(file,row.hash);
    const temp=path.join(control,crypto.randomUUID()+path.extname(r.name));
    try{
      put(temp,bytes);
      let origin;
      try{origin=await inspect(temp,r.name,bytes,row.hash,runtimeRoot)}catch{origin={opaque:true,text:''}}
      guard();
      const live=active(sid);
      check(recoveryActor(sid,k,r)&&r.owner===accountFingerprint(live)&&live.birthDate===student.birthDate&&
        JSON.stringify(profileNameKeys(live))===JSON.stringify(profileNameKeys(student))&&
        one('SELECT meta FROM ops WHERE k=?',k)?.meta===row.meta,409,'cancelled');
      readVerified(file,row.hash);
      check(!origin.text.includes('<!-- edu-health-output:'),409,'cancelled');
      const confirmed=r.source==='history'&&one('SELECT snapshot,name_keys FROM health_legacy_attestations WHERE sid=? AND hash=? AND owner=? ORDER BY issued DESC LIMIT 1',sid,row.hash,mappingOwner(live));
      const factsOrigin={...origin,allowIdentityEnrollment:mayEnroll,...(confirmed?{legacyAttestation:confirmed.snapshot,legacyNameKeys:JSON.parse(confirmed.name_keys)}:{})};
      let facts=origin.opaque?{reason:'unreadable'}:resolveFacts(origin.text,live,factsOrigin);
      const hasDatedEvidence=f=>!!f.fields&&(f.exams||[f]).some(b=>b.date&&(Object.keys(b.fields).length||b.notes?.length||b.event));
      if(!hasDatedEvidence(facts)&&!facts.identityConflict&&image.test(r.name)){
        // A second local OCR engine reconstructs rows from word boxes. Legacy
        // portal recognition additionally requires the hash-bound attestation.
        const native=await require('./project-material-extract.cjs').runImageOcr({path:temp,size:bytes.length,sha256:row.hash,healthPages:true},{forceNative:true}).catch(()=>null);
        guard();
        check(live.birthDate===active(sid).birthDate&&one('SELECT meta FROM ops WHERE k=?',k)?.meta===row.meta,409,'cancelled');
        const portal=confirmed&&native&&require('./health-portal.cjs').portalReport(native.geometryRows,live);
        if(portal){
          const readings=require('./health-indicators.cjs').extractIndicators(portal.evidence.map(x=>x.text).join('\n'),portal.date,{method:'ocr',specimen:portal.contextQuote,regions:portal.evidence.map(x=>({page:1,method:'ocr',line:x.line,quote:x.quote,confidence:'limited'}))});
          facts={...readings,date:portal.date,dateBasis:portal.dateBasis,dateQuote:portal.dateQuote,identityQuote:portal.identityQuote,event:portal.contextQuote,eventLocation:{page:1,line:portal.contextLine,method:'ocr',quote:portal.contextQuote},notes:[],pages:[],reason:readings.issues.length||!Object.keys(readings.fields).length?'partial':'ok',account:accountFingerprint(live),verifiedBirth:live.birthDate,legacyAttestation:confirmed.snapshot};
        }else if(native?.geometryRows?.length){
          const candidate=resolveFacts(native.geometryRows.join('\n'),live,{...factsOrigin,method:'ocr',pages:[]});
          if(candidate.fields&&(candidate.exams||[candidate]).some(f=>f.date&&(Object.keys(f.fields).length||f.notes?.length||f.event)))facts=candidate;
        }
      }
      if(!hasDatedEvidence(facts)){
        // A selected destination authorizes original storage. It does not turn uncertain OCR into evidence.
        if(mayArchiveOriginal(r,facts)&&!(r.facts?.identityConflict&&!facts.fields))facts=archiveOnlyFacts(live,facts);
        else{
          if(r.facts?.identityConflict&&!facts.fields)facts={...facts,identityConflict:true};
          r.reason=facts.identityConflict&&designatedReceipt(r)?'identity_conflict':facts.reason;r.facts=facts;db.prepare('UPDATE ops SET meta=? WHERE k=?').run(JSON.stringify(r),k);
          throw Object.assign(Error('identity_unresolved'),{code:'health_source_changed'});
        }
      }
      db.exec('BEGIN IMMEDIATE');
      try{
        if(facts.fields)bindVerifiedPatient(live,facts);
        if(mayEnroll)r.birth=live.birthDate||'';
        r.recovered={facts,seal:digest(JSON.stringify([row.hash,sid,facts]))};
        r.reason='awaiting_receipt';
        row.meta=JSON.stringify(r);
        db.prepare('UPDATE ops SET meta=? WHERE k=?').run(row.meta,k);
        db.exec('COMMIT');
      }catch(e){db.exec('ROLLBACK');throw e}
      if(actor){
        const liveActor=recoveryActor(sid,k,r);
        if(!liveActor)return;
        const receipt=finish(row,liveActor);
        if(receipt.assetId&&['archived','reused'].includes(receipt.archiveStatus)&&transfers){
          db.prepare("UPDATE health_history SET asset=?,detail=json_set(detail,'$.status',?) WHERE sid=? AND hash=? AND json_extract(detail,'$.op')=?")
            .run(receipt.assetId,receipt.archiveStatus,sid,row.hash,r.op);
        }
      }
    }finally{fs.rmSync(temp,{force:true})}
  }
  async function recoverArchived(sid,id,guard){
    const row=one('SELECT * FROM assets a WHERE sid=? AND id=? AND (active=1 OR EXISTS(SELECT 1 FROM health_quarantine q WHERE q.sid=a.sid AND q.id=a.id))',sid,id);
    if(!row)return;
    const before=JSON.parse(row.facts);
    if(!before.archiveOnly)return;
    const student=active(sid),profile=JSON.stringify(profileNameKeys(student));
    check(before.account===accountFingerprint(student)&&one('SELECT seal FROM fact_seals WHERE asset=?',id)?.seal===seal(row),409,'health_facts_changed');
    const receipts=db.prepare("SELECT k,meta FROM ops WHERE sid=? AND json_extract(meta,'$.assetId')=? AND json_extract(meta,'$.archiveStatus') IN ('archived','reused')").all(sid,id);
    const authorized=()=>receipts.filter(({k,meta})=>{
      const r=JSON.parse(meta);
      return designatedReceipt(r)&&r.owner===accountFingerprint(active(sid))&&recoveryActor(sid,k,r);
    });
    if(!authorized().length)return;
    const file=fileFor(row),bytes=readVerified(file,row.hash);
    let origin;
    try{origin=await inspect(file,row.name,bytes,row.hash,runtimeRoot)}catch{origin={opaque:true,text:''}}
    guard();
    const live=active(sid);
    check(authorized().length&&live.birthDate===student.birthDate&&JSON.stringify(profileNameKeys(live))===profile&&
      one('SELECT facts FROM assets WHERE sid=? AND id=? AND active=?',sid,id,row.active)?.facts===row.facts,409,'cancelled');
    verifyFile(file,row.hash);
    let facts=origin.opaque?{reason:'unreadable'}:resolveFacts(origin.text,live,{...origin,allowIdentityEnrollment:true});
    const usable=f=>!!f.fields&&(f.exams||[f]).some(b=>b.date&&(Object.keys(b.fields).length||b.notes?.length||b.event||b.issues?.some(i=>i.key)));
    if(!usable(facts)&&!facts.identityConflict&&image.test(row.name)){
      const native=await require('./project-material-extract.cjs').runImageOcr({path:file,size:bytes.length,sha256:row.hash,healthPages:true},{forceNative:true}).catch(()=>null);
      guard();
      check(authorized().length&&active(sid).birthDate===student.birthDate&&JSON.stringify(profileNameKeys(active(sid)))===profile&&
        one('SELECT facts FROM assets WHERE sid=? AND id=? AND active=?',sid,id,row.active)?.facts===row.facts,409,'cancelled');
      verifyFile(file,row.hash);
      if(native?.geometryRows?.length){
        const candidate=resolveFacts(native.geometryRows.join('\n'),live,{method:'ocr',allowIdentityEnrollment:true});
        if(usable(candidate))facts=candidate;
      }
    }
    const hasEvidence=usable(facts);
    const conflict=!!facts.identityConflict;
    if(!row.active&&!hasEvidence)return; // A previously established conflict is not cleared by a failed OCR attempt.
    const nextFacts=hasEvidence?facts:conflict?{...before,identityConflict:true,reason:'identity_conflict',digestionStatus:'identity_conflict'}:archiveOnlyFacts(live,facts);
    let isolatedFile,restoredFile;
    if(conflict){
      isolatedFile=quarantineFile(row);
      if(!regular(isolatedFile))put(isolatedFile,bytes);
      verifyFile(isolatedFile,row.hash);
    }else if(!row.active&&hasEvidence){
      restoredFile=spaces.original(sid,id,row.hash)||path.join(folder(sid,'raw',id),row.name);
      if(!regular(restoredFile))put(restoredFile,bytes);
      verifyFile(restoredFile,row.hash);
    }
    db.exec('BEGIN IMMEDIATE');
    try{
      if(hasEvidence)bindVerifiedPatient(live,nextFacts);
      const stored=JSON.stringify(nextFacts);
      check(db.prepare('UPDATE assets SET facts=?,active=? WHERE sid=? AND id=? AND facts=? AND active=?').run(stored,conflict?0:1,sid,id,row.facts,row.active).changes,409,'cancelled');
      db.prepare('INSERT OR REPLACE INTO fact_seals VALUES(?,?)').run(id,seal({...row,facts:stored}));
      db.prepare("UPDATE ops SET meta=json_set(meta,'$.reason',?) WHERE sid=? AND json_extract(meta,'$.assetId')=?").run(nextFacts.reason,sid,id);
      if(hasEvidence){
        for(const {k} of authorized())db.prepare("UPDATE ops SET meta=json_set(meta,'$.birth',?) WHERE sid=? AND k=?").run(live.birthDate||'',sid,k);
        if(!row.active)db.prepare('DELETE FROM health_quarantine WHERE sid=? AND id=?').run(sid,id);
      }
      if(conflict){
        db.prepare('INSERT OR IGNORE INTO health_quarantine VALUES(?,?)').run(sid,id);
        for(const {sid:owner,grant} of api.activeGrants())if(owner===sid&&(!grant.sourceIds||grant.sourceIds.includes(id)))api.markRevocation(sid,grant.operationId,false);
      }
      work.invalidate(sid);db.exec('COMMIT');
    }catch(e){db.exec('ROLLBACK');throw e}
    if(conflict&&isolatedFile&&file!==isolatedFile&&!spaces.original(sid,id,row.hash)){
      try{verifyFile(file,row.hash);fs.unlinkSync(file)}catch{/* Verified private copy remains authoritative. */}
    }
    if(restoredFile&&file!==restoredFile&&!spaces.original(sid,id,row.hash)){
      try{verifyFile(file,row.hash);fs.unlinkSync(file)}catch{/* A verified duplicate is harmless. */}
    }
    guardedPublish(sid);
  }
  async function recoverImported(sid,id,guard){
    const row=one('SELECT a.* FROM assets a JOIN health_quarantine q ON q.sid=a.sid AND q.id=a.id WHERE a.sid=? AND a.id=? AND a.active=0',sid,id);
    if(!row||!JSON.parse(row.facts).restorePending)return;
    check(one('SELECT seal FROM fact_seals WHERE asset=?',id)?.seal===seal(row),409,'health_facts_changed');
    const binding=freeze(sid,{type:'admin'});
    const file=fileFor(row);
    const origin=await inspect(file,row.name,readVerified(file,row.hash),row.hash,runtimeRoot);
    guard();
    check(freeze(sid,{type:'admin'})===binding,409,'cancelled');
    verifyFile(file,row.hash);
    const facts=resolveFacts(origin.text||'',active(sid),origin);
    const partial=origin.pages?.some(p=>p.method==='ocr_failed');
    check(!origin.opaque,409,'ocr_incomplete');
    check(facts.fields,409,'identity_unresolved');
    check(!partial||(facts.exams||[facts]).some(b=>b.date&&(b.event||b.notes?.length||Object.keys(b.fields).length)),409,'ocr_incomplete');
    files.run(sid,()=>{
      const next=JSON.stringify(facts);
      check(db.prepare('UPDATE assets SET active=1,facts=? WHERE sid=? AND id=? AND active=0 AND facts=?').run(next,sid,id,row.facts).changes,409,'cancelled');
      check(db.prepare('DELETE FROM health_quarantine WHERE sid=? AND id=?').run(sid,id).changes,409,'cancelled');
      db.prepare('INSERT OR REPLACE INTO fact_seals VALUES(?,?)').run(id,seal({...row,facts:next}));
      db.prepare("UPDATE ops SET meta=json_set(meta,'$.reason',?) WHERE sid=? AND json_extract(meta,'$.assetId')=?").run(facts.reason||'ok',sid,id);
      work.invalidate(sid);
      if(partial)work.schedule(sid,'ocr',id);
      return compile(sid);
    });
  }
  async function repair(sid,id,guard){
    if(id.startsWith('legacy-digest-'))return digestLegacy(sid,id.slice(14),guard);
    if(id.startsWith('restore-'))return recoverImported(sid,id.slice(8,72),guard);
    if(id.startsWith('held-'))return recoverHeld(sid,id.slice(5,69),guard);
    if(id.startsWith('archived-'))return recoverArchived(sid,id.slice(9,73),guard);
    const student=active(sid);
    const row=one('SELECT * FROM assets WHERE sid=? AND id=? AND active=1',sid,id);
    check(row,410,'cancelled');
    const before=JSON.parse(row.facts);
    if(!before.pages?.some(p=>p.method==='ocr_failed'))return publish(sid);
    const file=fileFor(row);
    const origin=await inspect(file,row.name,readVerified(file,row.hash),row.hash,runtimeRoot);
    guard();
    const live=active(sid);
    check(accountFingerprint(live)===before.account&&live.birthDate===student.birthDate,409,'cancelled');
    check(one('SELECT 1 FROM assets WHERE sid=? AND id=? AND facts=? AND active=1',sid,id,row.facts),409,'cancelled');
    check(one('SELECT seal FROM fact_seals WHERE asset=?',id)?.seal===seal(row),409,'health_facts_changed');
    readVerified(file,row.hash);
    const facts=resolveFacts(origin.text,live,origin);
    check(!origin.opaque&&!origin.pages?.some(p=>p.method==='ocr_failed'),409,'ocr_incomplete');
    // A newly legible page can disprove ownership. Keep bytes, remove projections.
    if(!facts.fields&&!facts.identityConflict)throw Object.assign(Error('ocr_incomplete'),{code:'ocr_incomplete'});
    if(!facts.fields){
      db.exec('BEGIN IMMEDIATE');
      try{
        db.prepare('UPDATE assets SET active=0 WHERE sid=? AND id=?').run(sid,id);
        db.prepare('INSERT OR IGNORE INTO health_quarantine VALUES(?,?)').run(sid,id);
        for(const entry of db.prepare('SELECT op,entry FROM consultations WHERE sid=?').all(sid)){
          const grant=JSON.parse(entry.entry);
          if(!grant.revoked&&(!grant.sourceIds||grant.sourceIds.includes(id)))
            db.prepare('UPDATE consultations SET entry=? WHERE sid=? AND op=?').run(JSON.stringify({...grant,revokePending:true}),sid,entry.op);
        }
        work.invalidate(sid);db.exec('COMMIT');
      }catch(e){db.exec('ROLLBACK');throw e}
      guardedPublish(sid);
      throw Object.assign(Error('identity_unresolved'),{code:'health_source_changed'});
    }
    row.facts=JSON.stringify(facts);
    db.exec('BEGIN IMMEDIATE');
    try{
      db.prepare('UPDATE assets SET facts=? WHERE id=? AND sid=?').run(row.facts,id,sid);
      db.prepare('INSERT OR REPLACE INTO fact_seals VALUES(?,?)').run(id,seal(row));
      work.invalidate(sid);db.exec('COMMIT');
    }catch(e){db.exec('ROLLBACK');throw e}
    guardedPublish(sid);
  }
  async function restore(sid){
    const student=active(sid),binding=freeze(sid,{type:'admin'});
    const rows=db.prepare('SELECT * FROM assets WHERE sid=? AND active=1 ORDER BY id').all(sid);
    const replacements=[];
    for(const row of rows){
      const file=fileFor(row),bytes=readVerified(file,row.hash);
      let origin;
      try{origin=await inspect(file,row.name,bytes,row.hash,runtimeRoot)}
      catch{origin={opaque:true,text:''}}
      const facts=!origin.opaque&&resolveFacts(origin.text||'',student,origin);
      const partial=origin.pages?.some(p=>p.method==='ocr_failed');
      const usable=facts?.fields&&(!partial||(facts.exams||[facts]).some(b=>
        b.date&&(b.event||b.notes?.length||Object.keys(b.fields).length)));
      const previous=JSON.parse(row.facts);
      const retainArchive=previous.archiveOnly&&!facts?.identityConflict;
      replacements.push({...row,prior:row.facts,quarantine:!usable&&!retainArchive,partial,
        facts:JSON.stringify(usable?facts:retainArchive?previous:{reason:'identity_unresolved',restorePending:true})});
    }
    check(binding===freeze(sid,{type:'admin'}),409,'student_changed');
    const view=files.run(sid,()=>{
      for(const row of replacements){
        verifyFile(fileFor(row),row.hash);
        check(db.prepare('UPDATE assets SET facts=?,active=? WHERE id=? AND sid=? AND active=1 AND hash=? AND facts=?')
          .run(row.facts,row.quarantine?0:1,row.id,sid,row.hash,row.prior).changes,409,'health_restore_changed');
        db.prepare('INSERT OR REPLACE INTO fact_seals VALUES(?,?)').run(row.id,seal(row));
        if(row.quarantine){
          db.prepare('INSERT OR IGNORE INTO health_quarantine VALUES(?,?)').run(sid,row.id);
          work.schedule(sid,'ocr','restore-'+row.id+'-'+crypto.randomUUID());
          for(const {sid:owner,grant} of api.activeGrants())if(owner===sid&&(!grant.sourceIds||grant.sourceIds.includes(row.id)))
            api.markRevocation(sid,grant.operationId,false);
        }else if(row.partial)work.schedule(sid,'ocr',row.id);
      }
      work.invalidate(sid);
      return compile(sid);
    });
    try{onChange(sid,view.revision)}catch{}
    return view;
  }
  let transfers;
  // Inspect the immutable staged copy before creating an education record or extraction cache.
  async function screenCollection({file,name,sid,requestId,expected,source,isCurrent}){
    const spool=await require('./health-gateway.cjs').stageStream(fs.createReadStream(file),api.controlled(),name);
    try{
      check(!expected||expected===spool.hash,409,'source_changed');
      if(isCurrent)check(isCurrent(),409,'source_changed');
      const actor={type:'admin'};
      const frozen=sid?freeze(sid,actor):null;
      // Only replay a prior explicit education choice inside this account's digest.
      if(source==='education_batch'&&sid&&!privateSignal(spool.hash,name,'')&&
        one('SELECT 1 FROM education_media_scope WHERE scope=?',digest(JSON.stringify([generation(),sid,accountFingerprint(active(sid)),spool.hash]))))
        return {allowed:true,sha256:spool.hash,sha1:spool.sha1};
      const token=JSON.stringify([spool.hash,name]);
      if(educationClear.has(token)&&!privateSignal(spool.hash,name,''))return {allowed:true,sha256:spool.hash,sha1:spool.sha1};
      let origin;
      try{origin=await inspect(spool.file,name,spool.bytes,spool.hash,runtimeRoot)}
      catch{origin={opaque:true,text:''}}
      if(isCurrent)check(isCurrent(),409,'source_changed');
      const text=origin.text||'';
      const generated=/<!--\s*edu-health-|^pageId:|^sourceAssetIdsAndVersions:/mi.test(text);
      const restricted=generated||privateSignal(spool.hash,name,text)||/\.(?:mp3|mp4|m4a|mov|wav|avi|mkv|webm|ogg|aac|flac)$/i.test(name)||origin.opaque||origin.pages?.some(p=>p.method==='ocr_failed');
      if(!restricted){
        educationClear.set(token,true);
        if(educationClear.size>256)educationClear.delete(educationClear.keys().next().value);
        return {allowed:true,sha256:spool.hash,sha1:spool.sha1};
      }
      if(generated)return {allowed:false,generated:true};
      if(!sid){
        // No account is inferred from the current selection or an OCR name.
        const dir=checkedDirectory(root,'unassigned');
        const dest=path.join(dir,spool.hash+'.input');
        try{fs.copyFileSync(spool.file,dest,fs.constants.COPYFILE_EXCL)}
        catch(e){if(e.code!=='EEXIST')throw e}
        verifyFile(dest,spool.hash);
        return {allowed:false,held:true};
      }
      const op='collection-'+digest(JSON.stringify([source,requestId,spool.hash]));
      const receipt=await api.submit({sid,name,source,op,spool,bytes:spool.bytes,actor:()=>actor,
        domain:'unclassified',health:true,frozen});
      check(receipt?.sha256===spool.hash,409,'source_changed');
      // Wait for serial() to release its queue slot before requesting a migration.
      await queues.get(sid);
      return {allowed:false,receipt,sha256:spool.hash};
    }finally{if(!spool.retained)fs.rmSync(spool.file,{force:true})}
  }
  const api={
    screenCollection,
    modelChanged(hash){work.modelChanged(hash)},
    async workTick(){
      if(transfers?.busy())return;
      resumeOne();
      if(!intakeJobsReconciled){
        intakeJobsReconciled=true;
        for(const {sid} of db.prepare("SELECT DISTINCT o.sid FROM ops o JOIN health_work w ON w.sid=o.sid AND substr(w.target,6,64)=o.k WHERE w.kind='ocr' AND w.status IN ('queued','deferred') AND w.target LIKE 'held-%'").all())
          if(api.healthAvailable(sid))try{scheduleIdentityRecovery(sid)}catch{}
      }
      const pendingStudents="SELECT sid FROM ops WHERE json_extract(meta,'$.archiveStatus')='held' AND json_extract(meta,'$.declaredHealth')=1 AND (json_extract(meta,'$.designated')=1 OR (json_extract(meta,'$.designated') IS NULL AND json_extract(meta,'$.source') IN ('host','admin','device','student_session','teacher','windows_teacher'))) UNION SELECT a.sid FROM assets a WHERE json_extract(facts,'$.archiveOnly')=1 AND (active=1 OR EXISTS(SELECT 1 FROM health_quarantine q WHERE q.sid=a.sid AND q.id=a.id))";
      const pending=one('SELECT sid FROM ('+pendingStudents+') WHERE sid>? ORDER BY sid LIMIT 1',intakeCursor)||one('SELECT sid FROM ('+pendingStudents+') ORDER BY sid LIMIT 1');
      if(pending){intakeCursor=pending.sid;if(api.healthAvailable(pending.sid))try{scheduleIdentityRecovery(pending.sid)}catch{}}
      await work.tick();
      const sid=spaces.due();
      if(!sid||!transfers||transfers.busy()||queues.size||work.busy())return;
      const before=spaces.binding(sid).status;
      try{
        if(!workService?.ready(sid,'source'))spaces.scanResult(sid,'paused');
        else await transfers.execute('scanSource',sid,{},'');
      }catch{spaces.scanResult(sid,'blocked')}
      if(spaces.binding(sid).status!==before)try{onChange(sid,null)}catch{}
    },
    externalHead(sid){
      const mount=spaces.mount(sid);
      if(!mount)return null;
      return one('SELECT snapshot,at FROM health_external_heads WHERE sid=? AND root=? AND owner=?',sid,mount.root,mappingOwner(active(sid)))||null;
    },
    activateExternal(sid,snapshot){
      const mount=spaces.mount(sid);
      check(mount&&/^[a-f0-9]{64}$/.test(snapshot),409,'source_changed');
      const previous=api.externalHead(sid);
      if(previous?.snapshot===snapshot)return false;
      files.run(sid,()=>{
        db.prepare('INSERT OR REPLACE INTO health_external_heads VALUES(?,?,?,?,?)').run(sid,mount.root,mappingOwner(active(sid)),snapshot,Date.now());
        const view=compile(sid);
        check(!view.wiki.legacyUnavailable&&view.legacy?.externalSnapshot===snapshot,409,'source_changed');
        return view;
      });
      try{onChange(sid,null)}catch{}
      return true;
    },
    settings(sid){active(sid);return {...spaces.info(sid),externalSync:api.externalHead(sid)};},
    patientMap(sid,input){
      const s=active(sid);enabled(sid);
      const entries=()=>db.prepare('SELECT k,issued,owner FROM health_patient_map WHERE sid=? ORDER BY issued DESC').all(sid)
        .map(r=>({k:r.k,issued:r.issued,valid:r.owner===mappingOwner(s)}));
      if(input.action==='list')return entries();
      check(!queues.size&&!work.busy()&&!transfers?.busy()&&input.revision===one('SELECT revision FROM heads WHERE sid=?',sid)?.revision,409,'health_source_changed');
      if(input.action==='bind'){
        const {facility,patient}=input;
        check(s.birthDate&&Number.isFinite(Date.parse(s.birthDate))&&new Date(s.birthDate).toISOString().slice(0,10)===s.birthDate&&typeof facility==='string'&&facility.trim().length>=2&&facility.length<=120&&!/[\r\n|]/.test(facility)&&
          typeof patient==='string'&&/^[a-z0-9._-]{3,80}$/i.test(patient),400,'invalid_mapping');
        const k=facilityKey(facility,patient);
        check(!one('SELECT 1 FROM health_patient_map WHERE k=?',k),409,'mapping_exists');
        db.prepare('INSERT INTO health_patient_map VALUES(?,?,?,?)').run(k,sid,mappingOwner(s),Date.now());
        scheduleIdentityRecovery(sid);
        const retry=crypto.randomUUID();
        for(const row of db.prepare("SELECT id FROM assets WHERE sid=? AND active=0 AND json_extract(facts,'$.restorePending')=1").all(sid))
          work.schedule(sid,'ocr','restore-'+row.id+'-'+retry);
      }else{
        check(input.action==='remove'&&typeof input.k==='string');
        files.run(sid,()=>{
          check(db.prepare('DELETE FROM health_patient_map WHERE k=? AND sid=?').run(input.k,sid).changes);
          for(const item of db.prepare("SELECT id FROM assets WHERE sid=? AND json_extract(facts,'$.alias')=?").all(sid,input.k)){
            db.prepare('UPDATE assets SET active=0 WHERE sid=? AND id=?').run(sid,item.id);
            db.prepare('INSERT OR IGNORE INTO health_quarantine VALUES(?,?)').run(sid,item.id);
            for(const {sid:owner,grant} of api.activeGrants())if(owner===sid&&(!grant.sourceIds||grant.sourceIds.includes(item.id)))
              api.markRevocation(sid,grant.operationId,false);
          }
          work.invalidate(sid);return compile(sid);
        });
        try{onChange(sid,null)}catch{}
      }
      return entries();
    },
    healthAvailable(sid){try{return spaces.available(sid)}catch{return false}},
    privateRoots(){return spaces.roots()},
    listHealth:library.list,healthSuggestions:library.suggestions,previewHealth:library.preview,
    transfer(action,sid,input,chosen){
      check(transfers&&((!work.busy()&&!queues.size)||action==='history'),409,'transfer_busy');
      if(action==='location'){
        check(!transfers.busy()&&!relocating.has(sid),409,'transfer_busy');
        // Block publication for this student while the verified copy is in
        // progress. Serial intake observes the new location version on retry.
        relocating.add(sid);
        return serial(sid,async()=>{
          try{return await transfers.execute(action,sid,input,chosen)}
          finally{relocating.delete(sid)}
        });
      }
      return transfers.execute(action,sid,input,chosen);
    },
    pauseForHostMigration(){
      check(!queues.size&&!warming.size&&!work.busy()&&!transfers?.busy(),409,'health_migration_busy');
      migrationPaused=true;
    },
    resumeAfterHostMigration(){
      migrationPaused=false;
    },
    recoverTransfers(){transfers?.recover()},
    registerVaultOriginal(sid,file,sha){return spaces.registerOriginal(sid,file,sha)},
    vaultOriginal(sid,sha){return spaces.original(sid,null,sha)},
    transferHistory(sid){active(sid);return transfers.history(sid)},
    freeze,
    controlled(){isolated();return checkedDirectory(root,'controlled')},
    canUpload(sid,a){access(sid,a);return true},
    resumeWork(sid,id){active(sid);return work.resume(sid,id)},
    refreshLinked(sid){
      if(linkedPending.has(sid))return;
      linkedPending.add(sid);
      setTimeout(async()=>{
        linkedPending.delete(sid);
        if(closed||migrationPaused||!api.healthAvailable(sid))return;
        if(transfers?.busy()||queues.has(sid)){api.refreshLinked(sid);return}
        try{
          scheduleIdentityRecovery(sid);
          if(!one('SELECT 1 FROM assets WHERE sid=? AND active=1',sid)){onChange(sid,null);return}
          const stamps=await warm(sid,true);
          if(transfers?.busy()||queues.has(sid)){api.refreshLinked(sid);return}
          const view=guardedPublish(sid,{type:'linked',stamps});
          onChange(sid,view.revision);
        }catch{
          if(!closed)try{work.schedule(sid,'publish','linked-refresh')}catch{}
        }
      },300).unref?.();
    },
    maintainOne(){
      if(migrationPaused||transfers?.busy())return;
      const eligible="SELECT sid FROM assets WHERE active=1 UNION SELECT sid FROM health_vault_mounts UNION SELECT sid FROM ops WHERE json_extract(meta,'$.archiveStatus')='held' AND json_extract(meta,'$.declaredHealth')=1";
      const next=one('SELECT sid FROM ('+eligible+') WHERE sid>? ORDER BY sid LIMIT 1',maintenanceCursor)||
        one('SELECT sid FROM ('+eligible+') ORDER BY sid LIMIT 1');
      if(!next)return;
      maintenanceCursor=next.sid;
      if(api.healthAvailable(next.sid)){
        scheduleIdentityRecovery(next.sid);
        if(!workService||workService.ready(next.sid,'publish'))publish(next.sid,{type:'maintenance'});
      }
    },
    locate(sid,revision,target){
      check(['agent','index','log','summary','combined','raw'].includes(target),400);
      const view=publish(sid);
      check(revision===view.revision,409,'health_revision_changed');
      if(target==='raw')return folder(sid,'raw');
      const v=spaces.mount(sid);
      const file=v?(target==='agent'?path.join(v.root,'AGENT.md'):target==='index'||target==='log'?path.join(v.wiki,'edu-manager-'+target+'.md'):path.join(v.outputs,'edu-manager-'+(target==='summary'?'health_summary':'combined_report')+'.html')):target==='agent'?path.join(folder(sid),'AGENT.md'):target==='index'||target==='log'?path.join(folder(sid,'wiki'),target+'.md'):
        path.join(folder(sid,'outputs'),target==='summary'?'health_summary.md':'combined_report.md');
      check(regular(file),410,'health_file_unavailable');return file;
    },
    maintainWiki(sid,revision){
      check(!transfers?.busy()&&revision&&revision===one('SELECT revision FROM heads WHERE sid=?',sid)?.revision,409,'health_revision_changed');
      return publish(sid,{type:'maintenance',revision}).wiki;
    },
    wikiPage(sid,revision,id){return publish(sid,{type:'page',revision,id})},
    query(sid,revision,text,wikiFirst=false){check(!transfers?.busy(),409,'transfer_busy');return publish(sid,{type:'query',revision,text,wikiFirst})},
    preschool(sid){
      active(sid);
      if(!api.healthAvailable(sid)||!one('SELECT 1 FROM assets WHERE sid=? AND active=1',sid))return {studentId:sid,revision:null,rows:[]};
      const view=publish(sid);
      return {studentId:sid,revision:view.revision,rows:view.preschool};
    },
    legacySearch(sid,query){
      active(sid);enabled(sid);
      const result=require('./health-legacy-vault.cjs').search(folder(sid),query,api.externalHead(sid)?.snapshot);
      const items=result.items.map(item=>({...item,pageId:'legacy/'+item.id+'/'+digest(item.path)}));
      if(!result.archives||!query.trim())return {...result,items};
      const view=publish(sid,{type:'overview'});
      const C=require('./health-wiki-compiler.cjs'),needle=query.trim().toLocaleLowerCase();
      let truncated=result.truncated;
      for(const u of view.legacy?.writebacks||[]){
        const text=u.rows.map(r=>C.describe(C.project(r,u.keys))).join('\n');
        const at=text.toLocaleLowerCase().indexOf(needle);
        if(at<0)continue;
        const item={id:u.base.archive,path:u.base.path,sha256:u.base.sha256,pageId:u.base.id,
          excerpt:text.slice(Math.max(0,at-80),Math.min(text.length,at+240)),writeback:true};
        const existing=items.findIndex(x=>x.pageId===item.pageId);
        if(existing>=0)items[existing]=item;
        else if(items.length<50)items.push(item);
        else truncated=true;
      }
      return {...result,items,truncated};
    },
    integratedTrends(sid){
      active(sid);enabled(sid);
      const view=publish(sid,{type:'overview'});
      return view.legacy?.trends||legacyKnowledge.mergedTrends([],view.records,new Set());
    },
    legacyCoverage(sid){
      active(sid);enabled(sid);
      const records=publish(sid,{type:'overview'}).records;
      const mappings=db.prepare("SELECT name,asset,json_extract(detail,'$.legacySnapshot') AS snapshot FROM health_history WHERE sid=? AND json_extract(detail,'$.legacySnapshot') IS NOT NULL").all(sid);
      return require('./health-legacy-vault.cjs').coverage(folder(sid),records,mappings);
    },
    legacyTrends(sid){
      active(sid);enabled(sid);
      const sourceRows=db.prepare("SELECT h.name,h.hash,json_extract(h.detail,'$.legacySnapshot') AS snapshot,o.k,o.meta FROM health_history h JOIN ops o ON h.sid=o.sid AND h.hash=o.hash AND json_extract(h.detail,'$.op')=json_extract(o.meta,'$.op') WHERE h.sid=? AND json_extract(h.detail,'$.legacySnapshot') IS NOT NULL").all(sid);
      const verified=[];
      for(const row of sourceRows){
        const meta=JSON.parse(row.meta);
        try{
          let receipt=row.k;
          if(meta.archiveStatus==='held')verifyFile(stagedPath(row.k,meta),row.hash);
          else if(['archived','reused'].includes(meta.archiveStatus)&&meta.assetId){const asset=one('SELECT * FROM assets WHERE sid=? AND id=?',sid,meta.assetId);check(asset);verifyFile(fileFor(asset),row.hash);receipt=meta.assetId}
          else continue;
          verified.push({name:row.name,hash:row.hash,snapshot:row.snapshot,receipt});
        }catch{/* Keep the historical reading visible, without a broken source link. */}
      }
      return require('./health-legacy-vault.cjs').historicalTrends(folder(sid),verified);
    },
    legacyAttestation(sid,input){
      const student=active(sid);enabled(sid);
      const vault=require('./health-legacy-vault.cjs');
      const snapshots=vault.snapshots(folder(sid));
      const sources=snapshots.map(snapshot=>{
        const count=one("SELECT count(DISTINCT hash) AS n FROM health_history WHERE sid=? AND json_extract(detail,'$.legacySnapshot')=?",sid,snapshot.id).n;
        const approved=one('SELECT count(*) AS n FROM health_legacy_attestations WHERE sid=? AND snapshot=? AND owner=?',sid,snapshot.id,mappingOwner(student)).n;
        const named=one("SELECT count(*) AS n FROM health_legacy_attestations WHERE sid=? AND snapshot=? AND owner=? AND name_keys!='[]'",sid,snapshot.id,mappingOwner(student)).n;
        return {id:snapshot.id,count,approved,named};
      });
      if(input.action==='list')return sources;
      if(input.action==='alias'){
        check(input.confirm===true&&student.birthDate&&sources.some(s=>s.id===input.snapshot&&s.approved>0)&&!transfers?.busy()&&!queues.has(sid),409,'health_source_changed');
        const keys=JSON.stringify(legacyNameKeys(input.englishName));
        db.prepare("UPDATE health_legacy_attestations SET name_keys=? WHERE sid=? AND snapshot=? AND owner=? AND name_keys='[]'").run(keys,sid,input.snapshot,mappingOwner(student));
        scheduleIdentityRecovery(sid);
        return api.legacyAttestation(sid,{action:'list'});
      }
      check(input.action==='attest'&&input.confirm===true&&student.birthDate&&sources.some(s=>s.id===input.snapshot&&s.count>0)&&!transfers?.busy()&&!queues.has(sid),409,'health_source_changed');
      const rows=db.prepare("SELECT DISTINCT h.hash,o.k,o.meta FROM health_history h JOIN ops o ON o.sid=h.sid AND o.hash=h.hash AND json_extract(o.meta,'$.op')=json_extract(h.detail,'$.op') WHERE h.sid=? AND json_extract(h.detail,'$.legacySnapshot')=? AND json_extract(o.meta,'$.source')='history' AND json_extract(o.meta,'$.archiveStatus')='held'").all(sid,input.snapshot);
      check(rows.length,409,'health_source_changed');
      for(const row of rows){
        const meta=JSON.parse(row.meta);
        check(meta.owner===accountFingerprint(student)&&meta.local&&meta.declaredHealth,409,'health_identity_changed');
        verifyFile(stagedPath(row.k,meta),row.hash);
      }
      db.exec('BEGIN IMMEDIATE');
      try{
        const add=db.prepare('INSERT OR IGNORE INTO health_legacy_attestations(sid,hash,snapshot,owner,issued) VALUES(?,?,?,?,?)');
        for(const row of rows)add.run(sid,row.hash,input.snapshot,mappingOwner(student),Date.now());
        db.exec('COMMIT');
      }catch(e){db.exec('ROLLBACK');throw e}
      scheduleIdentityRecovery(sid);
      return sources.map(s=>s.id===input.snapshot?{...s,approved:rows.length}:s);
    },
    restore(sid){enabled(sid);return serial(sid,()=>restore(sid))},
    submit(input){
      const actor=input.actor();
      if(!actor)return Promise.reject(Object.assign(Error('invalid_upload'),{status:403,code:'health_scope_changed'}));
      const frozen=input.project?null:input.frozen||freeze(input.sid,actor);
      return serial(input.sid,()=>processOne({...input,frozen}));
    },
    receipt(sid,a,op){const row=one('SELECT * FROM ops WHERE k=?',key(a,sid,op));return row?finish(row,a):null},
    async recoverReceipt(sid,actor,op){
      const a=actor();
      check(a);
      const k=key(a,sid,op);
      if(!one('SELECT 1 FROM health_receiving WHERE k=?',k))return this.receipt(sid,a,op);
      access(sid,a);
      return serial(sid,async()=>{
        const live=actor();
        check(live&&live.sessionId===a.sessionId&&key(live,sid,op)===k);
        const pending=one('SELECT * FROM health_receiving WHERE k=?',k);
        if(pending)access(sid,live);
        return pending?resumeInspection(pending,actor):this.receipt(sid,live,op);
      });
    },
    grant(sid,device,enabled){
      active(sid);check(device,400);
      db.exec('BEGIN IMMEDIATE');
      try{
        const result=db.prepare(enabled?'INSERT OR IGNORE INTO grants VALUES(?,?)':'DELETE FROM grants WHERE sid=? AND device=?').run(sid,device);
        if(result.changes&&!enabled)db.prepare('INSERT INTO health_permission_epochs VALUES(?,?,1) ON CONFLICT(sid,device) DO UPDATE SET epoch=epoch+1').run(sid,device);
        db.exec('COMMIT');
      }catch(e){db.exec('ROLLBACK');throw e}
    },
    warm,
    consultationView(sid,stamps){enabled(sid);return compile(sid,{type:'consultation',stamps})},
    snapshot(sid,stamps){
      // Existing structured conversation exports are retained for provenance but
      // never supply clinical observations. Verify bytes before relabeling.
      const owner=active(sid);
      for(const row of db.prepare("SELECT k,hash,meta FROM ops WHERE sid=? AND json_extract(meta,'$.archiveStatus')='held' AND json_extract(meta,'$.reason')='identity_unresolved' AND json_extract(meta,'$.source')='smart_inbox' AND json_extract(meta,'$.size')<=4194304").all(sid)){
        const r=JSON.parse(row.meta);
        if(r.owner!==accountFingerprint(owner)||r.assetId)continue;
        try{
          const bytes=readVerified(stagedPath(row.k,r),row.hash);
          if(!conversationContext(bytes.toString('utf8')))continue;
          r.reason='conversation_context_only';r.facts={reason:r.reason};delete r.recovered;
          db.prepare('UPDATE ops SET meta=? WHERE k=? AND meta=?').run(JSON.stringify(r),row.k,row.meta);
        }catch{/* A missing or changed original remains isolated. */}
      }
      scheduleIdentityRecovery(sid);
      const view=publish(sid,{type:'overview',stamps});
      const receipts=db.prepare('SELECT k,meta FROM ops WHERE sid=? ORDER BY rowid DESC LIMIT 30').all(sid).map(({k,meta})=>{
        const {op,source,archiveStatus,reason,name,assetId,facts,archivedFolder,receivedAt}=JSON.parse(meta);
        if(assetId&&one('SELECT 1 FROM health_quarantine WHERE sid=? AND id=?',sid,assetId))
          return {op,source,archiveStatus:'held',digestionStatus:'identity_conflict',indicatorStatus:'none',reason:reason==='identity_conflict'?'identity_conflict':'identity_unresolved',name,assetId:null,issues:[]};
        const stored=assetId&&one('SELECT facts FROM assets WHERE sid=? AND id=?',sid,assetId);
        const current=stored?JSON.parse(stored.facts):facts;
        const processing=archiveStatus==='held'&&one("SELECT 1 FROM health_work WHERE sid=? AND kind='ocr' AND (target=? OR target LIKE ?) AND status IN ('queued','running','deferred')",sid,'held-'+k,'held-'+k+'-%');
        const indicatorStatus=processing||archiveStatus==='pending'?'pending':assetIndicator(view.records,assetId);
        const digestionStatus=current?.archiveOnly?(one("SELECT 1 FROM health_work WHERE sid=? AND target LIKE ? AND status IN ('queued','running','deferred')",sid,'archived-'+assetId+'-%')?'pending':current.digestionStatus):archiveStatus==='held'?(current?.identityConflict?'identity_conflict':'indicator_unresolved'):indicatorStatus==='partial'?'partial':indicatorStatus==='pending'?'pending':'completed';
        return {op,source,archiveStatus,archivedFolder,receivedAt,digestionStatus,indicatorStatus:digestionStatus==='pending'&&current?.archiveOnly?'pending':indicatorStatus,reason:current?.reason||reason,name,assetId,issues:archiveStatus==='held'?facts?.issues||[]:[]};
      });
      const excluded=db.prepare("SELECT id AS source,name,json_extract(facts,'$.account') IS NOT NULL AND NOT EXISTS(SELECT 1 FROM health_quarantine q WHERE q.id=assets.id AND q.sid=assets.sid) AS restorable FROM assets WHERE active=0 AND sid=? AND NOT EXISTS(SELECT 1 FROM health_retired r WHERE r.asset=assets.id AND r.sid=assets.sid) ORDER BY rowid DESC").all(sid);
      return {...view,reports:view.publishedReports,summary:library.overview(sid),space:api.settings(sid),jobs:work.recent(sid),excluded,folder:folder(sid,'raw'),receipts,teachers:db.prepare('SELECT device FROM grants WHERE sid=?').all(sid).map(r=>r.device)};
    },
    original(sid,id,limit=Infinity){active(sid);enabled(sid);const row=one('SELECT * FROM assets WHERE sid=? AND id=? AND active=1 AND coalesce(json_extract(facts,\'$.archiveOnly\'),0)=0',sid,id);check(row);check(fs.lstatSync(fileFor(row)).size<=limit,413,"expert_scope_limit");return readVerified(fileFor(row),row.hash)},
    changeInclusion(sid,id,revision,include){
      active(sid);enabled(sid);
      check(typeof include==='boolean'&&typeof id==='string'&&revision===one('SELECT revision FROM heads WHERE sid=?',sid)?.revision,409,'health_revision_changed');
      const row=one('SELECT * FROM assets WHERE sid=? AND id=?',sid,id);
      check(row&&!one('SELECT 1 FROM health_retired WHERE sid=? AND asset=?',sid,id)&&Boolean(row.active)!==include,409,'health_source_changed');
      if(include){
        check(!one('SELECT 1 FROM health_quarantine WHERE sid=? AND id=?',sid,id),409,'health_identity_changed');
        readVerified(fileFor(row),row.hash);
        check(one('SELECT seal FROM fact_seals WHERE asset=?',id)?.seal===seal(row),409,'health_facts_changed');
        const facts=JSON.parse(row.facts);
        check(facts.account&&facts.account===accountFingerprint(active(sid)),409,'health_identity_changed');
      }
      db.exec('BEGIN IMMEDIATE');
      try{
        if(!include)for(const {sid:owner,grant} of this.activeGrants()){
          if(owner===sid&&(!grant.sourceIds||grant.sourceIds.includes(id)))this.markRevocation(sid,grant.operationId,false);
        }
        work.invalidate(sid);
        db.prepare('UPDATE assets SET active=? WHERE sid=? AND id=?').run(include?1:0,sid,id);
        db.exec('COMMIT');
      }catch(e){db.exec('ROLLBACK');throw e}
      return guardedPublish(sid);
    },
    withdraw(sid,id){return this.changeInclusion(sid,id,one('SELECT revision FROM heads WHERE sid=?',sid)?.revision,false)},
    remember(sid,entry){active(sid);db.prepare('INSERT OR REPLACE INTO consultations VALUES(?,?,?)').run(sid,entry.operationId,JSON.stringify(entry))},
    // Only the host revocation worker needs this cross-student view. Never expose it over IPC.
    activeGrants(){
      return db.prepare("SELECT sid,entry FROM consultations WHERE json_extract(entry,'$.expiresAt')>? AND coalesce(json_extract(entry,'$.revoked'),0)=0").all(Date.now())
        .map(({sid,entry})=>({sid,grant:JSON.parse(entry)}));
    },
    markRevocation(sid,operationId,done){
      const row=one('SELECT entry FROM consultations WHERE sid=? AND op=?',sid,operationId);
      if(!row)return;
      const entry=JSON.parse(row.entry);
      if(entry.revoked)return;
      entry.revokePending=!done;
      if(done){entry.revoked=true;entry.pending=false}
      db.prepare('UPDATE consultations SET entry=? WHERE sid=? AND op=?').run(JSON.stringify(entry),sid,operationId);
    },
    // Receipt settlement must also work when a student's local account has been archived.
    // Only the private authorization worker may use this operation.
    settleConsultation(sid,operationId,receipt){
      const row=one('SELECT entry FROM consultations WHERE sid=? AND op=?',sid,operationId);
      if(!row)return null;
      const current=JSON.parse(row.entry);
      if(current.revoked||current.revokePending&&!receipt.revoked)return current;
      const updated={...current,...receipt,pending:false,revokePending:false};
      db.prepare('UPDATE consultations SET entry=? WHERE sid=? AND op=?').run(JSON.stringify(updated),sid,operationId);
      return updated;
    },
    history(sid){active(sid);return db.prepare('SELECT entry FROM consultations WHERE sid=? ORDER BY rowid DESC').all(sid).map(r=>JSON.parse(r.entry))},
    close(){closed=true;verifiedFiles.clear();work.close();db.close()}
  };
  if(transferPorts)transfers=require('./health-migration.cjs').createHealthMigration({
    api,p:transferPorts,db,root,active,spaces,one,folder,inspect,extract:resolveFacts,stagedPath,fileFor,runtimeRoot,
    files,compile,seal,work,key,checkedDirectory,onChange,
    signal:(name,text)=>medical.test(name)||medical.test(text)||indicatorSignal(text)
  });
  return api;
}
module.exports={createHealthIntake,extract,digest};
