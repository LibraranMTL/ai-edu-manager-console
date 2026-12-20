'use strict';
const STAGES=['家庭','幼儿园','小学低','小学中','小学高','初中','高中','大学','研究生','就业','创业','产业'];
const referenceRules=require('../shared/career-reference-rules.json');
const COLUMNS={ani:['语言','数学','效能','科学','工程','技术'],fei:['学历教育','职业教育','项目规划','成果专利']};
const CORE=['name','baseline','qcd'];
const PROJECT_FIELDS=[...CORE,...referenceRules.projectBoundaries.map(p=>p.key)];
const MILESTONES=['报告级','方案级','仿真级','功能级','初样级','正样级','环境级','产品级','系统级','销售级','盈亏级','利润级','回报级'];
const GROUPS=['应用位置','国内市场','国际市场','专用材料','专用器件','专用设备','技术标准','管理标准','论著','专利','软件','竞争力对标'];
const RULE_VERSION = 'career-evidence-20261216-v2';
const GRADES = ['一年级','二年级','三年级','四年级','五年级','六年级','初一','初二','初三','高一','高二','高三'];
const REQUIREMENTS = ['观察基本原理并形成报告','形成技术概念与实施方案','关键件仿真或类比验证通过','关键件功能测试可行','初样主要功能通过测试','正样性能满足要求','实际环境试验合格','实际系统完成并通过验证','实际通过任务运行考验','首次销售收入并具备持续销售依据','同期间收入、成本、独立核算与盈亏凭证','独立核算并形成利润','回收投资并持续盈利'];
function gradeNumber(value) {
  const grade = String(value || '').replace(/\s/g, '');
  const named = GRADES.indexOf(grade) + 1;
  if (named) return named;
  const cn = ['一','二','三','四','五','六','七','八','九','十','十一','十二'];
  const match = grade.match(/^(?:小学)?([一二三四五六七八九十]+|[1-9]|1[0-2])年级$/);
  if (match) return Number(match[1]) || cn.indexOf(match[1]) + 1 || null;
  const school = grade.match(/^(初中|高中)([一二三123])年级?$/);
  if (school) return (school[1] === '初中' ? 6 : 9) + (Number(school[2]) || cn.indexOf(school[2]) + 1);
  return null;
}
function stageForGrade(grade) {
  return grade <= 6 ? 2 + Math.floor((grade - 1) / 2) : grade <= 9 ? 5 : 6;
}
function currentStage(student){const g=String(student.grade||'');const grade=gradeNumber(g);if(grade)return stageForGrade(grade);if(/幼儿|学前|大班|中班|小班/.test(g))return 1;if(/初[一二三]|[七八九]年级/.test(g))return 5;if(/高[一二三]|十[一二]?年级/.test(g))return 6;const m=g.match(/([一二三四五六])年级/);if(m)return 2+Math.floor('一二三四五六'.indexOf(m[1])/2);if(/研究生/.test(g))return 8;if(/大学/.test(g))return 7;return null;}
function eligibleRecord(record,asOf,requireReview=false){
  if(!record||record.revoked||['rejected','revoked'].includes(record.reviewStatus))return false;
  const day=record.effectiveDate||String(record.at||'').slice(0,10);
  if(!validDay(day)||day>asOf.slice(0,10))return false;
  return !requireReview||record.reviewStatus==='approved';
}
function quantified(record){return record.reviewStatus==='approved'&&referenceRules.quantificationFields.every(key=>typeof record.quantification?.[key]==='string'&&record.quantification[key].trim().length>=3);}
function validateQuantification(value,text){
  if(value==null)return undefined;
  if(typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!referenceRules.quantificationFields.includes(k)))throw Error('量化依据字段无效。');
  const result={};
  for(const key of referenceRules.quantificationFields){
    const excerpt=String(value[key]||'').trim();
    if(!excerpt)continue;
    if(excerpt.length<3||excerpt.length>2000||!text?.includes(excerpt))throw Error('量化依据须与材料原文一致。');
    result[key]=excerpt;
  }
  return Object.keys(result).length?result:undefined;
}
function referenceCoverage(points,key){
  const cells=referenceRules.stages.flatMap((stage,i)=>COLUMNS[key].map((column,c)=>{
    const detail=points.filter(p=>stage.detailStages.includes(p.stage)&&p.column===c);
    const proofs=detail.flatMap(p=>p.evidence);
    return {stage:i,column:c,label:column,detailIds:detail.map(p=>p.id),evidenceIds:[...new Set(proofs.map(p=>p.id).filter(Boolean))],
      evidence:proofs.length>0,quantified:proofs.some(quantified),planned:detail.some(p=>p.plans.length>0)};
  }));
  const facts=cells.filter(c=>c.evidence).length,completed=cells.filter(c=>c.quantified).length;
  return {cells,total:cells.length,facts,completed,score:100*completed/cells.length,evidenceScore:100*facts/cells.length,
    plans:cells.filter(c=>c.planned).length,
    weightedScore:key==='fei'?cells.reduce((sum,c)=>sum+(c.quantified?100*referenceRules.feiWeights[c.column]:0),0)/4:null};
}
function navigationMetrics(records, project, asOf=new Date().toISOString(), requireReview=false){
  const metrics={};
  for(const [key,cols] of Object.entries(COLUMNS)){
    const points=Array.from({length:STAGES.length*cols.length},(_,i)=>({id:i+1,stage:Math.floor(i/cols.length),column:i%cols.length})).map(p=>{const refs=records.filter(r=>r.table===key&&r.pointId===p.id&&eligibleRecord(r,asOf));const candidates=refs.filter(r=>r.kind==='evidence'&&r.sourceUri);const evidence=candidates.filter(r=>eligibleRecord(r,asOf,requireReview)),pending=candidates.filter(r=>requireReview&&r.reviewStatus!=='approved'),plans=refs.filter(r=>r.kind==='plan'&&r.goal&&r.action&&validDay(r.due));return {...p,evidence,pending,plans,status:evidence.length?(plans.length?'both':'evidence'):plans.length?'plan':pending.length?'pending':'missing'};});
    const facts=points.filter(p=>p.evidence.length).length,plans=points.filter(p=>p.plans.length).length,hits=points.filter(p=>p.evidence.length||p.plans.length).length;
    metrics[key]={points,facts,plans,hits,total:points.length,score:100*facts/points.length,planningCoverage:100*hits/points.length,
      reference:referenceCoverage(points,key)};
  }
  let pmi=null;
  if(project){const accepted=proof=>proof?.verified&&eligibleRecord(proof,asOf,requireReview);let level=0;for(const proof of project.levels||[]){if(!accepted(proof))break;level++;}level=Math.min(13,level);
    const coreCount=CORE.filter(k=>accepted(project.fields?.[k])).length;
    const groupCount=Array.from({length:12},(_,i)=>project.groups?.[i+4]).filter(accepted).length;
    pmi={level,coreCount,groupCount,score:(8040*(2**level-1)/8191+200*coreCount+1360*groupCount/12)/100,
      scoringBasis:'scheme6-weighted',coverage90:null,coverage130:null,
      boundaries:referenceRules.projectBoundaries.map(p=>({...p,complete:accepted(project.fields?.[p.key])===true}))};}
  return {...metrics,pmi,lsi:pmi?(metrics.ani.score+metrics.fei.score+pmi.score)/3:null,
    reference:{version:referenceRules.version,stages:referenceRules.stages,dimensions:referenceRules.dimensions,sources:referenceRules.sources,projectBoundaries:referenceRules.projectBoundaries,
      feiWeights:referenceRules.feiWeights,pmiStatus:referenceRules.pmiCoverageStatus,lsi:null}};
}
function validDay(day) {
  return typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0,10) === day;
}
function validateScope(value, today) {
  const {term, asOf, stage, grade} = value;
  if (!String(term || '').trim() || !validDay(asOf) || asOf > today ||
      !Number.isInteger(stage) || stage < 0 || stage >= STAGES.length ||
      (grade != null && (!Number.isInteger(grade) || grade < 1 || grade > 12 || stageForGrade(grade) !== stage))) {
    throw Error('请核对学期、评估日期、学段及标准年级。');
  }
  return {term: String(term).trim().slice(0,80), asOf, stage, grade: grade ?? null};
}
function validateTarget(value, projectId) {
  const {title, due, grade, level, items, confirmed} = value;
  if (!String(title || '').trim() || !validDay(due) ||
      (grade != null && (!Number.isInteger(grade) || grade < 1 || grade > 12)) ||
      (level != null && (!projectId || !Number.isInteger(level) || level < 1 || level > 13)) ||
      !Array.isArray(items) || items.length > 120) throw Error('请核对目标、日期、年级与项目。');
  const points = new Map();
  for (const {table, pointId, due: checkpoint} of items) {
    if (!Object.hasOwn(COLUMNS, table) || !Number.isInteger(pointId) || pointId < 1 ||
        pointId > STAGES.length*COLUMNS[table].length || !validDay(checkpoint) || checkpoint > due) {
      throw Error('目标点位或检查日期无效。');
    }
    points.set(table+':'+pointId, {table, pointId, due:checkpoint});
  }
  return {title:String(title).trim().slice(0,100),due,grade:grade??null,level:level??null,
    projectId:level==null?'':projectId,items:[...points.values()],confirmed:confirmed===true};
}
function targetProgress(target, metrics, asOf) {
  const items = target?.items || [];
  const gaps = items.filter(p => !metrics[p.table]?.points[p.pointId-1]?.evidence.length);
  const done = items.length - gaps.length;
  const expected = items.filter(p => p.due <= asOf).length;
  return {total:items.length, done, expected, gaps, overdue:gaps.filter(p=>p.due<asOf).length,
    actual:items.length ? 100*done/items.length : null,
    planned:items.length ? 100*expected/items.length : null,
    deviation:items.length ? 100*(done-expected)/items.length : null};
}
module.exports={STAGES,COLUMNS,CORE,PROJECT_FIELDS,MILESTONES,GROUPS,REQUIREMENTS,GRADES,RULE_VERSION,currentStage,gradeNumber,validDay,validateScope,validateTarget,targetProgress,navigationMetrics,referenceRules,validateQuantification};
