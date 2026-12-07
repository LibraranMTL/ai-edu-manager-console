'use strict';
// Resume artifact verification/copy after an in-use portable wrapper prevented
// replacing the old file. This never rebuilds or changes the running package.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),{createRequire}=require('module');
const root=path.resolve(__dirname,'..'),deps=createRequire(path.join(root,'package.json')),builder=createRequire(deps.resolve('electron-builder')),asar=createRequire(builder.resolve('app-builder-lib'))('@electron/asar');
const output='D:/AI-Education-Manager/acceptance/inbox-continuation-20261203',config=JSON.parse(fs.readFileSync(path.join(output,'stage.json'),'utf8'));
const original=path.join(process.env.LOCALAPPDATA,'AI-Education-Manager/recovery-stage/r8-teacher-r6-inbox-consistency/out/win-unpacked/resources/app.asar'),next=path.join(config.stage,'out/win-unpacked/resources/app.asar');
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');if(hash(original)!==config.baselineSHA256)throw Error('Baseline changed');
const members=f=>asar.listPackage(f).map(n=>n.replace(/^[\\/]/,'').replaceAll('\\','/')).filter(n=>!asar.statFile(f,path.normalize(n)).files),before=members(original),after=members(next),changed=[],added=[];
for(const n of before){if(!after.includes(n))throw Error('Unexpected removal '+n);if(!asar.extractFile(original,path.normalize(n)).equals(asar.extractFile(next,path.normalize(n)))){if(!config.changedExpected.includes(n))throw Error('Unexpected change '+n);changed.push(n);}}
for(const n of after)if(!before.includes(n)){if(!config.addedExpected.includes(n))throw Error('Unexpected addition '+n);added.push(n);}
for(const n of [...changed,...added])if(!asar.extractFile(next,path.normalize(n)).equals(fs.readFileSync(path.join(config.stage,n))))throw Error('Package mismatch '+n);
const input=path.join(config.stage,'out/AI-edu-manager-console-Windows-0.24.6-r8-teacher-r7-capture-scope.exe'),artifact=path.join(output,'AI-edu-manager-console-Windows-0.24.6-r8-teacher-r7-capture-scope-final.exe');fs.copyFileSync(input,artifact);
fs.writeFileSync(path.join(output,'build-audit.json'),JSON.stringify({baselineSHA256:config.baselineSHA256,changed,added,artifact,sha256:hash(artifact),asarSHA256:hash(next),stage:config.stage,sourceRoot:root,previousCandidateRetained:true},null,2));console.log(artifact);
