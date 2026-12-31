'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {need,read,hash,rootOf,walk}=require('./health-package.cjs');
const {isSameOrInside}=require('./host-migration.cjs');
const {stageStream}=require('./health-gateway.cjs');

const supported=/\.(?:pdf|png|jpe?g|webp|tiff?|bmp|md|markdown|txt|csv|docx|xlsx|pptx|ofd|mp3|wav|m4a|mp4|mov|webm|ogg|flac|aac)$/i;
function links(text){
  const found=[];
  for(const m of text.matchAll(/!?\[[^\]\n]*\]\((?:<([^>\n]+)>|([^\n)]+))\)|!?\[\[([^\]\n]+)\]\]|^\s*\[[^\]\n]+\]:\s*(\S+)/gm)){
    const name=(m[1]||m[2]||m[3]||m[4]||'').split('|')[0].replace(/\s+["'].*$/,'').split('#')[0].trim();
    if(name)found.push(name);
  }
  return found;
}
function preflight(root){
  const rows=[],byName=new Map(),byLeaf=new Map(),issues=[];
  const issue=(file,reason)=>issues.push({file,reason});
  walk(root,(name,file)=>{
    if(!supported.test(name)){issue(name,'unsupported');return}
    if(/(^|\/)(?:[^/]*[-_])?(wiki|outputs)(\/|$)|(^|\/)(旧总结|历史总结|汇总|输出结果|知识更新日志)(\/|$)|(^|\/)(agent|index|log|health_summary|combined_report)\.md$|(?:历史|旧)(?:摘要|总结|汇总)/i.test(name)){
      issue(name,'legacy');return;
    }
    const item={name,file,attachments:[]};
    const key=name.normalize('NFC').toLowerCase(),leaf=path.basename(key);
    if(byName.has(key))throw Object.assign(Error('name_collision'),{code:'name_collision'});
    byName.set(key,item);byLeaf.set(leaf,byLeaf.has(leaf)?null:item);
    rows.push(item);
  },issue);
  for(const row of rows){
    if(!/\.(md|markdown)$/i.test(row.name))continue;
    try{
      const body=read(row.file);
      row.hash=hash(body);
      const text=body.toString('utf8');
      if(/<!--\s*edu-health-|^pageId:\s*["']?(?:Summaries|Indicators|Queries|Synthesis)\//mi.test(text)){
        row.skip=true;issue(row.name,'legacy');continue;
      }
      for(const value of links(text)){
        let rel;
        try{rel=decodeURIComponent(value).replace(/\\/g,'/')}catch{issue(row.name,'invalid_link');continue}
        if(!rel||rel.startsWith('/')||/[:\x00]/.test(rel)){issue(row.name,'outside');continue}
        const candidate=path.resolve(path.dirname(row.file),rel);
        if(!isSameOrInside(root,candidate)){issue(row.name,'outside');continue}
        const key=path.relative(root,candidate).split(path.sep).join('/').normalize('NFC').toLowerCase();
        const match=byName.get(key)||(!rel.includes('/')&&byLeaf.get(rel.normalize('NFC').toLowerCase()));
        if(!match||match===row){issue(row.name,'missing');continue}
        row.attachments.push(match.name);
      }
    }catch{row.skip=true;issue(row.name,'unreadable')}
  }
  return {rows:rows.filter(r=>!r.skip),issues};
}
async function importHistory({sid,dir,intake,db,progress,scope,automatic=false}){
  const root=rootOf(dir),frozen=intake.freeze(sid,{type:'admin'});
  const id=crypto.randomUUID(),source=hash(root.toLowerCase());
  const {rows,issues}=preflight(root);
  const result={id,kind:'history',sourceId:source,total:rows.length,archived:0,reused:0,held:0,failed:0,links:0};
  const save=db.prepare('INSERT OR REPLACE INTO health_history VALUES(?,?,?,?,?,?)');
  function log(status){
    db.prepare('INSERT OR REPLACE INTO health_imports VALUES(?,?,?,?,?)')
      .run(id,sid,Date.now(),status,JSON.stringify({...result,issues:issues.slice(0,200),issueCount:issues.length}));
  }
  log('running');
  const issueCleanup=row=>issues.push({file:row.name,reason:'cleanup'});
  const assets=new Map();
  async function copy(file,name){
    for(let attempt=0;;attempt++){
      try{return await stageStream(fs.createReadStream(file),intake.controlled(),path.basename(name))}
      catch(e){
        if(attempt>=2||!['EBUSY','EAGAIN','EMFILE','ETIMEDOUT'].includes(e.code))throw e;
        await new Promise(resolve=>setTimeout(resolve,300*(attempt+1)));
      }
    }
  }
  for(const [index,row] of rows.entries()){
    progress('history',index,rows.length);
    let spool;
    try{
      need(scope()===frozen,'identity_conflict');
      const file=require('./health-package.cjs').inside(root,row.name);
      const expected=row.hash||hash(read(file));
      if(automatic&&intake.vaultOriginal?.(sid,expected)&&db.prepare("SELECT 1 FROM ops WHERE sid=? AND hash=? AND json_extract(meta,'$.archiveStatus') IN ('archived','reused','held','retired')").get(sid,expected)){result.reused++;continue}
      if(automatic){
        intake.registerVaultOriginal?.(sid,file,expected);
        if(intake.vaultOriginal?.(sid,expected)&&db.prepare("SELECT 1 FROM ops WHERE sid=? AND hash=? AND json_extract(meta,'$.archiveStatus') IN ('archived','reused','held','retired')").get(sid,expected)){result.reused++;continue}
      }
      const op='history-'+hash(JSON.stringify([sid,source,row.name,expected]));
      const prior=db.prepare('SELECT asset FROM health_history WHERE sid=? AND source=? AND name=? AND hash=?').get(sid,source,row.name,expected);
      if(automatic&&prior){
        const opRow=db.prepare('SELECT meta FROM ops WHERE sid=? AND hash=? AND json_extract(meta,\'$.op\')=? LIMIT 1').get(sid,expected,op);
        if(opRow){
          const m=JSON.parse(opRow.meta);
          if(['archived','reused','held','retired'].includes(m.archiveStatus)){
            if(m.archiveStatus!=='retired')assets.set(row.name,{asset:m.assetId||'',op,status:m.archiveStatus,hash:expected});
            result.reused++;
            continue;
          }
        }
      }
      spool=await copy(file,row.name);
      need(spool.hash===expected,'source_changed');
      need(scope()===frozen,'identity_conflict');
      const receipt=await intake.submit({sid,actor:()=>({type:'admin'}),op,bytes:spool.bytes,spool,frozen,
        source:automatic?'bound_folder':'history',name:path.basename(row.name),health:true,domain:'health'});
      need(receipt?.status==='received_verified'&&receipt.sha256===expected,'source_changed');
      const code=receipt.archiveStatus==='held'?'held':prior?'reused':receipt.archiveStatus;
      need(['archived','reused','held'].includes(code),'source_changed');
      result[code]++;
      save.run(sid,source,row.name,expected,receipt.assetId||'',JSON.stringify({op,status:code,attachments:[]}));
      assets.set(row.name,{asset:receipt.assetId||'',op,status:code,hash:expected});
    }catch(e){
      if(['identity_conflict','health_scope_changed','student_changed','health_access_denied'].includes(e.code)){log('stopped');throw e}
      result.failed++;issues.push({file:row.name,reason:e.code==='generated_output'?'legacy':'unreadable'});
    }finally{if(spool&&!spool.retained)await fs.promises.rm(spool.file,{force:true}).catch(()=>issueCleanup(row))}
    if(index%10===0)log('running');
  }
  for(const row of rows){
    const a=assets.get(row.name);
    if(!a||!row.attachments.length)continue;
    const attachments=[];
    for(const name of new Set(row.attachments)){
      const target=assets.get(name);
      if(!target){issues.push({file:row.name,reason:'missing'});continue}
      // A held attachment never inherits identity or measurements from a parent note.
      attachments.push({name,asset:target.asset,op:target.op});result.links++;
    }
    save.run(sid,source,row.name,a.hash,a.asset,JSON.stringify({op:a.op,status:a.status,attachments}));
  }
  progress('history',rows.length,rows.length);log('finished');
  return {...result,issueCount:issues.length,issues:issues.slice(0,200)};
}
module.exports={importHistory,preflight};
