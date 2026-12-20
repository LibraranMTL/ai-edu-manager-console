'use strict';
const P=require('./smart-inbox-policy.cjs');
const compact=s=>String(s||'').normalize('NFKC').replace(/\s+/gu,'').toLowerCase();
// This recognizes one locally verified document layout. It classifies the
// readable report; it does not authenticate its issuer or its visual contents.
function schoolReportRouting({item,source,context,text,students=[],studentConflict=false}){
 if(!source.automatic||source.target||!['folder','download','share'].includes(source.type)||!['pending','review','retry'].includes(item.status)||!item.studentId||context.studentId!==item.studentId||studentConflict||item.manualLocked||item.originalMissing||item.receipt||item.operationId||item.truncated||item.extractionBlocked||!item.fingerprint?.sha256||!/\.pdf$/i.test(item.name)||item.execution&&!['host_committed','not_sent'].includes(item.execution.stage))return null;
 const own=students.find(s=>String(s.id)===item.studentId);if(!own?.name||compact(own.name).length<2)return null;
 const lines=String(text).split(/\r?\n/u),title=lines.find(l=>/^\s*(?:Fall|Spring)\s+20\d{2}[-–]20\d{2}\s+(?:First|Second)\s+Semester\s+Mid[- ]Term\s+Progress\s+Report\s*$/i.test(l));
 const names=lines.filter(l=>/^\s*Name\s+/i.test(l));
 if(!title||!/^\s*Beijing\s+No\.?\s*55\s+High\s+School\s*$/im.test(text)||!names.length||names.some(l=>!compact(l).includes(compact(own.name)))||students.some(s=>String(s.id)!==item.studentId&&s.name&&compact(s.name).length>=2&&compact(text).includes(compact(s.name))))return null;
 if(!/\bStudent\s+ID\s+\d{3,}/i.test(text)||!/^\s*Year\s+(?:Grade\s+)?\d{1,2}\b/im.test(text)||!/(?:\bSubject\b|\bCourse\b)/i.test(text)||!/(?:\bAchievement\b|\bAttainment\b|\bEffort\b|\bLevel\b)/i.test(text))return null;
 if(P.identifiers(text,context.projects).length||P.projectIdentityEvidence(text,context.projects,{allowProductAbbreviation:true})||context.projects.some(p=>[p.name,...p.aliases||[]].some(n=>n&&compact(n).replace(/项目$/u,'').length>=4&&compact(text).includes(compact(n).replace(/项目$/u,'')))))return null;
 const evidence=title.trim()+'\n'+names[0].trim();
 return {target:{studentId:item.studentId,type:'student',id:'',categoryId:''},basis:'school_progress_template',resolutionBasis:'school_progress_template',evidence,policyVersion:'beijing55-progress-v1'};
}
module.exports={schoolReportRouting};
