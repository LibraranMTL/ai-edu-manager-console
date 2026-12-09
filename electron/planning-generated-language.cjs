'use strict';
// New deterministic recommendations only. Never applied to stored documents or source excerpts.
const DEFAULTS={
 '招生与培养要求以对应主管部门和院校最新官方页面为准':'Check the latest official requirements published by the responsible authorities and institutions.',
 '学生目标、地区或项目经历变化后应立即复核':'Review the plan when the student’s goals, location or project experience changes.',
 '当前已确认成长证据不足，不能据此形成确定性能力结论':'Confirmed growth evidence is insufficient for a firm ability conclusion.',
 '保留至少一条不同路径的备选方案':'Keep at least one alternative pathway.',
 '无法完成最新联网核验时继续使用上一有效版本，不自动执行申请':'Retain the previous valid version when a current web check cannot be completed. Do not submit applications automatically.',
 '补齐档案中的目标地区与规划路径':'Complete the target regions and pathways in the student record.',
 '核对官方来源的适用届别和截止时间':'Check the relevant admission cycle and deadlines against official sources.',
 '选择一项可在四周内积累新证据的学习或项目行动':'Choose a learning or project action that can produce new evidence within four weeks.',
 '学生输入或官方来源发生实质变化，已生成新版本':'Student inputs or official sources changed substantially; a new version was created.',
 '首次生成经联网核验的规划版本':'First planning version supported by a web check.',
 '主机已访问来源链接；来源是否官方及研究结论是否与网页一致仍需人工核对。':'The host opened the source links. Their official status and agreement with the conclusions still need verification.',
 '当前届报名截止时间未核实，不代表正在开放报名':'The current registration deadline is unverified; registration may not be open.',
 '参赛资格需按官方规则逐项核对；推荐不等于资格确认':'Check eligibility against every official rule. A recommendation does not confirm eligibility.',
};
function englishDefaults(value){return Array.isArray(value)?value.map(englishDefaults):typeof value==='string'?DEFAULTS[value]||value:value;}
function englishLocalTopics(student,snapshot,profile,focus){
 const source=(key,value,label)=>value?{kind:'fact',text:label+': “'+value+'”',sourceId:'student:'+student.id+':'+key}:{kind:'missing',text:label+' is not recorded.',sourceId:''};
 const basis=[source('grade',student.grade,'Recorded grade'),source('goal',student.goal,'Recorded goal'),source('currentRegion',profile.currentRegion,'Current region'),source('interests',profile.interests.join(', '),'Interests'),source('subjectStrengths',profile.subjectStrengths.join(', '),'Subject strengths'),source('careerDirections',profile.careerDirections.join(', '),'Career interests')];
 const method=profile.subjectStrengths.length?'Use the recorded subject focus “'+profile.subjectStrengths[0]+'” to choose a repeatable measurement or analysis method.':'Choose a repeatable observation method.';
 const career=profile.careerDirections.length?'Explore the relationship to the recorded career interest “'+profile.careerDirections[0]+'”; this does not establish career suitability.':'Discuss what the activity reveals about a possible future role.';
 const variants=[['science-observation','science_innovation','A measurable question about “'+focus+'”',['Define one observable question.',method,'Record a baseline and repeat observations under comparable conditions.','Report the results and limitations.'],['Observation log','Comparison chart','Limitations summary']],
 ['science-prototype','science_innovation','A small prototype for “'+focus+'”',[method,'Build a paper or low-cost digital prototype.','Compare one criterion before and after a change.',career],['Prototype','Test record','Improvement notes']],
 ['social-survey','social_practice','Access and participation in “'+focus+'”',['Confirm permissions and participant consent.','Prepare a short anonymous interview or observation outline.','Document barriers and compare perspectives.','Separate observations from proposed improvements.'],['Resource map','Anonymous records','Improvement summary']],
 ['social-action','social_practice','A small participation activity about “'+focus+'”',['Agree on the activity boundaries with the venue.',career,'Record an anonymous baseline.','Run one activity and collect voluntary feedback.'],['Activity plan','Anonymous feedback','Outcome and limitations report']]];
 return variants.map(([id,category,title,path,expectedOutcomes])=>({id:id+'-'+snapshot.inputFingerprint.slice(0,12),category,title,realWorldProblem:'Identify a specific, locally observable problem related to the recorded focus “'+focus+'”.',fitReason:'These options use the recorded interests and goals. The student should confirm willingness and feasibility.',studentEvidence:[...basis,{kind:'inference',text:'This is a proposed direction, not a confirmed ability or admission benefit.',sourceId:''}],path,expectedOutcomes,durationWeeks:4,difficulty:'Introductory',collaboration:'Individual or small team',regionScope:profile.currentRegion||'Not recorded',resourceConditions:['Paper or common digital tools','An approved observation setting'],safetyEthics:['Obtain consent; do not collect or publish identifiable personal information.','Have an adult verify equipment and venue safety.'],feasibility:'Complete one small trial before expanding the project.',verifyItems:['Student willingness','Venue or interview permissions','Available resources and a bounded question'],freshness:{generatedAt:snapshot.updatedAt,evidenceUpdatedAt:snapshot.updatedAt,internetVerified:false}}));
}
module.exports={englishDefaults,englishLocalTopics};
