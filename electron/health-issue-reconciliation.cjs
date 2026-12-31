'use strict';
const {labelKey,catalog}=require('./health-indicators.cjs');
const urine=/(?:尿液|尿常规|尿检|尿沉渣|尿标本|urinalysis|urine)/i;
const urineMap={wbc:'urine_wbc_count',rbc:'urine_rbc_count'};
const recoverable=new Set(['ambiguous_value','missing_unit','unsupported_unit','specimen_mismatch']);

// Resolve intake issues against an exact, authorized historical source. Historical
// evidence never becomes an independently extracted numerical observation.
function resolveIssues(records,legacy){
  if(!legacy)return;
  const approved=new Set(legacy.authorized);
  const index=new Map();
  for(const series of legacy.trends){
    const key=series.key||labelKey(series.name);
    if(!key)continue;
    for(const point of series.points){
      if(!point.valid||point.conflict||!Number.isFinite(point.value))continue;
      for(const link of point.links){
        if(link.origin!=='legacy'||!link.attested||!link.receipt||!approved.has(link.snapshot)||!link.sha256)continue;
        const id=JSON.stringify([link.sha256,point.date,key]),list=index.get(id)||[];
        list.push({series,point,link});index.set(id,list);
      }
    }
  }
  for(const record of records){
    if(!record.canRestore||!record.date)continue;
    const context=[record.event,record.eventLocation?.quote,...(record.notes||[]).map(n=>n.value)].filter(Boolean).join(' ');
    for(const issue of record.issues||[]){
      if(!recoverable.has(issue.reason)||!issue.key)continue;
      const target=urine.test(context)&&urineMap[issue.key]?urineMap[issue.key]:issue.key;
      const matches=index.get(JSON.stringify([record.sha256,record.date,target]))||[];
      const unique=new Map(matches.map(m=>[JSON.stringify([m.series.unit,m.point.op||'',m.point.value,m.series.id]),m]));
      if(unique.size!==1)continue;
      const {series,point,link}=[...unique.values()][0];
      const type=target!==issue.key?'specimen_reclassified':series.key&&point.eligible?'historical_covered':
        !series.unit?'historical_unit_unprinted':null;
      if(!type)continue;
      issue.resolution={type,key:target,name:catalog[target]?.[0]||series.name,value:point.value,unit:series.unit||'',
        date:point.date,source:link.receipt,sha256:link.sha256,snapshot:link.snapshot,datasetHash:link.datasetHash,
        series:series.id,references:point.references||[],raw:point.raw||'',...(point.op?{op:point.op}:{})};
    }
  }
}
module.exports={resolveIssues};
