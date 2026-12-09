'use strict';
const STAGES=['家庭','幼儿园','小学低','小学中','小学高','初中','高中','大学','研究生','就业','创业','产业'];
const COLUMNS={ani:['语言','数学','效能','科学','工程','技能'],fei:['学历教育','职业教育','项目规划','成果专利']};
const CORE=['name','baseline','qcd'];
const MILESTONES=['报告级','方案级','仿真级','功能级','初样级','正样级','环境级','产品级','系统级','销售级','盈亏级','利润级','回报级'];
const GROUPS=['应用位置','国内市场','国际市场','专用材料','专用器件','专用设备','技术标准','管理标准','论著','专利','软件','竞争力对标'];
function currentStage(student){const g=String(student.grade||'');if(/幼儿|学前|大班|中班|小班/.test(g))return 1;if(/初[一二三]|[七八九]年级/.test(g))return 5;if(/高[一二三]|十[一二]?年级/.test(g))return 6;const m=g.match(/([一二三四五六])年级/);if(m)return 2+Math.floor('一二三四五六'.indexOf(m[1])/2);if(/研究生/.test(g))return 8;if(/大学/.test(g))return 7;return null;}
function navigationMetrics(records, project, asOf=new Date().toISOString()){
  const metrics={};
  for(const [key,cols] of Object.entries(COLUMNS)){
    const points=Array.from({length:STAGES.length*cols.length},(_,i)=>({id:i+1,stage:Math.floor(i/cols.length),column:i%cols.length})).map(p=>{const refs=records.filter(r=>r.table===key&&r.pointId===p.id&&r.at<=asOf&&!r.revoked);const evidence=refs.filter(r=>r.kind==='evidence'&&r.sourceUri),plans=refs.filter(r=>r.kind==='plan'&&r.goal&&r.action&&r.due);return {...p,evidence,plans,status:evidence.length?(plans.length?'both':'evidence'):plans.length?'plan':'missing'};});
    const facts=points.filter(p=>p.evidence.length).length,plans=points.filter(p=>p.plans.length).length,hits=points.filter(p=>p.evidence.length||p.plans.length).length;
    metrics[key]={points,facts,plans,hits,total:points.length,score:100*hits/points.length};
  }
  let pmi=null;
  if(project){let level=0;for(const proof of project.levels||[]){if(!proof?.verified||!proof.at||proof.at>asOf)break;level++;}level=Math.min(13,level);
    const coreCount=CORE.filter(k=>project.fields?.[k]?.verified&&project.fields[k].at<=asOf).length;
    const groupCount=Array.from({length:12},(_,i)=>project.groups?.[i+4]).filter(r=>r?.verified&&r.at<=asOf).length;
    pmi={level,coreCount,groupCount,score:(8040*(2**level-1)/8191+200*coreCount+1360*groupCount/12)/100};}
  return {...metrics,pmi,lsi:pmi?(metrics.ani.score+metrics.fei.score+pmi.score)/3:null};
}
module.exports={STAGES,COLUMNS,CORE,MILESTONES,GROUPS,currentStage,navigationMetrics};
