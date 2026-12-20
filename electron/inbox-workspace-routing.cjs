"use strict";
const P = require('./smart-inbox-policy.cjs');
const { readableContent } = require('./smart-inbox-content.cjs');
function workspaceRouting({item, source, context, text, conversation, workspaceIds}) {
  if (!source.automatic || !P.studentScopeMatches(item, source) || item.suggestion?.conflict || item.suggestion?.sensitive || item.manualLocked || item.originalMissing || item.truncated || item.extractionBlocked || context.studentId !== item.studentId || conversation.kind !== 'conversation' || conversation.studentConflict || !['session','history'].includes(source.type)) return null;
  let captured; try { captured=JSON.parse(text); } catch { return null; }
  if(captured.captureIncomplete || captured.scopeType !== 'student' || captured.scopeId !== source.studentId || !captured.sessionId || captured.sessionId !== conversation.sessionId) return null;
  const ids=[...new Set(workspaceIds||[])]; if(ids.length!==1) return null;
  const project=context.projects.find(p=>p.id===ids[0]); if(!project) return null;
  const body=readableContent(text).text;
  const identity=P.projectIdentityEvidence(body,context.projects,{allowProductAbbreviation:true});
  const grounded=require('./inbox-project-evidence.cjs').workspaceEvidence(body,project,context.projects);
  if((!identity || identity.projectId!==project.id)&&!grounded) return null;
  const otherNames=context.projects.filter(p=>p.id!==project.id).flatMap(p=>[p.name,...p.aliases||[]]).filter(n=>n&&n.length>=5);
  if(otherNames.some(n=>body.includes(n))&&!grounded || /不属于|误归|排除项目/.test(body)) return null;
  const quote=grounded?.evidence||body.split(/\r?\n/u).map(x=>x.trim()).find(x=>x.includes(identity.evidence)&&x.length>=16&&/开发|功能|版本|发布|调度|学生端|教师端|报告|安装包|MCP/i.test(x));
  if(!quote) return null;
  const target={studentId:item.studentId,type:'project',id:project.id,categoryId:'',provisional:true};
  return {target,basis:'verified_workspace_content',evidence:quote,workspacePath:conversation.workspacePath,sourceSessionId:conversation.sessionId,policyVersion:P.ROUTING_POLICY_VERSION};
}
module.exports={workspaceRouting};
