'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process');
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function files(folder){return fs.readdirSync(folder,{recursive:true}).filter(name=>fs.statSync(path.join(folder,name)).isFile());}
function verifyEnglishInstallerPayload(installer,runtime){
 const cache=path.join(process.env.LOCALAPPDATA,'electron-builder/Cache/7zip@1.0.0');
 const sevenZip=fs.readdirSync(cache).map(name=>path.join(cache,name,'bin/7za.exe')).find(file=>fs.existsSync(file));
 if(!sevenZip)throw Error('Cached 7za.exe is required for non-executing payload verification');
 const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'english-installer-verify-'));
 function extract(archive,name){const folder=path.join(temporary,name);execFileSync(sevenZip,['x',archive,'-o'+folder,'-y'],{windowsHide:true,stdio:'pipe',maxBuffer:10e6});return folder;}
 const wrapper=extract(installer,'wrapper');let payload=wrapper;
 if(!fs.existsSync(path.join(payload,'resources/app.asar'))){const archives=files(wrapper).filter(name=>name.endsWith('.7z'));if(archives.length!==1)throw Error('Expected one embedded application archive');payload=extract(path.join(wrapper,archives[0]),'payload');}
 const expected=files(runtime).sort(),actual=files(payload).sort();
 if(JSON.stringify(expected)!==JSON.stringify(actual))throw Error('Installer payload file list differs from runtime-only staging');
 for(const name of expected)if(hash(path.join(runtime,name))!==hash(path.join(payload,name)))throw Error('Installer payload changed: '+name);
 return {exactRuntimePayloadMatch:true,files:expected.length,method:'extract-and-compare-every-runtime-file',installerExecuted:false,temporary};
}
module.exports={verifyEnglishInstallerPayload};
