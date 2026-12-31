'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const {uploadDomain,buildTargetUploadPath}=require('../electron/terminal-upload.cjs');
test('all manual and share entry points expose student raw and health without a duplicate education choice',()=>{
 const files=['src/CaptureInboxPanel.tsx','src/main.tsx','src/terminal-main.tsx','src/WindowsTeacherUpload.tsx','android-teacher-terminal/src/com/qxmatrix/eduteacher/MainActivity.java','android-tablet-terminal/src/com/qxmatrix/eduterminal/MainActivity.java'];
 for(const file of files){
  const text=read(file);
  assert.match(text,/健康档案原始资料库/,file);
  assert.doesNotMatch(text,/<option value="education">|targets\.add\(new UploadTarget[^\n]*" · Education"[^\n]*"education"/,file);
 }
 const terminal=read('src/terminal-main.tsx');
 assert.match(terminal,/domainIntent:'health'/);
 assert.match(terminal,/target\.domainIntent==='health'\?':health'/);
 assert.match(terminal,/className="student-target-picker"/);
 const teacher=read('src/WindowsTeacherUpload.tsx');
 assert.match(teacher,/<option value="student-health">/);
 assert.match(teacher,/project:/);
});
test('auto routes detectable health safely, retains explicit education for historical queues and preserves project scope',()=>{
 assert.equal(uploadDomain('体检报告.pdf',{domainIntent:'auto'}),'health');
 assert.equal(uploadDomain('普通课堂笔记.pdf',{domainIntent:'auto'}),'auto');
 assert.equal(uploadDomain('旧教育资料.wav',{domainIntent:'education'}),'education');
 assert.equal(uploadDomain('new.mp4',{sourceType:'auto_delivery',domainIntent:'auto'}),'unclassified');
 const raw={type:'student',id:'TEST',studentId:'TEST',domainIntent:'auto'};
 const health={...raw,domainIntent:'health'};
 assert.match(buildTargetUploadPath(raw,'notes.pdf'),/domainIntent=auto/);
 assert.match(buildTargetUploadPath(health,'notes.pdf'),/domainIntent=health/);
 assert.match(buildTargetUploadPath({type:'project',id:'P',studentId:'TEST'},'notes.pdf'),/api\/projects\/P\/materials/);
});
test('teacher 0.1.10 update code and APK naming are consistent',()=>{
 const m=read('android-teacher-terminal/AndroidManifest.xml');
 assert.match(m,/android:versionCode="11"/);assert.match(m,/android:versionName="0\.1\.10"/);
 const a=read('android-teacher-terminal/src/com/qxmatrix/eduteacher/MainActivity.java');
 assert.match(a,/VERSION_NAME = "0\.1\.10"/);assert.match(a,/VERSION_CODE = 11/);
 assert.match(a,/versionCode > MainActivity.VERSION_CODE/);
 assert.match(read('android-teacher-terminal/build.ps1'),/teacher-terminal-0\.1\.10/);
});
