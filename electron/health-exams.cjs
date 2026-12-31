'use strict';
// The extractor only selects cells. Numeric parsing and unit checks stay in health-indicators.
const {extractIndicators,labelKey}=require('./health-indicators.cjs');
const {statements}=require('./health-evidence.cjs');
const dateRE=/(\d{4})\s*[-一/年]\s*(\d(?:[ \t]?\d)?)\s*[-一/月]\s*(\d(?:[ \t]?\d)?)(?!\d)日?/;
const tag=/(?:Record date|Exam date|检查日期|体检日期|检查时间|采样日期|检测日期|检验日期)\s*:/i;
function valid(value,birth){
  const m=value.match(dateRE);
  if(!m)return null;
  const d=m.slice(1).map(x=>x.replace(/\s/g,'').padStart(2,'0')).join('-');
  return Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d&&
    d<=new Date().toISOString().slice(0,10)&&(!birth||d>=birth)?d:null;
}
function cells(line){
  const s=line.trim();
  const parts=s.includes('|')?s.replace(/^\|/,'').replace(/\|$/,'').split('|'):
    line.includes('\t')?line.split('\t'):s.includes(',')&&!s.includes('"')?s.split(','):s.split(/ {2,}/);
  return parts.map(x=>x.trim());
}
function header(c,birth){
  const test=re=>c.findIndex(s=>re.test(s));
  const label=test(/^(?:检验项目|检查项目|检测项目|项目(?:名称)?|指标(?:名称)?|test(?: name)?|item|analyte)$/i);
  if(label<0)return;
  const unit=test(/^(单位|units?)$/i),reference=test(/^(参考(?:范围|值|区间)|reference(?: range)?|ref)$/i);
  const results=[],dates=new Set();
  let invalid=c.filter(s=>/^(单位|units?)$/i.test(s)).length>1;
  for(const [i,cell] of c.entries()){
    if(i===label||i===reference||i===unit)continue;
    const dated=dateRE.test(cell);
    if(dated&&(!new RegExp('^(?:(?:结果|result)\\s*)?'+dateRE.source+'(?:\\s*\\([^)]+\\))?$','i').test(cell)))invalid=true;
    if(!dated&&!/^(?:测量值|本次结果|结果|检测结果|检验结果|result|value)(?:\s*\([^)]+\))?$/i.test(cell))continue;
    const date=dated?valid(cell,birth):null;
    if(dated&&!date||dates.has(date))invalid=true;
    dates.add(date);
    results.push({i,date,unit:cell.match(/\(([^)]+)\)$/)?.[1]});
  }
  if(results.length>1&&dates.has(null))invalid=true;
  return {count:c.length,label,unit,reference,results,invalid:invalid||!results.length};
}
function extractExams(body,birth,origin,makeRef){
  const lines=body.split('\n'),pages=origin.pages||[],buckets=new Map(),warnings=[];
  const pageMap=new Map(pages.map(p=>[p.pageNumber,p.method]));
  const datesIn=s=>Array.from(s.matchAll(new RegExp(tag.source+'[ \\t]*('+dateRE.source+')','gi')),m=>valid(m[1],birth));
  const dates=datesIn(body);
  if((body.match(new RegExp(tag.source,'gi'))||[]).length!==dates.length)dates.push(null);
  const known=new Set(dates);
  const partial=pages.some(p=>p.method==='ocr_failed');
  let page=pages.length?0:1,method=origin.method||'text',offset=0,scope=known.size===1&&!partial?dates[0]:null;
  let layout=null,carry=false,number=0,section=0;
  const seen=new Set();
  function warn(reason,quote){if(warnings.length<120)warnings.push({page,reason,quote:quote.slice(0,180)})}
  function add(date,line,meta){
    const key=date||'';
    if(!buckets.has(key))buckets.set(key,{text:[],regions:[]});
    const b=buckets.get(key);
    b.text.push(line);b.regions.push({page,method,offset,line:number,section,...meta});
  }
  for(const line of lines){
    number++;
    if(number>1)offset+=lines[number-2].length+1;
    const p=line.match(/^\[PDF 第(\d+)页[;；]([a-z+_-]+)\]/i);
    if(p&&pages.length){
      const next=Number(p[1]);
      if(!pageMap.has(next)||pageMap.get(next)!==p[2]||seen.has(next))return null;
      seen.add(next);
      carry=!!layout&&page+1===next&&!partial;
      if(!carry)layout=null;
      page=next;method=p[2];
      if(known.size!==1||partial)scope=null;
      continue;
    }
    if(!page||method==='ocr_failed'||!line.trim())continue;
    if(line.startsWith('[页面OCR')){method='ocr';layout=null;section++;if(known.size!==1||partial)scope=null;continue}
    if(line.length>16384){warn('oversize_row',line);continue}
    if(tag.test(line)){
      section++;
      const values=datesIn(line);
      scope=values.length&&new Set(values).size===1?values[0]:null;
      if(!scope)warn('date_unresolved',line);
      layout=null;carry=false;
    }
    if(/^\s*(?:活动编号|观察活动编号|activity id|[^|:\t]{1,32}观察|[\w ]+ observation|健康事件|Health event|学生编号|学号|Student ID|症状|诊断|用药|既往史|过敏史|作息记录|饮食记录)\s*:/i.test(line)){
      layout=null;carry=false;
    }
    const c=cells(line),h=header(c,birth);
    if(h){
      // A merged result heading may span multiple date cells on the very next line.
      const lower=lines[number]&&lines[number].length<=16384?cells(lines[number]):[];
      if(lower.length===c.length&&!lower[h.label]&&lower.filter(v=>dateRE.test(v)).length>=2&&
         lower.every((v,i)=>!v||dateRE.test(v)&&(!c[i]||/^(?:结果|检验结果|检测结果|results?)$/i.test(c[i])))){
        layout=header(c.map((v,i)=>lower[i]||v),birth);
        lines[number]=' '.repeat(lines[number].length);
      }else layout=h;
      carry=false;
      if(layout.invalid)warn('ambiguous_columns',line);
      continue;
    }
    if(layout&&/^[-| :\t]+$/.test(line))continue;
    let quote=line;
    if(layout&&layout.label===0&&labelKey(c[0])&&c.slice(1).every(s=>!s)&&lines[number]){
      const tail=cells(lines[number]);
      if(tail.length===layout.count&&!tail[0]&&layout.results.some(col=>tail[col.i])&&lines[number].length<=16384){
        c.splice(1,c.length-1,...tail.slice(1));
        quote+=' / '+lines[number];
        lines[number]=' '.repeat(lines[number].length);
      }
    }
    if(layout&&c.length>1){
      const label=c[layout.label]||'';
      const name=labelKey(label)?label:label.replace(/\s*\([^)]+\)$/,'').trim();
      const key=labelKey(name);
      if(!key||layout.invalid||c.length!==layout.count){
        warn('ambiguous_columns',line);
        continue;
      }
      for(const col of layout.results){
        const result=c[col.i],unit=c[layout.unit]||col.unit||'';
        if(!result||/^[-—/]+$/.test(result))continue;
        if(/[<>≤≥]/.test(result)||col.unit&&c[layout.unit]&&col.unit!==c[layout.unit]){
          warn('ambiguous_columns',line);continue;
        }
        const suffix=label.slice(name.length).trim();
        const redundant=suffix&&labelKey(suffix.slice(1,-1))===key;
        const inlineUnit=redundant?'':suffix.slice(1,-1);
        if(inlineUnit&&unit&&inlineUnit.toLowerCase()!==unit.toLowerCase()){warn('ambiguous_columns',line);continue}
        const u=inlineUnit||unit;
        add(col.date||scope,name+(u?' ('+u+')':'')+': '+result,{
          column:col.i+1,quote:quote.slice(0,220),reference:c[layout.reference]?.slice(0,100),
          confidence:carry||method==='ocr'?'limited':'structured',continued:carry
        });
      }
      continue;
    }
    if(layout&&c.length===1&&(layout.invalid||layout.results.length>1||labelKey(line.trim()))){warn('ambiguous_columns',line);continue}
    add(scope,line,{});
  }
  if(buckets.size>33)return null;
  const blocks=[];
  for(const [d,b] of buckets){
    const date=d||null,text=b.text.join('\n');
    const data=extractIndicators(text,date,{regions:b.regions});
    const events=Array.from(text.matchAll(/^(?:健康事件|Health event)[ \t]*:[ \t]*(.{1,200})$/gmi));
    const eventRegion=events.length===1?b.regions[text.slice(0,events[0].index).split('\n').length-1]:null;
    const notes=statements(text,b.regions,origin.lookupOnly?256:32);
    for(const n of notes){
      const region=b.regions[text.slice(0,n.offset).split('\n').length-1];
      if(region){n.offset=region.offset;n.page=region.page;n.line=region.line;n.method=region.method}
    }
    if(!Object.keys(data.fields).length&&!data.issues.length&&!notes.length&&!events.length)continue;
    if(events.length>1)data.issues.push({reason:'multiple_events'});
    blocks.push({...data,date,notes,event:date&&events.length===1?events[0][1].trim():'',
      ...(date&&eventRegion?{eventLocation:{page:eventRegion.page,line:eventRegion.line,offset:eventRegion.offset,method:eventRegion.method}}:{}),...makeRef});
  }
  if(!blocks.length)blocks.push({fields:{},locations:{},issues:[],date:scope,notes:[],event:'',...makeRef});
  blocks.sort((a,b)=>(b.date||'').localeCompare(a.date||''));
  const primary=blocks[0];
  if(blocks.length===1&&/^[ \t]*(?:学生|儿童|入学|年度|健康|常规|学校)?(?:体检(?:报告单?|表|记录)|健康检查表|(?:annual |school )?(?:physical exam(?:ination)?|check[- ]?up) report)[ \t]*$/im.test(body)&&
      !/(?:就诊类型|检查场景|visit type|exam context)\s*:/i.test(body))primary.checkup=true;
  primary.issues.push(...warnings);
  for(const p of pages)if(p.method==='ocr_failed')primary.issues.push({reason:'ocr_failed',page:p.pageNumber});
  for(const b of blocks)b.reason=!b.date?'date_unresolved':b.issues.length||!Object.keys(b.fields).length&&!b.event&&!b.notes.length?'partial':'ok';
  return {...primary,pages,...(blocks.length>1?{exams:blocks}:{})};
}
module.exports={extractExams};
