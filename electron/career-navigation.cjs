'use strict';
const STAGES=['家庭','幼儿园','小学低','小学中','小学高','初中','高中','大学','研究生','就业','创业','产业'];
const COLUMNS={ani:['语言','数学','效能','科学','工程','技能'],fei:['学历教育','职业教育','项目规划','成果专利']};
const CORE=['name','baseline','qcd'];
const MILESTONES=['报告级','方案级','仿真级','功能级','初样级','正样级','环境级','产品级','系统级','销售级','盈亏级','利润级','回报级'];
const GROUPS=['应用位置','国内市场','国际市场','专用材料','专用器件','专用设备','技术标准','管理标准','论著','专利','软件','竞争力对标'];
const RULE_VERSION = 'scheme6-trial-v1';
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
function navigationMetrics(records, project, asOf=new Date().toISOString(), requireReview=false){
  const metrics={};
  for(const [key,cols] of Object.entries(COLUMNS)){
    const points=Array.from({length:STAGES.length*cols.length},(_,i)=>({id:i+1,stage:Math.floor(i/cols.length),column:i%cols.length})).map(p=>{const refs=records.filter(r=>r.table===key&&r.pointId===p.id&&(!requireReview||r.kind!=='evidence'||r.reviewStatus==='approved'||r.effectiveDate ? (r.effectiveDate||String(r.at||'').slice(0,10))<=asOf.slice(0,10) : true)&&!r.revoked);const candidates=refs.filter(r=>r.kind==='evidence'&&r.sourceUri&&r.reviewStatus!=='rejected'&&r.reviewStatus!=='revoked');const evidence=candidates.filter(r=>!requireReview||r.reviewStatus==='approved'),pending=candidates.filter(r=>requireReview&&r.reviewStatus!=='approved'),plans=refs.filter(r=>r.kind==='plan'&&r.goal&&r.action&&r.due);return {...p,evidence,pending,plans,status:evidence.length?(plans.length?'both':'evidence'):plans.length?'plan':pending.length?'pending':'missing'};});
    const facts=points.filter(p=>p.evidence.length).length,plans=points.filter(p=>p.plans.length).length,hits=points.filter(p=>p.evidence.length||p.plans.length).length;
    metrics[key]={points,facts,plans,hits,total:points.length,score:100*hits/points.length};
  }
  let pmi=null;
  if(project){const accepted=proof=>proof?.verified&&proof.at&&(proof.effectiveDate||proof.at.slice(0,10))<=asOf.slice(0,10)&&(!requireReview||proof.reviewStatus==='approved');let level=0;for(const proof of project.levels||[]){if(!accepted(proof))break;level++;}level=Math.min(13,level);
    const coreCount=CORE.filter(k=>accepted(project.fields?.[k])).length;
    const groupCount=Array.from({length:12},(_,i)=>project.groups?.[i+4]).filter(accepted).length;
    pmi={level,coreCount,groupCount,score:(8040*(2**level-1)/8191+200*coreCount+1360*groupCount/12)/100};}
  return {...metrics,pmi,lsi:pmi?(metrics.ani.score+metrics.fei.score+pmi.score)/3:null};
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
module.exports={STAGES,COLUMNS,CORE,MILESTONES,GROUPS,REQUIREMENTS,GRADES,RULE_VERSION,currentStage,gradeNumber,validDay,validateScope,validateTarget,targetProgress,navigationMetrics};
