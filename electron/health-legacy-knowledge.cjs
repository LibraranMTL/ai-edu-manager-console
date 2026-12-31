'use strict';
// Historical derived knowledge stays linked to the immutable imported snapshot.
// It can be browsed and cited without turning a prior extraction into a new
// independently verified observation or preschool assessment.
const path=require('node:path');
const {hash,read,need}=require('./health-package.cjs');
const {snapshots,historicalTrends}=require('./health-legacy-vault.cjs');
const {catalog,labelKey,readUnit,reportedReference,referenceStatus}=require('./health-indicators.cjs');
const {date,within}=require('./health-learning.cjs');
const Q=require('./health-wiki-query.cjs');
const topics=['Profile','Visits','Summaries','Indicators','Conditions','Interventions','Synthesis','Queries'];
const statuses=new Set(['current','draft','needs-review','conflicted','stale']);
const basename=value=>path.posix.basename(String(value).replace(/\\/g,'/')).normalize('NFKC').toLowerCase();
const trimLiteral=value=>String(value||'').trim().replace(/^['"]|['"]$/g,'');

function parse(content){
  const match=content.replace(/^\uFEFF/,'').match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  const fields={},sources=[];
  let collecting=false;
  if(match)for(const line of match[1].split(/\r?\n/)){
    const field=/^([a-z_]+):[ \t]*(.*)$/.exec(line);
    if(field){
      collecting=field[1]==='source_paths';
      if(field[1]==='source_path'&&field[2])sources.push(trimLiteral(field[2]));
      else if(collecting&&field[2])sources.push(trimLiteral(field[2]));
      else fields[field[1]]=trimLiteral(field[2]);
    }else if(collecting){
      const item=/^\s+-\s+(.+)$/.exec(line);
      if(item)sources.push(trimLiteral(item[1]));
    }
  }
  const body=match?content.replace(/^\uFEFF/,'').slice(match[0].length):content;
  return {fields,sources:[...new Set(sources.filter(Boolean))],body};
}

function pages(archives,mappings,authorized){
  const result=[];
  for(const archive of archives){
    const map=new Map();
    for(const link of mappings.filter(m=>m.snapshot===archive.id)){
      const name=basename(link.name);
      if(!map.has(name))map.set(name,new Map());
      map.get(name).set(link.hash,link);
    }
    for(const entry of archive.entries){
      const rel=entry.rel.slice(archive.id.length+1),parts=rel.split('/');
      const wiki=/^(?:.*[-_])?wiki$/i.test(parts[0]);
      const topic=wiki&&topics.includes(parts[1])&&parts.length>=3?parts[1]:null;
      const structural=rel==='AGENT.md'||wiki&&parts.length===2&&['index.md','log.md'].includes(parts[1]);
      const document=structural||wiki&&!topic;
      if((!topic&&!document)||!rel.toLowerCase().endsWith('.md'))continue;
      const content=read(entry.file,entry.sha256).toString('utf8');
      need(Buffer.byteLength(content)<=1024*1024,'file_size');
      const {fields,sources,body}=parse(content);
      const links=sources.map(source=>{
        const matches=map.get(basename(source));
        const item=matches?.size===1?[...matches.values()][0]:null;
        return {name:source,...(item?{receipt:item.receipt,sha256:item.hash,attested:!!item.attested,blocked:!!item.blocked}: {})};
      });
      const visitDay=['Visits','Summaries'].includes(topic)?path.posix.basename(rel).match(/^\d{4}-\d{2}-\d{2}/)?.[0]:null;
      result.push({id:'legacy/'+archive.id+'/'+hash(rel),signature:entry.sha256,
        archive:archive.id,path:rel,title:fields.title||(document?path.posix.basename(rel):path.posix.basename(rel,'.md')),
        topic:topic||'Documents',status:structural?'current':statuses.has(fields.status)?fields.status:'needs-review',
        legacy:true,authorized:authorized.has(archive.id),created:fields.created||'',updated:fields.updated||'',
        date:date(fields.date)?fields.date:date(visitDay)?visitDay:null,links,body,markdown:content});
    }
  }
  for(const page of result){
    const names=new Set([...page.links.map(l=>basename(l.name)),...Array.from(page.body.matchAll(/\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g),m=>basename(m[1]))].map(v=>v.replace(/\.md$/i,'')));
    const candidates=result.filter(p=>p.archive===page.archive&&p.id!==page.id);
    for(const link of page.links.filter(l=>!l.receipt)){
      const matches=candidates.filter(p=>basename(p.path).replace(/\.md$/i,'')===basename(link.name).replace(/\.md$/i,''));
      if(matches.length===1){link.pageId=matches[0].id;link.sha256=matches[0].signature}
    }
    page.related=[...names].flatMap(name=>{
      const matches=candidates.filter(p=>basename(p.path).replace(/\.md$/i,'')===name);
      return matches.length===1?[{id:matches[0].id,title:matches[0].title}]:[];
    });
  }
  const byPath=new Map();
  for(const page of result){
    if(!byPath.has(page.path))byPath.set(page.path,new Map());
    const versions=byPath.get(page.path);
    const prior=versions.get(page.signature);
    if(!prior||page.authorized&&!prior.authorized)versions.set(page.signature,page);
  }
  for(const page of result){
    const versions=byPath.get(page.path);
    if(versions.size>1)page.versionConflict=true;
    if(versions.get(page.signature)!==page)page.duplicate=true;
  }
  return result.sort((a,b)=>a.topic.localeCompare(b.topic)||a.path.localeCompare(b.path)||a.id.localeCompare(b.id));
}

function descriptor({body,markdown,...page}){
  return {...page,sources:page.links.map(l=>l.receipt).filter(Boolean)};
}
function detail(page){
  return {...descriptor(page),body:page.body,markdown:page.markdown,
    sources:page.links.map((l,i)=>({source:l.receipt||page.id+'/'+i,path:l.name,sha256:l.sha256||'',receipt:l.receipt,pageId:l.pageId}))};
}

const profileFacets=['history','family','allergy'];
const conditionFacets=['diagnosis','symptom','findings','impression','risk'];
const interventionFacets=['medication','dose','sleep','diet','exercise','recheck','intervention'];
const normalize=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/\s+/g,'');
const overlayId=page=>page.topic+'/legacy-'+hash(page.id);

function findMeasurementKeys(page){
  const keys=new Set(Q.parse(page.title)?.keys.filter(k=>Object.hasOwn(catalog,k))||[]);
  // The managed identifier must come from an explicit measure label in the
  // historic text, rather than from a similarity between medical concepts.
  for(const line of page.body.split(/\r?\n/)){
    const match=line.match(/^\s*\|\s*([^|]+)\|/)||line.match(/^\s*#{1,6}\s+(.+)$/);
    if(!match)continue;
    const name=match[1].replace(/[*`]/g,'').trim();
    const key=labelKey(name);
    if(key&&Object.hasOwn(catalog,key))keys.add(key);
    for(const k of Q.parse(name)?.keys||[])if(Object.hasOwn(catalog,k))keys.add(k);
  }
  return keys;
}
function topicKeys(page,record,measurementKeys){
  const fields=Object.keys(record.fields||{}),facets=record.notes?.map(Q.facet).filter(Boolean)||[];
  const named=Q.parse(page.title)?.keys||[];
  const sameDay=!!page.date&&record.date===page.date;
  const sameOriginal=page.links.some(l=>l.sha256===record.sha256);
  switch(page.topic){
    case 'Profile':return facets.filter(k=>profileFacets.includes(k));
    case 'Visits':
    case 'Summaries':return sameDay||sameOriginal?Q.terms(record):[];
    case 'Indicators':return fields.filter(k=>measurementKeys.has(k)||/^(?:重点)?指标(?:追踪|趋势|趋势图册|汇总)|^(?:measurements?|measurement trends?|indicator overview)$/i.test(page.title));
    case 'Conditions':{
      const generic=/^(?:症状|异常发现|疾病|诊断|风险提示)(?:记录|汇总|概览|与发现)?$|^(?:conditions?|findings|symptoms?|diagnoses)$/i.test(page.title);
      const focus=normalize(page.title).replace(/(?:追踪|随访|更新|记录|概览|专题|综合|评估|风险提示)$/g,'');
      return (record.notes||[]).filter(n=>{
        const key=Q.facet(n);
        return conditionFacets.includes(key)&&(generic||focus.length>=3&&normalize(n.value).includes(focus));
      }).map(Q.facet);
    }
    case 'Interventions':{
      const generic=/^(?:干预(?:与行动清单|措施|记录|计划)?|行动清单|行动计划|措施记录|interventions?|action plan)$/i.test(page.title);
      const facetTitle=/^(?:用药|药物|剂量|睡眠|作息|饮食|运动|复查)(?:记录|计划|追踪)?$/i.test(page.title);
      return facets.filter(k=>interventionFacets.includes(k)&&(generic||facetTitle&&named.includes(k)));
    }
    case 'Synthesis':return Q.terms(record);
    case 'Queries':{
      const filter=Q.parse(page.title);
      if(!filter||filter.from&&record.date<filter.from||filter.to&&record.date>filter.to)return [];
      return Q.terms(record).filter(k=>filter.keys.includes(k));
    }
    default:return [];
  }
}
function writebacks(pages,trends,records,historicalHashes){
  const fresh=records.filter(r=>r.canRestore!==false&&date(r.date)&&!historicalHashes.has(r.sha256)&&Q.terms(r).length);
  const result=[];
  for(const page of pages){
    if(!page.authorized||page.topic==='Documents'||page.status!=='current'||page.versionConflict||page.duplicate||page.links.some(l=>l.blocked))continue;
    const measurementKeys=page.topic==='Indicators'?findMeasurementKeys(page):new Set();
    const matches=fresh.map(r=>({r,keys:[...new Set(topicKeys(page,r,measurementKeys))]})).filter(m=>m.keys.length);
    if(!matches.length)continue;
    const filter=page.topic==='Queries'?Q.parse(page.title):null;
    const latest=filter?.latest?matches.map(m=>m.r.date).sort().at(-1):null;
    const selected=matches.filter(m=>!latest||m.r.date===latest).sort((a,b)=>a.r.date.localeCompare(b.r.date)||a.r.source.localeCompare(b.r.source));
    const keys=[...new Set(selected.flatMap(m=>m.keys))].sort();
    const measurement=keys.includes('measurements')?new Set(selected.flatMap(m=>Object.keys(m.r.fields))):new Set(keys.filter(k=>Object.hasOwn(catalog,k)));
    // The historic page keeps its original statements and receives only the
    // relevant new source facts. Conflicts with imported values stay visible.
    const rows=selected.map(({r,keys:rowKeys})=>({...r,
      fields:Object.fromEntries(Object.entries(r.fields).filter(([k])=>rowKeys.includes(k)||rowKeys.includes('measurements')).map(([k,f])=>[k,{
        ...f,conflict:!!f.conflict||trends.some(s=>s.key===k&&s.points.some(p=>p.date===r.date&&p.conflict))
      }])),
      notes:(r.notes||[]).filter(n=>rowKeys.includes(Q.facet(n))),event:rowKeys.includes('event')?r.event:''}));
    const series=['Indicators','Synthesis','Queries'].includes(page.topic)?trends.filter(s=>measurement.has(s.key)&&s.points.some(p=>p.origin!=='legacy')).map(s=>{
      if(!filter)return s;
      const points=s.points.filter(p=>(!filter.from||p.date>=filter.from)&&(!filter.to||p.date<=filter.to));
      const last=filter.latest?points.filter(p=>p.valid&&p.eligible).at(-1)?.date:null;
      return {...s,points:last?points.filter(p=>p.date===last):points};
    }):[];
    const base={id:page.id,path:page.path,archive:page.archive,sha256:page.signature,title:page.title};
    const dates=[...new Set(rows.map(r=>r.date))];
    result.push({id:overlayId(page),base,topic:page.topic,keys,rows,series,dates});
  }
  return result;
}

// Keep all historical values accessible. Only a known measurement and explicit
// compatible unit can be combined with a later original-derived value.
function mergedTrends(historical,records,authorized,strict=false){
  const groups=new Map();
  function get(id,name,unit,key){
    if(!groups.has(id))groups.set(id,{id,name,unit,key,points:[],archive:'',sourceSha256:''});
    return groups.get(id);
  }
  for(const s of historical){
    const key=labelKey(s.name),unit=key&&readUnit(key,s.unit),allow=authorized.has(s.archive);
    const g=get(unit&&allow?'measure:'+key:s.id,unit&&allow?catalog[key][0]:s.name,unit&&allow?unit.unit:s.unit,unit&&allow?key:null);
    g.archive=g.archive||s.archive;g.sourceSha256=g.sourceSha256||s.sourceSha256;
    for(const p of s.points){
      const links=p.links.map(l=>({...l,origin:'legacy',snapshot:s.archive,datasetHash:s.sourceSha256}));
      const eligible=!!(allow&&unit&&p.valid&&links.some(l=>l.receipt&&l.attested)&&(!strict||links.every(l=>l.receipt&&l.attested)));
      const references=(p.references||[]).filter(()=>allow&&links.some(l=>l.receipt&&l.attested)).map(ref=>{
        if(!unit)return ref;
        return {...ref,unit:unit.unit,...(ref.low===undefined?{}:{low:Number((ref.low*unit.factor).toFixed(6))}),...(ref.high===undefined?{}:{high:Number((ref.high*unit.factor).toFixed(6))})};
      });
      g.points.push({...p,value:unit&&allow&&p.value!==null?Number((p.value*unit.factor).toFixed(6)):p.value,
        references,origin:'legacy',eligible,links});
    }
  }
  for(const r of records)for(const [key,f] of Object.entries(r.fields||{})){
    if(!catalog[key]||!date(r.date)||!Number.isFinite(f.value))continue;
    const g=get('measure:'+key,catalog[key][0],f.unit,key);
    if(g.unit!==f.unit)continue;
    const loc=r.locations?.[key],ref=reportedReference(loc?.reference,loc?.rawUnit,'original');
    const rawUnit=loc?.rawUnit&&readUnit(key,loc.rawUnit);
    const references=ref&&rawUnit?[{...ref,unit:f.unit,...(ref.low===undefined?{}:{low:Number((ref.low*rawUnit.factor).toFixed(6))}),...(ref.high===undefined?{}:{high:Number((ref.high*rawUnit.factor).toFixed(6))})}]:[];
    g.points.push({date:r.date,value:f.value,valid:!f.conflict,origin:'original',eligible:!f.conflict,conflict:!!f.conflict,references,
      links:[{name:r.relativePath?.split('/').at(-1)||r.source,receipt:r.assetId||r.source,sha256:r.sha256,origin:'original'}]});
  }
  for(const g of groups.values()){
    const byDate=new Map(),invalid=[];
    for(const p of g.points){
      if(!date(p.date)||p.value===null||strict&&!p.eligible){invalid.push(p);continue}
      if(!byDate.has(p.date))byDate.set(p.date,new Map());
      const values=byDate.get(p.date);
      const readingKey=JSON.stringify([p.op||'',p.value]);
      if(!values.has(readingKey)){values.set(readingKey,p);continue}
      const prior=values.get(readingKey);
      prior.links=[...new Map([...prior.links,...p.links].map(l=>[JSON.stringify(l),l])).values()];
      prior.references=[...new Map([...(prior.references||[]),...(p.references||[])].map(ref=>[JSON.stringify(ref),ref])).values()];
      prior.eligible=prior.eligible||p.eligible;prior.valid=prior.valid||p.valid;
      prior.conflict=prior.conflict||p.conflict;
      if(prior.origin!==p.origin)prior.origin='both';
    }
    g.points=[...byDate.values()].flatMap(values=>[...values.values()].map(p=>({
      ...p,conflict:values.size>1||!!p.conflict,valid:p.valid&&values.size===1&&!p.conflict
    }))).concat(invalid).sort((a,b)=>String(a.date).localeCompare(String(b.date))).map(p=>({...p,referenceStatus:referenceStatus(p,g.unit)}));
  }
  return [...groups.values()].sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
}

function load(home,records,mappings,authorized,historicalHashes=new Set(mappings.map(m=>m.hash)),selected){
  const archives=snapshots(home,selected);
  if(selected)need(archives.length===1,"source_changed");
  if(!archives.length)return null;
  const oldPages=pages(archives,mappings,authorized);
  const history=historicalTrends(home,mappings,archives);
  const trends=mergedTrends(history,records,authorized,!!selected);
  if(selected){
    // Resolve raw provenance through Wiki links, including multi-source synthesis.
    // Unresolved raw links never authorize a changed derived page.
    const baseline=snapshots(home).filter(a=>a.id!==selected&&authorized.has(a.id));
    const immutable=new Set(baseline.flatMap(a=>a.entries.map(e=>e.rel.slice(a.id.length+1)+'|'+e.sha256)));
    const byId=new Map(oldPages.map(p=>[p.id,p]));
    const verified=(p,seen=new Set())=>{
      if(seen.has(p.id))return false;
      const next=new Set([...seen,p.id]);
      return p.links.length>0&&p.links.every(l=>l.receipt?l.attested&&!l.blocked:l.pageId&&byId.has(l.pageId)&&verified(byId.get(l.pageId),next));
    };
    for(const p of oldPages){
      if(p.topic==='Documents')continue;
      const unchanged=immutable.has(p.path+'|'+p.signature);
      if(!unchanged&&!verified(p)||p.links.some(l=>l.blocked))p.authorized=false;
    }
    const external=require('./health-external-synthesis.cjs');
    const newPages=oldPages.filter(p=>!immutable.has(p.path+'|'+p.signature));
    const before=historicalTrends(home,mappings,baseline);
    const seen=new Set(before.flatMap(s=>s.points.map(p=>JSON.stringify([s.name,s.unit,p.date,p.value,p.op||'']))));
    const changed=history.flatMap(s=>s.points.filter(p=>!seen.has(JSON.stringify([s.name,s.unit,p.date,p.value,p.op||'']))).map(p=>p.date));
    const visits=external.visits(oldPages,newPages,selected);
    oldPages.push(...visits);
    const supplement=external.supplement([...newPages,...visits],trends,selected,new Set(changed));
    if(supplement)oldPages.push(supplement);
  }
  const updates=writebacks(oldPages,trends,records,historicalHashes);
  const quality={pages:oldPages.filter(p=>p.topic!=='Documents').length,
    current:oldPages.filter(p=>p.topic!=='Documents'&&p.status==='current').length,
    needsReview:oldPages.filter(p=>p.topic!=='Documents'&&p.status!=='current').length,
    unresolvedLinks:oldPages.reduce((n,p)=>n+p.links.filter(l=>!l.receipt&&!l.pageId).length,0),
    versionConflicts:oldPages.filter(p=>p.versionConflict).length,
    conflicts:trends.reduce((n,g)=>n+g.points.filter(p=>p.conflict).length,0),writebacks:updates.length};
  const version=hash(JSON.stringify([archives.map(a=>a.id).sort(),[...authorized].sort(),oldPages.map(descriptor),trends,
    ...updates.map(u=>[u.id,u.keys,u.rows,u.series])]));
  return {version,pages:oldPages,trends,quality,authorized:[...authorized],writebacks:updates};
}

function excerpt(page){
  return page.body.split(/\r?\n/).filter(line=>line.trim()&&!/^(?:\s*[-*]\s*)?(?:!??\[\[|https?:|[A-Za-z]:[\\/])/.test(line.trim())&&!/\b[A-Za-z]:[\\/]|!\[|https?:\/\//.test(line))
    .join('\n').trim().slice(0,850);
}
function report(legacy,range,period){
  if(!legacy?.authorized.length)return null;
  const pages=legacy.pages.filter(p=>p.authorized&&p.topic!=='Documents'&&p.status==='current'&&!p.versionConflict&&!p.duplicate&&!p.links.some(l=>l.blocked)&&
    (!range||p.date&&within(p.date,range))).map(p=>({
      id:p.id,title:p.title,topic:p.topic,path:p.path,sha256:p.signature,archive:p.archive,updated:p.updated,date:p.date,
      excerpt:excerpt(p),sources:p.links.filter(l=>l.receipt&&l.attested).map(l=>({name:path.posix.basename(l.name.replace(/\\/g,'/')),sha256:l.sha256}))
    }));
  const trends=legacy.trends.filter(s=>s.key).map(s=>({...s,
    points:s.points.filter(p=>p.valid&&p.eligible&&(!range||within(p.date,range))).map(p=>{
      const links=p.links.filter(l=>l.origin==='original'||l.receipt&&l.attested).map(l=>({
        name:path.posix.basename(l.name.replace(/\\/g,'/')),sha256:l.sha256,origin:l.origin,snapshot:l.snapshot,datasetHash:l.datasetHash}));
      const historical=links.some(l=>l.origin==='legacy'),original=links.some(l=>l.origin==='original');
      return {date:p.date,value:p.value,origin:historical&&original?'both':historical?'legacy':'original',links,references:p.references||[],referenceStatus:p.referenceStatus,...(p.op?{op:p.op}:{}),...(p.flag?{flag:p.flag}:{})};
    }).filter(p=>p.links.length)
  })).filter(s=>s.points.some(p=>p.origin!=='original'));
  const days=[...new Set(trends.flatMap(s=>s.points.filter(p=>p.origin!=='original').map(p=>p.date)))].sort();
  const writebacks=(legacy.writebacks||[]).flatMap(u=>{
    const rows=u.rows.filter(r=>!range||within(r.date,range));
    if(!rows.length)return [];
    return [{id:u.id,base:u.base,topic:u.topic,keys:[...new Set(rows.flatMap(Q.terms))].sort(),dates:[...new Set(rows.map(r=>r.date))],
      sources:rows.map(r=>({id:r.source,sha256:r.sha256,date:r.date,name:path.posix.basename(r.relativePath)}))}];
  });
  if(!pages.length&&!trends.length&&!writebacks.length)return null;
  const baseQuality={...legacy.quality};
  delete baseQuality.writebacks;
  return {version:legacy.version,pages,trends,days,alignedDays:days.filter(d=>within(d,period)),
    quality:writebacks.length?{...baseQuality,writebacks:writebacks.length}:baseQuality,
    ...(writebacks.length?{writebacks}: {})};
}
module.exports={load,descriptor,detail,report,mergedTrends,topics,overlayId,writebacks};
