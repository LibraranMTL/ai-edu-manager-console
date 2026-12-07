'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto'),{createRequire}=require('module'),{spawnSync}=require('child_process');
const root=path.resolve(__dirname,'..'),deps=createRequire(path.join(root,'package.json')),builder=createRequire(deps.resolve('electron-builder')),asar=createRequire(builder.resolve('app-builder-lib'))('@electron/asar');
const source=path.join(process.env.LOCALAPPDATA,'AI-Education-Manager/recovery-stage/r8-teacher-r4-inbox-recovery');
const original=path.join(source,'out/win-unpacked/resources/app.asar'),expected='115a16428cd17fddca219fbc21f07b6994fcd023839922861311139720310fa3';
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');if(hash(original)!==expected)throw Error('r4 恢复候选基线哈希不符');
const stage=path.join(process.env.LOCALAPPDATA,'AI-Education-Manager/recovery-stage/r8-teacher-r5-task-store'),output='D:/AI-Education-Manager/acceptance/task-store-recovery-20261203';fs.mkdirSync(stage,{recursive:true});fs.mkdirSync(output,{recursive:true});asar.extractAll(original,stage);
const files=['task-store-service.cjs','task-sql-store.cjs','task-store-writer.cjs','task-io-worker.cjs','agent-authorization-detection.cjs'];
for(const name of files)fs.copyFileSync(path.join(root,'electron',name),path.join(stage,'electron',name));
const replace=(s,from,to)=>{if(s.split(from).length!==2)throw Error('封包扩展位置不唯一：'+from);return s.replace(from,()=>to);};
const mainFile=path.join(stage,'electron/main.cjs');let main=fs.readFileSync(mainFile,'utf8');
main=replace(main,'readStore:readTaskStore,writeStore:writeTaskStoreDurably,now:taskNow','readStore:readTaskStore,writeStore:writeTaskStoreDurably,persistCircuit:update=>taskStoreGuard.updateCircuit("codex",update),now:taskNow');
const start=main.indexOf('engine=await getSmartInbox();',main.indexOf('async function runScopedInboxReview()')),end=main.indexOf('await taskStoreGuard.flush();',start);if(start<0||end<0)throw Error('定向检查入口不存在');
main=main.slice(0,start)+`if(request.mode==='task_storage_check'){
  await taskStoreGuard.flush();report.results=[];report.taskStorage={ready:taskStoreGuard.ready(),fault:taskStoreGuard.status(),revision:taskStoreGuard.revision(),durableRevision:taskStoreGuard.durableRevision(),taskCount:taskStoreGuard.read(taskStorePath()).value.tasks.length};
}else{`+main.slice(start,end)+'}\n'+main.slice(end);fs.writeFileSync(mainFile,main);
const pkg=JSON.parse(fs.readFileSync(path.join(source,'package.json'))),artifactName='AI-edu-manager-console-Windows-0.24.6-r8-teacher-r5-task-store.exe';pkg.build.win.artifactName=artifactName;pkg.build.directories.output='out';
for(const name of ['material-pdf-runtime','inbox-model-runtime'])fs.cpSync(path.join(source,'out/win-unpacked/resources',name),path.join(stage,name),{recursive:true});fs.mkdirSync(path.join(stage,'public/brand'),{recursive:true});fs.copyFileSync(path.join(source,'public/brand/robogala.ico'),path.join(stage,'public/brand/robogala.ico'));fs.writeFileSync(path.join(stage,'package.json'),JSON.stringify(pkg,null,2));
for(const name of ['main.cjs',...files]){const result=spawnSync(process.execPath,['--check',path.join(stage,'electron',name)],{stdio:'inherit'});if(result.status!==0)process.exit(result.status||1);}
fs.writeFileSync(path.join(output,'stage.json'),JSON.stringify({stage,sourceRoot:root,baselineSHA256:expected},null,2));if(process.argv.includes('--prepare-only')){console.log(stage);process.exit(0);}
const hashes=Object.fromEntries(files.map(n=>[n,hash(path.join(root,'electron',n))]));
const cli=path.join(path.dirname(deps.resolve('electron-builder/package.json')),'cli.js'),built=spawnSync(process.execPath,[cli,'--projectDir',stage,'--win','portable','--x64'],{cwd:root,stdio:'inherit',env:{...process.env,CSC_IDENTITY_AUTO_DISCOVERY:'false'}});if(built.status!==0)process.exit(built.status||1);
const next=path.join(stage,'out/win-unpacked/resources/app.asar'),allowed=new Set(['electron/main.cjs',...files.map(n=>'electron/'+n)]),changed=[];
const members=f=>asar.listPackage(f).map(n=>n.replace(/^[\\/]/,'').replaceAll('\\','/')).filter(n=>!asar.statFile(f,path.normalize(n)).files);
const before=members(original),after=members(next);if(JSON.stringify(before)!==JSON.stringify(after))throw Error('封包文件清单变化');
for(const n of before){if(!asar.extractFile(original,path.normalize(n)).equals(asar.extractFile(next,path.normalize(n)))){if(!allowed.has(n))throw Error('无关封包文件变化：'+n);changed.push(n);}}
for(const[n,h]of Object.entries(hashes)){if(hash(path.join(root,'electron',n))!==h||!asar.extractFile(next,path.join('electron',n)).equals(fs.readFileSync(path.join(root,'electron',n))))throw Error('源码或封包不一致：'+n);}
const artifact=path.join(output,artifactName);fs.copyFileSync(path.join(stage,'out',artifactName),artifact);fs.writeFileSync(path.join(output,'build-audit.json'),JSON.stringify({baselineSHA256:expected,sourceHashes:hashes,changed,artifact,sha256:hash(artifact),asarSHA256:hash(next),stage,sourceRoot:root},null,2));console.log(artifact);
