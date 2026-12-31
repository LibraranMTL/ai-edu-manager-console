'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const date=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const within=(d,w)=>!!w&&d>=w.start&&d<=w.end;
function intersection(a,b){
  if(!a||!b)return null;
  const start=a.start>b.start?a.start:b.start,end=a.end<b.end?a.end:b.end;
  return start<=end?{start,end}:null;
}
function readPeriod(header){
  const seen=new Map();
  for(const [,key,value] of header.matchAll(/^(week_start|week_end|period_start|period_end|periodStart|periodEnd|startDate|endDate):[ \t]*([^\r\n]*)$/gim)){
    const d=value.trim().replace(/^['"]|['"]$/g,'');
    if(!date(d)||seen.has(key.toLowerCase()))return null;
    seen.set(key.toLowerCase(),d);
  }
  for(const [a,b] of [['week_start','week_end'],['period_start','period_end'],['periodstart','periodend'],['startdate','enddate']]){
    const start=seen.get(a),end=seen.get(b);
    if(seen.size===2&&start&&end&&start<=end)return {start,end};
  }
  return null;
}
function requested(input){
  if(input==null)return null;
  const {start,end}=input;
  if(!date(start)||!date(end)||start>end)throw Error('日期范围无效 / Invalid dates');
  return {start,end};
}
function priority(lessons,records,range){
  const days=new Set(records.filter(r=>date(r.date)&&(r.event||r.notes?.length||Object.values(r.fields).some(v=>!v.conflict))).map(r=>r.date));
  return lessons.map(l=>{
    const period=range?intersection(l.period,range):l.period;
    const count=[...days].filter(d=>within(d,period)).length;
    return {l,period,count};
  }).filter(x=>!range||x.period)
    .sort((a,b)=>Number(!!b.count)-Number(!!a.count)||Number(!!b.period)-Number(!!a.period)||
      Number(a.l.kind==='daily')-Number(b.l.kind==='daily')||b.count-a.count||
      (b.period?.end||'').localeCompare(a.period?.end||'')).map(r=>r.l);
}
// Match the learning ledger's school day. Never use file times or a card's last edit.
function timestamp(value){
  if(typeof value!=='string'||!date(value.slice(0,10))||!/(?:Z|[+-]\d\d:\d\d)$/i.test(value))throw Error('date');
  const ms=Date.parse(value);
  if(!Number.isFinite(ms)||ms>Date.now())throw Error('date');
  return {ms,day:new Date(ms+28800000).toISOString().slice(0,10)};
}
function practice(root,sid,period){
  if(!period)return null;
  try{
    const dir=path.join(root,'practice-cards'),file=path.join(dir,'store.json');
    for(const folder of [root,dir])if(!fs.lstatSync(folder).isDirectory())return null;
    const stat=fs.lstatSync(file);
    if(!stat.isFile()||stat.nlink!==1||stat.size>16*1024*1024)return null;
    const v=JSON.parse(fs.readFileSync(file,'utf8'));
    if(v.schema!=='edu-manager.practice-store.v1'||v.studentId!==sid||!Array.isArray(v.cards)||!Array.isArray(v.attempts))return null;
    const cards=new Map(),seen=new Set(),attempts=new Set();
    for(const c of v.cards){
      if(c.studentId!==sid||!c.id||seen.has(c.id))return null;
      seen.add(c.id);
      if(c.purpose&&c.purpose!=='practice'||c.supersededAt||['superseded','cancelled','withdrawn'].includes(c.status))continue;
      const created=timestamp(c.createdAt);
      if(!within(created.day,period))continue;
      if(!['ready','started','completed'].includes(c.status))return null;
      cards.set(c.id,{created,complete:c.status==='completed'});
    }
    for(const a of v.attempts){
      const c=cards.get(a.cardId);
      if(!c)continue;
      if(a.studentId!==sid||!a.attemptId||attempts.has(a.attemptId))return null;
      attempts.add(a.attemptId);
      const t=timestamp(a.submittedAt);
      if(t.ms<c.created.ms)return null;
      if(!c.first||t.ms<c.first.ms)c.first=t;
    }
    const daily={},entries=[],cohorts={};
    function day(d){return daily[d]||={created:0,submitted:0}}
    let submitted=0;
    for(const [id,c] of cards){
      if(c.complete!==!!c.first)return null;
      const done=c.first&&within(c.first.day,period)?c.first.day:null;
      const month=c.created.day.slice(0,7);
      const cohort=cohorts[month]||={created:0,submitted:0};
      cohort.created++;
      if(done)cohort.submitted++;
      day(c.created.day).created++;
      if(done){submitted++;day(done).submitted++}
      entries.push([hash([sid,id]),c.created.day,done]);
    }
    return {period,cohorts:Object.fromEntries(Object.entries(cohorts).sort(([a],[b])=>a.localeCompare(b))),total:cards.size,submitted,daily:Object.fromEntries(Object.entries(daily).sort(([a],[b])=>a.localeCompare(b))),
      revision:hash(entries.sort(([a],[b])=>a.localeCompare(b)))};
  }catch{return null}
}
module.exports={readPeriod,priority,requested,practice,intersection,within,date};
