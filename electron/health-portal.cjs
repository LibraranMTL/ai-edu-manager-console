'use strict';
const {labelKey,catalog}=require('./health-indicators.cjs');

// The portal lists the account name above a table with a report date, measured
// results and (sometimes) units. Use that visible header only with a separately
// attested original hash. Never fill missing units from a reference interval.
function portalReport(rows,student){
  if(!Array.isArray(rows)||rows.length>1000)return null;
  const normalized=rows.map(row=>String(row).normalize('NFKC').trim());
  const heading=normalized.findIndex(row=>/^名称\s*\t+\s*结果(?:\s*\(参考值\))?/.test(row));
  const radiology=normalized.findIndex(row=>/^检查所见/.test(row));
  const start=heading>0?heading:radiology;
  if(start<1||start>35)return null;
  const header=normalized.slice(0,start);
  const context=heading>0?header.find(row=>/^检验项目\s*[:：\t]/.test(row)):header.find(row=>/(?:超声|彩超|CT|MRI|磁共振|平扫|心电图)/i.test(row));
  if(!context)return null;
  const patient=header.filter(row=>/更换就诊人/.test(row));
  if(patient.length!==1)return null;
  const target=String(student.name||'').normalize('NFKC').replace(/\s/g,'');
  const patientLine=patient[0].replace(/\s/g,'');
  const named=/^([\u3400-\u9fff]{2,8})([\d*·-]{3,32})更换就诊人[〉>＞]?$/.exec(patientLine);
  if(!named||named[1]!==target)return null;
  const dateRows=header.filter(row=>/^(?:报告日期|报告时间|检查日期|检查时间)\s*[:：\t]/.test(row));
  if(dateRows.length!==1)return null;
  const dateMatch=/^(?:报告日期|报告时间|检查日期|检查时间):?\s*(\d{4})[-/一年](\d{1,2})[-/一月](\d{1,2})(?=[日]|\d{2}:\d{2}|$)/.exec(dateRows[0].replace(/\s/g,''));
  if(!dateMatch)return null;
  const date=dateMatch.slice(1).map((v,i)=>i?v.padStart(2,'0'):v).join('-');
  if(!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||date>new Date().toISOString().slice(0,10)||student.birthDate&&date<student.birthDate)return null;
  const evidence=[];
  for(const [index,row] of (heading>0?normalized.slice(heading+1):[]).entries()){
    const cells=row.split('\t').map(x=>x.trim()).filter(Boolean);
    if(cells.length<2||cells.length>4)continue;
    const name=cells[0].replace(/^[*↑↓女]+\s*/,'').trim();
    const key=labelKey(name);
    if(!key||key==='bp')continue;
    const result=cells[1];
    if(!/^\d+(?:\.\d+)?(?:\s|[A-Za-zμµ%\/(（↑↓]|$)/.test(result))continue;
    // Unitless ratios use an explicitly printed decimal. Values without units
    // for other indicators are kept as extraction issues by the regular parser.
    if(catalog[key]?.[2]==='ratio'&&!/^\d+\.\d+/.test(result))continue;
    evidence.push({line:index+heading+2,text:name+': '+cells.slice(1).join(' | '),quote:row});
  }
  return {date,dateBasis:/^报告/.test(dateRows[0])?'report':'exam',dateQuote:dateRows[0],name:target,identityQuote:patient[0],contextQuote:context,contextLine:header.indexOf(context)+1,evidence};
}
module.exports={portalReport};
