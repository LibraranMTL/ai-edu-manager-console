'use strict';
const crypto=require('node:crypto');
const semantics=require('./health-semantics.cjs');
const digest=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const problem=code=>Object.assign(Error(code),{code});
const terminal=['succeeded','cancelled','unknown','failed'];
// The private SQLite ledger owns retries. The ordinary task store only has an opaque
// job ID and coarse progress. It never sees a reading, model prompt, file or answer.
function createHealthWork({db,service,publish,repair,notify,learning,generation}){
  db.exec("CREATE TABLE IF NOT EXISTS health_work(id TEXT PRIMARY KEY,sid TEXT,kind TEXT,target TEXT,epoch TEXT,status TEXT,attempt INTEGER,due INTEGER,updated INTEGER,reason TEXT,dirty INTEGER);"+
    "CREATE INDEX IF NOT EXISTS health_work_due ON health_work(status,due);"+
    "CREATE TABLE IF NOT EXISTS health_semantic(sid TEXT PRIMARY KEY,fingerprint TEXT,result TEXT,seal TEXT)");
  db.exec('CREATE TABLE IF NOT EXISTS health_batches(sid TEXT,target TEXT,part INTEGER,total INTEGER,result TEXT,seal TEXT,PRIMARY KEY(sid,target,part));'+
    'CREATE TABLE IF NOT EXISTS health_model(singleton INTEGER PRIMARY KEY,identity TEXT);');
  let identity=db.prepare('SELECT identity FROM health_model WHERE singleton=1').get()?.identity||'';
  db.exec('CREATE TABLE IF NOT EXISTS health_profile(singleton INTEGER PRIMARY KEY,hash TEXT)');
  let config=db.prepare('SELECT hash FROM health_profile WHERE singleton=1').get()?.hash;
  let lastMirror=0,lastProbe=0,lastSid='',epoch=0;
  const get=id=>db.prepare('SELECT * FROM health_work WHERE id=?').get(id);
  const due=(value=0)=>Date.now()+value;
  const fingerprint=(view,l)=>digest([view.studentId,view.revision,l?.hash||'',generation(),identity,l?.kind==='daily'?'semantic-v3-plan':'semantic-v2']);
  const describe=({id,kind,status,attempt,due,reason,updated})=>({id,kind,status,attempt,due,reason,updated});
  function change(id,status,reason='',delay=0){
    db.prepare('UPDATE health_work SET status=?,reason=?,due=?,updated=?,dirty=1 WHERE id=?')
      .run(status,reason,due(delay),Date.now(),id);
  }
  db.exec("UPDATE health_work SET status='unknown',reason='delivery_unknown',dirty=1 WHERE status='sent';"+
    "UPDATE health_work SET status='queued',dirty=1 WHERE status='running'");
  function schedule(sid,kind,target){
    if(!service)return;
    const epoch=String(generation()),id='health-'+digest([sid,kind,target,epoch]).slice(0,32);
    db.prepare("INSERT OR IGNORE INTO health_work VALUES(?,?,?,?,?,'queued',0,?,?, '',1)").run(id,sid,kind,target,epoch,Date.now(),Date.now());
    return id;
  }
  function invalidate(sid){
    db.prepare('DELETE FROM health_batches WHERE sid=?').run(sid);
    db.prepare('DELETE FROM health_semantic WHERE sid=?').run(sid);
    db.prepare("UPDATE health_work SET status='cancelled',reason='scope_changed',dirty=1 WHERE sid=? AND kind='semantic' AND status IN ('queued','running','deferred')").run(sid);
  }
  function linked(view,l,readOnly=false){
    if(!service)return null;
    const sid=view.studentId,target=fingerprint(view,l);
    const hit=db.prepare('SELECT * FROM health_semantic WHERE sid=?').get(sid);
    if(hit?.fingerprint===target&&hit.seal===digest([target,hit.result]))return JSON.parse(hit.result);
    if(readOnly)return null;
    if(hit)invalidate(sid);
    if(view.records.length&&service){
      db.prepare("UPDATE health_work SET status='cancelled',reason='scope_changed',dirty=1 WHERE sid=? AND kind='semantic' AND target<>? AND status IN ('queued','running','deferred')").run(sid,target);
      db.prepare('DELETE FROM health_batches WHERE sid=? AND target<>?').run(sid,target);
      // Re-inclusion after withdrawal is a new epoch of use, even with identical bytes.
      const id=schedule(sid,'semantic',target),job=get(id);
      if(job.status==='succeeded'||job.status==='cancelled'&&job.reason==='scope_changed'){
        db.prepare("UPDATE health_work SET status='queued',attempt=0,reason='',dirty=1,due=? WHERE id=?").run(Date.now(),id);
      }
    }
    return null;
  }
  function guard(j){
    if(String(generation())!==j.epoch)throw problem('cancelled');
    if(closed||!service.ready(j.sid,j.kind))throw problem('paused');
    if(!service.active(j.sid,j.id))throw problem('stopped');
  }
  function reconcile(){
    for(const j of db.prepare('SELECT rowid,* FROM health_work WHERE dirty=1 ORDER BY (rowid<=?),rowid LIMIT 12').all(lastMirror)){
      lastMirror=j.rowid;
      try{
        service.mirror(j.sid,describe(j));
        db.prepare('UPDATE health_work SET dirty=0 WHERE id=? AND updated=?').run(j.id,j.updated);
      }catch{/* The next tick retries delivery without rerunning work. */}
    }
  }
  async function localModel(){
    try{
      const stamp=epoch,provider=service.provider(),profile=await provider.get();
      if(closed||stamp!==epoch)return null;
      modelChanged(profile.runtimeHash||'');
      if(!semantics.allowed(profile))return null;
      const value=await provider.healthIdentity(profile);
      return value?{provider,profile,identity:value}:null;
    }catch{return null}
  }
  async function refreshModel(){
    if(lastProbe+60000>Date.now()||!db.prepare('SELECT 1 FROM assets WHERE active=1 LIMIT 1').get())return;
    lastProbe=Date.now();
    const stamp=epoch,local=await localModel();
    if(closed||stamp!==epoch)return;
    // An offline model does not erase previously verified batches or make a timeout safe to replay.
    if(!local||local.identity===identity)return;
    resetModel(local.identity,config);
  }
  function modelChanged(hash){
    if(closed||hash===config)return;
    lastProbe=0;
    resetModel('',hash);
  }
  function resetModel(next,hash){
    db.exec('BEGIN IMMEDIATE');
    try{
      db.prepare('INSERT OR REPLACE INTO health_profile VALUES(1,?)').run(hash);
      db.prepare('INSERT OR REPLACE INTO health_model VALUES(1,?)').run(next);
      for(const {sid} of db.prepare('SELECT DISTINCT sid FROM assets WHERE active=1').all()){
        invalidate(sid);schedule(sid,'publish','model-'+crypto.randomUUID());
      }
      db.exec('COMMIT');identity=next;config=hash;epoch++;
    }catch(e){db.exec('ROLLBACK');throw e}
  }
  async function selectBatch(j){
    const view=publish(j.sid),l=view.lesson;
    if(fingerprint(view,l)!==j.target)throw problem('cancelled');
    const local=await localModel();
    if(get(j.id)?.status==='cancelled')return;
    if(!local||local.identity!==identity){change(j.id,'deferred','local_model_required',300000);return}
    const {provider,profile}=local;
    const check=(full=false)=>{
      // Avoid rebuilding all Wiki pages during adjacent dispatch callbacks. Before
      // sending and before committing, verify source bytes again via publish.

      guard(j);
      const current=full?publish(j.sid):db.prepare('SELECT revision FROM heads WHERE sid=?').get(j.sid);
      if(get(j.id)?.status==='cancelled'||!current||fingerprint({studentId:j.sid,revision:current.revision},full?current.lesson:learning(j.sid,undefined,view.records))!==j.target)
        throw problem('cancelled');
    };
    const plan=semantics.plan(view.records);
    const saved=db.prepare('SELECT * FROM health_batches WHERE sid=? AND target=? ORDER BY part').all(j.sid,j.target);
    const parts=saved.map((b,i)=>{
      if(i!==b.part||b.total!==plan.count||b.seal!==digest([j.target,i,b.total,b.result]))throw problem('health_facts_changed');
      return JSON.parse(b.result);
    });
    check();
    const idx=parts.length;
    if(idx>=plan.count)throw problem('health_facts_changed');
    start(j);
    const result=await semantics.batch({learning:l,provider,profile,beforeExecute:()=>check(true),
      onStage:stage=>{if(stage==='possibly_sent'){check();change(j.id,'sent')}}},plan,idx);
    check();
    if((await localModel())?.identity!==identity){lastProbe=0;throw problem('cancelled')}
    check(true);
    const body=JSON.stringify(result);parts.push(result);
    let write;
    db.exec('BEGIN IMMEDIATE');
    try{
      if(parts.length<plan.count){
        db.prepare('INSERT INTO health_batches VALUES(?,?,?,?,?,?)').run(j.sid,j.target,idx,plan.count,body,digest([j.target,idx,plan.count,body]));
        db.prepare('UPDATE health_work SET attempt=0 WHERE id=?').run(j.id);
        change(j.id,'queued','next_batch');
      }else{
        const json=JSON.stringify(semantics.merge(parts,plan,l));
        db.prepare('INSERT OR REPLACE INTO health_semantic VALUES(?,?,?,?)').run(j.sid,j.target,json,digest([j.target,json]));
        db.prepare('DELETE FROM health_batches WHERE sid=? AND target=?').run(j.sid,j.target);
        change(j.id,'succeeded');
        write=schedule(j.sid,'publish',crypto.randomUUID());
      }
      db.exec('COMMIT');
    }catch(e){db.exec('ROLLBACK');throw e}
    if(write)try{publish(j.sid);change(write,'succeeded')}catch{}
  }
  let busy=false,closed=false;
  async function tick(){
    if(!service||busy||closed)return;
    busy=true;
    try{
      reconcile();
      await refreshModel();
      if(closed)return;
      // A long record yields after every verified chunk. Rotate among due students.
      const j=db.prepare("SELECT * FROM health_work WHERE status IN ('queued','deferred') AND due<=? ORDER BY (sid<=?),sid,due,rowid LIMIT 1").get(Date.now(),lastSid);
      if(!j)return;
      lastSid=j.sid;
      try{
        guard(j);
        if(j.kind==='semantic')await selectBatch(j);
        else{
          start(j);
          if(j.kind==='ocr')await repair(j.sid,j.target,()=>guard(j));
          else publish(j.sid);
          change(j.id,'succeeded');
        }
      }catch(e){
        if(closed)return;
        const current=get(j.id);
        if(!current||current.status==='cancelled')return;
        if(current.status==='sent'&&e.stage!=='rejected')change(j.id,e.stage==='invalid_result'?'failed':'unknown',e.stage==='invalid_result'?'invalid_result':'delivery_unknown');
        else if(e.code==='stopped')change(j.id,'cancelled','stopped');
        else if(e.code==='cancelled')change(j.id,'cancelled','scope_changed');
        else if(e.code==='paused')change(j.id,'deferred','paused',60000);
        else if(!current.attempt)change(j.id,'failed','retry_stopped');
        else if(current.attempt>=3||e.code==='health_source_changed'||e.code==='health_facts_changed')change(j.id,'failed','retry_stopped');
        else change(j.id,'queued','retry_scheduled',[15000,60000,300000][Math.max(0,current.attempt-1)]);
      }finally{
        if(!closed){reconcile();try{notify(j.sid,null)}catch{}}
      }
    }finally{busy=false}
  }
  function start(job){
    db.prepare('UPDATE health_work SET attempt=attempt+1 WHERE id=?').run(job.id);
    change(job.id,'running');reconcile();
  }
  function resume(sid,id){
    const row=get(id);
    if(!row||row.sid!==sid||row.epoch!==String(generation())||terminal.includes(row.status)&&row.status!=='failed'||
       !['queued','deferred','failed'].includes(row.status))throw problem('health_retry_unavailable');
    if(row.status==='failed')db.prepare('UPDATE health_work SET attempt=0 WHERE id=?').run(id);
    change(id,'queued');
    return {ok:true,queued:1};
  }
  return {busy:()=>busy,schedule,linked,tick,resume,invalidate,complete:id=>{if(id)change(id,'succeeded')},close(){closed=true},
    modelChanged,
    recent:sid=>db.prepare('SELECT * FROM health_work WHERE sid=? ORDER BY updated DESC,rowid DESC LIMIT 12').all(sid).map(j=>{
      const b=j.kind==='semantic'&&db.prepare('SELECT count(*) AS done,max(total) AS total FROM health_batches WHERE sid=? AND target=?').get(sid,j.target);
      return {...describe(j),...(b?.total?{batches:b}:{})};
    })};
}
module.exports={createHealthWork};

