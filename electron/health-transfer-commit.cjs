'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {need,hash,read,clean,relative,inside,rootOf,capacity}=require('./health-package.cjs');
const {isSameOrInside}=require('./host-migration.cjs');

function createInstaller(h,edu){
  const {db,root,one,folder,fileFor,files,compile,seal,work,active,api,key,checkedDirectory,onChange}=h;
  db.exec('CREATE TABLE IF NOT EXISTS health_install(id TEXT PRIMARY KEY,sid TEXT,body TEXT)');
  const journal=db.prepare('DELETE FROM health_install WHERE id=?');
  function storage(sid,file){
    if(isSameOrInside(root,file))return root;
    const home=h.spaces.current(sid);
    need(isSameOrInside(home,file),'unsafe_path');
    h.spaces.folder(sid);
    return home;
  }
  function recover(){
    for(const row of db.prepare('SELECT * FROM health_install').all()){
      const j=JSON.parse(row.body),s=j.student;
      need(j.id===row.id&&String(s.id)===row.sid,'recovery_blocked');
      // A withdrawal is undone only from an exact copy made before the original left education.
      if(j.remove){
        const dest=inside(edu.raw(s),j.remove.rel);
        if(!fs.existsSync(dest)){
          const data=read(j.remove.backup,j.remove.hash);
          fs.writeFileSync(dest,data,{flag:'wx',mode:0o600,flush:true});
        }
        read(dest,j.remove.hash);
      }
      edu.rollback(s,j);
      for(const a of [...j.created].reverse()){
        const base=a.education?edu.raw(s):storage(row.sid,a.path);
        need(isSameOrInside(base,a.path),'recovery_blocked');
        const temp=a.path+'.'+j.id+'.part';
        if(fs.existsSync(temp)){
          const part=inside(base,path.relative(base,temp).split(path.sep).join('/'));
          need(fs.lstatSync(part).isFile(),'recovery_blocked');
          fs.unlinkSync(part);
        }
        if(!fs.existsSync(a.path))continue;
        const file=inside(base,path.relative(base,a.path).split(path.sep).join('/'));
        read(file,a.hash);fs.unlinkSync(file);
      }
      if(j.create&&fs.existsSync(s.rootPath)){
        // Preserve incomplete workspace metadata for recovery. Never remove a directory tree.
        rootOf(s.rootPath);
        const target=path.join(path.dirname(s.rootPath),'migration-rollbacks');
        fs.mkdirSync(target,{recursive:true});rootOf(target);
        const reserved=path.join(target,'student-'+j.id);
        need(!fs.existsSync(reserved),'recovery_blocked');
        fs.renameSync(s.rootPath,reserved);
      }
      journal.run(j.id);
    }
  }
  function commit(s,create,plan){
    const {sid,scope,op}=plan;
    need(sid===String(s.id)&&!one('SELECT 1 FROM health_install'),'transfer_busy');
    const health=scope!=='education',education=plan.education.length>0||!!plan.remove;
    if(!create)need(edu.identity(active(sid))===edu.identity(s),'identity_conflict');
    if(education)edu.preflight(s,create);
    if(health)files.flush(sid);
    const base=edu.checkRoot(s),id=crypto.randomUUID();
    const j={id,student:{...edu.profile(s),rootPath:s.rootPath,rawPath:base,summaryPath:s.summaryPath,outputPath:s.outputPath},
      create,digest:education&&!create?edu.digest(s):null,add:[],created:[],remove:plan.remove||null};
    const tasks=[],used=new Set(),hashes=new Set();

    const blocked=new Set([...plan.health,...plan.held].map(a=>a.hash));
    if(!plan.remove)for(const a of [...plan.health,...plan.held]){
      const existing=edu.asset({sha256:a.hash,sha1:a.sha1});
      need(!existing,'education_boundary');
    }
    const result={id,kind:scope==='correction'?'correction':'recover',scope,archived:0,reused:0,held:0,education:0,reextracted:0};
    if(plan.direction){
      result.direction=plan.direction;
      result.inputHash=plan.remove?.hash||plan.education[0]?.hash;
    }
    const register=(file,src,sha,education=false)=>{
      need(!fs.existsSync(file)&&!used.has(file.toLowerCase()),'target_exists');
      used.add(file.toLowerCase());
      j.created.push({path:file,hash:sha,education});
      tasks.push({file,src,sha,education});
    };
    for(const a of plan.education){
      need(!blocked.has(a.hash),'education_boundary');
      const rel=relative(a.rel);
      need(!rel.split('/').some(v=>v.startsWith('.')||/^(agent|index|log)\.md$/i.test(v)),'unsafe_path');
      const existing=edu.asset({sha256:a.hash,sha1:a.sha1});
      if(existing){
        need(existing.path&&isSameOrInside(base,existing.path),'shared_source');
        edu.checkInput(s,existing.path);read(existing.path,a.hash);
        result.reused++;continue;
      }
      if(hashes.has(a.hash)){result.reused++;continue}
      hashes.add(a.hash);
      let name=rel,file=path.join(base,rel);
      if(fs.existsSync(file)||used.has(file.toLowerCase())){
        if(fs.existsSync(file)&&hash(read(inside(base,name)))===a.hash){result.reused++;continue}
        const ext=path.extname(name);
        name=path.posix.join(path.posix.dirname(rel),path.basename(rel,ext)+'-'+a.hash.slice(0,12)+ext);
        file=path.join(base,name);
      }
      register(file,a.file,a.hash,true);
      j.add.push({rel:name,hash:a.hash,sha1:a.sha1,size:a.size,id:'student-'+crypto.randomUUID()});
    }
    for(const a of plan.health){
      const existing=one('SELECT * FROM assets WHERE sid=? AND id=?',sid,a.id);
      if(existing){
        need(existing.hash===a.hash&&!one('SELECT 1 FROM health_retired WHERE sid=? AND asset=?',sid,a.id),'source_changed');
        read(fileFor(existing),a.hash);
        need(!!one('SELECT 1 FROM health_quarantine WHERE sid=? AND id=?',sid,a.id)===(a.status==='quarantine'),'identity_conflict');
        result.reused++;a.existing=existing;
      }else{
        const file=fileFor({sid,id:a.id,name:a.name});
        register(file,a.file,a.hash);result.archived++;
      }
    }
    for(const a of plan.held){
      const prior=one("SELECT * FROM ops WHERE sid=? AND hash=? AND json_extract(meta,'$.archiveStatus')='held'",sid,a.hash);
      if(prior){read(h.stagedPath(prior.k,JSON.parse(prior.meta)),a.hash);result.reused++;continue}
      a.stage=crypto.randomUUID()+'.bin';
      register(path.join(checkedDirectory(root,'controlled'),a.stage),a.file,a.hash);result.held++;
    }
    if(plan.state){
      const dir=folder(sid,'history',plan.op);
      for(const log of plan.logs){
        const file=path.join(dir,path.basename(log.path));
        if(fs.existsSync(file))read(file,log.sha256);else register(file,log.file,log.sha256);
      }
    }
    for(const item of plan.legacy||[]){
      const home=folder(sid),file=inside(home,'history/legacy/'+relative(item.rel),true);
      if(fs.existsSync(file))read(file,item.sha256);
      else register(file,item.file,item.sha256);
    }
    if(j.remove){
      const dir=folder(sid,'history','corrections');
      j.remove.backup=path.join(dir,id+'.bin');
      const from=inside(base,j.remove.rel);
      const b=read(from,j.remove.hash);
      fs.writeFileSync(j.remove.backup,b,{flag:'wx',mode:0o600,flush:true});read(j.remove.backup,j.remove.hash);
    }
    const bytes=tasks.reduce((n,t)=>n+fs.statSync(t.src).size,0);
    capacity(root,tasks.reduce((n,t)=>n+(!t.education&&isSameOrInside(root,t.file)?fs.statSync(t.src).size:0),0));
    const outside=tasks.filter(t=>!t.education&&!isSameOrInside(root,t.file));
    if(outside.length)capacity(h.spaces.folder(sid),outside.reduce((n,t)=>n+fs.statSync(t.src).size,0));
    if(education){
      let ancestor=base;while(!fs.existsSync(ancestor))ancestor=path.dirname(ancestor);
      capacity(rootOf(ancestor),bytes);
    }
    db.prepare('INSERT INTO health_install VALUES(?,?,?)').run(id,sid,JSON.stringify(j));
    let committed=false;
    try{
      if(create)edu.installStudent(s);
      if(education){fs.mkdirSync(base,{recursive:true});rootOf(base)}
      for(const t of tasks){
        const b=read(t.src,t.sha);
        const dir=t.education?base:storage(sid,t.file);
        const file=inside(dir,path.relative(dir,t.file).split(path.sep).join('/'),true);
        const temp=file+'.'+id+'.part';
        try{
          fs.writeFileSync(temp,b,{flag:'wx',mode:0o600,flush:true});
          read(temp,t.sha);need(!fs.existsSync(file),'target_exists');
          fs.renameSync(temp,file);read(file,t.sha);
        }finally{fs.rmSync(temp,{force:true})}
      }
      if(j.remove){
        const from=inside(base,j.remove.rel);
        read(from,j.remove.hash);
        fs.unlinkSync(from);
      }
      if(education)edu.apply(s,j);
      const mutate=()=>{
        if(j.remove?.published){
          work.invalidate(sid);
          for(const {sid:owner,grant:g} of api.activeGrants())
            if(owner===sid&&['learning_report','combined_report'].includes(g.type))api.markRevocation(sid,g.operationId,false);
        }
        if(plan.retire){
          need(db.prepare('UPDATE assets SET active=0 WHERE sid=? AND id=? AND active=1').run(sid,plan.retire).changes===1,'source_changed');
          db.prepare('INSERT INTO health_retired VALUES(?,?)').run(sid,plan.retire);
          for(const {sid:owner,grant:g} of api.activeGrants()){
            if(owner===sid&&(!g.sourceIds||g.sourceIds.includes(plan.retire)))api.markRevocation(sid,g.operationId,false);
          }
          db.prepare("UPDATE ops SET meta=json_set(meta,'$.archiveStatus','retired') WHERE sid=? AND json_extract(meta,'$.assetId')=?").run(sid,plan.retire);
        }
        for(const a of plan.health){
          const quarantine=a.status==='quarantine';
          const facts=JSON.stringify(quarantine?{reason:'identity_unresolved',restorePending:!!a.restorePending}:a.facts);
          if(a.keepLocal){
            const local=one('SELECT * FROM assets WHERE sid=? AND id=?',sid,a.id);
            need(local&&local.hash===a.hash&&local.facts===facts&&one('SELECT seal FROM fact_seals WHERE asset=?',a.id)?.seal===seal(local),'source_changed');
          }
          if(!a.existing){
            db.prepare('INSERT INTO assets(id,sid,hash,name,facts,active) VALUES(?,?,?,?,?,?)')
              .run(a.id,sid,a.hash,a.name,facts,a.status==='active'?1:0);
            if(quarantine)db.prepare('INSERT INTO health_quarantine VALUES(?,?)').run(sid,a.id);
          }else if(!quarantine&&!a.keepLocal)db.prepare('UPDATE assets SET facts=? WHERE sid=? AND id=?').run(facts,sid,a.id);
          if(a.retryPages&&(!a.existing||a.existing.active))work.schedule(sid,'ocr',a.id);
          if(quarantine&&a.restorePending&&!a.existing){
            db.prepare('INSERT OR REPLACE INTO fact_seals VALUES(?,?)').run(a.id,seal({id:a.id,sid,hash:a.hash,facts}));
            work.schedule(sid,'ocr','restore-'+a.id);
          }
          if(!quarantine&&!a.keepLocal){
            db.prepare('INSERT OR REPLACE INTO fact_seals VALUES(?,?)').run(a.id,seal({id:a.id,sid,hash:a.hash,facts}));
            result.reextracted++;
          }
          const receipt='portable-'+hash(JSON.stringify([op,a.id]));
          const meta={op:receipt,source:result.kind,receivedAt:Date.now(),archivedFolder:folder(sid,'raw'),declaredHealth:true,name:a.name,assetId:a.id,size:fs.statSync(fileFor(a.existing||{sid,id:a.id,name:a.name})).size,
            archiveStatus:a.existing?'reused':'archived',reason:quarantine?'identity_unresolved':a.facts.reason};
          db.prepare('INSERT OR IGNORE INTO ops VALUES(?,?,?,?)').run(key({type:'admin'},sid,receipt),sid,a.hash,JSON.stringify(meta));
        }
        for(const a of plan.held)if(a.stage){
          const receipt='retained-'+hash(JSON.stringify([op,a.hash]));
          const meta={op:receipt,source:result.kind,receivedAt:Date.now(),name:a.name,stage:a.stage,assetId:null,size:fs.statSync(path.join(root,'controlled',a.stage)).size,
            archiveStatus:'held',reason:'identity_unresolved'};
          db.prepare('INSERT INTO ops VALUES(?,?,?,?)').run(key({type:'admin'},sid,receipt),sid,a.hash,JSON.stringify(meta));
        }
        if(plan.state){
          // Untrusted task/receipt history is inert. Active facts always come from local extraction.
          db.prepare('INSERT OR IGNORE INTO health_imported_state VALUES(?,?,?)').run(sid,op,JSON.stringify(plan.state));
          result.priorTasks=plan.state.tasks.length;result.priorReceipts=plan.state.receipts.length;
          const linkSources=new Map([...plan.held,...plan.state.held,...plan.health].map(a=>[a.hash,a.id||'']));
          const filesByName=new Map(plan.state.links.map(l=>[l.source+'/'+l.name,l]));
          const validOp=s=>typeof s==='string'&&/^history-[a-f0-9]{64}$/.test(s);
          for(const l of plan.state.links){
            need(typeof l.source==='string'&&/^[a-f0-9]{64}$/.test(l.source)&&typeof l.detail==='string'&&
              linkSources.has(l.hash)&&l.asset===linkSources.get(l.hash));
            const detail=JSON.parse(l.detail);
            need(validOp(detail.op)&&['archived','reused','held'].includes(detail.status)&&Array.isArray(detail.attachments));
            need(detail.legacySnapshot===undefined||/^[a-f0-9]{64}$/.test(detail.legacySnapshot),'invalid_package');
            const attachments=detail.attachments.map(ref=>{
              const child=filesByName.get(l.source+'/'+relative(ref.name));
              need(child&&child.asset===ref.asset&&validOp(ref.op));
              return {name:ref.name,asset:ref.asset,op:ref.op};
            });
            db.prepare('INSERT OR IGNORE INTO health_history VALUES(?,?,?,?,?,?)').run(sid,l.source,relative(l.name),l.hash,l.asset,JSON.stringify({op:detail.op,status:detail.status,attachments,...(detail.legacySnapshot?{legacySnapshot:detail.legacySnapshot}:{})}));
          }
        }
        result.education=j.add.length;
        result.quarantine=plan.health.filter(a=>a.status==='quarantine').length;
        result.excluded=plan.health.filter(a=>a.status!=='quarantine'&&(a.existing?!a.existing.active:a.status==='excluded')).length;
        let view;
        if(health){
          if(plan.retire||plan.health.some(a=>!a.existing||a.status!=='quarantine'&&a.existing.facts!==JSON.stringify(a.facts)))
            work.invalidate(sid);
          view=compile(sid);
          // The consultation reconciler checks each grant against the committed object versions.
          result.revision=view.revision;
          // Restore only known query selectors against the freshly derived revision.
          if(plan.state?.revision===view.revision){
            let changed=false;
            for(const row of plan.state.answers.slice(0,24)){
              const a=require('./health-wiki-query.cjs').restore(view.revision,row,view.records);
              if(!a)continue;
              changed=!!db.prepare('INSERT OR IGNORE INTO health_wiki_answers VALUES(?,?,?,?,?)')
                .run(sid,view.revision,a.key,a.topic,a.ids).changes||changed;
            }
            if(changed)work.schedule(sid,'publish','queries-'+id);
          }
        }
        db.prepare('INSERT INTO health_transfers VALUES(?,?,?,?,?)').run(id,sid,Date.now(),result.kind,JSON.stringify(result));
        journal.run(id);
        return view;
      };
      if(health)files.run(sid,mutate);
      else{
        db.exec('BEGIN IMMEDIATE');
        try{mutate();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
      }
      committed=true;
    }catch(e){
      if(one('SELECT 1 FROM health_install WHERE id=?',id)){recover();throw e}
      // The state transaction committed. Remaining mirrors have a durable redo list.
      committed=true;result.pending=true;
    }
    if(committed&&health)try{onChange(sid,null)}catch{}
    return {...result,studentId:sid,created:create};
  }
  return {commit,recover};
}
module.exports={createInstaller};
