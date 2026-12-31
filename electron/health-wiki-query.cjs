'use strict';
const {catalog,pretty}=require('./health-indicators.cjs');
const {createHash}=require('node:crypto');
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
// A facet is assigned by the source label, never by a similar word in another field.
const facets={
  allergy:['过敏史 / Allergies',/^(过敏史|allergies)$/i,/过敏|\ballerg(?:y|ies|ic)\b/i],
  family:['家族史 / Family history',/^(家族史|family history)$/i,/家族史|\bfamily history\b/i],
  history:['既往史 / Medical history',/^(既往史|病史|medical history)$/i,/既往史|病史|\bmedical history\b/i],
  medication:['用药 / Medication',/^(用药|用药记录|药物|药品名称|用药变化|medications?|medication change)$/i,/用药|服药|药物|药品|吃药|\b(medications?|medicines?|drugs?|prescriptions?)\b/i],
  dose:['剂量 / Dosage',/^(剂量|用法用量|dose|dosage)$/i,/用量|剂量|\b(dose|dosage)\b/i],
  sleep:['作息 / Sleep',/^(作息记录|睡眠记录|sleep record)$/i,/睡眠|睡觉|作息|入睡|\b(sleep|bedtime)\b/i],
  diet:['饮食 / Diet',/^(饮食记录|diet record)$/i,/饮食|膳食|用餐|营养|\b(diet|nutrition|meals?)\b/i],
  exercise:['运动 / Exercise',/^(运动记录|exercise record)$/i,/运动记录|锻炼|\bexercise\b/i],
  recheck:['复查计划 / Recheck plan',/^(复查计划|recheck plan)$/i,/复查|\brecheck\b/i],
  intervention:['干预措施 / Interventions',/^(干预措施|intervention)$/i,/干预|\binterventions?\b/i],
  observation:['活动观察 / Activity',/^(动作观察|活动观察|行为观察|运动观察|motor observation|activity observation)$/i,/动作|运动|活动|行为|\b(activity|activities|motor)\b/i],
  diagnosis:['报告所载诊断 / Reported diagnosis',/^(诊断|diagnosis)$/i,/诊断|\bdiagnos(is|es)\b/i],
  symptom:['原文症状 / Reported symptoms',/^(症状|主诉|symptoms|chief complaint)$/i,/症状|主诉|\b(symptoms?|chief complaint)\b/i],
  findings:['异常发现 / Findings',/^(异常发现|findings)$/i,/异常发现|\bfindings?\b/i],
  impression:['报告结论 / Impression',/^(报告结论|impression)$/i,/结论|\bimpression\b/i],
  risk:['原文风险提示 / Reported risks',/^(风险提示|risk factors)$/i,/风险提示|\brisk factors?\b/i],
  facility:['机构 / Facility',/^(就诊机构|检查机构|facility)$/i,/机构|医院|\bfacility\b/i],
  department:['科室 / Department',/^(就诊科室|department)$/i,/科室|\bdepartment\b/i],
  fastingState:['空腹状态 / Fasting status',/^(空腹状态|fasting status)$/i,/空腹状态|\bfasting status\b/i],
  context:['检查场景 / Exam context',/^(检查场景|就诊类型|exam context|visit type)$/i,/场景|就诊类型|\b(exam context|visit type)\b/i],
  reason:['就诊原因 / Visit reason',/^(就诊原因|visit reason)$/i,/就诊原因|\bvisit reason\b/i],
  learning:['学习状态记录 / Learning observations',/^(学习状态|学习观察|learning observation)$/i,/学习|学业|\blearning\b/i],
  event:['健康事件 / Health events',/^$/,/事件|\bevents?\b/i],
  measurements:['体检指标 / Measurements',/^$/,/体检|指标|趋势|\b(checkup|measurements?|trends?)\b/i]
};
const name=k=>facets[k]?.[0]||pretty(k);
const facet=n=>Object.keys(facets).find(k=>facets[k][1].test(n.label))||null;
const valid=k=>typeof k==='string'&&(Object.hasOwn(facets,k)||Object.hasOwn(catalog,k));
const aliases=Object.entries(catalog).flatMap(([key,v])=>[...new Set([v[0],v[1],...v[3].split('|')])].map(term=>({key,term})))
  .sort((a,b)=>b.term.length-a.term.length);
function parse(text){
  if(typeof text!=='string'||text.length>200||!text.trim())return null;
  let q=text.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
  if(/建议|该不该|怎么办|预测|开药|治疗方案|之前|之后|以前|以后|截至|before |after |since |should i|recommend|predict|prescribe|昨天|今天|上周|本周|上月|本月|去年|今年|\b(yesterday|today|last (week|month|year))\b/.test(q))return null;
  const dates=[];
  let bad=false;
  q=q.replace(/(?<!\d)(\d{4})(?:[-/.年](\d{1,2})(?:[-/.月](\d{1,2})日?|月)?|年)?(?!\d)/g,(_,year,m,d)=>{
    const start=[year,m||1,d||1].map(v=>String(v).padStart(2,'0')).join('-');
    if(!Number.isFinite(Date.parse(start))||new Date(start).toISOString().slice(0,10)!==start)bad=true;
    const end=d?start:m&&!bad?new Date(Date.UTC(+year,+m,0)).toISOString().slice(0,10):year+'-12-31';
    dates.push({start,end});return ' ';
  });
  const from=dates[0]?.start||'',to=dates.at(-1)?.end||'';
  if(bad||dates.length>2||from>to||/\d+\s*(天|周|年|月|日|days?|weeks?|months?|years?)|[0-9][./-][0-9]/i.test(q))return null;
  if(dates.length===2&&!/(至|到|~|–|—|-|\bto\b|\bthrough\b)/.test(q))return null;
  const keys=new Set();
  for(const {term,key} of aliases){
    const escaped=term.replace(/[.*+?^$()|[\]\\]/g,'\\$&');
    const re=new RegExp(/[一-龥]/.test(term)?escaped:'\\b'+escaped+'\\b','ig');
    q=q.replace(re,()=>{keys.add(key);return ' '});
  }
  if(/血压|\b(bp|blood pressure)\b/.test(q)){keys.add('sbp');keys.add('dbp')}
  for(const [k,info] of Object.entries(facets))if(info[2].test(q))keys.add(k);
  if(keys.has('exercise')&&!/活动|动作|运动观察|activity|activities|motor/.test(q))keys.delete('observation');
  if(keys.size>1)keys.delete('measurements');
  // A broad measurement request must not be inferred from an unsupported named test.
  if(keys.has('measurements')&&q.replace(/查询|查看|记录|学生|最近|一次|最新|全部|体检|指标|趋势|数值|报告|变化|情况|我的|我的孩子|的|请|有哪些|\b(show|my|me|all|last|latest|most recent|results?|checkup|measurements?|trends?|report|for|from|to|through|in)\b|[至到\s，,。?？~–—-]/gi,''))return null;
  if(!keys.size||keys.size>10)return null;
  return {keys:[...keys].sort(),from,to,latest:/最近一次|最新|上一次|最近|\b(latest|most recent|last)\b/.test(q)};
}
function encode(filter){return 'v2:'+JSON.stringify(filter)}
function decode(topic){
  if(typeof topic!=='string'||topic.length>600)return;
  if(!topic.startsWith('v2:')){
    const keys=topic==='bp'?['dbp','sbp']:[topic];
    return keys.every(valid)?{keys,from:'',to:'',latest:false}:undefined;
  }
  let o;
  try{o=JSON.parse(topic.slice(3))}catch{return}
  if(!o||!Array.isArray(o.keys)||!o.keys.length||o.keys.length>10||!o.keys.every(valid)||
    ![o.from,o.to].every(d=>typeof d==='string'&&(!d||/^\d{4}-\d\d-\d\d$/.test(d)))||typeof o.latest!=='boolean')return;
  const result={keys:[...new Set(o.keys)].sort(),from:o.from,to:o.to,latest:o.latest};
  if(encode(result)===topic)return result;
}
function terms(r){
  return [...new Set([...Object.keys(r.fields),...(Object.keys(r.fields).length?['measurements']:[]),
    ...(r.event?['event']:[]),...(r.notes||[]).map(facet).filter(Boolean)])];
}
function select(rows,filter){
  const matched=[],seen=new Set();
  for(const r of rows){
    if(!r.date||r.date<filter.from||filter.to&&r.date>filter.to)continue;
    const available=terms(r),keys=filter.keys.filter(k=>available.includes(k));
    if(keys.length)matched.push({r,keys});
  }
  matched.sort((a,b)=>b.r.date.localeCompare(a.r.date)||a.r.source.localeCompare(b.r.source));
  const result=filter.latest?matched.filter(m=>m.r.date===matched[0]?.r.date):matched;
  const picked=result.slice(0,20);
  // Never truncate one side of a conflict and present the remaining value as settled.
  if(result.length>20&&result[20].r.date===picked.at(-1).r.date){
    const day=picked.at(-1).r.date;
    while(picked.length&&picked.at(-1).r.date===day)picked.pop();
  }
  for(const item of picked)item.keys.forEach(k=>seen.add(k));
  return {rows:picked.map(m=>m.r),total:result.length,missing:filter.keys.filter(k=>!seen.has(k))};
}
function answer(revision,filter,rows){
  const ids=JSON.stringify(rows.map(r=>r.source)),topic=encode(filter);
  return {key:digest([revision,topic,ids]),topic,ids};
}
function restore(revision,row,records){
  const filter=decode(row?.topic);
  if(!filter)return;
  const selected=select(records,filter);
  if(!selected.rows.length||JSON.stringify(selected.rows.map(r=>r.source))!==row.ids)return;
  return answer(revision,filter,selected.rows);
}
module.exports={name,facet,parse,encode,decode,terms,select,answer,restore,digest};
