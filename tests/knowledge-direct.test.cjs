const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),http=require('node:http');
const knowledge=require('../electron/knowledge-share.cjs');
const direct=require('../electron/collaboration-lan-direct.cjs');
const queue=require('../electron/collaboration-direct-queue.cjs');
const main=fs.readFileSync(path.join(__dirname,'../electron/main.cjs'),'utf8').replace(/\r\n/g,'\n');
function bind(scope,names) {
  for (const name of names.split(' ')) {
    const source=main.match(new RegExp('^(?:async )?function '+name+'\\([\\s\\S]*?^}', 'm'))?.[0];
    assert.ok(source,name);
    scope[name]=Function('s','with(s){return ('+source+')}')(scope);
  }
}
function host(nodeId='A'){
  const pair=['A','B'];
  const roleAssignments=pair.map(n=>({nodeId:n,studentId:n+'1'}));
  return {enabled:true,node:{nodeId},deviceBindings:[{deviceBindingId:'device',status:'active',participantNodeIds:pair}],
    studentMaps:[{deviceBindingId:'device',studentMapId:'map',transportBindingIds:['binding'],status:'active',participantStudents:roleAssignments}],
    bindings:[{bindingId:'binding',status:'active',participantNodeIds:pair,roleAssignments}]};
}
function fixture(t){
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'edu-knowledge-'));
  const dir=path.join(root,'source');
  const put=(name,body)=>{const file=path.join(dir,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,body)};
  put('力学.md','---\nstatus: verified\nprivate: test-abc\n---\n推导过程\nC:\\private\\main.pdf\n![图](raw/pdf)');
  put('光学.txt','光学正文');
  const state=host(),target=host('B'),secret=crypto.randomBytes(32).toString('hex');
  const records={};
  const ports={state:()=>state,student:()=>true,secret:()=>secret,pages:()=>knowledge.knowledgePages({library:'student',roots:{student:dir},denied:[],checkRoot:()=>{}}),
    libraries:()=>[{id:'student',title:'学生知识库'}],deliveries:()=>records,enqueue:r=>{records[r.manifestId]=queue.normalizeDeliveryStore({deliveries:{[r.manifestId]:r}}).deliveries[r.manifestId]},cancel:id=>records[id].status='cancelled'};
  const sender=knowledge.service(path.join(root,'send'),ports);
  const receiver=knowledge.service(path.join(root,'receive'),{...ports,state:()=>target});
  t.after(()=>{sender.close();receiver.close();fs.rmSync(root,{recursive:true,force:true})});
  const send=(action,params={})=>sender.run({action,student:'A1',map:'map',library:'student',...params});
  const read=(action,params={})=>receiver.run({action,student:'B1',...params});
  return {root,dir,put,state,target,secret,ports,sender,receiver,send,read,records,latest:()=>Object.values(records).at(-1)};
}
test('knowledge-only scope, project review fingerprint, subset, pause, restart, revoke and remove',t=>{
  const f=fixture(t);
  for (const p of ['raw/a.md','健康档案/b.md','AGENT.md','.private/c.md','test.jpg','outputs/e.txt','d.md','raw.json']) f.put(p,p==='d.md'?'---\nstatus: draft\n---\ndraft':'forbidden');
  const pages=f.ports.pages();
  assert.equal(pages.length,2);
  assert.equal(pages.find(p=>p.title==='力学').body,'推导过程\n\n图');
  const review=new Map([['summary/光学.txt',{contentSha1:crypto.createHash('sha1').update('光学正文').digest('hex')}]]);
  const project=()=>knowledge.knowledgePages({library:'project:x',roots:{summary:f.dir},denied:[],reviews:review,checkRoot:()=>{}});
  assert.equal(project().length,1);
  assert.throws(()=>f.send('share',{ids:[]}));
  assert.throws(()=>f.send('share',{ids:['../../raw']}));
  assert.equal(f.send('sync',{ids:[pages[0].id]}).count,1);
  const id=f.latest().knowledgeRule;
  assert.ok(f.sender.active(id));
  f.send('pause',{id});
  assert.equal(f.latest().status,'cancelled');
  f.put('光学.txt','changed');
  assert.equal(project().length,0);
  f.sender.tick();
  assert.equal(Object.keys(f.records).length,1);
  f.send('resume',{id});
  const reopened=knowledge.service(path.join(f.root,'send'),f.ports);
  try{reopened.tick();assert.equal(Object.keys(f.records).length,2)}finally{reopened.close()}
  f.state.deviceBindings[0].revokedAt='now';
  f.sender.tick();
  assert.match(f.send('status').rules[0].error,/映射/);
  f.send('remove',{id});
  assert.equal(f.send('status').rules.length,0);
});
async function server(t,handler){
  const s=http.createServer(handler);
  await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
  t.after(()=>{s.closeAllConnections();s.close()});
  return 'http://127.0.0.1:'+s.address().port;
}
async function endpoint(t,f) {
  const scope={fs,path,crypto,knowledge,...direct,sha256DirectContent:direct.sha256,MAX_UPLOAD_BYTES:100000000,
    knowledgeRoot:()=>path.join(f.root,'receive'),readCollaborationState:()=>f.target,collaborationDirectSecret:()=>f.secret,
    collaborationDirectNonces:new Map(),knowledgeStudent:sid=>sid==='B1',notify(){},
    safeReadJson:(p,v)=>fs.existsSync(p)?JSON.parse(fs.readFileSync(p,'utf8')):v,writeJsonAtomic:(p,v)=>fs.writeFileSync(p,JSON.stringify(v))};
  bind(scope,'readRequestBuffer sendJson authenticateDirectRequest pruneDirectNonces assertDirectStudentArchiveManifestScope checkKnowledgeScope directPackagePaths directPackageFilePath directAvailableDiskBytes sha256FileDirect importKnowledge handleCollaborationDirectInit handleCollaborationDirectChunk handleCollaborationDirectCommit');
  return server(t,(req,res)=>{
    const parts=req.url.split('/').slice(5);
    if (!parts.length) return scope.handleCollaborationDirectInit(req,res,req.url);
    if (parts[1]==='commit') return scope.handleCollaborationDirectCommit(req,res,req.url,parts[0]);
    return scope.handleCollaborationDirectChunk(req,res,req.url,parts[0],parts[2],parts[4]);
  });
}
function transfer(f,record,baseUrl) {
  return direct.sendDirectCollaborationPackage({packageRoot:record.packageRoot,baseUrl,auth:{bindingId:'binding',nodeId:'A',secret:f.secret},timeoutMs:3000});
}
test('real HTTP init, signed chunks, commit, duplicate receipts, incremental additions, out-of-order versions, no delete, exact identity',async t=>{
  const f=fixture(t),url=await endpoint(t,f);
  const ids=f.ports.pages().map(p=>p.id);
  assert.equal(f.send('share',{ids}).count,2);
  const first=f.latest();
  assert.ok(!fs.readFileSync(path.join(first.packageRoot,'content','knowledge.bin')).includes('光学正文'));
  assert.equal((await transfer(f,first,url)).receipt.status,'imported');
  assert.equal((await transfer(f,first,url)).duplicate,true);
  assert.equal(f.read('status').received.length,2);
  f.send('sync',{all:true});
  const older=f.latest();
  f.put('光学.txt','revision B');
  f.put('新课.md','新增');
  f.sender.tick();
  const newer=f.latest();
  await transfer(f,newer,url);
  await transfer(f,older,url);
  const {received}=f.read('status');
  assert.equal(received.length,3);
  const page=received.find(p=>p.title==='光学').page;
  const view=f.read('read',{page});
  assert.equal(view.body,'revision B');
  assert.equal(f.read('read',{page,seq:view.versions.at(-1).seq}).body,'光学正文');
  assert.throws(()=>f.read('read',{page,student:'other'}));
  fs.unlinkSync(path.join(f.dir,'光学.txt'));
  f.sender.tick();
  assert.equal(f.latest(),newer);
  assert.equal(f.read('read',{page}).body,'revision B');
  f.target.studentMaps[0].status='paused';
  await assert.rejects(transfer(f,newer,url),/映射/);
  f.target.studentMaps[0].status='active';
  f.target.enabled=false;
  await assert.rejects(transfer(f,newer,url),/映射/);
});
test('legacy peer receives no content, forged ACK is not delivered, offline job stays recoverable',async t=>{
  const f=fixture(t);
  f.send('share',{all:true});
  let calls=0,mode=0;
  const url=await server(t,(req,res)=>{
    calls++;req.resume();res.end(JSON.stringify(mode?{knowledgeVersion:1,duplicate:true,receipt:{status:'imported'}}:{ok:true}));
  });
  await assert.rejects(transfer(f,f.latest(),url),/更新/);
  assert.equal(calls,1);
  mode=1;
  await assert.rejects(transfer(f,f.latest(),url),/回执/);
  const record=f.latest();
  record.status='waiting_peer';
  record.nextAttemptAt=new Date(Date.now()+3600000).toISOString();
  const store={deliveries:f.records};
  const s={lastKnowledgePeerSeen:new Map(),readDirectDeliveryStore:()=>store,writeDirectDeliveryStore(){},clearDirectDeliveryPeerCircuit(){},scheduleDirectDeliveryMonitor(){}};
  bind(s,'wakeReturningPeer');
  s.wakeReturningPeer('other');
  assert.equal(queue.dueDeliveries(store).length,0);
  s.wakeReturningPeer('B');
  assert.equal(queue.dueDeliveries(store)[0].manifestId,record.manifestId);
  assert.deepEqual(direct.routeDirectEndpoints(['http://100.70.1.2:8080','http://192.168.1.4:8080']),['http://192.168.1.4:8080','http://100.70.1.2:8080']);
});

test('interrupted chunk resumes from matched offset; revoke while in flight prevents import',async t=>{
  const f=fixture(t),url=await endpoint(t,f);
  f.put('long.md','Test content '.repeat(67000));
  f.send('share',{all:true});
  const record=f.latest();
  const options={baseUrl:url,packageRoot:record.packageRoot,chunkBytes:262144,auth:{bindingId:'binding',nodeId:'A',secret:f.secret}};
  let offset=0;
  await assert.rejects(direct.sendDirectCollaborationPackage({...options,onProgress:progress=>{offset=progress.fileBytes},isCancelled:()=>offset>0}));
  assert.equal(offset,262144);
  assert.equal(f.read('status').received.length,0);
  const progress=[];
  const resumed=await direct.sendDirectCollaborationPackage({...options,onProgress:p=>progress.push(p.fileBytes)});
  assert.ok(progress[0]>offset);
  assert.equal(resumed.receipt.status,'imported');
  assert.equal(f.read('status').received.length,3);
  f.put('long.md','New content '.repeat(70000));
  f.send('share',{all:true});
  await assert.rejects(direct.sendDirectCollaborationPackage({...options,packageRoot:f.latest().packageRoot,onProgress:()=>{f.target.studentMaps[0].revokedAt='now'}}),/映射/);
  assert.ok(f.read('status').received.every(page=>page.count===1));
});
test('delivery queue end to end retries offline only on the original authorized binding, then checks receipt',async t=>{
  const f=fixture(t),url=await endpoint(t,f);
  f.send('share',{all:true});
  const record=f.latest();
  let routes=[];
  const scope={...direct,...queue,knowledge,path,fs,readCollaborationState:()=>f.state,collaborationDirectSecret:()=>f.secret,
    knowledgeStudent:()=>true,collaborationBindingForPeer:()=>f.state.bindings[0],collaborationDirectTargets:()=>routes,
    readDirectDeliveryStore:()=>({deliveries:f.records}),safeReadJson:p=>JSON.parse(fs.readFileSync(p,'utf8')),
    updateDirectDelivery:(id,patch)=>Object.assign(f.records[id],patch),refreshCollaborationPeerEndpoints:async()=>[],
    collaborationDirectDeliveryControls:new Map(),collaborationDirectFailureNotices:new Map(),collaborationDirectPeerCircuits:new Map(),
    shouldPublishDirectDeliveryFailure:()=>false,selectDirectDeliveryError:require('../electron/collaboration-direct-peer.cjs').selectDirectDeliveryError,
    appendHostTimeline(){},notify(){},getHostServiceStatus(){}};
  bind(scope,'deliverDirectQueueRecord directDeliveryControl directDeliveryPeerKey openDirectDeliveryPeerCircuit clearDirectDeliveryPeerCircuit directDeliveryChannel');
  const result=await scope.deliverDirectQueueRecord({...record});
  assert.equal(result.retry,true);
  assert.equal(record.status,'retry_waiting');
  routes=[url];
  await assert.rejects(scope.deliverDirectQueueRecord({...record,bindingId:'other'}),/映射/);
  assert.equal(f.read('status').received.length,0);
  const sent=await scope.deliverDirectQueueRecord({...record});
  assert.ok(sent.ok);
  assert.equal(record.status,'delivered');
  assert.equal(record.receipt.manifestId,record.manifestId);
  assert.equal(f.read('status').received.length,2);
});
