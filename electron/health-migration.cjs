'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {hash,read,walk,rootOf,clean,relative,need,inside,capacity,writePackage,unpack}=require('./health-package.cjs');
const {isSameOrInside}=require('./host-migration.cjs');
const {importHistory}=require('./health-history.cjs');
const {createOwnership}=require('./archive-ownership.cjs');
const {createInstaller}=require('./health-transfer-commit.cjs');
const scopes=['education','health','combined','snapshot'];
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const protectedText=/<!--\s*edu-health-|^pageId:|^sourceAssetIdsAndVersions:|用药|药物|诊断|疫苗|就医|症状|医疗|体温|血氧|睡眠记录|饮食记录|身体检查|medication|patient|clinical|medical|hospital|health\s*(?:record|summary)|blood\s*test/i;
function createHealthMigration(h){
  const {db,root,active,one,folder,inspect,extract,signal,stagedPath,fileFor,runtimeRoot,api,p}=h;
  const edu=createOwnership(p);
  db.exec('CREATE TABLE IF NOT EXISTS health_history(sid TEXT,source TEXT,name TEXT,hash TEXT,asset TEXT,detail TEXT,PRIMARY KEY(sid,source,name,hash));'+
    'CREATE TABLE IF NOT EXISTS health_imports(id TEXT PRIMARY KEY,sid TEXT,at INTEGER,status TEXT,result TEXT);'+
    'CREATE TABLE IF NOT EXISTS health_transfers(id TEXT PRIMARY KEY,sid TEXT,at INTEGER,kind TEXT,result TEXT);'+
    'CREATE TABLE IF NOT EXISTS health_retired(sid TEXT,asset TEXT,PRIMARY KEY(sid,asset));'+
    'CREATE TABLE IF NOT EXISTS health_imported_state(sid TEXT,package TEXT,body TEXT,PRIMARY KEY(sid,package));');
  db.exec("UPDATE health_imports SET status='interrupted' WHERE status='running'");
  const installer=createInstaller(h,edu);
  let busy=false;
  const progress=(sid,id)=>(stage,done,total)=>p.progress(sid,{operationId:id,stage,done,total});
  const permitted=(file,source=false)=>{
    const dir=rootOf(file);
    for(const other of [root,...h.spaces.roots(),...p.protectedRoots()].filter(Boolean)){
      need(!isSameOrInside(other,dir)&&(!source||!isSameOrInside(dir,other)),'unsafe_path');
    }
    return dir;
  };
  async function analyze(student,file,name,expected){
    const bytes=read(file,expected),sha=hash(bytes);
    let origin;
    try{origin=await inspect(file,name,bytes,sha,runtimeRoot)}catch{origin={opaque:true,text:''}}
    const text=origin.text||'';
    const facts=origin.opaque?null:extract(text,student,origin);
    const generated=/<!--\s*edu-health-|^pageId:|^sourceAssetIdsAndVersions:/mi.test(text);
    const sensitive=!!facts?.exams||!!facts?.alias||signal(name,text)||protectedText.test(name)||protectedText.test(text)||
      !!facts?.event||!!facts?.notes?.length||!!Object.keys(facts?.fields||{}).length;
    const named=/(学生编号|学生ID|学号|Student[ _-]?ID|姓名|Student name|出生日期|DOB)\s*[:：|=]/i.test(text);
    const mismatch=named&&!facts?.fields;
    const lesson=/(作业|学科|试卷|习题|课程|成绩单|学习记录|阅读笔记|考试科目|homework|worksheet|assignment|school report|learning record)/i.test(text);
    return {hash:sha,size:bytes.length,sha1:crypto.createHash('sha1').update(bytes).digest('hex'),
      file,name,origin,facts,sensitive,generated,lesson,mismatch,opaque:!!origin.opaque};
  }
  function healthKnown(sha){
    return !!one('SELECT 1 FROM assets a WHERE hash=? AND NOT EXISTS (SELECT 1 FROM health_retired r WHERE r.sid=a.sid AND r.asset=a.id)',sha)||
      !!one("SELECT 1 FROM ops WHERE hash=? AND json_extract(meta,'$.archiveStatus')='held'",sha);
  }
  function restrictedSource(sid,id){
    // A historical batch forces the private pipeline even for a stray education file.
    // Explicit collection intent and legacy receipts of uncertain origin stay private.
    return !!one("SELECT 1 FROM ops WHERE sid=? AND json_extract(meta,'$.assetId')=? "+
      "AND coalesce(json_extract(meta,'$.source'),'') NOT IN ('history','bound_folder') AND coalesce(json_extract(meta,'$.declaredHealth'),1)=1",sid,id);
  }
  function allowEducation(a){
    need(edu.allowed(a.name)&&!a.generated&&!a.opaque&&!a.sensitive&&!a.mismatch&&!healthKnown(a.hash)&&
      !a.origin.pages?.some(p=>p.method==='ocr_failed'),'education_boundary');
  }
  function history(sid){
    return {operations:db.prepare('SELECT at,kind,result FROM health_transfers WHERE sid=? ORDER BY at DESC LIMIT 12').all(sid)
      .map(r=>({...r,result:JSON.parse(r.result)})),imports:db.prepare('SELECT at,status,result FROM health_imports WHERE sid=? ORDER BY at DESC LIMIT 5').all(sid)
      .map(r=>({...r,result:JSON.parse(r.result)}))};
  }
  function addHealth(sid,scope,items,exportView){
    const view=exportView||api.snapshot(sid),home=folder(sid);
    need(!one("SELECT 1 FROM ops WHERE sid=? AND json_extract(meta,'$.archiveStatus')='pending'",sid)&&
      !one('SELECT 1 FROM health_receiving WHERE sid=?',sid),'pending_archive');
    const assets=db.prepare('SELECT * FROM assets a WHERE sid=? AND NOT EXISTS (SELECT 1 FROM health_retired r WHERE r.asset=a.id AND r.sid=a.sid) ORDER BY id').all(sid);
    const originals=[];
    for(const a of assets){
      const quarantine=!!one('SELECT 1 FROM health_quarantine WHERE sid=? AND id=?',sid,a.id);
      if(exportView&&(quarantine||!a.active))continue;
      const status=quarantine?'quarantine':a.active?'active':'excluded';
      const item={id:a.id,name:a.name,hash:a.hash,status};
      originals.push(item);
      if(scope!=='snapshot')items.push({role:'original',file:fileFor(a),path:'health/'+(quarantine?'controlled':'raw')+'/'+a.id+'/'+a.name,sha256:a.hash});
    }
    const held=new Map(),receipts=[];
    const allowedIds=new Set(originals.map(r=>r.id));
    for(const row of db.prepare('SELECT k,hash,meta FROM ops WHERE sid=? ORDER BY rowid').all(sid)){
      const m=JSON.parse(row.meta);
      if(exportView&&(!allowedIds.has(m.assetId)||!['archived','reused'].includes(m.archiveStatus)))continue;
      if(m.archiveStatus==='retired'||m.assetId&&one('SELECT 1 FROM health_retired WHERE sid=? AND asset=?',sid,m.assetId))continue;
      receipts.push({opHash:hash(row.k),source:m.source,hash:row.hash,status:m.archiveStatus,reason:m.reason});
      if(m.archiveStatus!=='held'||held.has(row.hash))continue;
      held.set(row.hash,{name:m.name,hash:row.hash});
      if(scope!=='snapshot')items.push({role:'held',file:h.spaces.original(sid,null,row.hash)||stagedPath(row.k,m),sha256:row.hash,path:'health/held/'+row.hash+'/'+clean(m.name)});
    }
    const tasks=exportView?[]:db.prepare('SELECT kind,status,attempt,reason,updated FROM health_work WHERE sid=? ORDER BY updated').all(sid);
    const answers=db.prepare('SELECT topic,ids FROM health_wiki_answers WHERE sid=? AND revision=?').all(sid,view.revision);
    const included=new Set([...originals.map(a=>a.hash),...held.keys()]);
    const links=exportView?[]:db.prepare('SELECT source,name,hash,asset,detail FROM health_history WHERE sid=?').all(sid)
      .filter(l=>included.has(l.hash));
    const originalByHash=new Map(originals.map(a=>[a.hash,a.id]));
    for(const l of links)l.asset=originalByHash.get(l.hash)||'';
    const names=new Map(links.map(l=>[l.source+'/'+l.name,l]));
    for(const l of links){
      const d=JSON.parse(l.detail);
      const attachments=(d.attachments||[]).filter(a=>names.has(l.source+'/'+a.name))
        .map(a=>({...a,asset:names.get(l.source+'/'+a.name).asset}));
      l.detail=JSON.stringify({op:d.op,status:l.asset&&d.status==='held'?'archived':d.status,attachments,
        ...(hex(d.legacySnapshot)?{legacySnapshot:d.legacySnapshot}:{})});
    }
    const legacy=scope!=='snapshot'&&!exportView?require('./health-legacy-vault.cjs').snapshots(home):[];
    for(const archive of legacy)for(const entry of archive.entries)
      items.push({role:'legacy',path:'health/legacy/'+entry.rel,file:entry.file,sha256:entry.sha256});
    const state={revision:view.revision,originals,held:[...held.values()],receipts,tasks,answers,links,legacy:legacy.map(a=>a.id)};
    items.push({role:'state',path:'health/state.json',text:JSON.stringify(state)});
    const wikiHead=one('SELECT inventory FROM health_wiki_heads WHERE sid=?',sid);
    const inventory=JSON.parse(wikiHead.inventory);
    for(const [id,signature] of Object.entries(inventory)){
      const entry='wiki/'+id+'.md';
      items.push({role:'wiki',path:'health/'+entry,file:inside(home,entry),sha256:signature});
    }
    // index.md is a mirror of the page inventory, not a page in that inventory.
    const index=inside(home,'wiki/index.md');
    items.push({role:'wiki',path:'health/wiki/index.md',file:index,sha256:hash(read(index))});
    for(const entry of ['wiki/log.md','wiki/events.jsonl']){
      const file=inside(home,entry);
      if(fs.existsSync(file)){
        const events=[];
        for(const line of read(file).toString('utf8').split(/\r?\n/)){
          if(!line.startsWith('{'))continue;
          let ev;try{ev=JSON.parse(line)}catch{continue}
          if(!hex(ev.revision)||!['query','refactor','ingest','publish','review'].includes(ev.action))continue;
          events.push(JSON.stringify({at:Number.isFinite(new Date(ev.at).getTime())?new Date(ev.at).toISOString():null,
            action:ev.action,revision:ev.revision,...(hex(ev.version)?{version:ev.version}:{}),repairs:Number.isInteger(ev.quality?.repairs)?ev.quality.repairs:0,pages:Array.isArray(ev.pages)?ev.pages.length:0}));
        }
        items.push({role:'log',path:'health/'+entry,text:(entry.endsWith('.md')?'# Health log\n':'')+events.join('\n')+'\n'});
      }
    }
    // Recreate the portable instruction file. Never export arbitrary user directives.
    items.push({role:'template',path:'health/AGENT.md',text:'<!-- edu-health-output:wiki -->\n# Health / 健康档案\nraw → wiki → outputs\n'});
    const current=inside(home,'wiki/current.json');
    items.push({role:'derived',path:'health/wiki/current.json',file:current,sha256:hash(read(current))});
    const file=inside(home,'outputs/health_summary.md');
    if(fs.existsSync(file))items.push({role:'summary',path:'health/outputs/health_summary.md',file,sha256:hash(read(file))});
    return view.revision;
  }
  async function exportWiki(sid,input,dir,step){
    permitted(dir);
    const view=api.snapshot(sid);
    const guard=api.freeze(sid,{type:'admin'});
    const current=()=>{
      permitted(dir);
      const state=one('SELECT version FROM health_wiki_state WHERE sid=?',sid);
      need(guard===api.freeze(sid,{type:'admin'})&&input.revision===view.revision&&input.version===view.wiki.version&&
        state?.version===input.version&&!one('SELECT 1 FROM health_changes WHERE sid=?',sid),'source_changed');
    };
    current();
    const id=crypto.randomUUID();
    if(input.format==='markdown'){
      const page=api.wikiPage(sid,view.revision,input.page);
      const output=path.join(dir,'Health-'+page.id.split('/')[0]+'-'+id+'.md');
      current();
      fs.writeFileSync(output,page.markdown,{flag:'wx',flush:true,mode:0o600});
      return {output,fileCount:1};
    }
    need(input.format==='zip'&&view.records.length,'no_health_evidence');
    const items=[];
    addHealth(sid,'health',items,view);
    // Put the generated-output marker before any binary original for intake detection.
    const template=items.findIndex(i=>i.role==='template');
    need(template>=0);
    items.unshift(...items.splice(template,1));
    const output=path.join(dir,'Health-Wiki-'+id+'.zip');
    capacity(dir,2*items.reduce((n,i)=>n+(i.file?fs.statSync(i.file).size:Buffer.byteLength(i.text)),0));
    const result=await writePackage(output,{schema:'edu.student.domains.v1',scope:'health',id,created:new Date().toISOString(),
      student:edu.profile(active(sid)),wikiVersion:view.wiki.version},items,(i,n)=>step('backup',i,n),current);
    return {...result,output};
  }
  async function backup(sid,scope,dir,step){
    need(scopes.includes(scope));permitted(dir);
    const student=active(sid),identity=edu.identity(student),items=[];
    edu.resolve({student:edu.profile(student)},sid);
    const created=new Date().toISOString(),id=crypto.randomUUID();
    const revision=scope==='education'?null:addHealth(sid,scope,items);
    if(['education','combined'].includes(scope)){
      const base=edu.checkRoot(student),entries=[];
      if(fs.existsSync(base))walk(base,(rel,file)=>entries.push({rel,file}),(_,why)=>need(why!=='link','unsafe_path'));
      for(const [i,{file,rel}] of entries.entries()){
        step('screen',i,entries.length);
        need(!rel.split('/').some(v=>v.startsWith('.')||/^(agent|index|log)\.md$/i.test(v)),'unsafe_path');
        const a=await analyze(student,file,path.basename(file));
        allowEducation(a);
        items.push({role:'education',path:'education/raw/'+rel,file,sha256:a.hash});
      }
      items.push({role:'education_state',path:'education/state.json',text:JSON.stringify({count:entries.length,policy:'reindex'})});
    }
    need(edu.identity(active(sid))===identity,'identity_conflict');
    if(revision)need(api.snapshot(sid).revision===revision,'source_changed');
    const output=path.join(dir,'Student-'+scope+'-'+id+'.zip');
    capacity(dir,2*items.reduce((n,x)=>n+(x.file?fs.statSync(x.file).size:Buffer.byteLength(x.text)),0));
    const result=await writePackage(output,{schema:'edu.student.domains.v1',scope,id,created,student:edu.profile(student)},items,
      (i,n)=>step('backup',i,n));
    const summary={id,kind:'backup',scope,...result};
    db.prepare('INSERT INTO health_transfers VALUES(?,?,?,?,?)').run(id,sid,Date.now(),'backup',JSON.stringify(summary));
    return {...summary,output};
  }
  function loadState(pkg,student){
    const sid=String(student.id),all=new Map(pkg.files.map(f=>[f.path,f]));
    function take(name,role){
      const item=all.get(name);need(item&&item.role===role);all.delete(name);return item;
    }
    const json=row=>JSON.parse(read(row.file,row.sha256));
    need(scopes.includes(pkg.scope)&&hex(pkg.fingerprint));
    const plan={sid,scope:pkg.scope,op:pkg.fingerprint,health:[],education:[],held:[],logs:[]};
    if(['education','combined'].includes(pkg.scope)){
      const index=json(take('education/state.json','education_state'));
      for(const [key,item] of all)if(key.startsWith('education/raw/')){
        take(key,'education');
        plan.education.push({...item,rel:relative(key.slice('education/raw/'.length))});
      }
      need(index.count===plan.education.length);
    }
    if(pkg.scope!=='education'){
      const state=json(take('health/state.json','state'));plan.state=state;
      need(hex(state.revision)&&['originals','held','receipts','tasks','answers','links'].every(k=>Array.isArray(state[k])));
      need(state.legacy===undefined||Array.isArray(state.legacy),'invalid_package');
      plan.legacy=[];
      for(const id of state.legacy||[]){
        need(hex(id)&&pkg.scope!=='snapshot','invalid_package');
        const prefix='health/legacy/'+id+'/',manifestRow=take(prefix+'manifest.json','legacy');
        const manifest=json(manifestRow);
        need(manifest.schema==='edu.health.legacy.v1'&&manifest.id===id&&Array.isArray(manifest.entries)&&
          hash(JSON.stringify(['legacy-health-v1',manifest.entries]))===id,'invalid_package');
        plan.legacy.push({rel:id+'/manifest.json',...manifestRow});
        for(const entry of manifest.entries){
          need(entry.path!=='manifest.json'&&hex(entry.sha256),'invalid_package');
          const rel=relative(entry.path),item=take(prefix+rel,'legacy');
          need(item.sha256===entry.sha256&&read(item.file,item.sha256).length===entry.size,'invalid_package');
          plan.legacy.push({rel:id+'/'+rel,...item});
        }
      }
      const ids=new Set();
      for(const r of state.originals){
        need(hex(r.hash)&&r.id===hash(JSON.stringify([sid,'health',r.hash]))&&!ids.has(r.id)&&
          ['active','excluded','quarantine'].includes(r.status));ids.add(r.id);clean(r.name);
        const row=one('SELECT * FROM assets WHERE sid=? AND id=?',sid,r.id);
        if(pkg.scope==='snapshot')need(row&&row.hash===r.hash,'snapshot_requires_originals');
        const file=pkg.scope==='snapshot'?fileFor(row):take('health/'+(r.status==='quarantine'?'controlled':'raw')+'/'+r.id+'/'+r.name,'original').file;
        plan.health.push({name:r.name,hash:r.hash,id:r.id,status:r.status,file});
      }
      const heldHashes=new Set();
      for(const r of state.held){
        need(hex(r.hash)&&clean(r.name)&&!heldHashes.has(r.hash));heldHashes.add(r.hash);
        if(pkg.scope==='snapshot'){
          const receipt=one("SELECT k,meta FROM ops WHERE sid=? AND hash=? AND json_extract(meta,'$.archiveStatus')='held'",sid,r.hash);
          need(receipt,'snapshot_requires_originals');
          read(stagedPath(receipt.k,JSON.parse(receipt.meta)),r.hash);
        }else plan.held.push({name:r.name,hash:r.hash,file:take('health/held/'+r.hash+'/'+r.name,'held').file});
      }
      take('health/AGENT.md','template');take('health/wiki/index.md','wiki');
      // A readable snapshot for the owner only. Never deserialize its derived measurements into the live account.
      take('health/wiki/current.json','derived');
      for(const [key,item] of all){
        if(/^health\/wiki\/(Profile|Visits|Summaries|Indicators|Conditions|Interventions|Synthesis|Queries)\/[a-z0-9-]+\.md$/.test(key))take(key,'wiki');
        else if(['health/wiki/log.md','health/wiki/events.jsonl'].includes(key))plan.logs.push(take(key,'log'));
        else if(key==='health/outputs/health_summary.md')take(key,'summary');
      }
    }
    need(!all.size,'invalid_package');
    return plan;
  }
  async function restore(sid,file,step){
    const parent=folderForStage(),stage=fs.mkdtempSync(path.join(parent,'restore-'));
    try{
      const pkg=await unpack(file,stage,(i,n)=>step('verify',i,n));
      const {student,create}=edu.resolve(pkg,sid);
      if(pkg.scope!=='education')need(h.spaces.available(String(student.id)),'health_paused');
      const plan=loadState(pkg,student);
      need(!create||plan.scope!=='snapshot','snapshot_requires_originals');
      if(create){
        for(const table of ['health_patient_map','health_bindings','health_locations','assets','ops','grants','consultations','health_receiving','health_work','health_quarantine','health_history','health_retired'])
          need(!one('SELECT 1 FROM '+table+' WHERE sid=?',plan.sid),'identity_conflict');
        const orphan=path.join(root,'students',plan.sid);
        if(fs.existsSync(orphan)){
          // A prior rollback can leave empty directory skeletons. Never adopt orphan files.
          const empty=dir=>{
            rootOf(dir);
            for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
              need(entry.isDirectory()&&!entry.isSymbolicLink(),'identity_conflict');empty(path.join(dir,entry.name));
            }
          };
          empty(orphan);
        }
      }
      const count=plan.health.length+plan.education.length;
      let done=0;
      for(const r of plan.health){
        step('extract',++done,count);
        if(r.status==='quarantine'){
          r.sha1=crypto.createHash('sha1').update(read(r.file,r.hash)).digest('hex');continue;
        }
        const a=await analyze(student,r.file,r.name,r.hash);
        need(!a.generated,'restore_unverified');
        r.sha1=a.sha1;
        const partial=a.origin.pages?.some(p=>p.method==='ocr_failed');
        const usable=a.facts?.fields&&(a.facts.exams||[a.facts]).some(b=>
          b.date&&(b.event||b.notes?.length||Object.keys(b.fields).length));
        if(a.opaque||!a.facts?.fields||partial&&!usable){
          // Never replace a verified local version with a less certain imported projection.
          const existing=one('SELECT * FROM assets WHERE id=? AND sid=?',r.id,plan.sid);
          if(existing&&!one('SELECT 1 FROM health_quarantine WHERE sid=? AND id=?',plan.sid,r.id)){
            read(fileFor(existing),r.hash);
            need(one('SELECT seal FROM fact_seals WHERE asset=?',r.id)?.seal===h.seal(existing),'restore_unverified');
            r.keepLocal=true;
            r.facts=JSON.parse(existing.facts);
            continue;
          }
          r.restorePending=r.status==='active';
          r.status='quarantine';
          continue;
        }
        r.facts=a.facts;
        r.retryPages=!!partial&&r.status==='active';
      }
      for(const r of plan.held)r.sha1=crypto.createHash('sha1').update(read(r.file,r.hash)).digest('hex');
      const blocked=new Set([...plan.health,...plan.held].map(r=>r.hash));
      for(const r of plan.education){
        step('screen',++done,count);
        const a=await analyze(student,r.file,path.basename(r.rel),r.sha256);
        allowEducation(a);need(!blocked.has(a.hash),'education_boundary');
        Object.assign(r,{hash:a.hash,sha1:a.sha1,size:a.size});
      }
      const live=edu.resolve(pkg,sid);
      need(live.create===create&&edu.raw(live.student)===edu.raw(student),'identity_conflict');
      step('commit',0,1);
      return installer.commit(live.student,create,plan);
    }finally{
      // Cleanup failures must not report a committed merge as failed. The next recovery sweeps the scratch area.
      try{if(path.dirname(stage)===parent&&path.basename(stage).startsWith('restore-'))fs.rmSync(stage,{recursive:true,force:true})}catch{}
    }
  }
  function folderForStage(){return h.checkedDirectory(root,'transfer-staging')}
  async function correct(sid,action,input,file){
    const s=active(sid),identity=edu.identity(s),op=crypto.randomUUID();
    const plan={sid,op,direction:action,scope:'correction',health:[],education:[],held:[],logs:[]};
    if(action==='toHealth'){
      edu.checkInput(s,file);
      const a=await analyze(s,file,path.basename(file));
      if(input.discoveryHash){
        need(input.discoveryHash===a.hash&&healthKnown(a.hash),'source_changed');
      }else need(!a.generated&&a.sensitive,'no_health_evidence');
      plan.remove=edu.candidate(s,file,read(file,a.hash));
      plan.remove.hash=a.hash;
      if(input.discoveryHash){
        need(!plan.remove.materials.length&&!plan.remove.uploads.length&&!plan.remove.asset,'shared_source');
        const prior=one('SELECT id FROM assets WHERE sid=? AND hash=?',sid,a.hash);
        if(prior) {
          const existing=one('SELECT * FROM assets WHERE sid=? AND id=?',sid,prior.id);
          read(fileFor(existing),a.hash);
        }else{
          const held=one("SELECT k,meta FROM ops WHERE sid=? AND hash=? AND json_extract(meta,'$.archiveStatus')='held'",sid,a.hash);
          need(held,'source_changed');
          read(stagedPath(held.k,JSON.parse(held.meta)),a.hash);
        }
        need(identity===edu.identity(active(sid))&&edu.raw(active(sid))===edu.raw(s),'identity_conflict');
        return installer.commit(s,false,plan);
      }
      if(a.opaque||!a.facts?.fields||!(a.facts.exams||[a.facts]).some(f=>f.event||f.notes?.length||Object.keys(f.fields).length))plan.held.push(a);
      else plan.health.push({...a,id:hash(JSON.stringify([sid,'health',a.hash])),status:'active'});
    }else{
      const view=api.snapshot(sid);
      need(input.revision===view.revision&&hex(input.asset),'source_changed');
      const asset=one('SELECT * FROM assets WHERE sid=? AND id=? AND active=1',sid,input.asset);
      need(asset&&!one('SELECT 1 FROM health_quarantine WHERE sid=? AND id=?',sid,asset.id),'source_changed');
      need(!restrictedSource(sid,asset.id),'education_boundary');
      const a=await analyze(s,fileFor(asset),asset.name,asset.hash);
      const old=JSON.parse(asset.facts);
      need(a.lesson&&a.facts?.fields&&!a.sensitive&&!a.opaque&&!a.generated&&!a.mismatch&&
        !a.origin.pages?.some(x=>x.method==='ocr_failed')&&
        !old.exams&&!old.alias&&!old.issues?.some(x=>['missing_unit','unsupported_unit','ambiguous_reading','ocr_failed'].includes(x.reason))&&old.account===a.facts.account&&
        !Object.keys(old.fields||{}).length&&!old.event&&!old.notes?.length&&edu.allowed(asset.name)&&
        !one('SELECT 1 FROM assets WHERE hash=? AND id<>?',asset.hash,asset.id)&&
        !one("SELECT 1 FROM ops WHERE hash=? AND json_extract(meta,'$.archiveStatus')='held'",asset.hash),'education_boundary');
      need(api.snapshot(sid).revision===input.revision,'source_changed');
      plan.retire=asset.id;
      plan.education.push({...a,rel:asset.name});
    }
    const live=active(sid);
    need(identity===edu.identity(live)&&edu.raw(live)===edu.raw(s),'identity_conflict');
    return installer.commit(s,false,plan);
  }
  async function execute(action,sid,input,chosen){
    need(!busy,'transfer_busy');busy=true;
    const id=crypto.randomUUID(),step=progress(sid,id);
    try{
      recover();
      if(['location','takeover','bindSource','clearSource','enableHealth','scanInterval'].includes(action)){
        const result=await h.spaces.configure(sid,action,input,chosen,step);
        if(action==='takeover')await api.snapshot(sid);
        try{h.onChange(sid,null)}catch{}
        return result;
      }
      if(sid)need(h.spaces.available(sid),'health_paused');
      if(action==='scanSource'){
        const b=h.spaces.sourceFor(sid);
        need(input.version===undefined||input.version===b.version,'source_changed');
        const signature=()=>{
          const list=[];
          walk(b.source,(name,file)=>{
            const s=fs.statSync(file);
            list.push([name,s.size,s.mtimeMs,s.ctimeMs]);
          },name=>list.push([name,'skip']));
          return hash(JSON.stringify(list));
        };
        const before=signature();
        const mount=h.spaces.mount(sid);
        let externalSnapshot=null;
        const syncExternal=async()=>{
          if(!mount)return null;
          const legacy=require('./health-legacy-vault.cjs'),vault=legacy.detect(mount.root);
          need(vault&&vault.raw===mount.raw&&path.join(vault.root,vault.wiki)===mount.wiki,'source_changed');
          const frozen=api.freeze(sid,{type:'admin'});
          const snapshot=await legacy.snapshot({vault,home:folder(sid),external:true,
            guard:()=>{h.spaces.sourceFor(sid);return api.freeze(sid,{type:'admin'})===frozen},progress:step});
          // Reject corrupt structured output before publishing any new head.
          legacy.historicalTrends(folder(sid),[],legacy.snapshots(folder(sid),snapshot.id));
          need(api.freeze(sid,{type:'admin'})===frozen,'identity_conflict');
          return {...snapshot,changed:api.activateExternal(sid,snapshot.id)};
        };
        if(before===b.signature&&!input.force){
          externalSnapshot=await syncExternal();
          h.spaces.scanResult(sid,b.status==='partial'?'partial':'current');
          return {unchanged:!externalSnapshot?.changed,externalSnapshot};
        }
        const result=await importHistory({sid,dir:b.source,intake:api,db,progress:step,automatic:true,
          scope:()=>{h.spaces.sourceFor(sid);return api.freeze(sid,{type:'admin'})}});
        externalSnapshot=await syncExternal();
        const unchanged=signature()===before;
        // A stable, partially unreadable folder is retried on change or an explicit rescan only.
        h.spaces.scanResult(sid,result.failed||result.issueCount?'partial':'current',unchanged?before:'');
        try{h.onChange(sid,null)}catch{}
        return {...result,externalSnapshot};
      }
      if(action==='history'){
        permitted(chosen,true);
        const legacy=require('./health-legacy-vault.cjs');
        const vault=legacy.detect(chosen),frozen=api.freeze(sid,{type:'admin'});
        const snapshot=vault?await legacy.snapshot({vault,home:folder(sid),guard:()=>api.freeze(sid,{type:'admin'})===frozen,progress:step}):null;
        need(api.freeze(sid,{type:'admin'})===frozen,'identity_conflict');
        const result=await importHistory({sid,dir:vault?vault.raw:chosen,intake:api,db,progress:step,scope:()=>api.freeze(sid,{type:'admin'})});
        if(snapshot){
          result.legacySnapshot={id:snapshot.id,files:snapshot.files,reused:snapshot.reused,issues:snapshot.issues.length};
          db.prepare("UPDATE health_history SET detail=json_set(detail,'$.legacySnapshot',?) WHERE sid=? AND source=?")
            .run(snapshot.id,sid,result.sourceId);
          db.prepare('UPDATE health_imports SET result=? WHERE id=? AND sid=?').run(JSON.stringify(result),result.id,sid);
        }
        return result;
      }
      if(action==='reportExport'){
        const dir=permitted(chosen);
        need(['html','pdf'].includes(input.format)&&typeof input.generate==='function','invalid_package');
        const bytes=input.generate();
        need(Buffer.isBuffer(bytes)&&bytes.length&&dir===permitted(chosen),'health_publication_changed');
        const name='health-'+input.revisionId.slice(0,12)+'-'+(input.language==='en'?'en':'zh')+'-'+id+'.'+input.format;
        const target=path.join(dir,name);
        const fd=fs.openSync(target,'wx',0o600);
        try{fs.writeFileSync(fd,bytes);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
        return {name,path:target};
      }
      if(action==='wikiExport')return await exportWiki(sid,input,chosen,step);
      if(action==='export')return await backup(sid,input.scope,chosen,step);
      if(action==='recover')return await restore(sid,chosen,step);
      if(action==='toHealth'||action==='toEducation')return await correct(sid,action,input,chosen);
      need(false);
    }finally{busy=false}
  }
  function recover(){
    installer.recover();
    // Only remove private scratch files with our own generated names. Keep unknown files intact.
    const parent=folderForStage();
    for(const entry of fs.readdirSync(parent,{withFileTypes:true})){
      if(!entry.isDirectory()||entry.isSymbolicLink()||!/^restore-[a-zA-Z0-9]{6}$/.test(entry.name))continue;
      const dir=rootOf(path.join(parent,entry.name));
      for(const piece of fs.readdirSync(dir,{withFileTypes:true})){
        if(!piece.isFile()||!/^[-a-f0-9]{36}\.(bin|pdf|png|jpe?g|webp|bmp|tiff?|docx|xlsx|pptx|ofd)$/.test(piece.name))continue;
        fs.unlinkSync(inside(dir,piece.name));
      }
      if(!fs.readdirSync(dir).length)fs.rmdirSync(dir);
    }
  }
  return {execute,history,recover,busy:()=>busy};
}
module.exports={createHealthMigration};
