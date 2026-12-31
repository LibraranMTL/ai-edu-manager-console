'use strict';
// Called only after the owning transport has resolved an authorized student.
const pick=(value,keys)=>Object.fromEntries(keys.filter(key=>value?.[key]!==undefined).map(key=>[key,value[key]]));
const OMIT=new Set(['path','rawPath','rootPath','sourceUri','sha256','sourceGroupId','claim','modelId','reviewedBy','reviewerId']);
function safe(value) {
  if(Array.isArray(value))return value.map(safe);
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([key])=>!OMIT.has(key)).map(([key,item])=>[key,safe(item)]));
  if(typeof value==='string')return value.replace(/[A-Za-z]:[\\/][^\s)]+/g,'[local path]').replace(/\/(?:Users|home)\/[^\s)]+/g,'[local path]');
  return value;
}
// Send only the table values in the selected report. Never forward the
// complete snapshot (records, source paths, review metadata and selectors).
function worksheetProjection(document) {
  const view=document?.snapshot;
  if(document?.reportType!=='academic_navigation_report'||!view?.ani?.points||!view.fei?.points||
     !document.content?.includes(document.reportLocale==='en'?'\n## Evidence or plan\n':'\n## 证据或规划\n'))return null;
  const sheet=pick(view,['assessed','stageNames','columns','projectName','milestones','requirements','groups']);
  sheet.scope={asOf:document.assessmentDate};
  for(const key of ['ani','fei']){
    sheet[key]=pick(view[key],['score','facts','total','plans']);
    sheet[key].points=view[key].points.map(p=>pick(p,['id','stage','column','status']));
  }
  if(view.target)sheet.target=pick(view.target,['title','due']);
  sheet.pmi=view.pmi?pick(view.pmi,['score','level']):null;
  const proof=view.projectProof;
  const value=item=>item?pick(item,['excerpt','reviewStatus','effectiveDate']):null;
  sheet.projectProof=proof?{
    levels:proof.levels.slice(0,13).map(value),
    fields:Object.fromEntries(['name','baseline','qcd','problem','testing','role'].map(k=>[k,value(proof.fields[k])])),
    groups:Object.fromEntries(Array.from({length:12},(_,i)=>[i+4,value(proof.groups[i+4])]))
  }:null;
  return safe(sheet);
}
async function readAcademicTerminal(action,studentId,input={}) {
  const module=input.module||'preschool';
  if(!['preschool','career'].includes(module))throw Object.assign(Error('Unsupported academic module'),{code:'ACADEMIC_MODULE_INVALID'});
  if(input.reportId){
    const result=await action({studentId,action:module==='preschool'?'preschool-report':'career-report',reportId:String(input.reportId)});
    if(!result.ok)throw Error(result.message);
    const document=result.report?.document||result.report;
    const worksheets=module==='career'?worksheetProjection(document):null;
    return {ok:true,readOnly:true,module,...(worksheets?{worksheets}:{}),report:document?safe(pick(document,['id','title','content','reportLocale','createdAt','assessmentDate','periodDays','contentSha256','ruleVersion'])):null,
      unavailable:result.unavailable||[]};
  }
  const result=await action({studentId,action:module==='preschool'?'overview':'career-overview',periodDays:input.periodDays===30?30:90});
  if(!result.ok)throw Error(result.message);
  const fields=module==='preschool'?['rubricVersion','ageMonths','dimensions','objectives','scores','observations','materials','snapshots','periodDays','dashboard','preschoolReports','reportLocale','updatedAt']:['navigation','careerHistory'];
  const data=pick(result,fields);
  // Operational jobs and project/material selectors are not part of this read contract.
  if(data.navigation)data.navigation=pick(data.navigation,['ani','fei','pmi','lsi','scope','scopeConfirmed','assessed','stage','goal','target','progress','projectName','projectProof','ruleVersion','stageNames','columns','milestones','requirements','groups','reference']);
  if(data.navigation){
    const catalog=require('../shared/host-ui-en.json'),n=data.navigation;
    n.english={stageNames:n.stageNames.map(value=>catalog[value]||value),columns:Object.fromEntries(Object.entries(n.columns).map(([key,values])=>[key,values.map(value=>catalog[value]||value)])),milestones:n.milestones.map(value=>catalog[value]||value),requirements:n.requirements.map(value=>catalog[value]||value)};
  }
  return {ok:true,schema:'edu-manager.academic-read.v1',readOnly:true,module,...safe(data)};
}
module.exports={readAcademicTerminal};
