const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const policy=require('../electron/student-automation-policy.cjs');
const {taskExecutionUnresolved}=require('../electron/task-recovery-policy.cjs');
const {findUnresolvedDispatchConflict}=require('../electron/task-dispatch-conflict.cjs');
const source=fs.readFileSync(path.join(__dirname,'../electron/main.cjs'),'utf8');
function fn(name){const match=new RegExp(`(?:async )?function ${name}\\(`).exec(source);assert(match);const end=source.indexOf('\n}',match.index);return source.slice(match.index,end+2);}
test('student activity policy defaults compatible, explicit pause is opt-out and archived is blocked',()=>{
 assert.equal(policy.studentAutomaticTasksPaused({}),false);
 for(const activityStatus of ['paused','inactive'])assert.equal(policy.studentAutomaticTasksPaused({activityStatus}),true);
 assert.equal(policy.studentAutomaticTasksPaused({status:'inactive'}),true);
 assert.equal(policy.studentAutomaticTasksPaused({activityStatus:'paused',pauseAutomaticTasksWhenInactive:false}),true);
 assert.equal(policy.studentAutomaticTasksPaused({activityStatus:'inactive',pauseAutomaticTasksWhenInactive:false}),true);
 assert.equal(policy.studentAutomaticTasksPaused({archived:true,pauseAutomaticTasksWhenInactive:false}),true);
 assert.equal(policy.studentTaskCardsSuppressed({activityStatus:'inactive',pauseAutomaticTasksWhenInactive:false}),true);
 assert.equal(policy.studentTaskCardsSuppressed({activityStatus:'paused'}),false);
 assert.equal(policy.inactiveStudentTaskCardRetirable({sourceType:'student',kind:'weekly_action',trigger:'schedule',status:'pending'}),true);
 assert.equal(policy.inactiveStudentTaskCardRetirable({sourceType:'student',kind:'weekly_action',trigger:'schedule',status:'running'}),false);
 assert.equal(policy.inactiveStudentTaskCardRetirable({sourceType:'student',kind:'practice_attempt_review',trigger:'event',status:'succeeded'}),false);
 assert.equal(policy.automaticStudentTaskBlocked({sourceType:'student',kind:'practice_attempt_review'},{activityStatus:'paused'}),false);
 assert.equal(policy.automaticStudentTaskBlocked({sourceType:'student',kind:'weekly_action',trigger:'manual'},{activityStatus:'paused'}),false);
 assert.equal(policy.automaticStudentTaskBlocked({sourceType:'project'},null),false);
});
test('per-student recurring categories block future automatic work without blocking manual work',()=>{
 const student={disabledPeriodicTaskGroups:['learning_reports','learning_cards','career_navigation','admissions_career','competition_recommendations','unknown','learning_reports']};
 assert.deepEqual(policy.disabledPeriodicTaskGroups(student),['learning_reports','learning_cards','career_navigation','admissions_career','competition_recommendations']);
 for(const kind of ['weekly_action','learning_profile','learning_changes','learning_stage','guidance_research_check','guidance_plan_refresh','competition_research_check']){
  assert.equal(policy.studentPeriodicTaskDisabled(student,kind),true,kind);
  assert.equal(policy.automaticStudentTaskBlocked({sourceType:'student',kind,trigger:'schedule'},student),true,kind);
  assert.equal(policy.automaticStudentTaskBlocked({sourceType:'student',kind,trigger:'manual'},student),false,kind);
  assert.equal(policy.automaticStudentTaskBlocked({sourceType:'student',kind,requestOrigin:'user_manual_once'},student),false,kind);
 }
 assert.equal(policy.studentPeriodicTaskDisabled(student,'preschool_growth'),false);
 assert.equal(policy.studentPeriodicTaskDisabled(student,'student_digest'),false);
 assert.equal(policy.automaticStudentTaskBlocked({sourceType:'student',kind:'practice_attempt_review',trigger:'event'},student),false);
});
test('actual scheduler only starts active students and propagates automatic origin',async()=>{
 const people=[{id:'a'},{id:'b',activityStatus:'paused'},{id:'c',activityStatus:'inactive'},{id:'d',activityStatus:'inactive',pauseAutomaticTasksWhenInactive:false}];
 const tasks=people.map(p=>({id:p.id,sourceId:p.id,sourceType:'student',kind:'weekly_action',status:'pending',attempt:0}));const calls=[];
 const ctx={...policy,executionPlaneReadyAt:0,projectArchiveRuntime:{status:()=>({ready:true})},repairTaskCenterRuntimeState(){},taskSchedulerRunning:false,taskAutomationEnabled:()=>true,captureTimelineScheduler:null,publicLicenseStatus:()=>({active:true}),runProjectAutomationSweep(){},syncAgentTaskResults(){},syncOpenClawCronTasks:async()=>{},refreshAdapterCapabilities:async()=>{},upsertTaskCandidates:()=>({tasks}),buildTaskCenterCandidates:()=>[],enforceTaskTimeouts:()=>false,readTaskStore:()=>({tasks}),readStudentsIndex:()=>people,PERIODIC_REPORT_TASKS:{},isAutoPublishReportTask:()=>false,scheduledTimeReached:()=>true,automaticTaskWakeDecision:()=>({eligible:true}),taskDispatchPending:new Map(),automaticTaskWakeQueue:{has:()=>false},scheduleAutomaticTaskWakeups:(ids)=>{calls.push(...ids.map(id=>({id,options:{automatic:true}})));return ids.length;},runCompetitionResearchSchedule(){},appendHostTimeline(){},notify(){},taskNow:()=>''};
 ctx.reconcileTaskSourceVersions=async()=>{};ctx.taskSourceQueue={drain:async()=>{}};
 ctx.taskStoreGuard={listRunnableTasks:async({retry,cursor})=>({tasks:retry||cursor?[]:tasks,cursor:tasks.at(-1).id})};
 ctx.restoreHeavyTaskRetries=()=>{};
 ctx.restoreBusinessTaskRetries=()=>{};
 vm.createContext(ctx);vm.runInContext(fn('runUnifiedTaskScheduler'),ctx);assert.equal((await ctx.runUnifiedTaskScheduler()).ok,true);assert.deepEqual(calls.map(x=>x.id),['a']);assert(calls.every(x=>x.options.automatic));
});
test('execution rechecks latest activity but manual routing and submitted homework remain usable',async()=>{
 let checks=0;const task={id:'t',sourceId:'a',sourceType:'student',kind:'weekly_action'};
 const ctx={...policy,taskExecutionUnresolved,findUnresolvedDispatchConflict,agentControlStore:()=>({read:()=>({})}),taskPowerRecovery:{canDispatch:()=>true},projectArchiveRuntime:{assertAccess(){}},readTaskStore:()=>({tasks:[task]}),findStudentByKey:()=>({activityStatus:'paused'}),validateTaskPermissionDeclaration:()=>{checks++;return {ok:false,message:'manual reached permissions'};}};
 ctx.weeklyActionRecoveryPending=new Set();
 vm.createContext(ctx);vm.runInContext(fn('executeTaskByAdapterCore'),ctx);
 assert.equal(JSON.parse(await ctx.executeTaskByAdapterCore('t','auto',{automatic:true})).reason,'student_automation_paused');assert.equal(checks,0);
 assert.equal(JSON.parse(await ctx.executeTaskByAdapterCore('t','auto')).message,'manual reached permissions');assert.equal(checks,1);
 task.kind='practice_attempt_review';await ctx.executeTaskByAdapterCore('t','internal',{automatic:true});assert.equal(checks,2);
});
test('automatic digest checks activity again after async capability refresh and never freezes a paused batch',async()=>{
 let paused=false,starts=0;const ctx={...policy,findStudentByKey:()=>({activityStatus:paused?'paused':'active'}),configuredDigestExecutor:()=> 'codex',
  digestBusinessSnapshot:()=>({ok:true,pendingCount:1,submittedCount:0}),digestWorkDisposition:()=> 'ready',
  refreshCapabilitiesForExplicitExecution:async()=>{paused=true;},startDigestWorkflow:()=>{starts++;return '{}';}};
 ctx.taskAutomationEnabled=()=>true;
 vm.createContext(ctx);vm.runInContext(fn('startDigestWorkflowWithFreshCapabilities'),ctx);const result=JSON.parse(await ctx.startDigestWorkflowWithFreshCapabilities('student','a','auto',{automatic:true}));assert.equal(result.reason,'student_automation_paused');assert.equal(starts,0);
 await ctx.startDigestWorkflowWithFreshCapabilities('student','a','auto');assert.equal(starts,1);
});
