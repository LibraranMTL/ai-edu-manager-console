'use strict';
// A captured working directory binds the project; quoted product text proves
// the topic. This never supplies model comparison claims or changes students.
function workspaceEvidence(body,project,projects){
 const names=p=>[p.name,...p.aliases||[]].filter(Boolean).map(n=>String(n).trim().replace(/项目$/u,''));
 const own=names(project).filter(n=>n.length>=4&&/\p{Script=Han}/u.test(n));
 const lines=body.split(/\r?\n/u).map(s=>s.trim()).filter(Boolean);
 const match=(line,name)=>line.includes(name)&&!/不属于|误归|排除项目/.test(line);
 const business=/产品|方案|PPT|功能|开发|规划|系统|部署|发布|安装|项目|介绍|报告|设计/i;
 const candidates=lines.filter(line=>line.length>=16&&business.test(line)&&own.some(n=>match(line,n)));
 if(!candidates.length)return null;
 const headline=candidates.find(line=>/^(?:#{1,6}\s|\*\*)/.test(line));
 const other=projects.filter(p=>p.id!==project.id).flatMap(names).filter(n=>n.length>=4&&!own.includes(n));
 const competing=lines.filter(line=>other.some(n=>line.includes(n)));
 if(competing.length&&(!headline||competing.some(line=>!/(?:参考|借鉴|素材|借用|沿用)/u.test(line)||/共同开发|同时开发|分别开发|联合开发/u.test(line))))return null;
 const quote=headline||candidates[0];
 return {evidence:quote,identity:own.find(n=>quote.includes(n)),referenceOnly:competing.length>0};
}
// The active working directory may be unrelated. Only compare paths written
// by the user with host-owned project metadata. Never open a path from text.
function referencedProject(text, projects, roots, studentId) {
  let doc;
  try { doc = JSON.parse(text); } catch { return null; }
  if (doc?.schema !== 'edu-manager.agent-conversation-submission.v1' || !Array.isArray(doc.messages) || doc.captureIncomplete) return null;
  if (!studentId || doc.scopeType !== 'student' || doc.scopeId !== studentId) return null;
  const user = doc.messages.filter(m => m?.role === 'user' && typeof m.content === 'string').map(m=>m.content);
  const normalize = s => s.replace(/\\/g,'/').toLowerCase();
  const body = normalize(user.join('\n'));
  if (/\/\.\.(?:\/|$|["”])|不属于|误归|排除项目|跨项目|共同开发|另一个项目|作为参考|仅供参考|参考图来自|不要修改|无需修改|请勿修改|参考\s*["“]?[a-z]:\//.test(body)) return null;
  const matches = roots.filter(p => {
    const root = normalize(p.workspacePath || '').replace(/\/+$/,'');
    return /^[a-z]:\/[^/]+\/[^/]+/.test(root) && [root+'/',root+'"','“'+root+'”'].some(t=>body.includes(t));
  });
  if (matches.length !== 1) return null;
  const project = projects.find(p=>p.id===matches[0].id);
  if (!project) return null;
  const root = normalize(matches[0].workspacePath).replace(/\/+$/,'');
  const names = p => [p.name,...p.aliases||[]].filter(n=>typeof n==='string').map(n=>normalize(n.trim().replace(/项目$/,''))).filter(n=>n.length>=4);
  if (!names(project).some(n=>root.split('/').at(-1).includes(n)) ||
    projects.some(p=>p.id!==project.id && names(p).some(n=>body.includes(n)))) return null;
  const request = user.find(s=>normalize(s).includes(root) && /调整|完善|修改|修订|设计|编写|开发|制作|更新|编辑|撰写/.test(s.replace(/[A-Za-z]:[\\/][^"”\n]+/g,'')));
  if (!request || request.length < 16) return null;
  const evidence = request.split(/\r?\n/).find(l=>normalize(l).includes(root));
  if (!evidence || evidence.length>1000) return null;
  return {projectId:project.id,evidence,abbreviated:true,competingIdentityIds:[],basis:'referenced_workspace'};
}
function confirmsReference(identity, stages, minimum) {
  if (!identity || identity.basis !== 'referenced_workspace') return true;
  return new Set(stages.map(s=>s.purpose)).size >= 2 && stages.every(({result:r})=>
    !r.conflict && !r.sensitive && r.candidates.length===1 && r.candidates[0].type==='project'
    && r.candidates[0].id===identity.projectId && r.candidates[0].score>=minimum
    && r.candidates[0].evidence.trim().length>=12 && r.assessment?.score>=minimum
    && r.assessment.kind==='project' && !r.assessment.competingProjectIds.length);
}
// A focused review may cover just the rivals named by the earlier full scan.
// Never infer a comparison the model did not make, or erase an explicit veto.
function reviewedStages(identity, stages, projects, threshold) {
  if (identity?.basis !== 'referenced_workspace' || stages.length !== 3) return stages;
  const [recall, detail, review] = stages;
  if (recall.purpose !== 'candidate_recall' || detail.purpose !== 'classification' || review.purpose !== 'competition_review') return stages;
  const a = recall.result.assessment, b = review.result.assessment;
  if (!a?.competingProjectIds?.length || !b || !projects.every(p=>a.checkedProjectIds.includes(p.id))
      || ![identity.projectId,...a.competingProjectIds].every(id=>b.checkedProjectIds.includes(id))
      || a.competingProjectIds.includes(identity.projectId)
      || !a.evidence.includes(identity.evidence.trim().slice(0,32))) return stages;
  const min = Math.max(.9,threshold);
  const normalized = [{...recall,result:{...recall.result,assessment:{...a,competingProjectIds:[]}}},detail,review];
  if (!confirmsReference(identity,normalized,min)) return stages;
  const choice = detail.result.candidates[0], final = review.result.candidates[0];
  if (!choice.categoryId || choice.categoryId!==final.categoryId ||
      !normalized.every(s=>s.result.candidates[0].studentId===choice.studentId)) return stages;
  return normalized;
}
function stableScope(context) {
  const projects = context.projects.map(({recentActivityAt,...p})=>p);
  projects.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  return {...context,projects};
}
// Two completed comparisons with no target are negative evidence. A restart
// or a provider change by itself does not supply a new destination.
function comparedWithoutTarget(item,projects) {
  if (item.execution?.stage!=='host_committed' || !item.fingerprint?.sha256 ||
      item.execution.sha256!==item.fingerprint.sha256 || item.execution.studentId!==item.studentId ||
      !item.analysisWork?.key || item.analysisWork.key!==item.execution.workKey || item.routingRecoveryTrigger==='context'
      || !projects.length || item.suggestion?.candidates?.length || item.proposedTarget) return false;
  const stages=item.analysisWork.stages;
  if (!stages?.candidate_recall || !stages.competition_review) return false;
  return Object.values(stages).every(({result:r})=>r?.candidates?.length===0 && !r.conflict &&
    r.assessment?.kind==='other' && r.assessment.competingProjectIds?.length===0 &&
    r.assessment.checkedProjectIds?.length===projects.length && projects.every(p=>r.assessment.checkedProjectIds.includes(p.id)));
}
module.exports={workspaceEvidence,referencedProject,confirmsReference,reviewedStages,stableScope,comparedWithoutTarget};
