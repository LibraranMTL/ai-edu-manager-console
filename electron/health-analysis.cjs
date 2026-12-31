'use strict';
const {createHash}=require('node:crypto');
const {series}=require('./health-evidence.cjs');
const {pretty}=require('./health-indicators.cjs');
const {within,date,intersection}=require('./health-learning.cjs');
const fields=r=>Object.keys(r.fields);
const usable=r=>r.event||r.notes?.length||Object.values(r.fields).some(v=>!v.conflict);
const unique=values=>[...new Set(values)].sort();
const bounds=days=>days.length?{start:days[0],end:days.at(-1)}:null;
const shift=(d,n)=>new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10);
function gaps(window,days){
  if(!window)return [];
  let next=window.start;
  const result=[];
  for(const day of days){
    if(next<day)result.push({start:next,end:shift(day,-1)});
    if(day===window.end)return result;
    next=shift(day,1);
  }
  if(next<=window.end)result.push({start:next,end:window.end});
  return result;
}
function locator(loc){
  if(!loc)return undefined;
  const {page,line,column,offset,reference,rawValue,rawUnit}=loc;
  return {page,line,column,offset,reference,rawValue,rawUnit};
}
function project(r,keys,events){
  const row={source:r.source,sourceHash:r.sha256,date:r.date,
    ...(r.dateBasis?{dateBasis:r.dateBasis,dateQuote:r.dateQuote}:{}),
    fields:Object.fromEntries(keys.map(k=>[k,r.fields[k]])),
    locations:Object.fromEntries(keys.map(k=>[k,locator(r.locations?.[k])]))};
  if(events){
    if(r.event){row.event=r.event;row.eventLocation=locator(r.eventLocation)}
    if(r.notes?.length)row.notes=r.notes.map(n=>({label:n.label,value:n.value,...locator(n)}));
  }
  return row;
}
function checkup(r){
  const context=(r.notes||[]).filter(n=>/^(检查场景|就诊类型|exam context|visit type)$/i.test(n.label)).map(n=>n.value).join(' ');
  return r.checkup===true||/^(?:常规|入学|年度|儿童|健康|学校|annual |school )?(?:体检|健康检查|check[- ]?up|physical exam(?:ination)?)$/i.test(context);
}
function quoted(row,text){
  return row.event===text||row.notes?.some(n=>n.value===text)||
    Object.entries(row.fields).filter(([,f])=>!f.conflict).map(([k,v])=>pretty(k)+' '+v.value+' '+v.unit).join(', ')===text;
}
function describe(rows,range){
  const days=unique(rows.map(r=>r.date)),valid=unique(rows.filter(usable).map(r=>r.date));
  const conflicts=unique(rows.flatMap(r=>fields(r).filter(k=>r.fields[k].conflict).map(k=>r.date+'/'+k)));
  return {coverage:bounds(days),days:days.length,validDays:valid.length,conflicts,
    gaps:gaps(range||bounds(days),valid),trends:series(rows)};
}
// Only compare the same measure when both halves also have observed card activity.
function compare(window,trends,tasks){
  if(!window||!tasks?.submitted||window.start===window.end)return null;
  const cut=shift(window.start,Math.floor((Date.parse(window.end)-Date.parse(window.start))/172800000));
  const halves=[{start:window.start,end:cut},{start:shift(cut,1),end:window.end}].map(span=>{
    const active=Object.entries(tasks.daily).filter(([d,v])=>within(d,span)&&v.submitted);
    return {...span,activeDays:active.length,submitted:active.reduce((sum,[,v])=>sum+v.submitted,0)};
  });
  if(halves.some(h=>!h.activeDays))return null;
  const changes=[];
  for(const [key,{points}] of Object.entries(trends)){
    const [before,after]=halves.map(h=>points.filter(p=>within(p.date,h)).at(-1));
    if(!before||!after||before.unit!==after.unit)continue;
    changes.push({key,before,after,delta:Number((after.value-before.value).toFixed(6))});
  }
  return changes.length?{halves,changes}:null;
}
function align(rows,lesson,range,semantic){
  const period=lesson.period,window=range?intersection(range,period):period;
  const dates=unique(rows.map(r=>r.date)),current=rows.filter(r=>within(r.date,window)&&usable(r));
  const matched=unique(current.map(r=>r.date)),trends=series(current);
    const repeated=Object.values(trends).some(t=>t.points.length>=2);
  const advisory=lesson.kind==='daily';
  const tasks=lesson.tasks||null;
  const index=new Map(current.map(r=>[r.source,r]));
  const pairs=!advisory&&semantic?.learningRevision===lesson.hash?(semantic.pairs||[]).filter(p=>{
    const r=index.get(p.source);
    return r&&r.date===p.date&&p.learningQuote&&lesson.summary.includes(p.learningQuote)&&quoted(r,p.healthQuote);
  }):[];
  const days=new Set(matched);
  const activity=Object.keys(tasks?.daily||{}).filter(d=>tasks.daily[d].submitted);
  const coincident=activity.filter(d=>days.has(d));
  const months=unique([...matched,...Object.keys(tasks?.daily||{})].map(d=>d.slice(0,7)));
  const monthly=months.map(month=>({month,cohort:tasks?.cohorts[month]||null,
    healthDays:matched.filter(d=>d.startsWith(month)).length,
    submissionDays:activity.filter(d=>d.startsWith(month)).length,
    sameDays:coincident.filter(d=>d.startsWith(month)).length}));
  return {period,window,overlap:intersection(window,bounds(dates)),matched,first:dates[0],last:dates.at(-1),days:dates.length,
    gaps:gaps(window,matched),comparison:compare(window,trends,tasks),trends,tasks,advisory,pairs,coincident,monthly,
    status:!period?'unknown_period':!matched.length?'separate_periods':repeated?'comparable':'single_point',
    excluded:rows.filter(r=>Object.values(r.fields).some(v=>v.conflict)).length,interpretation:'descriptive_only'};
}
function reports(view,lesson,range=null,only=null){
  const wants=type=>!only||only.includes(type);
  const all=view.records.filter(r=>date(r.date)&&(!range||within(r.date,range))&&(fields(r).length||r.event||r.notes?.length))
    .sort((a,b)=>a.date.localeCompare(b.date)||a.source.localeCompare(b.source));
  const result=[];
  const rows=all.map(r=>project(r,fields(r),true));
  const historical=require('./health-legacy-knowledge.cjs').report(view.legacy,range,lesson?.period&&(range?intersection(range,lesson.period):lesson.period));
  const files=new Map();
  for(const r of rows){
    if(!files.has(r.sourceHash))files.set(r.sourceHash,[]);
    files.get(r.sourceHash).push(r);
  }
  function add(type,observations,extra={},legacy=null){
    if(!wants(type)||(!observations.length&&!legacy))return;
    const content=JSON.stringify({type,edition:2,revision:view.revision,range,observations,overview:describe(observations,range),...extra,...(legacy?{historical:legacy}:{})});
    result.push({type,objectId:type,revisionId:createHash('sha256').update(content).digest('hex'),content,sources:observations.map(r=>r.source)});
  }
  add('health_summary',rows,{},historical);
  if(wants('health_management_advice')){
    const history=historical&&{...historical,pages:historical.pages.filter(p=>['Conditions','Interventions','Synthesis'].includes(p.topic)),
      trends:[],writebacks:historical.writebacks?.filter(u=>['Conditions','Interventions','Synthesis'].includes(u.topic))};
    const knownDays=unique([...rows.map(r=>r.date),...(historical?.days||[])]);
    const limitations={
      last:knownDays.at(-1)||null,days:knownDays.length,
      conflicts:unique(rows.flatMap(r=>fields(r).filter(k=>r.fields[k].conflict).map(k=>k))),
      singleSeries:Object.values(series(rows)).filter(s=>s.points.length<2).length,
      historicalPages:history?.pages.length||0,
      originalSources:files.size
    };
    add('health_management_advice',rows,{management:limitations},history);
  }
  if(wants("health_checkup")){
    const exams=all.filter(r=>fields(r).length&&checkup(r));
    add('health_checkup',exams.map(r=>project(r,fields(r),false)));
  }
  if(wants("health_trend")){
    const repeated=new Set(Object.entries(series(rows)).filter(([,s])=>s.points.length>1).map(([k])=>k));
    const integrated=historical?.trends.filter(s=>s.points.filter(p=>!p.op).length>1)||[];
    for(const s of integrated)repeated.add(s.key);
    const days=unique(integrated.flatMap(s=>s.points.filter(p=>p.origin!=='original').map(p=>p.date)));
    const quality=historical&&{...historical.quality,writebacks:undefined};
    add('health_trend',all.map(r=>project(r,fields(r).filter(k=>repeated.has(k)),false)).filter(r=>fields(r).length),{},
      integrated.length?{...historical,pages:[],writebacks:undefined,quality,trends:integrated,days,alignedDays:historical.alignedDays.filter(d=>days.includes(d))}:null);
  }
  if(wants('health_events')){
    const visits=view.legacy?.pages.filter(p=>p.topic==='Visits'&&p.authorized&&!p.duplicate&&!p.versionConflict&&!p.links.some(l=>l.blocked)&&(!range||p.date&&within(p.date,range)))
      .sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999')||a.title.localeCompare(b.title)).map(p=>({id:p.id,title:p.title,topic:p.topic,path:p.path,sha256:p.signature,date:p.date,status:p.status,
        excerpt:p.body.slice(0,16000),sources:p.links.filter(l=>l.receipt&&l.attested).map(l=>({name:l.name,sha256:l.sha256}))}))||[];
    const visitHistory=visits.length?{version:view.legacy.version,pages:visits,trends:[],days:unique(visits.map(p=>p.date).filter(Boolean)),alignedDays:[],quality:view.legacy.quality,visits:true}:null;
    add('health_events',all.filter(r=>r.event||r.notes?.length).map(r=>project(r,[],true)),{},visitHistory);
  }
  if(wants('health_synthesis')&&files.size>1)add('health_synthesis',rows,{sourceCount:files.size,byFile:[...files].map(([sourceHash,group])=>{
    return {sourceHash,dates:unique(group.map(r=>r.date)),fields:unique(group.flatMap(fields)),events:group.filter(r=>r.event||r.notes?.length).length};
  })});
  if(wants('combined_report')&&(rows.length||historical)&&lesson?.published&&lesson.summary&&lesson.hash){
    add('combined_report',rows,{learning:{revision:lesson.hash,summary:lesson.summary,kind:lesson.kind},
      analysis:align(rows,lesson,range,view.semantic)},historical);
  }
  return result;
}
module.exports={reports};
