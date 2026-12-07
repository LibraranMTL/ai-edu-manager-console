'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto'),{createRequire}=require('module'),{spawnSync}=require('child_process');
const root=path.resolve(__dirname,'..'),deps=createRequire(path.join(root,'package.json')),builder=createRequire(deps.resolve('electron-builder')),asar=createRequire(builder.resolve('app-builder-lib'))('@electron/asar');
const source=path.join(process.env.LOCALAPPDATA,'AI-Education-Manager/recovery-stage/r8-teacher-r5-task-store'),original=path.join(source,'out/win-unpacked/resources/app.asar');
const expected='be5e469e3a178e090037102976ca1d68be79919128e2795855a0400c237259b5';
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');if(hash(original)!==expected)throw Error('r5 baseline changed');
const stage=path.join(process.env.LOCALAPPDATA,'AI-Education-Manager/recovery-stage/r8-teacher-r6-inbox-consistency'),output='D:/AI-Education-Manager/acceptance/inbox-consistency-20261203';fs.mkdirSync(stage,{recursive:true});fs.mkdirSync(output,{recursive:true});asar.extractAll(original,stage);
const replace=(s,a,b)=>{if(s.split(a).length!==2)throw Error('Patch not unique: '+a.slice(0,100));return s.replace(a,()=>b)};
let engine=fs.readFileSync(path.join(stage,'electron/smart-inbox.cjs'),'utf8');
engine=replace(engine,'if(!data.text.trim()||data.truncated||data.blocked)return review("正文提取未完成，未发送给Agent，已保留原件，等待提取服务恢复。","extraction_incomplete");',
 'if(!data.text.trim()||disposition.action==="recover")return review(`正文或会话采集不完整（${disposition.reason}），未发送给Agent，已保留原件，等待来源恢复。`,"extraction_incomplete");');
engine=replace(engine,'if(cleanup.enabled()&&conversation.kind==="internal_task"&&source.automatic&&triageEnabled', 'if(cleanup.enabled()&&disposition.action==="recycle"&&conversation.kind==="internal_task"&&source.automatic&&triageEnabled');
const ignore='if(ruleMatch.status==="matched"&&ruleMatch.action==="ignore"&&!conversation.studentConflict)';
engine=replace(engine,ignore,`if(ruleMatch.status==='matched'&&ruleMatch.action==='ignore'&&disposition.action!=='recycle'){
 await auditRule('ignore_blocked_content',item,ruleMatch);item=await save('items',{...item,ruleBypasses:[...(item.ruleBypasses||[]),{ruleId:ruleMatch.hit.rule.id,reason:'忽略规则未通过完整内容判别，继续分类，保留原件。'}]});}
 if(ruleMatch.status==='matched'&&ruleMatch.action==='ignore'&&disposition.action==='recycle'&&!conversation.studentConflict)`);
const a=engine.indexOf('async recoveryCandidates('),b=engine.indexOf('init,bootstrap,syncConversationRouting,',a);if(a<0||b<0)throw Error('Recovery methods missing');
engine=engine.slice(0,a)+fs.readFileSync(path.join(root,'electron/inbox-recovery-engine-methods.txt'),'utf8')+engine.slice(b);
const preview='if(!data.text||data.truncated)return';engine=replace(engine,preview,'if(disposition.action==="recover")return{...base,suggestedAction:"wait",fingerprint:data.fingerprint,reason:`来源或提取不完整（${disposition.reason}），保留原件，等待恢复。`};'+preview);
engine=replace(engine,'if(match.status==="matched")return{...base,eligible:true,fingerprint:data.fingerprint,suggestedAction:match.action,', 'if(match.status==="matched"&&(match.action!=="ignore"||disposition.action==="recycle"))return{...base,eligible:true,fingerprint:data.fingerprint,suggestedAction:match.action,');
fs.writeFileSync(path.join(stage,'electron/smart-inbox.cjs'),engine);
for(const name of ['smart-inbox-content.cjs','task-page-query.cjs'])fs.copyFileSync(path.join(root,'electron',name),path.join(stage,'electron',name));
const mainPath=path.join(stage,'electron/main.cjs');let main=fs.readFileSync(mainPath,'utf8');
const sourceMain=fs.readFileSync(path.join(root,'electron/main.cjs'),'utf8'),start=sourceMain.indexOf('var taskPageQueryRuntime;'),end=sourceMain.indexOf('async function getTaskPageUnbounded',start);
main=replace(main,'async function getTaskPage(query={},op="list")',sourceMain.slice(start,end)+'async function getTaskPageUnbounded(query={},op="list")');fs.writeFileSync(mainPath,main);
main=replace(main,'await smartInboxHostRuntime.engine.tick()})}return smartInboxReady', 'if(!localReviewSwitch)setImmediate(()=>{void smartInboxHostRuntime.engine.tick().catch(error=>console.warn("资料启动处理等待：",error.message))})})}return smartInboxReady');fs.writeFileSync(mainPath,main);
const pkg=JSON.parse(fs.readFileSync(path.join(source,'package.json'))),artifactName='AI-edu-manager-console-Windows-0.24.6-r8-teacher-r6-inbox-consistency.exe';pkg.build.win.artifactName=artifactName;pkg.build.directories.output='out';
for(const name of ['material-pdf-runtime','inbox-model-runtime'])fs.cpSync(path.join(source,'out/win-unpacked/resources',name),path.join(stage,name),{recursive:true});fs.mkdirSync(path.join(stage,'public/brand'),{recursive:true});fs.copyFileSync(path.join(source,'public/brand/robogala.ico'),path.join(stage,'public/brand/robogala.ico'));fs.writeFileSync(path.join(stage,'package.json'),JSON.stringify(pkg,null,2));
for(const f of ['main.cjs','smart-inbox.cjs','smart-inbox-content.cjs','task-page-query.cjs']){const r=spawnSync(process.execPath,['--check',path.join(stage,'electron',f)],{stdio:'inherit'});if(r.status!==0)process.exit(r.status||1);}
fs.writeFileSync(path.join(output,'stage.json'),JSON.stringify({stage,sourceRoot:root,baselineSHA256:expected},null,2));if(process.argv.includes('--prepare-only')){console.log(stage);process.exit(0);}
const cli=path.join(path.dirname(deps.resolve('electron-builder/package.json')),'cli.js'),built=spawnSync(process.execPath,[cli,'--projectDir',stage,'--win','portable','--x64'],{cwd:root,stdio:'inherit',env:{...process.env,CSC_IDENTITY_AUTO_DISCOVERY:'false'}});if(built.status!==0)process.exit(built.status||1);
const next=path.join(stage,'out/win-unpacked/resources/app.asar'),allowed=new Set(['electron/main.cjs','electron/smart-inbox.cjs','electron/smart-inbox-content.cjs']),changed=[],added=[];
const members=f=>asar.listPackage(f).map(n=>n.replace(/^[\\/]/,'').replaceAll('\\','/')).filter(n=>!asar.statFile(f,path.normalize(n)).files),before=members(original),after=members(next);
for(const n of before){if(!after.includes(n))throw Error('Removed package file '+n);if(!asar.extractFile(original,path.normalize(n)).equals(asar.extractFile(next,path.normalize(n)))){if(!allowed.has(n))throw Error('Unrelated file changed: '+n);changed.push(n);}}
for(const n of after)if(!before.includes(n)){if(n!=='electron/task-page-query.cjs')throw Error('Unexpected file '+n);added.push(n);}
for(const n of [...changed,...added])if(!asar.extractFile(next,path.normalize(n)).equals(fs.readFileSync(path.join(stage,n))))throw Error('Package mismatch '+n);
const artifact=path.join(output,artifactName);fs.copyFileSync(path.join(stage,'out',artifactName),artifact);fs.writeFileSync(path.join(output,'build-audit.json'),JSON.stringify({baselineSHA256:expected,changed,added,artifact,sha256:hash(artifact),asarSHA256:hash(next),stage,sourceRoot:root},null,2));console.log(artifact);
