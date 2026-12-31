'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {topics,marker}=require('./health-wiki-compiler.cjs');
const {catalog}=require('./health-indicators.cjs');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const check=ok=>{if(!ok)throw Error('health_wiki_integrity')};
const valid=id=>typeof id==='string'&&topics.includes(id.split('/')[0])&&/^[A-Za-z]+\/[a-z0-9-]{1,100}$/.test(id);
function bytes(file){
  try{
    const st=fs.lstatSync(file);
    check(st.isFile()&&st.nlink===1&&!st.isSymbolicLink()&&st.size<=100*1024*1024);
    return fs.readFileSync(file);
  }catch(e){if(e.code==='ENOENT')return null;throw e}
}
function review(records){
  const report={conflicts:0,undated:0,partial:0,unmapped:0,missingUnit:0,missingLocation:0,missingReference:0,
    repairs:0,rebuilt:0,reused:0,retired:0,stale:0,orphans:0,duplicates:0,brokenLinks:0,protected:0,unsafe:0};
  const unique=new Set();
  for(const r of records){
    check(/^[a-f0-9]{64}$/.test(r.source)&&!unique.has(r.source)&&/^[a-f0-9]{64}$/.test(r.sha256));
    unique.add(r.source);
    if(!r.date)report.undated++;
    else check(/^\d{4}-\d\d-\d\d$/.test(r.date)&&new Date(r.date).toISOString().slice(0,10)===r.date);
    if(r.reason==='partial')report.partial++;
    if(!Object.keys(r.fields).length&&!r.event&&!r.notes?.length)report.unmapped++;
    for(const n of r.notes||[])if(!n.page||!Number.isInteger(n.offset))report.missingLocation++;
    if(r.event&&!r.eventLocation?.page)report.missingLocation++;
    for(const i of r.issues||[]){
      if(i.resolution){
        report.historicalResolved=(report.historicalResolved||0)+1;
        if(i.resolution.type==='historical_unit_unprinted')report.unitUnprinted=(report.unitUnprinted||0)+1;
      }else if(['missing_unit','unsupported_unit'].includes(i.reason))report.missingUnit++;
    }
    for(const [key,f] of Object.entries(r.fields)){
      check(r.date&&Object.hasOwn(catalog,key)&&Number.isFinite(f.value)&&f.unit===catalog[key][2]);
      if(f.conflict)report.conflicts++;
      const l=r.locations?.[key];
      if(!l?.page||!Number.isInteger(l.offset))report.missingLocation++;
      if(!l?.reference)report.missingReference++;
    }
  }
  return report;
}
function auditor({db,sid,folder,put,remove,quality,prior,now}){
  const wiki=folder(sid,'wiki'),dirs=Object.fromEntries(topics.map(t=>[t,folder(sid,'wiki',t)]));
  const actions=[],names=new Set(),oldHashes=new Set(Object.values(prior));
  const file=id=>{check(valid(id));const [t,k]=id.split('/');return path.join(dirs[t],k+'.md')};
  const preserve=(name,data)=>{
    db.prepare('INSERT OR IGNORE INTO health_wiki_preserved VALUES(?,?,?,?,?)').run(sid,name,hash(data),now,data);
  };
  function mirror(id,md,expected){
    const dest=id==='index'?path.join(wiki,'index.md'):file(id);
    const old=bytes(dest),actual=old&&hash(old);
    if(actual===hash(md))return;
    const s=old?.toString('utf8')||'';
    if(old&&!expected){
      check(s.includes(marker)&&(id==='index'||s.includes('pageId: '+JSON.stringify(id)+'\n')&&s.includes('studentId: '+JSON.stringify(sid)+'\n')));
    }
    if(expected&&actual!==expected){
      quality.repairs++;
      if(old)preserve(id,old);
      const links=text=>Array.from(text.matchAll(/\[\[([^\]\n]+)\]\]|\]\(([^)\n]+\.md)\)/g),m=>m[1]||m[2]).sort();
      if(!old||!s.startsWith(id==='index'?marker:'---\n')||!s.includes(marker)||
        JSON.stringify(links(s))!==JSON.stringify(links(md)))quality.brokenLinks++;
    }
    put(dest,md);actions.push(id);
  }
  function retire(id){
    const dest=file(id),old=bytes(dest);
    names.add(id);quality.retired++;
    if(!old)return;
    if(hash(old)!==prior[id])preserve(id,old);
    remove(dest);actions.push(id);
  }
  function audit(inventory){
    const current=new Set(Object.values(inventory));
    for(const [topic,dir] of Object.entries(dirs)){
      for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
        if(entry.isSymbolicLink()||!entry.isFile()){quality.unsafe++;continue}
        if(!/\.md$/i.test(entry.name))continue;
        const id=topic+'/'+entry.name.slice(0,-3);
        if(inventory[id]||names.has(id))continue;
        quality.orphans++;
        if(!valid(id)||!entry.name.endsWith('.md')){quality.protected++;continue}
        const dest=file(id);
        let old;
        try{old=bytes(dest)}catch{quality.unsafe++;continue}
        if(!old)continue;
        const digest=hash(old);
        // Unknown notes, wrong-student files and noncanonical paths remain untouched.
        if(!(current.has(digest)||oldHashes.has(digest))||!old.includes(marker)||
          !old.includes('studentId: '+JSON.stringify(sid)+'\n')){quality.protected++;continue}
        preserve(id,old);remove(dest);actions.push(id);quality.duplicates++;quality.repairs++;
      }
    }
    for(const e of fs.readdirSync(wiki,{withFileTypes:true})){
      if(e.isSymbolicLink()){quality.unsafe++;continue}
      if(e.isDirectory()&&!topics.includes(e.name))quality.protected++;
      if(e.isFile()&&/\.md$/i.test(e.name)&&!['index.md','log.md'].includes(e.name)){quality.orphans++;quality.protected++}
    }
  }
  return {mirror,retire,audit,actions,file,preserve};
}
module.exports={review,auditor,hash,bytes,check,valid};
