'use strict';
// Old vault material is retained as inert, private evidence, never as managed Wiki.
const fs=require('node:fs'),path=require('node:path');
const {need,hash,read,rootOf,inside,relative,walk,capacity}=require('./health-package.cjs');

function detect(root){
  root=rootOf(root);
  const dirs=fs.readdirSync(root,{withFileTypes:true}).filter(e=>e.isDirectory()&&!e.isSymbolicLink()&&!e.name.startsWith('.'));
  const raw=dirs.filter(e=>/^(?:.*[-_])?raw$/i.test(e.name));
  const wiki=dirs.filter(e=>/^(?:.*[-_])?wiki$/i.test(e.name));
  // A conventional folder containing raw files but no Wiki remains a normal
  // history import; only a Wiki signals the three-layer vault workflow.
  if(!wiki.length)return null;
  need(raw.length===1&&wiki.length===1,'legacy_structure_ambiguous');
  return {root,raw:inside(root,raw[0].name),wiki:wiki[0].name};
}

function inventory(vault,{external=false}={}){
  const entries=[],issues=[];
  const append=(name,file)=>{
    if(external&&(/(?:^|\/)edu-manager-/i.test(name)||/\.(?:tmp|part|lock|bak)$/i.test(name)))return;
    try{
      const bytes=read(file);
      need(name!=='manifest.json','unsafe_path');
      entries.push({path:relative(name),sha256:hash(bytes),size:bytes.length});
    }catch(e){issues.push({file:name,reason:e.code||'unreadable'})}
  };
  for(const name of [vault.wiki,'outputs']){
    const dir=path.join(vault.root,name);
    if(!fs.existsSync(dir))continue;
    if(fs.lstatSync(dir).isSymbolicLink()||!fs.lstatSync(dir).isDirectory()){
      issues.push({file:name,reason:'link'});continue;
    }
    walk(rootOf(dir),(rel,file)=>append(name+'/'+rel,file),(rel,reason)=>issues.push({file:name+'/'+rel,reason}));
  }
  const agent=path.join(vault.root,'AGENT.md');
  if(fs.existsSync(agent))append('AGENT.md',inside(vault.root,'AGENT.md'));
  entries.sort((a,b)=>a.path.localeCompare(b.path,'en'));
  return {entries,issues};
}

async function snapshot({vault,home,guard,progress,external=false}){
  const {entries,issues}=inventory(vault,{external});
  const fatal=issues.find(x=>!['system','link'].includes(x.reason));
  need(!fatal,fatal?.reason||'source_changed');
  const id=hash(JSON.stringify(['legacy-health-v1',entries]));
  const parent=inside(home,'history/legacy',true);
  fs.mkdirSync(parent,{recursive:true});rootOf(parent);
  const dest=inside(parent,id),manifest={schema:'edu.health.legacy.v1',id,entries,issues};
  const verify=()=>{
    const stored=JSON.parse(read(inside(dest,'manifest.json')).toString('utf8'));
    need(stored.id===id&&JSON.stringify(stored.entries)===JSON.stringify(entries),'source_changed');
    for(const e of entries)read(inside(dest,e.path),e.sha256);
  };
  if(fs.existsSync(dest)){verify();return {id,files:entries.length,issues,reused:true}}
  capacity(parent,entries.reduce((n,e)=>n+e.size,0));
  const stage=fs.mkdtempSync(path.join(parent,'.legacy-stage-'));
  try{
    for(const [i,e] of entries.entries()){
      need(guard(),'identity_conflict');
      const bytes=read(inside(vault.root,e.path),e.sha256),target=inside(stage,e.path,true);
      fs.writeFileSync(target,bytes,{flag:'wx',mode:0o600,flush:true});read(target,e.sha256);
      progress?.('legacy_copy',i+1,entries.length);
    }
    need(guard(),'identity_conflict');
    for(const e of entries)read(inside(vault.root,e.path),e.sha256);
    if(external)need(JSON.stringify(inventory(vault,{external}).entries)===JSON.stringify(entries),'source_changed');
    fs.writeFileSync(path.join(stage,'manifest.json'),JSON.stringify(manifest),{flag:'wx',mode:0o600,flush:true});
    need(!fs.existsSync(dest),'source_changed');fs.renameSync(stage,dest);verify();
    return {id,files:entries.length,issues,reused:false};
  }finally{
    if(path.dirname(stage)===parent&&path.basename(stage).startsWith('.legacy-stage-')&&fs.existsSync(stage))
      fs.rmSync(stage,{recursive:true,force:true});
  }
}
function snapshots(home,selected){
  const parent=path.join(home,'history','legacy');
  if(!fs.existsSync(parent))return [];
  rootOf(parent);
  return fs.readdirSync(parent,{withFileTypes:true}).filter(e=>e.isDirectory()&&!e.isSymbolicLink()&&/^[a-f0-9]{64}$/.test(e.name)&&(!selected||e.name===selected)).map(e=>{
    const dir=rootOf(path.join(parent,e.name)),manifestFile=inside(dir,'manifest.json');
    const manifestBytes=read(manifestFile),manifest=JSON.parse(manifestBytes);
    need(manifest.schema==='edu.health.legacy.v1'&&manifest.id===e.name&&Array.isArray(manifest.entries)&&
      hash(JSON.stringify(['legacy-health-v1',manifest.entries]))===e.name,'source_changed');
    const entries=manifest.entries.map(x=>{
      need(typeof x.sha256==='string'&&/^[a-f0-9]{64}$/.test(x.sha256)&&x.path!=='manifest.json','invalid_package');
      const file=inside(dir,relative(x.path)),bytes=read(file,x.sha256);
      need(bytes.length===x.size,'source_changed');
      return {rel:e.name+'/'+x.path,file,sha256:x.sha256};
    });
    return {id:e.name,entries:[{rel:e.name+'/manifest.json',file:manifestFile,sha256:hash(manifestBytes)},...entries]};
  });
}
function search(home,query,selected){
  need(typeof query==='string'&&query.length<=120,'invalid_query');
  const needle=query.trim().toLocaleLowerCase(),matches=[];
  const archives=snapshots(home,selected);
  for(const archive of archives)for(const entry of archive.entries){
    if(!/\.md$/i.test(entry.rel))continue;
    const bytes=read(entry.file,entry.sha256);
    if(bytes.length>1024*1024)continue;
    const body=bytes.toString('utf8'),at=needle?body.toLocaleLowerCase().indexOf(needle):0;
    if(at<0)continue;
    matches.push({id:archive.id,path:entry.rel.slice(archive.id.length+1),sha256:entry.sha256,
      excerpt:body.slice(Math.max(0,at-80),Math.min(body.length,at+240))});
    if(matches.length>=50)return {archives:archives.length,items:matches,truncated:true};
  }
  return {archives:archives.length,items:matches,truncated:false};
}
// Old values are compared with already verified, independently extracted original
// evidence. This function never creates or modifies a clinical measurement.
function coverage(home,records,mappings){
  const {labelKey,readUnit}=require('./health-indicators.cjs');
  const contextual=require('../shared/health-legacy-context.json');
  const contextKeys=new Set(Object.keys(contextual).map(x=>x.normalize('NFKC').toLowerCase()));
  const stats={datasets:0,points:0,matched:0,unsupported:0,unverified:0,invalid:0};
  const normalized=x=>String(x||'').normalize('NFKC').trim().toLowerCase();
  for(const archive of snapshots(home)){
    const file=archive.entries.find(x=>x.rel.toLowerCase()===(archive.id+'/outputs/build/trends.json').toLowerCase());
    if(!file)continue;
    const bytes=read(file.file,file.sha256);need(bytes.length<=10*1024*1024,'file_size');
    let data;try{data=JSON.parse(bytes)}catch{stats.invalid++;continue}
    if(!Array.isArray(data.series)||data.series.length>10000){stats.invalid++;continue}
    stats.datasets++;
    const allowed=mappings.filter(m=>m.snapshot===archive.id),byName=new Map();
    for(const m of allowed){
      const key=normalized(path.basename(String(m.name).replace(/\\/g,'/')));
      if(!key||!m.asset)continue;
      if(!byName.has(key))byName.set(key,new Set());
      byName.get(key).add(m.asset);
    }
    for(const series of data.series){
      if(!series||!Array.isArray(series.points)){stats.invalid++;continue}
      need(stats.points+series.points.length<=50000,'file_size');
      const key=typeof series.name==='string'?labelKey(series.name):null;
      for(const point of series.points){
        stats.points++;
        if(!key){
          if(typeof series.name==='string'&&contextKeys.has(normalized(series.name))){stats.contextRequired=(stats.contextRequired||0)+1;stats.unverified++}
          else stats.unsupported++;
          continue;
        }
        const value=typeof point?.v==='number'?point.v:NaN,date=String(point?.date||''),unit=readUnit(key,String(series.unit||''));
        if(!unit){stats.unitUnverified=(stats.unitUnverified||0)+1;stats.unverified++;continue}
        const names=typeof point?.src==='string'?point.src.split('|').map(normalized).filter(Boolean):[];
        const ids=new Set(names.flatMap(name=>{
          const assets=byName.get(name);
          return assets&&assets.size===1?[...assets]:[];
        }));
        const found=unit&&Number.isFinite(value)&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&ids.size&&records.some(r=>{
          const f=r.fields?.[key];
          return r.canRestore!==false&&ids.has(r.assetId||r.source)&&r.date===date&&f&&!f.conflict&&f.value===Number((value*unit.factor).toFixed(6))&&f.unit===unit.unit;
        });
        if(found)stats.matched++;else stats.unverified++;
      }
    }
  }
  return stats;
}
// Display the preserved historical dataset as a reference layer. A source
// button is supplied only when the filename resolves to one verified receipt.
function historicalTrends(home,mappings,archives=snapshots(home)){
  const result=[];
  for(const archive of archives){
    const entry=archive.entries.find(x=>x.rel.toLowerCase()===(archive.id+'/outputs/build/trends.json').toLowerCase());
    if(!entry)continue;
    const bytes=read(entry.file,entry.sha256);need(bytes.length<=10*1024*1024,'file_size');
    const data=JSON.parse(bytes);need(Array.isArray(data.series)&&data.series.length<=10000,'invalid_package');
    const byName=new Map();
    for(const m of mappings.filter(x=>x.snapshot===archive.id&&x.receipt)){
      const name=path.basename(String(m.name).replace(/\\/g,'/')).normalize('NFKC').toLowerCase();
      if(!byName.has(name))byName.set(name,new Map());
      byName.get(name).set(m.receipt,{sha256:m.hash,attested:!!m.attested});
    }
    let count=0;
    for(const [index,series] of data.series.entries()){
      if(typeof series?.name!=='string'||!Array.isArray(series.points)||!series.points.length)continue;
      count+=series.points.length;need(count<=50000,'file_size');
      const points=series.points.map(point=>{
        const date=String(point.date||''),valid=typeof point.v==='number'&&Number.isFinite(point.v)&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date;
        const links=String(point.src||'').split('|').map(x=>x.trim()).filter(Boolean).map(name=>{
          const matches=byName.get(name.normalize('NFKC').toLowerCase());
          if(matches?.size===1){const [[receipt,link]]=[...matches];return {name,receipt,...link}}
          return {name};
        });
        const reference=require('./health-indicators.cjs').reportedReference(point.refText,String(series.unit||''),'legacy',
          typeof point.refLo==='number'&&typeof point.refHi==='number'?[point.refLo,point.refHi]:undefined);
        const op=typeof point.op==='string'?point.op.normalize('NFKC').trim():'';
        return {date,value:typeof point.v==='number'&&Number.isFinite(point.v)?point.v:null,valid,links,
          ...(op?{op:op.slice(0,10)}:{}),...(typeof point.flag==='string'?{flag:point.flag.slice(0,20)}:{}),
          ...(typeof point.raw==='string'&&point.raw.length<=100?{raw:point.raw}:{}),...(reference?{references:[reference]}:{})};
      });
      result.push({id:archive.id+':'+index,name:series.name,unit:String(series.unit||''),points,archive:archive.id,sourceSha256:entry.sha256});
    }
  }
  return result;
}
module.exports={detect,inventory,snapshot,snapshots,search,coverage,historicalTrends};
