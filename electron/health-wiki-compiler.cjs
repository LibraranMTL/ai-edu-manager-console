'use strict';
const {pretty,catalog}=require('./health-indicators.cjs');
const {series}=require('./health-evidence.cjs');
const Q=require('./health-wiki-query.cjs');
const topics=['Profile','Visits','Summaries','Indicators','Conditions','Interventions','Synthesis','Queries'];
const compiler='health-wiki-v2';
const marker='<!-- edu-health-output:wiki -->';
const clean=value=>String(value??'').replace(/[\r\n\t]/g,' ').replace(/[<>]/g,c=>c==='<'?'＜':'＞');
const escape=value=>clean(value).replace(/([\\*_\x60[\]()!#|])/g,'\\$1');
const stamp=r=>r.relativePath+' · '+r.source.slice(0,12);
const when=r=>r.date||'日期未知 / Undated';
const order=(a,b)=>when(a).localeCompare(when(b))||a.source.localeCompare(b.source);
function project(r,keys){
  const fields=Object.keys(r.fields).filter(k=>!keys||keys.includes(k)||keys.includes('measurements'));
  const notes=(r.notes||[]).filter(n=>!keys||keys.includes(Q.facet(n)));
  const event=!keys||keys.includes('event')?r.event:'';
  const ref={asset:r.assetId||r.source,...(r.assetId?{exam:r.source}:{}),sha256:r.sha256,date:r.date,
    fields,locations:{},notes:notes.map(n=>({label:n.label,offset:n.offset,page:n.page,line:n.line,method:n.method})),
    ...(event?{event:true,eventLocation:r.eventLocation}:{})};
  const readings=fields.map(k=>{
    const x=r.fields[k],loc=r.locations?.[k];
    // No source row quotation in a field-limited page: the row may contain other dates or tests.
    if(loc){
      const {page,method,offset,line,column,rawValue,rawUnit,reference,confidence,continued}=loc;
      ref.locations[k]={page,method,offset,line,column,rawValue,rawUnit,reference,confidence,continued,...(!keys?{quote:loc.quote}:{})};
    }
    return {k,x};
  });
  return {source:r.source,path:r.relativePath,ref,readings,event,notes,
    incomplete:!r.date||!r.canRestore||(!keys&&r.reason==='partial')||(!keys&&!readings.length&&!notes.length&&!event)||
      !!event&&!ref.eventLocation||notes.some(n=>!n.page||!Number.isInteger(n.offset))||
      readings.some(({k})=>!ref.locations[k])||!!keys&&r.issues?.some(i=>fields.includes(i.key))};
}
function describe(p){
  const {ref}=p,parts=[];
  for(const {k,x} of p.readings){
    const l=ref.locations[k];
    const raw=l?.rawValue&&l?.rawUnit?' · 原值 / Original '+l.rawValue+' '+l.rawUnit:'';
    const location=l?.page?' · P.'+l.page+(l.line?' L.'+l.line:'')+(l.column?' C.'+l.column:''):'';
    parts.push(pretty(k)+' '+x.value+' '+x.unit+(x.conflict?' · 同日冲突 / Conflict':'')+location+
      (l?.reference?' · 参考 / Ref '+l.reference+(l.rawUnit?' '+l.rawUnit:''):'')+
      (l?.rawUnit!==x.unit?raw:'')+(l?.confidence==='limited'?' · 识别受限 / Limited':''));
  }
  if(p.event)parts.push('健康事件 / Event · '+p.event+(ref.eventLocation?.page?' · P.'+ref.eventLocation.page:''));
  for(const n of p.notes)parts.push('来源记载 / Reported · '+n.label+' · '+n.value+(n.page?' · P.'+n.page:''));
  return [when(ref),...parts,p.source.slice(0,12)].map(clean).join('　');
}
function definition(topic,key,title,rows,keys=null,extra={}){
  const id=topic+'/'+key;
  if(!topics.includes(topic)||!/^[a-z0-9-]{1,100}$/.test(key))throw Error('invalid_health_page');
  const selected=rows.map(r=>project(r,keys));
  const status=selected.some(s=>s.readings.some(v=>v.x.conflict))?'conflicted':
    extra.incomplete||selected.some(s=>s.incomplete)?'needs-review':'current';
  const sources=selected.map(r=>r.source);
  const desc={id,topic,title,status,sources,...(extra.legacyBase?{overlayOf:extra.legacyBase.id,legacyBase:extra.legacyBase,updateDates:extra.updateDates}: {})};
  const dependency=Q.digest([compiler,desc,keys,selected,extra]);
  return {desc,dependency,build(sid,created,updated){
    const lines=extra.lines||selected.map(describe);
    if(extra.missing?.length)lines.push('缺少对应证据 / Missing evidence · '+extra.missing.map(Q.name).join(' · '));
    const body=lines.map(clean).join('\n\n');
    const meta={title,type:topic,status,created,updated,studentId:sid,pageId:id,revision:dependency,compiler,
      tags:['health',topic,...(keys||[])],source_paths:selected.map(r=>r.path),
      sourceAssetIdsAndVersions:selected.map(r=>r.ref),
      coverage:{records:sources.length,originals:new Set(selected.map(v=>v.ref.asset)).size,missing:extra.missing||[]},
      ...(extra.legacyBase?{legacyBase:extra.legacyBase,updateDates:extra.updateDates,writeback:'original-derived'}:{}),
      ...(topic==='Profile'?{account:'student:'+sid}:{})};
    const links=topic==='Summaries'?[]:rows.map(r=>'[[Summaries/'+r.source+']]');
    const md='---\n'+Object.entries(meta).map(([k,v])=>k+': '+JSON.stringify(v)).join('\n')+
      '\n---\n'+marker+'\n# '+escape(title)+'\n\n'+lines.map(escape).join('\n\n')+'\n\n'+
      rows.map(r=>'• '+escape(stamp(r))).join('\n')+'\n'+links.join('\n')+'\n';
    return {...desc,body,md,refs:meta.sourceAssetIdsAndVersions,...(extra.legacyBase?{updated,created}: {})};
  }};
}
function queryPage(a,bySource){
  const filter=Q.decode(a.topic);
  const rows=JSON.parse(a.ids).map(id=>bySource.get(id));
  if(!filter||!rows.length||rows.some(r=>!r))throw Error('invalid_health_answer');
  const missing=Q.select(rows,filter).missing;
  const title=filter.keys.map(Q.name).join(' · ')+' · '+(filter.latest?'最新 / Latest · ':'')+
    (filter.from?filter.from+(filter.to!==filter.from?' — '+filter.to:''):rows[0].date);
  return definition('Queries',a.key,title,rows,filter.keys,{missing,incomplete:!!missing.length});
}
function plan(student,view,answers){
  const {records}=view,bySource=new Map(records.map(r=>[r.source,r]));
  const plans=[],visits=new Map(),groups=new Map(),indicators=new Map();
  const add=(map,k,r)=>{if(!map.has(k))map.set(k,[]);map.get(k).push(r)};
  for(const r of records){
    plans.push(definition('Summaries',r.source,when(r)+' · '+r.source.slice(0,10),[r]));
    if(r.date)add(visits,r.date,r);
    for(const k of Object.keys(r.fields))if(r.date&&Object.hasOwn(catalog,k))add(indicators,k,r);
    for(const k of new Set((r.notes||[]).map(Q.facet).filter(Boolean)))add(groups,k,r);
  }
  const background=['history','family','allergy'];
  const profile=records.filter(r=>r.notes?.some(n=>background.includes(Q.facet(n))));
  plans.unshift(definition('Profile','account','学生档案 / Profile',profile,background,
    {lines:['出生日期 / Birth date · '+(student.birthDate||'—'),...profile.map(r=>describe(project(r,background)))]}));
  for(const [day,rows] of [...visits].sort(([a],[b])=>b.localeCompare(a)))plans.push(definition('Visits',day,day,rows));
  for(const [key,rows] of indicators)plans.push(definition('Indicators',key,pretty(key),rows.sort(order),[key]));
  for(const [key,rows] of groups){
    const topic=background.includes(key)?'Profile':['diagnosis','symptom','impression','findings','risk'].includes(key)?'Conditions':
      ['learning','context','fastingState','facility','department','reason','observation'].includes(key)?'Visits':'Interventions';
    plans.push(definition(topic,key.toLowerCase(),Q.name(key),rows.sort(order),[key]));
  }
  const trends=series(records);
  const timelineKeys=['event','symptom','findings','risk','impression','diagnosis','medication','dose','intervention','recheck','exercise','diet','sleep'];
  const usable=records.filter(r=>r.date&&(Object.values(r.fields).some(v=>!v.conflict)||
    r.event||r.notes?.some(n=>timelineKeys.includes(Q.facet(n))))).sort(order);
  if(usable.length){
    const lines=['时间覆盖 / Coverage · '+usable[0].date+' — '+usable.at(-1).date];
    for(const [key,t] of Object.entries(trends))lines.push(pretty(key)+' · '+t.points.map(p=>p.date+' '+p.value+' '+p.unit).join(' → ')+
      (t.points.length<2?' · 缺少可比较日期 / More dates needed':''));
    for(const row of usable){
      const excerpt=project(row,timelineKeys);
      if(excerpt.event||excerpt.notes.length)lines.push(describe(excerpt));
    }
    lines.push('日期不明或存在冲突的读数不计入变化 / Undated or conflicting readings excluded');
    plans.push(definition('Synthesis','timeline','跨来源时间线 / Timeline',usable,['measurements',...timelineKeys],{lines}));
  }
  // Only exact source notes already present in the sealed health record may be tagged.
  for(const [tag,key] of [['sleep','sleep'],['nutrition','diet'],['activity','observation'],['learning','learning']]){
    const matches=(view.semantic?.evidence||[]).filter(e=>e.topic===tag&&bySource.get(e.source)?.notes?.some(n=>
      Q.facet(n)===key&&n.offset===e.offset&&n.value===e.text));
    if(matches.length)plans.push(definition('Queries','topic-'+tag,Q.name(key)+' · 模型选证 / Model selection',
      [...new Set(matches.map(m=>bySource.get(m.source)))],[key],{lines:matches.map(m=>m.date+' · '+m.text+' · '+m.source.slice(0,12))}));
  }
  for(const a of answers)plans.push(queryPage(a,bySource));
  // Historic pages retain their original snapshot. Each associated update is an
  // ordinary managed page with its own dependency, index/log entry and sources.
  for(const update of view.legacy?.writebacks||[]){
    const lines=['历史基页 / Historical base · '+update.base.path+' · SHA-256 '+update.base.sha256,
      '新增原件记录 / New original-derived records',...update.rows.map(r=>describe(project(r,update.keys)))];
    for(const merged of update.series){
      const points=merged.points.filter(p=>p.valid&&p.eligible);
      if(points.length)lines.push(pretty(merged.key)+' · 历史与新增趋势 / Historical and new trend · '+points.map(p=>p.date+' '+p.value+' '+merged.unit+
        ' ('+(p.origin==='legacy'?'历史 / Historical':p.origin==='both'?'一致 / Both':'原件 / Original')+')').join(' → '));
      if(merged.points.some(p=>p.conflict))lines.push(pretty(merged.key)+' · 同日冲突读数保留在指标趋势来源中 / Conflicting readings retained in measurement sources');
    }
    plans.push(definition(update.topic,update.id.split('/')[1],update.base.title+' · 增量更新 / Incremental update',update.rows,update.keys,
      {lines,legacyBase:update.base,updateDates:update.dates,writebackSeries:update.series.map(s=>({key:s.key,points:s.points}))}));
  }
  return {plans,trends};
}
module.exports={topics,compiler,marker,plan,queryPage,project,describe,escape};
