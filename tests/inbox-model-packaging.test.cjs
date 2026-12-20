'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {REQUIRED,auditLocalModelRuntime,verifyLocalModelRuntime}=require('../scripts/stage-local-model-runtime.cjs');
test('model runtime inventory rejects missing native libraries, changed files and extra files',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'model-runtime-audit-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const entries=REQUIRED.map(name=>{const file=path.join(root,name);fs.mkdirSync(path.dirname(file),{recursive:true});const data=Buffer.from(name);fs.writeFileSync(file,data);return {path:name,bytes:data.length,sha256:crypto.createHash('sha256').update(data).digest('hex')};});
 fs.writeFileSync(path.join(root,'manifest.json'),JSON.stringify({schema:'edu-manager.inbox-model-runtime.v1',entries}));
 assert.equal(auditLocalModelRuntime(root,root).files,7);const dll=path.join(root,REQUIRED[3]);fs.unlinkSync(dll);assert.throws(()=>auditLocalModelRuntime(root,root));
 fs.writeFileSync(dll,'corrupt');assert.throws(()=>auditLocalModelRuntime(root,root),/mismatch/);
 fs.writeFileSync(dll,REQUIRED[3]);fs.writeFileSync(path.join(root,'untracked.dll'),'x');assert.throws(()=>auditLocalModelRuntime(root,root),/Unexpected/);
});
test('native probe fails closed when a supposedly staged runtime cannot load',()=>{
 assert.throws(()=>verifyLocalModelRuntime(path.join(os.tmpdir(),'absent-model-runtime')),/probe failed/);
});
test('release builder stages, hashes and runs native inference in the actual packaged Electron',()=>{
 const script=fs.readFileSync(path.join(__dirname,'../scripts/build-windows-release.cjs'),'utf8');
 assert.match(script,/from: 'inbox-model-runtime', to: 'inbox-model-runtime'/);
 assert.match(script,/stageLocalModelRuntime\(stageRoot/);assert.match(script,/auditLocalModelRuntime\(path.join\(unpackedRoot/);
 assert.match(script,/verifyLocalModelRuntime\(path.join\(unpackedRoot[\s\S]*'AI Education Manager Console.exe'/);
});
