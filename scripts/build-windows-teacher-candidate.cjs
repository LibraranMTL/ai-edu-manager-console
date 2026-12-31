'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {createRequire}=require('node:module'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),version=require('../windows-teacher-version.json');
const tag=process.argv[2];if(!tag||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(tag))throw Error('A candidate tag is required');
const output=path.join(root,'release/windows-teacher/candidates',tag);if(fs.existsSync(output))throw Error('Candidate output already exists');
const stage=fs.mkdtempSync(path.join(os.tmpdir(),'edu-teacher-candidate-'));
const esbuild=createRequire(fs.realpathSync(require.resolve('vite/package.json')))('esbuild');
const builder=require('electron-builder'),electronVersion=require('electron/package.json').version;
const copy=(from,to)=>{fs.mkdirSync(path.dirname(to),{recursive:true});fs.copyFileSync(from,to);};
const run=args=>execFileSync(process.execPath,args,{cwd:root,stdio:'inherit',windowsHide:true});
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
(async()=>{
 const sourceControl=require('./source-control-audit.cjs').createSourceControlAudit(root);
 run([path.join(path.dirname(require.resolve('vite/package.json')),'bin/vite.js'),'build','--config','vite.teacher.config.ts','--outDir',path.join(stage,'dist-teacher'),'--emptyOutDir']);
 for(const name of ['main','preload','mcp','tls','service','collection'])copy(path.join(root,'electron/windows-teacher-'+name+'.cjs'),path.join(stage,'electron/windows-teacher-'+name+'.cjs'));
 for(const name of ['windows-update-check.cjs','lan-discovery.cjs','terminal-upload.cjs','student-upload-receipt.cjs','ui-locale-shell.cjs'])copy(path.join(root,'electron',name),path.join(stage,'electron',name));
 for(const name of ['host-ui-localization.cjs','secondary-ui-en.json'])copy(path.join(root,'shared',name),path.join(stage,'shared',name));
 for(const name of ['windows-teacher-pair-code','windows-teacher-agent-install'])esbuild.buildSync({entryPoints:[path.join(root,'electron',name+'.cjs')],outfile:path.join(stage,'electron',name+'.cjs'),bundle:true,platform:'node',target:'node22',format:'cjs',nodePaths:[path.join(root,'node_modules')]});
 const srp=path.dirname(require.resolve('fast-srp-hap/package.json'));copy(path.join(srp,'LICENSE'),path.join(stage,'licenses/windows-teacher-pairing-license.txt'));
 for(const name of ['OFL.txt','NOTICE.txt'])copy(path.join(root,'src/assets/windows-teacher',name),path.join(stage,'licenses',name));
 copy(path.join(root,'public/brand/robogala.ico'),path.join(stage,'robogala.ico'));
 const artifact='AI-edu-manager-teacher-terminal-Windows-'+version.versionName+'-'+tag+'-Setup.exe';
 const config={appId:'com.qxmatrix.edumanager.windowsteacherterminal',productName:'AI Education Teacher Terminal',electronVersion,
   electronLanguages:['zh-CN','en-US'],directories:{output},files:['dist-teacher/**/*','electron/**/*','shared/**/*','package.json'],extraResources:[{from:'licenses',to:'licenses'}],
   win:{target:['nsis'],icon:'robogala.ico'},nsis:{oneClick:false,perMachine:false,allowToChangeInstallationDirectory:true,artifactName:artifact}};
 fs.writeFileSync(path.join(stage,'package.json'),JSON.stringify({name:'edu-manager-windows-teacher-terminal',private:true,author:version.copyrightOwner,description:'AI Education Manager Windows Teacher Terminal',version:version.versionName,main:'electron/windows-teacher-main.cjs',build:config}));
 const localElectron=process.env.EDU_ELECTRON_DIST;
 if(localElectron){if(!fs.statSync(localElectron).isFile()||path.basename(localElectron)!==`electron-v${electronVersion}-win32-x64.zip`)throw Error('Invalid local Electron archive');config.electronDist=localElectron;}
 await builder.build({projectDir:stage,targets:builder.Platform.WINDOWS.createTarget(['nsis'],builder.Arch.x64),config,publish:'never'});
 fs.writeFileSync(path.join(output,'build-audit.json'),JSON.stringify({schema:'edu-manager.windows-teacher-candidate.v1',version,tag,sourceControl,stagingRoot:stage,artifact,sha256:hash(path.join(output,artifact)),builtAt:new Date().toISOString()},null,2));
 console.log(JSON.stringify({artifact:path.join(output,artifact),sha256:hash(path.join(output,artifact))}));
})().catch(error=>{console.error(error);process.exitCode=1;});
