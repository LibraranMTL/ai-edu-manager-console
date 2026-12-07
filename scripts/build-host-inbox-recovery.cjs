'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto'),{createRequire}=require('module'),{spawnSync}=require('child_process');
const root=path.resolve(__dirname,'..'),deps=createRequire('D:/AI-Education-Manager/src/windows-teacher-r8/package.json'),builder=createRequire(deps.resolve('electron-builder')),asar=createRequire(builder.resolve('app-builder-lib'))('@electron/asar');
const source=path.join(process.env.LOCALAPPDATA,'edu-teacher-build-7Qz5GC/host'),original=path.join(source,'out/win-unpacked/resources/app.asar');
const expected='6f682977025d3d25fe16500e185475a58be690ee2d9e9229d47403476e109b46';const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');if(hash(original)!==expected)throw Error('教师兼容主机基线变化');
const stage=path.join(process.env.LOCALAPPDATA,'AI-Education-Manager/recovery-stage/r8-teacher-r4-inbox-recovery'),output='D:/AI-Education-Manager/acceptance/host-inbox-recovery-candidate-20261202';fs.mkdirSync(stage,{recursive:true});fs.mkdirSync(output,{recursive:true});
// Always start from the verified teacher-compatible package, never from old teacher-tree host sources.
asar.extractAll(original,stage);
const replace=(s,from,to)=>{if(s.split(from).length!==2)throw Error('封包扩展位置不唯一：'+from.slice(0,70));return s.replace(from,()=>to);};
let engine=fs.readFileSync(path.join(stage,'electron/smart-inbox.cjs'),'utf8');engine=replace(engine,'return{init,bootstrap,syncConversationRouting,','return{'+fs.readFileSync(path.join(root,'electron/inbox-recovery-engine-methods.txt'),'utf8')+'init,bootstrap,syncConversationRouting,');fs.writeFileSync(path.join(stage,'electron/smart-inbox.cjs'),engine);
engine=replace(engine,'const inScope=item=>item.sourceId===id','const inScope=item=>!item.technicalRecovery?.deliveryVerified&&item.sourceId===id');
engine=replace(engine,'function batchMayRun(item){return!item.automationBatchId||batches.get(item.automationBatchId)?.status!=="paused"}', 'function batchMayRun(item){return !item.technicalRecovery?.deliveryVerified&&(!item.automationBatchId||batches.get(item.automationBatchId)?.status!=="paused")}');
engine=replace(engine,'async function analyze(item,source,remainingBytes,options){try{','async function analyze(item,source,remainingBytes,options){if(item.technicalRecovery?.deliveryVerified)return{deferred:true,textBytes:0};try{');fs.writeFileSync(path.join(stage,'electron/smart-inbox.cjs'),engine);
let main=fs.readFileSync(path.join(stage,'electron/main.cjs'),'utf8');main=replace(main,'if(action==="sources")data=', "if(action==='recoveryPreview')data=await engine.recoveryPreview(input);else if(action==='recoverSelected')data=await engine.recoverSelected(input);else if(action==='sources')data=");
main=replace(main,'readConversationDeliveries(context.student).deliveries.find(d=>d.assetId===JSON.parse(item.locator).assetId&&d.targetType===item.target.type&&String(d.targetId)===String(item.target.id||item.target.studentId))', 'inboxRecoveryLibrary.matchConversationReceipt(item,readConversationDeliveries(context.student).deliveries)');
const start=main.indexOf('const model=smartInboxHostRuntime.localModel;',main.indexOf('async function runScopedInboxReview()'));
const end=main.indexOf('await taskStoreGuard.flush();',start);if(start<0||end<0)throw Error('定向入口缺失');
main=main.slice(0,start)+`    if(request.mode==='technical_recovery') {
      for(const row of request.items){const current=await engine.detail(row.id);if(current.revision!==row.revision||current.studentId!==row.studentId||current.fingerprint?.sha256!==row.sha256)throw Error('定向清单版本已变化');}
      const preview=await engine.recoveryPreview({itemIds:request.items.map(x=>x.id)});
      report.preview=preview;
      report.results=request.apply===true ? (await engine.recoverSelected({previewId:preview.previewId,itemIds:request.items.map(x=>x.id)})).results : preview.results;
    } else {
      const model=smartInboxHostRuntime.localModel, status=await model.ensure();
      if(status.phase!=='ready')throw Error(status.failure||'本机模型尚未就绪');
      report.results=await engine.reviewLocalItems(localReviewSelection);
    }
`+main.slice(end);
main+='\n'+fs.readFileSync(path.join(root,'electron/inbox-recovery-host-wiring.txt'),'utf8');fs.writeFileSync(path.join(stage,'electron/main.cjs'),main);
fs.copyFileSync(path.join(root,'electron/inbox-technical-recovery.cjs'),path.join(stage,'electron/inbox-technical-recovery.cjs'));
fs.copyFileSync(path.join(root,'electron/inbox-recovery-ui.js'),path.join(stage,'dist/inbox-recovery-ui.js'));const index=path.join(stage,'dist/index.html');fs.writeFileSync(index,replace(fs.readFileSync(index,'utf8'),'</head>','<script defer src="./inbox-recovery-ui.js"></script></head>'));
const pkg=JSON.parse(fs.readFileSync(path.join(source,'package.json')));pkg.build.win.artifactName='AI-edu-manager-console-Windows-0.24.6-r8-teacher-r4-inbox-recovery.exe';pkg.build.directories.output='out';
for(const name of ['material-pdf-runtime','inbox-model-runtime'])fs.cpSync(path.join(source,'out/win-unpacked/resources',name),path.join(stage,name),{recursive:true});
fs.mkdirSync(path.join(stage,'public/brand'),{recursive:true});fs.copyFileSync(path.join(process.env.LOCALAPPDATA,'AI-Education-Manager/release-stage/0.24.6-local-routing-r8-recovery/public/brand/robogala.ico'),path.join(stage,'public/brand/robogala.ico'));fs.writeFileSync(path.join(stage,'package.json'),JSON.stringify(pkg,null,2));
for(const f of ['electron/main.cjs','electron/smart-inbox.cjs','electron/inbox-technical-recovery.cjs']){const r=spawnSync(process.execPath,['--check',path.join(stage,f)],{stdio:'inherit'});if(r.status!==0)process.exit(r.status);}
fs.writeFileSync(path.join(output,'stage.json'),JSON.stringify({stage,baselineSHA256:expected,sourceRoot:root},null,2));
if(process.argv.includes('--prepare-only')){console.log(stage);process.exit(0);}
const sourceFiles=['electron/inbox-technical-recovery.cjs','electron/inbox-recovery-engine-methods.txt','electron/inbox-recovery-host-wiring.txt','electron/inbox-recovery-ui.js'];
const sourceHashes=Object.fromEntries(sourceFiles.map(f=>[f,hash(path.join(root,f))]));
const cli=path.join(path.dirname(deps.resolve('electron-builder/package.json')),'cli.js');const result=spawnSync(process.execPath,[cli,'--projectDir',stage,'--win','portable','--x64'],{cwd:root,stdio:'inherit',env:{...process.env,CSC_IDENTITY_AUTO_DISCOVERY:'false'}});if(result.status!==0)process.exit(result.status||1);
const next=path.join(stage,'out/win-unpacked/resources/app.asar'),allowed=new Set(['electron/main.cjs','electron/smart-inbox.cjs','dist/index.html']);let changed=[],added=[];
for(const n of asar.listPackage(original).map(n=>n.replace(/^[\\/]/,'')).filter(n=>!asar.statFile(original,n).files)){if(!asar.extractFile(original,n).equals(asar.extractFile(next,n))){if(!allowed.has(n.replaceAll('\\','/')))throw Error('基线外修改：'+n);changed.push(n);}}
const originalNames=new Set(asar.listPackage(original).map(n=>n.replace(/^[\\/]/,'').replaceAll('\\','/')));
const permitted=new Set(['electron/inbox-technical-recovery.cjs','dist/inbox-recovery-ui.js']);
for(const n of asar.listPackage(next).map(n=>n.replace(/^[\\/]/,'')).filter(n=>!asar.statFile(next,n).files))if(!originalNames.has(n.replaceAll('\\','/'))){if(!permitted.has(n.replaceAll('\\','/')))throw Error('未知新增文件：'+n);added.push(n);}
for(const [f,h]of Object.entries(sourceHashes))if(hash(path.join(root,f))!==h)throw Error('构建期间源码变化：'+f);
for(const f of ['electron/main.cjs','electron/smart-inbox.cjs','electron/inbox-technical-recovery.cjs','dist/inbox-recovery-ui.js'])if(!asar.extractFile(next,f).equals(fs.readFileSync(path.join(stage,f))))throw Error('包内文件与构建源码不一致：'+f);
const artifact=path.join(output,pkg.build.win.artifactName);fs.copyFileSync(path.join(stage,'out',pkg.build.win.artifactName),artifact);fs.writeFileSync(path.join(output,'build-audit.json'),JSON.stringify({baselineSHA256:expected,changed,added,sourceHashes,artifact,sha256:hash(artifact),asarSHA256:hash(next),sourceRoot:root,stage},null,2));console.log(artifact);
