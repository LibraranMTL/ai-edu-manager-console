'use strict';
const crypto = require('node:crypto');
const {resolveReportLanguage} = require('../shared/report-language-policy.cjs');
const {createHostUiLocalizer} = require('../shared/host-ui-localization.cjs');
const catalog = require('../shared/host-ui-en.json');
const digest = value => crypto.createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex');
const cell = value => String(value ?? '—').replace(/\|/g,'\\|').replace(/[\r\n]+/g,' ').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const TITLES = {
  preschool_stage_report: ['学前成长阶段报告','Preschool stage report'],
  academic_navigation_report: ['学业导航诊断报告','Academic navigation diagnostic report'],
};
function createAcademicReportDocument({type, student, view, periodDays = 90, createdAt = new Date().toISOString()}) {
  if (!TITLES[type] || !student?.id) throw Error('Invalid academic report scope');
  const {locale} = resolveReportLanguage(student);
  const en = locale === 'en', text = createHostUiLocalizer(catalog,{locale}).text;
  const title = TITLES[type][en ? 1 : 0];
  const snapshot = structuredClone(view);
  const profile = {name:student.name||'',school:student.school||'',grade:student.grade||''};
  const assessmentDate = type === 'academic_navigation_report' ? view.scope.asOf : createdAt.slice(0,10);
  const lines = ['# '+title,'',cell(profile.name)+(profile.school?' · '+cell(profile.school):''),'',
    (en?'Assessment date: ':'评估日期：')+assessmentDate,
    (en?'Report language: English':'报告语言：简体中文'),''];
  let references = [];
  if (type === 'preschool_stage_report') {
    lines.push((en?'Observation period: ':'观察周期：')+periodDays+(en?' days':'天'),'');
    const states={below:'低于期望',within:'符合期望',above:'高于期望',unknown:'证据或规则不足'};
    lines.push('| '+[text('指标'),text('总分'),text('年龄期望范围'),text('状态')].join(' | ')+' |','| --- | --- | --- | --- |');
    for (const row of view.objectives) lines.push('| '+[row.id+' · '+(row.labels?.[en?'en':'zh']||row.name),row.total??'—',row.band?row.band.low+'–'+row.band.high:'—',text(states[row.classification]||states.unknown)].map(cell).join(' | ')+' |');
    lines.push('',en?'## Continuous monitoring':'## 阶段监测汇总表','');
    const checkpoints = view.dashboard?.checkpoints || [];
    if (checkpoints.length) {
      lines.push('| '+[text('指标'),...checkpoints.map(row=>row.at.slice(0,10))].join(' | ')+' |','| '+Array(checkpoints.length+1).fill('---').join(' | ')+' |');
      for (const row of view.objectives) lines.push('| '+[row.id,...checkpoints.map(point=>point.objectives.find(item=>item.id===row.id)?.total??'—')].join(' | ')+' |');
    } else lines.push(en?'No comparable historical observations.':'暂无可比较的历史观察。');
    lines.push('',en?'## Evidence excerpts':'## 依据摘录','');
    for (const row of view.observations || []) {
      lines.push('- '+cell(row.observedAt?.slice(0,10)||'—')+' · '+cell(row.dimensionId)+' · '+cell(row.excerpt));
      references.push({id:row.id,materialId:row.materialId,sha256:row.sha256});
    }
    lines.push('',en?'Missing observations remain unknown; these scores describe observed behavior and are not a clinical diagnosis.':'缺少观察保持未知；分值描述材料中的行为表现，不作为临床诊断。');
  } else {
    lines.push(text('评估范围')+': '+cell(view.scope.term),'',text('关联项目')+': '+cell(view.projectName||'—'),'',text('规则版本')+': '+cell(view.ruleVersion)+' · '+text('规则试算'),'');
    lines.push(en?'## Diagnostic summary':'## 诊断摘要','',
      '| '+text('12学段举证ANI')+' | '+text('12学段举证FEI')+' | '+text('项目加权参考指数')+' | '+text('兼容综合指数')+' |','| --- | --- | --- | --- |',
      '| '+[view.ani.score,view.fei.score,view.pmi?.score,view.lsi].map(value=>value==null?'—':value.toFixed(2)).join(' | ')+' |','');
    if(view.reference){
      lines.push('## '+text('参考资料评分口径'),'');
      for(const key of ['ani','fei']){
        const r=view[key].reference;
        if(r)lines.push(key.toUpperCase()+' '+text('量化工具覆盖')+': '+r.completed+'/'+r.total+' = '+r.score.toFixed(2)+'%; '+text('有材料')+': '+r.facts+'/'+r.total);
        if(r&&key==='fei')lines.push(text('FEI主指标按16格等权；20%/10%/60%/10%另作参考加权，不混入主指标。')+' '+r.weightedScore.toFixed(2)+'%');
      }
      lines.push(text('量化工具覆盖要求同一条已核验证据包含标准化工具、结构化数据和学习曲线原文；规划、待核验及缺项资料不计完成。'),text('项目90点与130要素采用不同资料口径，完整逐项映射尚未确认，暂不输出这两个百分比及相应LSI；现有PMI保留为原方案加权参考。'),text('20%与80%仅为资料中的框架参考线，不代表能力、就业、交易或盈利概率。'),'');
      for(const source of view.reference.sources)lines.push('- '+cell(source.title)+' · '+text(source.locator));
    }
    if(view.target)lines.push((en?'Target: ':'目标：')+cell(view.target.title)+' · '+cell(view.target.due),'');
    if(view.progress)lines.push((en?'Evidence-backed completion: ':'已举证完成：')+view.progress.done+'/'+view.progress.total,'');
    const state={evidence:'已举证',both:'举证＋规划',pending:'待核验',plan:'已规划',missing:'缺资料',approved:'已核验',rejected:'已驳回',revoked:'已撤回'};
    const row=values=>'| '+values.map(cell).join(' | ')+' |';
    const header=values=>[row(values),row(values.map(()=>'---'))];
    const appendix=[];
    const status=proof=>text(state[proof?.reviewStatus]||state[proof?'pending':'missing']);
    for (const table of ['ani','fei']) {
      const columns=view.columns[table];
      lines.push('','## '+text(table==='ani'?'学业导航表':'未来就业表'),'',...header([text('学段'),...columns.map(label=>text(label))]));
      for (let i=view.stageNames.length-1;i>=0;i--) {
        const points=view[table].points.filter(p=>p.stage===i);
        lines.push(row([text(view.stageNames[i]),...columns.map((_,index)=>{
          const point=points.find(p=>p.column===index);
          if(!point)return '—';
          const summary=point.evidence[0]?.excerpt||point.pending[0]?.excerpt||point.plans[0]?.goal;
          if(summary)appendix.push('- '+table.toUpperCase()+' '+point.id+' · '+cell(summary));
          references.push(...[...point.evidence,...point.pending].map(item=>({id:item.id,materialId:item.materialId,sha256:item.sha256})));
          return point.id+' · '+text(state[point.status]||point.status);
        })]));
      }
    }
    lines.push('','## '+text('项目规划表'),'');
    const proof=view.projectProof;
    if (!proof) lines.push(text('尚未选择项目'),'');
    lines.push(...header([en?'Q · Level':'Q · 级别',text('里程碑与要素'),text('证据要求或摘录'),en?'C · CNY 10,000':'C · 万元',en?'D · Date':'D · 日期',text('状态')]));
    for(let i=view.milestones.length-1;i>=0;i--){
      const item=proof?.levels[i];
      lines.push(row([i+1,text(view.milestones[i]),item?.excerpt||text(view.requirements[i]),'—',item?.effectiveDate||'—',status(item)]));
    }
    const fields={name:'项目名称',baseline:'比较基准',qcd:'优化指标',problem:'真实问题',testing:'测试标准',role:'本人贡献'};
    for(const key of [7,8,9,'name','baseline','qcd',4,5,6,10,11,12,13,14,15,'problem','testing','role']){
      const group=typeof key==='number';
      const item=group?proof?.groups[key]:proof?.fields[key];
      const id=group?(key===15?'15–17':key):({name:1,baseline:2,qcd:3})[key]||'—';
      lines.push(row([id,text(group?view.groups[key-4]:fields[key]),item?.excerpt||(key==='name'?view.projectName:'')||'—','—',item?.effectiveDate||'—',status(item)]));
    }
    if(proof) references.push(...[...proof.levels,...Object.values(proof.fields),...Object.values(proof.groups)].filter(Boolean).map(item=>({id:item.id,materialId:item.materialId,sha256:item.sha256})));
    if(proof){
      const addLong=(label,item)=>{if(item?.excerpt?.length>38)appendix.push('- PMI · '+text(label)+' · '+cell(item.excerpt));};
      view.milestones.forEach((label,i)=>addLong(label,proof.levels[i]));
      Object.entries(fields).forEach(([key,label])=>addLong(label,proof.fields[key]));
      view.groups.forEach((label,i)=>addLong(label,proof.groups[i+4]));
    }
    lines.push('','## '+text('证据或规划'),'',...appendix);
    lines.push('',text('新版12学段指标仅计算已核验证据，规划另列；PMI及兼容LSI沿用原方案加权，不是90/130要素指标。'));
  }
  const content=lines.join('\n')+'\n', contentSha256=digest(content);
  const id=crypto.randomUUID();
  return {schema:'edu-manager.academic-report.v1',id,studentId:String(student.id),reportType:type,reportLocale:locale,createdAt,
    assessmentDate,periodDays:type==='preschool_stage_report'?periodDays:undefined,ruleVersion:view.rubricVersion||view.ruleVersion,
    fingerprint:contentSha256,contentSha256,title,content,student:profile,snapshot,references};
}
function reportMaterial(report) {
  if (!report || digest(report.content)!==report.contentSha256) throw Error('报告内容已变化，请重新生成。');
  return {category:report.reportType,materialId:'academic-report:'+report.id,idempotencyKey:'academic-report:'+report.id,
    displayName:report.title+'-'+report.assessmentDate+'.md',contentType:'text/markdown',content:report.content,contentSha256:report.contentSha256};
}
module.exports={createAcademicReportDocument,reportMaterial};
