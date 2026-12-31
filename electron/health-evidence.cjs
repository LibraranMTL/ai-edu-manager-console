'use strict';
// Extract explicit labelled statements, never infer conditions or ability scores.
const {catalog,pretty}=require('./health-indicators.cjs');
const labels={
  background:/^(既往史|过敏史|家族史|病史|Medical history|Allergies|Family history)$/i,
  learning:/^(学习状态|学习观察|Learning observation)$/i,
  visit:/^(就诊机构|就诊科室|就诊原因|检查场景|空腹状态|检查机构|就诊类型|Visit reason|Department|Visit type|Exam context|Fasting status|Facility)$/i,
  condition:/^(诊断|报告结论|症状|异常发现|风险提示|主诉|Impression|Diagnosis|Symptoms|Findings|Risk factors|Chief complaint)$/i,
  intervention:/^(用药|用药记录|药物|药品名称|剂量|用法用量|用药变化|干预措施|复查计划|作息记录|睡眠记录|饮食记录|运动记录|Medication|Medications|Medication change|Dosage|Dose|Intervention|Sleep record|Diet record|Exercise record|Recheck plan)$/i,
  observation:/^(动作观察|活动观察|行为观察|运动观察|Motor observation|Activity observation)$/i
};
const motions={
  '4a':/行走|步行|走路|\bwalk(?:s|ed|ing)?\b/i,'4c':/快跑|跨跳|蹦跳前进|\b(?:gallop|skip)(?:s|ped|ping)?\b/i,
  '5a':/坐下|站立|站起|\b(?:sit|stand|stands|sitting|standing|stood)\b/i,'5c':/单脚跳|双脚跳|原地跳|\b(?:hop|jump)(?:s|ped|ping|ed|ing)?\b/i,
  '6a':/投掷|扔球|\bthrow(?:s|ing)?\b/i,'6b':/接球|接住球|\bcatch(?:es|ing)?\b/i,'6c':/踢球|\bkick(?:s|ed|ing)?\b/i,
  '7a':/捏取|手指|串珠|\b(?:finger|fingers|pinch)\b/i,'7b':/握笔|用笔|执笔|\b(?:pen|pencil|crayon)\b/i
};
function statements(text,regions,limit=32){
  const notes=[];
  let group=null,groupPage=null,line=0,last=0;
  for(const match of text.matchAll(/^([^\n:\r]{1,32}):[ \t]*([^\r\n]*)$/gm)){
    if(regions){
      for(;last<match.index;last++)if(text[last]==='\n')line++;
      const p=regions[line]?.page+'-'+regions[line]?.section;
      if(groupPage!==p){group=null;groupPage=p}
    }
    if(/^(?:活动编号|观察活动编号|activity id)$/i.test(match[1].trim())){
      group=/^[a-z0-9_.-]{1,64}$/i.test(match[2].trim())?match[2].trim():null;
      continue;
    }
    if(match[2].length>280)continue;
    const label=match[1].trim(),value=match[2].trim();
    const kind=Object.keys(labels).find(key=>labels[key].test(label));
    if(!kind||!value)continue;
    const dimensions=kind==='observation'&&!/建议|计划|目标|训练方案|should|plan to/i.test(value)
      ?Object.keys(motions).filter(id=>motions[id].test(value)):[];
    notes.push({kind,label,value,offset:match.index,dimensions,group:kind==='observation'?group:null});
    if(notes.length>=limit)break;
  }
  return notes;
}
function preschool(records,semantic){
  const measurements=new Map();
  return records.flatMap(r=>{
    if(r.canRestore===false||!Number.isInteger(r.months)||r.months<0||r.months>=72||!r.date)return [];
    const fields=Object.fromEntries(Object.entries(r.fields).filter(([k,x])=>['height','weight','head','bmi','waist'].includes(k)&&!x.conflict));
    for(const [name,f] of Object.entries(fields)){
      const id=JSON.stringify([r.date,name,f.value,f.unit]);
      if(measurements.has(id)){
        measurements.get(id).sources.push(r.source);
        delete fields[name];
      }else{
        fields[name]={...f,sources:[r.source]};
        measurements.set(id,fields[name]);
      }
    }
    const observations=(r.notes||[]).filter(n=>n.kind==='observation')
      .map(note=>require('./health-preschool.cjs').observation(note,r,semantic)).filter(o=>o.dimensions.length);
    if(!Object.keys(fields).length&&!observations.length)return [];
    return [{date:r.date,months:r.months,source:r.source,sha256:r.sha256,fields,observations}];
  }).sort((a,b)=>b.date.localeCompare(a.date));
}
function series(records){
  const result={};
  for(const key of Object.keys(catalog)){
    const byDate=new Map();
    for(const r of records){
      const f=r.fields[key];
      if(!f||!r.date||f.conflict)continue;
      if(!byDate.has(r.date))byDate.set(r.date,{date:r.date,value:f.value,unit:f.unit,sources:[]});
      byDate.get(r.date).sources.push(r.source);
    }
    const points=[...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date));
    const latest=points.at(-1),previous=points.at(-2);
    if(latest)result[key]={points,latest,delta:previous?Number((latest.value-previous.value).toFixed(6)):null};
  }
  return result;
}
function alignment(rows,learning){
  const dates=[...new Set(rows.map(r=>r.date))].sort();
  const period=learning.period||null;
  const matched=period?dates.filter(date=>date>=period.start&&date<=period.end):[];
  const comparable=rows.filter(r=>matched.includes(r.date));
  const trends=series(comparable);
  const windows=Object.values(trends).some(s=>s.points.length>=2);
  return {period,matched,first:dates[0],last:dates.at(-1),days:dates.length,trends,
    status:!period?'unknown_period':!matched.length?'separate_periods':windows?'comparable':'single_point',
    excluded:rows.filter(r=>Object.values(r.fields).some(v=>v.conflict)).length,
    interpretation:'descriptive_only'};
}
module.exports={statements,preschool,series,alignment};

function reportMarkdown(report){
  if(JSON.parse(report.content).edition===2)return require('./health-report-document.cjs').markdown(report);
  const {learning,analysis:a,observations,revision}=JSON.parse(report.content);
  const message={
    unknown_period:'学情报告缺少明确的起止日期，暂时只展示两类证据。',
    separate_periods:'所选学情周期内没有可比的健康记录，无法作同期比较。',
    single_point:'同一学情周期内的可比测量不足两次，暂不计算周期变化。',
    comparable:'已按学情周期对齐测量日期。以下变化仅描述记录，不能推断学习表现变化的原因。'
  };
  const safe=text=>String(text).replace(/[\r\n]+/g,' ').replace(/[<>]/g,'').replace(/([\\*_[\]()#])/g,'\\$1');
  const lines=['<!-- edu-health-output:combined_report -->','# 学业与健康综合报告 / Learning and health',
    '## 已发布学情摘要',safe(learning.summary),'## 时间对照',message[a.status],
    '健康记录覆盖 '+a.first+' 至 '+a.last+'，共 '+a.days+' 个测量日。'];
  if(a.period)lines.push('学情周期 '+a.period.start+' 至 '+a.period.end+'，同期测量 '+a.matched.length+' 天。');
  for(const [key,item] of Object.entries(a.trends)){
    const previous=item.points.at(-2);
    lines.push(pretty(key)+' · '+item.latest.date+' '+item.latest.value+' '+item.latest.unit+
      (previous?'，较 '+previous.date+' 变化 '+(item.delta>0?'+':'')+item.delta+' '+item.latest.unit:''));
  }
  if(a.pairs?.length){
    lines.push('## 本机模型定位的同期原文（只表示主题关联）');
    for(const pair of a.pairs)lines.push(pair.date+' · '+safe(pair.healthQuote)+' / '+safe(pair.learningQuote)+' · '+pair.source);
  }
  lines.push('## 原件引用');
  for(const r of observations)lines.push('- '+r.date+' · '+Object.entries(r.fields).map(([k,v])=>
    pretty(k)+' '+v.value+' '+v.unit).join(' · ')+' · '+r.source);
  lines.push('学情修订 '+learning.revision,'健康版本 '+revision,'报告修订 '+report.revisionId);
  return lines.join('\n\n')+'\n';
}
module.exports.reportMarkdown=reportMarkdown;
