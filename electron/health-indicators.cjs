'use strict';
const catalog=require('../shared/health-indicators.json');
const labels=new Map();
const normalizeLabel=s=>s.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
for(const [key,[,,,names]] of Object.entries(catalog))for(const name of names.split('|'))labels.set(normalizeLabel(name),key);
// The published Chinese and English display names are also valid labels in
// incoming reports. Existing explicit aliases keep precedence.
for(const [key,[zh,en]] of Object.entries(catalog))for(const name of [zh,en]){
 const normalized=normalizeLabel(name);
 if(!labels.has(normalized))labels.set(normalized,key);
}
for(const name of ['血压','blood pressure','bp'])labels.set(name,'bp');
const pattern=[...labels.keys()].sort((a,b)=>b.length-a.length).map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/ /g,'[ \\t]+')).join('|');
const marker=new RegExp('(?<![a-zA-Z\\u4e00-\\u9fff])('+pattern+')(?![a-zA-Z\\u4e00-\\u9fff])','gi');
const labelKey=s=>labels.get(normalizeLabel(s));
const pretty=key=>catalog[key]?.slice(0,2).join(' / ')||key;
const units={
 cm:{cm:1,厘米:1,mm:0.1,毫米:0.1,m:100,米:100},
 kg:{kg:1,千克:1,公斤:1,g:0.001,克:0.001},
 'kg/m²':{'kg/m2':1,'kg/m^2':1},mmHg:{mmhg:1,毫米汞柱:1},
 bpm:{bpm:1,'次/分':1,'次/分钟':1,'次/min':1,'/min':1},
 '°C':{'°c':1,摄氏度:1},'g/L':{'g/l':1,'g/dl':10},'μmol/L':{'μmol/l':1,'umol/l':1},
 '10⁹/L':{'10^9/l':1,'109/l':1},'10¹²/L':{'10^12/l':1,'1012/l':1}
};
const canonical=s=>s.normalize('NFKC').toLowerCase().replace(/\s/g,'').replace(/^[×x*](?=10)/,'').replace(/^10[*]/,'10^');
function readUnit(key,raw){
 const unit=catalog[key][2],normalized=canonical(raw);
 const dimensionless=['ratio','SG','pH'].includes(unit);
 if(dimensionless&&(!normalized||normalized==='1'||normalized==='无量纲'||normalized==='dimensionless'))return {unit,factor:1};
 const factor=units[unit]?.[normalized]??(canonical(unit)===normalized?1:null);
 return typeof factor==='number'?{unit,factor}:null;
}
function extractIndicators(text,date,{pages=[],method='text',regions,specimen}={}){
 const findings=new Map(),issues=[],fields={},locations={};
 // A generic WBC, RBC or glucose label on a urine report is not the
 // corresponding blood measurement, even if OCR happens to produce a known unit.
 const urinePages=new Set();let scanPage=pages.length?null:1;
 if(!pages.length&&/(?:尿液|尿常规|尿检|尿沉渣|尿标本|urinalysis|urine)/i.test(specimen||''))urinePages.add(1);
 for(const [i,line] of text.split('\n').entries()){
   if(regions?.[i]?.page)scanPage=regions[i].page;
   const header=line.match(/^\[PDF 第(\d+)页[;；]([a-z+_-]+)\]/i);
   if(header&&pages.length)scanPage=Number(header[1]);
   if(scanPage&&/(?:尿液|尿常规|尿检|尿沉渣|尿标本|urinalysis|urine)/i.test(line))urinePages.add(scanPage);
 }
 const note=(key,reason,loc)=>{if(issues.length<120)issues.push({key,reason,page:loc.page,method:loc.method,quote:loc.quote})};
 const pagesByNumber=new Map(pages.map(p=>[p.pageNumber,p.method]));
 let page=pages.length?null:1,via=method,offset=0;
 let lineNo=0;
 const seenPages=new Set();
 for(const line of text.split('\n')){
   const base=offset;offset+=line.length+1;
   const region=regions?.[lineNo++];
   if(region){page=region.page;via=region.method}
   const match=line.match(/^\[PDF 第(\d+)页[;；]([a-z+_-]+)\]/i);
   if(match&&pages.length){
     page=Number(match[1]);via=pagesByNumber.get(page);
     if(!via||via!==match[2]||seenPages.has(page))return {fields:{},locations:{},issues:[{reason:'invalid_page'}]};
     seenPages.add(page);continue;
   }
   if(line.startsWith('[页面OCR')&&pages.length){via='ocr';continue}
   if(!page||line.length>16384)continue;
   // PDF often repeats the Chinese name and its English abbreviation in one cell.
   const hits=Array.from(line.matchAll(marker)).filter((hit,i,all)=>{
     const next=all[i+1];
     return !next||labelKey(next[1])!==labelKey(hit[1])||
       !/^[ \t|(]*$/.test(line.slice(hit.index+hit[0].length,next.index));
   });
   for(let i=0;i<hits.length;i++){
     const h=hits[i],key=labelKey(h[1]);
     const chunk=line.slice(h.index,hits[i+1]?.index??line.length).trim();
     const loc={page,method:via==='embedded+ocr'?'embedded':via,offset:(region?.offset??base)+h.index,quote:region?.quote||chunk.slice(0,180),
       line:region?.line||lineNo,column:region?.column,reference:region?.reference,
       confidence:region?.confidence||(via==='ocr'?'limited':'direct'),continued:region?.continued};
     if(['wbc','rbc','glucose','fasting','urea','creatinine','uric','albumin','total_protein','sodium','potassium','chloride','total_bilirubin','direct_bilirubin','indirect_bilirubin','amylase','osmolality'].includes(key)&&urinePages.has(page)){
       note(key,'specimen_mismatch',loc);continue;
     }
     if(!date){note(key,'date_unresolved',loc);continue}
     let value=chunk.slice(h[0].length).trim().replace(/^[|:：=]+/,'').trim();
     value=value.replace(/^\)[ \t:|]*/,'');
     // A reference interval is never a candidate for the measured value.
     if(/^\d+(?:\.\d+)?\s*[-~至–]\s*\d/.test(value)){note(key,'ambiguous_value',loc);continue}
     const refFirst=value.match(/^(\d+(?:\.\d+)?)\s*[↑↓HL]?[ \t|]+(\d+(?:\.\d+)?\s*[-~至–]\s*\d+(?:\.\d+)?)[ \t|]+([^|,;]{1,20})$/);
     if(refFirst){
       loc.reference=refFirst[2];
       value=refFirst[1]+' '+refFirst[3].trim();
     }
     // A unit in a field header belongs to this field only.
     const header=value.match(/^\(([^()]{1,18})\)\s*[:|=]?\s*/);
     if(header)value=value.slice(header[0].length);
     const row=value.match(/^(\d{1,5}(?:\s*\.\s*\d{1,4})?)(?:\s*\/\s*(\d{1,4}))?(?:\s*[↑↓*HL]\b|\s*[↑↓])?[\s|]*((?:[x×*]\s*)?10\s*(?:\^|\*)?\s*(?:9|12|⁹|¹²)\s*\/\s*[lL]|(?:[a-zA-Zμµ°%一-龥/][a-zA-Zμµ°%一-龥/^0-9]*))?(?=$|[\s,;，。|()[\]↑↓])/);
     if(!row||key==='bp'&&!row[2]||key!=='bp'&&row[2]){note(key,'ambiguous_value',loc);continue}
     let trailing=row[3]||'',after=value.slice(row[0].length).trim();
     // OCR can split mm, cm, or kg. Never accept the first token as a
     // different valid unit (for instance a split "m m" as metres).
     const continuation=after.match(/^([a-zA-Z]{1,2})(?=$|[\s,;，。|()[\]↑↓])/);
     if(trailing&&continuation&&trailing.length<=2){
       const joined=trailing+continuation[1];
       const target=key==='bp'?'sbp':key;
       if(readUnit(target,joined)){
         trailing=joined;
         after=after.slice(continuation[0].length).trim();
       }else if(/^[mkgcl]$/i.test(continuation[1])){
         note(key,'ambiguous_value',loc);continue;
       }
     }
     const rawUnit=trailing||header?.[1]||'';
     const reference=after.match(/^(?:[| (]*)(?:参考(?:范围|区间|值)?|ref(?:erence)?(?: range)?)?[:\s|]*(\d+(?:\.\d+)?\s*[-~至–]\s*\d+(?:\.\d+)?)/i)?.[1];
     if(reference)loc.reference=reference;
     if(!reference&&/^[ |:,]*\d/.test(after)){note(key,'ambiguous_value',loc);continue}
     for(const [k,raw] of key==='bp'?[['sbp',row[1]],['dbp',row[2]]]:[[key,row[1]]]){
       const conversion=readUnit(k,rawUnit);
       if(!conversion||header&&trailing&&canonical(header[1])!==canonical(trailing)){note(k,rawUnit?'unsupported_unit':'missing_unit',loc);continue}
       const numeric=Number(raw.replace(/\s/g,''));
       if(!Number.isFinite(numeric)||numeric===0&&['weight','height','head','waist','bmi'].includes(k)){note(k,'ambiguous_value',loc);continue}
       const normalized=Number((numeric*conversion.factor).toFixed(6));
       const list=findings.get(k)||[];
       list.push({value:normalized,unit:conversion.unit,location:{...loc,rawUnit,rawValue:raw}});
       findings.set(k,list);
     }
   }
 }
 for(const [key,rows] of findings){
   if(new Set(rows.map(r=>r.value)).size>1){for(const r of rows)note(key,'multiple_values',r.location);continue}
   const first=rows[0];
   fields[key]={value:first.value,unit:first.unit};
   locations[key]={...first.location,occurrences:rows.length};
 }
 return {fields,locations,issues};
}
function reportedReference(text,unit,origin,expected){
  if(typeof text!=='string'||!text.trim()||text.length>300)return null;
  const value=text.trim();
  const simple=value.normalize('NFKC').trim().replace(/^\(([^()]*)\)$/,'$1')
    .match(/^([-+]?\d+(?:\.\d+)?)\s*(?:~|～|至|–|—|--|-)\s*([-+]?\d+(?:\.\d+)?)$/);
  const result={text:value,unit:unit||'',origin};
  if(simple){
    const low=Number(simple[1]),high=Number(simple[2]);
    if(Number.isFinite(low)&&Number.isFinite(high)&&low<=high&&(!expected||expected[0]===low&&expected[1]===high))
      Object.assign(result,{low,high});
  }
  if(!simple){
    const bound=value.normalize('NFKC').trim().match(/^(<=|>=|<|>|≤|≥)\s*([-+]?\d+(?:\.\d+)?)$/);
    if(bound){
      const n=Number(bound[2]),op=bound[1],upper=['<','<=','≤'].includes(op);
      if(Number.isFinite(n)&&(!expected||expected[upper?1:0]===n)){
        if(upper)Object.assign(result,{high:n,highInclusive:op!=='<'});
        else Object.assign(result,{low:n,lowInclusive:op!=='>'});
      }
    }
  }
  return result;
}
function referenceStatus(point,unit){
  if(!point.valid||!point.eligible||point.conflict||point.op||!unit||!Number.isFinite(point.value))return 'unknown';
  const refs=point.references||[];
  if(!refs.length||refs.some(r=>r.unit!==unit||(!Number.isFinite(r.low)&&!Number.isFinite(r.high))))return 'unknown';
  const distinct=new Set(refs.map(r=>JSON.stringify([r.low,r.high,r.lowInclusive!==false,r.highInclusive!==false])));
  if(distinct.size!==1)return 'unknown';
  const r=refs[0],value=point.value;
  if(Number.isFinite(r.low)&&(value<r.low||value===r.low&&r.lowInclusive===false))return 'low';
  if(Number.isFinite(r.high)&&(value>r.high||value===r.high&&r.highInclusive===false))return 'high';
  return 'within';
}
function indicatorSignal(text){
 const match=new RegExp(marker.source,'i').exec(text);
 return !!match&&(/^(?:身高|体重|血压|血红蛋白|血糖|白细胞|红细胞|血小板|体温|空腹血糖)/.test(match[1])||
   /[:：=|\d]/.test(text.slice(match.index+match[0].length,match.index+match[0].length+16)));
}
module.exports={catalog,pretty,extractIndicators,indicatorSignal,labelKey,readUnit,reportedReference,referenceStatus};

