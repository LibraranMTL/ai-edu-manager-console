const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const main=fs.readFileSync(path.join(process.env.LOCALAPPDATA,'AI-Education-Manager/recovery-stage/r8-teacher-r6-inbox-consistency/electron/main.cjs'),'utf8');
const start=main.indexOf('smartInboxReady=localReviewSelection?'),end=main.indexOf('})}return smartInboxReady',start)+2;
assert.ok(start>0&&end>start,'candidate startup barrier exists');
async function fixture(scoped){let ticks=0;const scheduled=[],engine={init:async()=>{},syncConversationRouting:async()=>{},resumeAgent:()=>{throw Error('must not dispatch')},tick:()=>{ticks++;return new Promise(()=>{})}};
 const context={localReviewSelection:scoped?['one']:null,localReviewSwitch:scoped,smartInboxHostRuntime:{engine,initialize:async()=>{},reconcileTaskBatches:async()=>{}},agentControlStore:()=>({migrate:async()=>{},read:()=>({global:{}})}),aiExecutorRegistry:()=>({}),capturedConversationRoutingPolicy:()=>({}),readStudentsIndex:()=>[],studentConversationCaptureBlocked:()=>false,recoverStoppedIntakeBatches:async()=>{},mainWindow:null,setImmediate:f=>scheduled.push(f),console};
 vm.runInNewContext(main.slice(start,end),context);await context.smartInboxReady;return{scheduled,ticks:()=>ticks};}
test('actual candidate read readiness does not await a stalled classification sweep',async()=>{const f=await fixture(false);assert.equal(f.ticks(),0);assert.equal(f.scheduled.length,1);f.scheduled[0]();assert.equal(f.ticks(),1);});
test('scoped candidate never starts startup background work',async()=>{const f=await fixture(true);assert.equal(f.scheduled.length,0);assert.equal(f.ticks(),0);});
