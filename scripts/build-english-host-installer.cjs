'use strict';
// Candidate packaging only; it neither installs nor publishes the application.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),os=require('node:os');
const {installerConfig}=require('./build-windows-installer.cjs');
const {isWindowsRuntimeMember}=require('./lib/windows-runtime-envelope.cjs');
const {verifyEnglishInstallerPayload}=require('./lib/verify-english-installer-payload.cjs');
const option=name=>{const i=process.argv.indexOf(name);if(i<0)throw Error(name+' required');return path.resolve(process.argv[i+1])};
const root=path.resolve(__dirname,'..'),runtime=option('--runtime'),acceptance=option('--acceptance'),output=option('--output');
if(output===runtime||output.startsWith(runtime+path.sep)||runtime.startsWith(output+path.sep)||fs.existsSync(output))throw Error('Fresh, independent installer output required');
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function treeHashes(folder){const result={};for(const name of fs.readdirSync(folder,{recursive:true})){const file=path.join(folder,name);if(fs.statSync(file).isFile())result[name]=hash(file)}return result;}
(async()=>{
 const build=JSON.parse(fs.readFileSync(path.join(runtime,'english-host-build.json'),'utf8')),ui=JSON.parse(fs.readFileSync(acceptance,'utf8'));
 if(!build.fullHostEnglish||build.sourceDirty||!Array.isArray(build.localizationAudit?.errors)||build.localizationAudit.errors.length||build.defaultUiLocale!=='en')throw Error('A clean, fully audited English host runtime is required');
 const archive=path.join(runtime,'resources/app.asar');if(hash(archive)!==build.archiveSha256)throw Error('Runtime hash changed');
 if(!ui.accepted||path.resolve(ui.candidate)!==runtime||ui.archiveSha256!==build.archiveSha256||ui.errors?.length||ui.uiLabelFailures?.length)throw Error('UI acceptance does not match this runtime');
 if(!ui.steps.some(s=>s.step==='Cold start 3 rejects stale renderer cache'))throw Error('Historical student index acceptance missing');
 const version=require('../package.json').version,before=treeHashes(runtime);
 const staging=fs.mkdtempSync(path.join(os.tmpdir(),'english-host-installer-runtime-'));
 fs.cpSync(runtime,staging,{recursive:true,filter:file=>isWindowsRuntimeMember(path.relative(runtime,file))});
 const config=installerConfig(version,output,path.join(root,'public/brand/robogala.ico'),build.label,'en');
 config.nsis.include=path.join(root,'scripts/english-host-candidate.nsh');
 const {build:packageInstaller,Platform,Arch}=require('electron-builder');
 await packageInstaller({projectDir:root,prepackaged:staging,targets:Platform.WINDOWS.createTarget(['nsis'],Arch.x64),config,publish:'never'});
 for(const [name,digest]of Object.entries(treeHashes(staging)))if(before[name]!==digest)throw Error('Installer staging differs from the accepted runtime: '+name);
 const after=treeHashes(runtime);for(const [name,digest]of Object.entries(before))if(after[name]!==digest)throw Error('Accepted runtime modified by installer packaging: '+name);
 const installers=fs.readdirSync(output).filter(name=>name.endsWith('-Setup.exe'));if(installers.length!==1)throw Error('Expected one candidate setup executable');
 const file=path.join(output,installers[0]),payloadVerification=verifyEnglishInstallerPayload(file,staging),audit={status:'local-English-host-installer-candidate',installed:false,published:false,version,label:build.label,runtimeAsarSha256:build.archiveSha256,sourceCommit:build.sourceCommit,uiAcceptance:acceptance,installer:{path:file,sha256:hash(file),bytes:fs.statSync(file).size},runtimeUnchanged:true,installerLanguage:'en-US',requiresExplicitConfirmation:true,defaultConfirmation:'No',runtimeStaging:staging,payloadVerification};
 fs.writeFileSync(path.join(output,'english-installer-audit.json'),JSON.stringify(audit,null,2)+'\n');console.log(JSON.stringify(audit,null,2));
})().catch(error=>{console.error(error);process.exitCode=1});
