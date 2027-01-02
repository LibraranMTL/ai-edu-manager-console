'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {hash,need,read,rootOf,inside,capacity,relative}=require('./health-package.cjs');
const {isSameOrInside}=require('./host-migration.cjs');
const overlaps=(a,b)=>isSameOrInside(a,b)||isSameOrInside(b,a);
function createSpaces({db,root,ports,checkedDirectory,active,freeze,files}){
  db.exec('CREATE TABLE IF NOT EXISTS health_bindings(sid TEXT PRIMARY KEY,version INTEGER,enabled INTEGER,home TEXT,token TEXT,source TEXT,stamp TEXT,owner TEXT,due INTEGER,last INTEGER,status TEXT,signature TEXT);'+
    'CREATE TABLE IF NOT EXISTS health_locations(sid TEXT,version INTEGER,home TEXT,changed INTEGER,PRIMARY KEY(sid,version));');
  db.exec('CREATE TABLE IF NOT EXISTS health_scan_intervals(sid TEXT PRIMARY KEY,interval INTEGER NOT NULL)');
  const intervals=new Set([0,300000,3600000,86400000,604800000]);
  const intervalFor=sid=>db.prepare('SELECT interval FROM health_scan_intervals WHERE sid=?').get(sid)?.interval??(one.get(sid)?300000:3600000);
  const one=db.prepare('SELECT * FROM health_bindings WHERE sid=?');
  const defaults=sid=>({sid,version:0,enabled:1,home:'',token:'',source:'',stamp:'',owner:'',due:0,last:0,status:'',signature:''});
  const binding=sid=>one.get(sid)||defaults(sid);
  db.exec('CREATE TABLE IF NOT EXISTS health_vault_mounts(sid TEXT PRIMARY KEY,root TEXT,raw TEXT,wiki TEXT,outputs TEXT,stamp TEXT,owner TEXT);'+
    'CREATE TABLE IF NOT EXISTS health_vault_originals(sid TEXT,sha TEXT,asset TEXT,rel TEXT,PRIMARY KEY(sid,sha));');
  const mount=sid=>db.prepare('SELECT * FROM health_vault_mounts WHERE sid=?').get(sid);
  function checkedMount(sid){
    const v=mount(sid);
    if(v){
      need(identity(active(sid))===v.owner&&stamp(v.root)===v.stamp,'health_location_offline');
      for(const dir of [v.raw,v.wiki,v.outputs])rootOf(dir);
    }
    return v;
  }
  function original(sid,asset,sha){
    const v=checkedMount(sid);
    if(!v)return;
    const row=sha?db.prepare('SELECT rel FROM health_vault_originals WHERE sid=? AND sha=?').get(sid,sha):
      db.prepare('SELECT rel FROM health_vault_originals WHERE sid=? AND asset=?').get(sid,asset);
    if(row)return inside(v.raw,row.rel);
  }
  function registerOriginal(sid,file,sha){
    const v=checkedMount(sid);
    if(!v)return;
    const rel=path.relative(v.raw,file).split(path.sep).join('/');
    need(inside(v.raw,rel)===file,'unsafe_path');
    read(file,sha);
    db.prepare('INSERT OR IGNORE INTO health_vault_originals VALUES(?,?,?,?)').run(sid,sha,hash(JSON.stringify([sid,'health',sha])),rel);
  }
  const roots=()=>db.prepare("SELECT home AS dir FROM health_locations UNION SELECT source AS dir FROM health_bindings WHERE source<>'' UNION SELECT root AS dir FROM health_vault_mounts").all().map(r=>r.dir);
  function distinct(dir,ignore='',target=dir){
    rootOf(dir);
    need(path.dirname(dir)!==dir,'unsafe_path');
    const restored=require('./health-host-backup.cjs').insideRestoredLocation(root,dir)&&
      (Array.isArray(ignore)?ignore:[ignore]).includes(dir);
    const userData=path.dirname(path.dirname(root));
    for(const other of [root,...(ports?.protectedRoots()||[])].filter(Boolean)){
      if(restored&&(other===root||other===userData))continue;
      need(!overlaps(dir,other),'unsafe_path');
    }
    for(const other of roots())if(!(Array.isArray(ignore)?ignore:[ignore]).includes(other))need(!overlaps(target,other),'unsafe_path');
  }
  function identity(s){
    return hash(JSON.stringify([s.id,s.loginId,s.name,s.birthDate||'']));
  }
  function current(sid){
    const b=binding(sid);
    return b.home||path.join(root,'students',sid,'健康');
  }
  function requireHome(b){
    if(!b.home)return;
    const file=inside(b.home,'.health-space');
    need(fs.lstatSync(file).size===64&&read(file).toString()===b.token,'health_location_offline');
  }
  function available(sid){
    const b=binding(sid),v=checkedMount(sid);
    if(v)distinct(v.root,[v.root,v.raw,b.home]);
    if(b.home){
      requireHome(b);
      distinct(b.home,[b.home,v?.root,v?.raw]);
    }
    return !!b.enabled;
  }
  function folder(sid,...tail){
    const b=binding(sid),v=checkedMount(sid);
    if(v&&tail[0]==='raw')return checkedDirectory(v.raw,...tail.slice(1));
    if(v&&['待归属原件','身份冲突原件'].includes(tail[0]))return checkedDirectory(v.root,...tail);
    if(!b.home)return checkedDirectory(root,'students',sid,'健康',...tail);
    requireHome(b);
    return checkedDirectory(b.home,...tail);
  }
  const stamp=dir=>{
    rootOf(dir);
    const st=fs.statSync(dir,{bigint:true});
    return hash([st.dev,st.ino,st.birthtimeNs].join(':'));
  };
  function info(sid){
    const b=binding(sid);
    let online=true;
    try{available(sid)}catch{online=false}
    const v=mount(sid);
    return {home:v?.root||current(sid),raw:v?.raw,wiki:v?.wiki,outputs:v?.outputs,mode:v?'vault':'managed',version:b.version,enabled:!!b.enabled,online,source:b.source,status:b.status,last:b.last,scanInterval:intervalFor(sid)};
  }
  function due(){
    return db.prepare("SELECT b.sid FROM health_bindings b LEFT JOIN health_scan_intervals i ON i.sid=b.sid WHERE b.enabled=1 AND b.source<>'' AND coalesce(i.interval,300000)>0 AND b.due<=? ORDER BY b.due,b.sid LIMIT 1").get(Date.now())?.sid;
  }
  function sourceFor(sid){
    const b=binding(sid);
    need(b.enabled&&b.source&&identity(active(sid))===b.owner&&stamp(b.source)===b.stamp,'identity_conflict');
    const v=mount(sid);distinct(b.source,[b.source,v?.root]);available(sid);
    return b;
  }
  function scanResult(sid,status,signature){
    db.prepare("UPDATE health_bindings SET status=?,last=?,due=?,signature=coalesce(?,signature) WHERE sid=?")
      .run(status,Date.now(),Date.now()+(intervalFor(sid)||3600000),signature??null,sid);
  }
  // Snapshot the managed tree only. Reject all links and never use a package-supplied path.
  async function copySpace(sid,dir,token,progress){
    files.flush(sid);
    const from=folder(sid),entries=[];
    // Preserve existing managed mirrors, including empty files. Empty raw originals remain invalid.
    let total=0;
    function walk(base,prefix){
      for(const e of fs.readdirSync(base,{withFileTypes:true})){
        if(!prefix&&e.name==='.health-space')continue;
        const rel=relative(prefix+e.name),src=inside(from,rel);
        need(!e.isSymbolicLink()&&entries.length<50000,'unsafe_path');
        if(e.isDirectory())walk(src,rel+'/');
        else{
          const stat=fs.lstatSync(src);
          need(stat.isFile()&&stat.nlink===1&&stat.size<=100*1024**2,'unsafe_path');
          total+=stat.size;entries.push({rel,src});
        }
      }
    }
    walk(from,'');
    capacity(dir,total);
    const parent=checkedDirectory(dir,sid);
    const target=path.join(parent,'健康');
    need(!fs.existsSync(target),'target_exists');
    const stage=await fs.promises.mkdtemp(path.join(parent,'.health-copy-'));
    try{
      for(const [i,e] of entries.entries()){
        const dst=inside(stage,e.rel,true);
        const bytes=fs.statSync(e.src).size?read(e.src):Buffer.alloc(0);e.digest=hash(bytes);e.empty=!bytes.length;
        await fs.promises.writeFile(dst,bytes,{flag:'wx',mode:0o600,flush:true});
        if(e.empty)need(!fs.statSync(dst).size,'source_changed');else read(dst,e.digest);
        progress('relocate',i+1,entries.length);
      }
      for(const e of entries){
        const src=inside(from,e.rel);
        if(e.empty)need(fs.lstatSync(src).isFile()&&!fs.statSync(src).size,'source_changed');
        else read(src,e.digest);
      }
      for(const a of db.prepare('SELECT id,name,hash FROM assets WHERE sid=?').all(sid))
        read(inside(stage,'raw/'+a.id+'/'+a.name),a.hash);
      for(const subdir of ['raw','wiki','outputs'])checkedDirectory(stage,subdir);
      fs.writeFileSync(path.join(stage,'.health-space'),token,{flag:'wx',mode:0o600,flush:true});
      need(!fs.existsSync(target),'target_exists');
      fs.renameSync(stage,target);
      return target;
    }finally{
      if(path.dirname(stage)===parent&&path.basename(stage).startsWith('.health-copy-')&&fs.existsSync(stage))
        fs.rmSync(stage,{recursive:true,force:true});
    }
  }
  async function configure(sid,action,input,chosen,progress){
    const student=active(sid),before=binding(sid),guard=freeze(sid,{type:'admin'});
    need(input.version===before.version,'source_changed');
    const next={...before,version:before.version+1};
    let takeover=null;
    const scanInterval=intervalFor(sid);
    if(action==='takeover'){
      need(!mount(sid)&&available(sid),'target_exists');
      need(!db.prepare("SELECT 1 FROM health_receiving WHERE sid=? UNION ALL SELECT 1 FROM ops WHERE sid=? AND json_extract(meta,'$.archiveStatus')='pending'").get(sid,sid),'pending_archive');
      distinct(chosen);
      const vault=require('./health-legacy-vault.cjs').detect(chosen);
      need(vault,'legacy_structure_ambiguous');
      const raw=rootOf(vault.raw),wiki=rootOf(path.join(vault.root,vault.wiki)),outputs=rootOf(path.join(vault.root,'outputs'));
      const prior=db.prepare("SELECT DISTINCT name,hash FROM health_history WHERE sid=? AND json_extract(detail,'$.legacySnapshot') IS NOT NULL").all(sid);
      need(prior.length,'snapshot_requires_originals');
      const byHash=new Map();
      for(const r of prior){
        const name=r.name.replace(/\\/g,'/'),prefix=path.basename(raw)+'/';
        const rel=name.startsWith(prefix)?name.slice(prefix.length):name,file=inside(raw,rel);read(file,r.hash);
        if(!byHash.has(r.hash))byHash.set(r.hash,rel);
      }
      // Verify the exact previously imported Wiki and chart bytes before mounting.
      for(const a of require('./health-legacy-vault.cjs').snapshots(current(sid)))
        for(const e of a.entries.filter(e=>!e.rel.endsWith('/manifest.json')))
          read(inside(vault.root,e.rel.slice(a.id.length+1)),e.sha256);
      // Existing new uploads, if any, are copied under their immutable asset ID.
      for(const a of db.prepare('SELECT id,name,hash FROM assets WHERE sid=?').all(sid)){
        if(byHash.has(a.hash))continue;
        const rel=a.id+'/'+a.name,from=inside(current(sid),'raw/'+rel),to=inside(raw,rel,true);
        const bytes=read(from,a.hash);
        if(!fs.existsSync(to))fs.writeFileSync(to,bytes,{flag:'wx',mode:0o600,flush:true});
        read(to,a.hash);byHash.set(a.hash,rel);
      }
      takeover={root:vault.root,raw,wiki,outputs,stamp:stamp(vault.root),owner:identity(student),byHash};
      Object.assign(next,{source:raw,stamp:stamp(raw),owner:identity(student),status:'queued',last:0,signature:'',due:Date.now()+(scanInterval||3600000)});
    }else if(action==='location'){
      need(!mount(sid),'vault_mounted');
      need(available(sid)&&!db.prepare("SELECT 1 FROM health_receiving WHERE sid=? UNION ALL SELECT 1 FROM ops WHERE sid=? AND json_extract(meta,'$.archiveStatus')='pending'").get(sid,sid),'pending_archive');
      distinct(chosen,'',path.join(chosen,sid,'健康'));
      next.token=crypto.randomBytes(32).toString('hex');
      next.home=await copySpace(sid,chosen,next.token,progress);
    }else if(action==='bindSource'){
      need(!mount(sid),'vault_mounted');
      distinct(chosen);
      Object.assign(next,{source:chosen,stamp:stamp(chosen),owner:identity(student),status:'queued',last:0,signature:'',due:0});
    }else if(action==='clearSource'){
      Object.assign(next,{source:'',stamp:'',owner:'',status:'',last:0,signature:'',due:0});
    }else if(action==='scanInterval'){
      need(Number.isSafeInteger(input.interval)&&intervals.has(input.interval),'invalid_scan_interval');
      next.due=Date.now()+(input.interval||3600000);
    }else if(action==='enableHealth'){
      need(typeof input.enabled==='boolean');
      next.enabled=Number(input.enabled);
    }else need(false);
    need(guard===freeze(sid,{type:'admin'})&&binding(sid).version===before.version,'source_changed');
    db.exec('BEGIN IMMEDIATE');
    try{
      if(takeover){
        db.prepare('INSERT INTO health_vault_mounts VALUES(?,?,?,?,?,?,?)').run(sid,takeover.root,takeover.raw,takeover.wiki,takeover.outputs,takeover.stamp,takeover.owner);
        const save=db.prepare('INSERT INTO health_vault_originals VALUES(?,?,?,?)');
        for(const [sha,rel] of takeover.byHash)save.run(sid,sha,hash(JSON.stringify([sid,'health',sha])),rel);
      }
      if(action==='location'){
        // Freeze archived paths once, including receipts written before versioned locations.
        db.prepare("UPDATE ops SET meta=json_set(meta,'$.archivedFolder',?) WHERE sid=? AND json_extract(meta,'$.archiveStatus') IN ('archived','reused') AND json_extract(meta,'$.archivedFolder') IS NULL")
          .run(path.join(current(sid),'raw'),sid);
        db.prepare('INSERT INTO health_locations VALUES(?,?,?,?)').run(sid,next.version,next.home,Date.now());
      }
      db.prepare('INSERT OR REPLACE INTO health_scan_intervals VALUES(?,?)').run(sid,action==='scanInterval'?input.interval:scanInterval);
      db.prepare('INSERT OR REPLACE INTO health_bindings VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(sid,next.version,next.enabled,next.home,next.token,next.source,next.stamp,next.owner,next.due,next.last,next.status,next.signature);
      db.exec('COMMIT');
    }catch(e){db.exec('ROLLBACK');throw e}
    return info(sid);
  }
  return {folder,info,current,available,roots,configure,sourceFor,due,scanResult,binding,mount:checkedMount,original,registerOriginal};
}
module.exports={createSpaces};
