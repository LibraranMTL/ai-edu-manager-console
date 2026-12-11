const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ts=require('typescript');
const main=fs.readFileSync(path.resolve(__dirname,'../electron/main.cjs'),'utf8');
const ast=ts.createSourceFile('main.cjs',main,ts.ScriptTarget.Latest,true);let assignment;
function visit(n){if(ts.isBinaryExpression(n)&&n.left.getText(ast)==='smartInboxReady'&&ts.isConditionalExpression(n.right))assignment=n;ts.forEachChild(n,visit);}visit(ast);
assert.ok(assignment,'candidate startup barrier exists');
const barrier=assignment.getText(ast);
async function fixture(scoped){let ticks=0;const scheduled=[],engine={init:async()=>{},syncConversationRouting:async()=>{},resumeAgent:()=>{throw Error('must not dispatch')},tick:()=>{ticks++;return new Promise(()=>{})}};
 const context={aiRoutingMigrationOnly:false,localReviewSelection:scoped?['one']:null,localReviewSwitch:scoped,smartInboxHostRuntime:{engine,initialize:async()=>{},reconcileTaskBatches:async()=>{}},agentControlStore:()=>({migrate:async()=>{},read:()=>({global:{}})}),aiExecutorRegistry:()=>({}),capturedConversationRoutingPolicy:()=>({}),process:{env:{}},readStudentsIndex:()=>[],studentConversationCaptureBlocked:()=>false,recoverStoppedIntakeBatches:async()=>{},mainWindow:null,setImmediate:f=>scheduled.push(f),console};
 vm.runInNewContext(barrier,context);await context.smartInboxReady;return{scheduled,ticks:()=>ticks};}
test('actual candidate read readiness does not await a stalled classification sweep',async()=>{const f=await fixture(false);assert.equal(f.ticks(),0);assert.equal(f.scheduled.length,1);f.scheduled[0]();assert.equal(f.ticks(),1);});
test('scoped candidate never starts startup background work',async()=>{const f=await fixture(true);assert.equal(f.scheduled.length,0);assert.equal(f.ticks(),0);});
