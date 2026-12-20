const test=require('node:test'),assert=require('node:assert/strict');
const {schoolReportRouting}=require('../electron/inbox-school-report-routing.cjs');
const text='Beijing No. 55 High School\nFall 2026-2027 First Semester Mid-Term Progress Report\nName SHUYANG ( 合成学生甲 ) BAO | Test\nYear Grade 10\nStudent ID 4821\nSubject Mathematics\nAchievement Level 6';
const input=()=>({text,item:{status:'review',name:'report.pdf',studentId:'a',fingerprint:{sha256:'a'.repeat(64)},execution:{stage:'host_committed'}},source:{type:'download',automatic:true},context:{studentId:'a',projects:[{id:'project-one',name:'机器人设计项目'}]},students:[{id:'a',name:'合成学生甲'},{id:'b',name:'合成学生乙'}]});
test('a recognized school progress report routes to its named student without treating school administration as an internal task',()=>{const x=input(),r=schoolReportRouting(x);assert.equal(r.target.type,'student');assert.equal(r.target.studentId,'a');assert.ok(text.includes(r.evidence.split('\n')[0]));assert.equal(r.policyVersion,'beijing55-progress-v1');});
test('school report routing rejects ambiguous ownership, incomplete text, pending execution, fixed targets and actual project evidence',()=>{
 for(const patch of [{status:'execution_unknown'},{manualLocked:true},{originalMissing:true},{receipt:{}},{operationId:'old'},{truncated:true},{extractionBlocked:true},{name:'report.docx'},{execution:{stage:'possibly_sent'}}]){const x=input();x.item={...x.item,...patch};assert.equal(schoolReportRouting(x),null,JSON.stringify(patch));}
 for(const patch of [{target:{studentId:'a',type:'project',id:'project-one'}},{automatic:false},{type:'session'}]){const x=input();Object.assign(x.source,patch);assert.equal(schoolReportRouting(x),null);}
 for(const body of [text.replace('合成学生甲','合成学生乙'),text+'\n合成学生乙',text+'\nproject-one',text+'\n机器人设计项目',text.replace('Subject Mathematics',''),text.replace('Student ID 4821',''),text.replace('Beijing No. 55 High School','学校通知')]){const x=input();x.text=body;assert.equal(schoolReportRouting(x),null);}
 const x=input();x.studentConflict=true;assert.equal(schoolReportRouting(x),null);x.studentConflict=false;x.context.studentId='b';assert.equal(schoolReportRouting(x),null);
});
