'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),http=require('node:http');
const {fork}=require('node:child_process');
const {once}=require('node:events');
const {createHealthIntake,digest}=require('../electron/health-intake.cjs');
const {consultationManager}=require('../electron/health-consultation.cjs');
const {createCloudReportRuntime}=require('../electron/cloud-report-runtime.cjs');

test('G2 isolated cloud process, independent receiver keys, real HTTP lost response, crash restart and cancellation fence', {timeout:60000}, async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'expert-g2-process-'));
  const credential=crypto.randomUUID()+crypto.randomUUID();
  const sourceKeys=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1',publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}});
  let child,upstream,sequence=0,loss='',issued=0,proxy,health,source,receiver,other,sourceState;
  const send=(action,details={})=>new Promise((resolve,reject)=>{
    const id=++sequence,proc=child;
    const timeout=setTimeout(()=>{cleanup();reject(Error('test cloud RPC timeout'))},10000);
    const receive=message=>{if(message.id!==id)return;cleanup();message.error?reject(Error(message.error)):resolve(message.result)};
    const exited=()=>{cleanup();reject(Error('test cloud exited'))};
    function cleanup(){clearTimeout(timeout);proc.off('message',receive);proc.off('exit',exited)}
    proc.on('message',receive);proc.once('exit',exited);proc.send({id,action,...details});
  });
  async function start(first){
    child=fork(path.join(__dirname,'helpers','expert-g2-cloud.cjs'),[],{stdio:['ignore','ignore','ignore','ipc'],execArgv:[]});
    const data=await send('start',{dataDir:path.join(dir,'cloud'),credential,...first?{publicKey:sourceKeys.publicKey}:{}});
    upstream=data.port;return data;
  }
  async function crash(){
    const old=child;const exited=once(old,'exit');old.kill();await exited;child=null;
  }
  t.after(async()=>{
    source?.close();receiver?.close();other?.close();health?.close();
    if(proxy){proxy.closeAllConnections();await new Promise(resolve=>proxy.close(resolve))}
    if(child&&child.exitCode===null){
      const exited=once(child,'exit');
      try{await send('stop')}catch{child.kill()}
      await exited;
    }
    fs.rmSync(dir,{recursive:true,force:true});
  });
  const fixture=await start(true);
  proxy=http.createServer((req,res)=>{
    const isIssue=req.method==='POST'&&req.url==='/v2/expert/issue';
    const mode=isIssue?loss:'';if(isIssue)loss='';
    if(mode==='before'){req.resume();req.on('end',()=>res.destroy());return}
    if(isIssue)issued++;
    const outgoing=http.request({host:'127.0.0.1',port:upstream,path:req.url,method:req.method,headers:req.headers},incoming=>{
      if(mode==='after'){incoming.resume();incoming.on('end',()=>res.destroy());return}
      res.writeHead(incoming.statusCode,incoming.headers);incoming.pipe(res);
    });
    outgoing.on('error',()=>res.destroy());req.pipe(outgoing);
  });
  await new Promise(resolve=>proxy.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+proxy.address().port;
  const sid='G2-SYNTHETIC',host=path.join(dir,'host');fs.mkdirSync(host);
  sourceState={version:1,serverUrl:base,sourceDeviceId:fixture.source.deviceId,sourcePrivateKey:sourceKeys.privateKey,sourceToken:fixture.source.deviceToken,
    bindings:{[sid]:{sourceDeviceId:fixture.source.deviceId,cloudStudentId:fixture.studentId,enabled:true,serverVerifiedAt:1}}};
  fs.writeFileSync(path.join(host,'cloud-report-state.json'),JSON.stringify(sourceState));
  const openSource=()=>createCloudReportRuntime({dataDir:host,protect:x=>x,unprotect:x=>x,resolveReportDir:()=>'',resolveStudentProfile:()=>({displayName:'Synthetic'})});
  source=openSource();await source.load();
  const openReceiver=name=>createCloudReportRuntime({dataDir:path.join(dir,name),protect:x=>x,unprotect:x=>x,resolveReportDir:()=>''});
  receiver=openReceiver('receiver');other=openReceiver('other');
  const code=(await receiver.createPairing(base)).pairingCode,otherCode=(await other.createPairing(base)).pairingCode;
  const learning=()=>({published:true,kind:'stage',hash:digest('synthetic learning evidence'),summary:'Synthetic 17/20',period:{start:'2026-12-01',end:'2026-12-21'}});
  const openHealth=()=>createHealthIntake({root:path.join(host,'health'),studentById:id=>({id}),hostId:()=> 'g2-host',generation:()=> 'g2-generation',learning});
  health=openHealth();
  await health.submit({sid,actor:()=>({type:'admin'}),op:'sample',name:'sample.txt',bytes:Buffer.from('Student ID: '+sid+'\nRecord date: 2026-12-21\nHeight: 108.4 cm')});
  const newManager=()=>consultationManager({intake:health,cloud:async()=>source,learning,peekBinding:()=>source.getExpertConsultationDraft(sid).authorizationVersion});
  let m=newManager();
  async function prepare(pairingCode){
    const view=await m.snapshot(sid);
    return m.act(sid,'prepare',{type:'combined_report',revisionId:view.reports.find(r=>r.type==='combined_report').revisionId,code:pairingCode});
  }
  const p=await prepare(code);
  loss='after';
  await assert.rejects(m.act(sid,'issue',{operationId:p.operationId,selected:['combined_report'],consent:true}));
  assert.equal(issued,1);
  assert.deepEqual(await send('counts'),{snapshots:1,live:1,cancellations:0});
  assert.equal(health.history(sid)[0].pending,true);
  // Terminate only the disposable test cloud, then reopen its actual database.
  await crash();await start(false);
  source.close();health.close();source=openSource();await source.load();health=openHealth();m=newManager();
  assert.equal((await m.reconcile()).recovered,1);
  assert.equal(issued,1);
  const grant=(await receiver.expertReceived('list')).grants[0];
  const object={...grant.objects[0],grantId:grant.grantId,studentId:grant.studentId};
  assert.equal(digest(await receiver.expertReceived('download',object)),object.sha256);
  await assert.rejects(other.expertReceived('download',object));
  await assert.rejects(receiver.expertReceived('preview',{...object,revisionId:digest('another version')}));
  await m.act(sid,'revoke',{operationId:p.operationId});
  assert.equal((await receiver.expertReceived('list')).grants.length,0);
  await assert.rejects(receiver.expertReceived('download',object));
  const q=await prepare(otherCode);
  loss='before';
  await assert.rejects(m.act(sid,'issue',{operationId:q.operationId,selected:['combined_report'],consent:true}));
  assert.equal(issued,1);
  source.close();health.close();source=openSource();await source.load();health=openHealth();m=newManager();
  assert.equal((await m.reconcile()).revoked,1);
  assert.deepEqual(await send('counts'),{snapshots:1,live:0,cancellations:1});
  assert.equal(health.history(sid).find(x=>x.operationId===q.operationId).revoked,true);
  assert.equal((await other.expertReceived('list')).grants.length,0);
  t.diagnostic('Separate service process restarted; one actual issue, one cancelled operation, zero live disclosures.');
});

