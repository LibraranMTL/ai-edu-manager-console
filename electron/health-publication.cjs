'use strict';
// Keep the exact changes in the same SQLite transaction as the Wiki and report
// heads. A failed mirror never becomes visible through the next API read.
const fs=require('node:fs');
const path=require('node:path');
function publicationFiles({db,folder,spaces,regular,put,digest,check}) {
  db.exec('CREATE TABLE IF NOT EXISTS health_changes(sid TEXT,seq INTEGER,file TEXT,prior TEXT,next TEXT,body TEXT,PRIMARY KEY(sid,seq))');
  const insert=db.prepare('INSERT INTO health_changes VALUES(?,?,?,?,?,?)');
  const pending=db.prepare('SELECT * FROM health_changes WHERE sid=? ORDER BY seq');
  const clear=db.prepare('DELETE FROM health_changes WHERE sid=?');
  let current;
  function target(sid,name){
    const parts=name.split('/');
    check(parts.length>=1&&parts.every(p=>p&&p!=='.'&&p!=='..'&&!/[\\:\x00]/.test(p))&&
      (name==='AGENT.md'||parts.length>=2&&['wiki','outputs','vault-wiki','vault-outputs'].includes(parts[0])&&/^[a-zA-Z0-9_.-]+\.(md|json|jsonl|html)$/.test(parts.at(-1))),409,'invalid_publication_path');
    if(parts[0].startsWith('vault-')){
      const v=spaces.mount(sid),wiki=parts[0]==='vault-wiki';
      check(v&&parts.at(-1).startsWith('edu-manager-'),409,'invalid_publication_path');
      return require('./health-package.cjs').inside(wiki?v.wiki:v.outputs,parts.slice(1).join('/'),true);
    }
    return path.join(folder(sid,...parts.slice(0,-1)),parts.at(-1));
  }
  function stage(file,body,append=false){
    const {sid}=current;
    let name=path.relative(folder(sid),file).split(path.sep).join('/');
    const v=spaces?.mount(sid);
    if(v)for(const [key,dir] of [['vault-wiki',v.wiki],['vault-outputs',v.outputs]]){
      const rel=path.relative(dir,file).split(path.sep).join('/');
      if(rel&&!rel.startsWith('../')&&!path.isAbsolute(rel))name=key+'/'+rel;
    }
    check(target(sid,name)===file,409,'invalid_publication_path');
    const before=regular(file)?fs.readFileSync(file):null;
    if(append)body=(before?.toString('utf8')||'')+body;
    const prior=before===null?null:digest(before),next=body===null?null:digest(body);
    if(prior!==next)insert.run(sid,++current.seq,name,prior,next,body);
  }
  function flush(sid){
    const rows=pending.all(sid);
    for(const row of rows){
      const file=target(sid,row.file);
      const hash=regular(file)?digest(fs.readFileSync(file)):null;
      if(hash===row.next)continue;
      check(hash===row.prior&&(row.next===null||digest(row.body)===row.next),409,'health_publication_changed');
      if(row.next===null)fs.unlinkSync(file);
      else put(file,row.body);
    }
    if(rows.length)clear.run(sid);
  }
  function run(sid,compile){
    check(!current,409,'publication_busy');
    flush(sid);
    db.exec('BEGIN IMMEDIATE');
    current={sid,seq:0};
    let result;
    try{result=compile();db.exec('COMMIT')}
    catch(e){db.exec('ROLLBACK');throw e}
    finally{current=null}
    flush(sid);
    return result;
  }
  return {run,flush,put:(file,body)=>stage(file,body),remove:file=>stage(file,null),append:(file,text)=>stage(file,text,true)};
}
module.exports={publicationFiles};
