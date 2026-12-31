'use strict';
// node scripts/probe-host-idle.cjs NEW_RESULT_DIRECTORY [seconds] [packaged-host.exe]
const fs=require('node:fs'), path=require('node:path'), cp=require('node:child_process');
const root=path.resolve(__dirname,'..');
const seconds=Number(process.argv[3]||7200);
if(!process.argv[2]||!Number.isInteger(seconds)||seconds<30||seconds>86400)throw Error('Specify a new directory and 30..86400 seconds.');
const dir=path.resolve(process.argv[2]), user=path.join(dir,'profile');
const exe=process.argv[4]?path.resolve(process.argv[4]):require('electron');
if(!fs.statSync(exe).isFile())throw Error('Host executable missing');
fs.mkdirSync(dir);
const env={...process.env};
for(const key of ['USERPROFILE','HOME','APPDATA','LOCALAPPDATA','TEMP','TMP']){
  const folder=path.join(dir,key.toLowerCase());
  fs.mkdirSync(folder,{recursive:true});
  env[key]=folder;
}
delete env.ELECTRON_RUN_AS_NODE;
const args=[...(process.argv[4]?[]:[root]),'--qa-isolated','--user-data-dir='+user,'--qa-host-idle-seconds='+seconds,'--disable-background-networking'];
const trace=path.join(user,'diagnostics','startup-events.jsonl'),summary=path.join(dir,'result.json');
const log=fs.openSync(path.join(dir,'process.log'),'wx');
const started=Date.now(),child=cp.spawn(exe,args,{cwd:root,env,stdio:['ignore',log,log],windowsHide:true});
fs.closeSync(log);
fs.writeFileSync(path.join(dir,'run.json'),JSON.stringify({exe,pid:child.pid,started:new Date(started),seconds,trace},null,2));
let timedOut=false,failed='';
const timer=setTimeout(()=>{timedOut=true;child.kill();},(seconds+150)*1000);
child.once('error',err=>{failed=err.code||'launch_error';});
child.once('close',(code,signal)=>{
  clearTimeout(timer);
  const events=[];
  if(fs.existsSync(trace))for(const line of fs.readFileSync(trace,'utf8').split(/\r?\n/).filter(Boolean)){
    try{const row=JSON.parse(line);if(row.pid===child.pid)events.push(row);}catch{failed='malformed_telemetry';}
  }
  const samples=events.filter(e=>e.type==='qa_idle_sample');
  const errors=events.filter(e=>['uncaught_exception','unhandled_rejection','window_startup_failed','main_window_unresponsive','previous_run_incomplete','session_marker_unavailable','session_marker_unreadable'].includes(e.type)||
    (['child_process_gone','render_process_gone'].includes(e.type)&&e.reason!=='clean-exit'));
  const exit=events.find(e=>e.type==='host_exit');
  const result={seconds,code,signal,failed,timedOut,elapsedMs:Date.now()-started,pid:child.pid,exit,
    samples:samples.length,idleMs:samples.at(-1)?.idleMs,maxGapMs:Math.max(0,...samples.map(s=>s.intervalMs)),
    peakSampledRss:Math.max(0,...samples.map(s=>s.rssBytes)),issues:errors.map(e=>({type:e.type,reason:e.reason,exitCode:e.exitCode}))};
  result.passed=!failed&&!timedOut&&!errors.length&&code===0&&exit?.exitCode===0&&exit.reason==='qa_idle_complete'&&
    samples.length>=Math.ceil(seconds/30)&&result.idleMs>=seconds*1000-100&&result.maxGapMs<45000&&
    samples.every(s=>s.rendererAlive&&s.tasksReady&&s.projectsReady)&&!fs.existsSync(path.join(user,'diagnostics','host-session.json'));
  fs.writeFileSync(summary,JSON.stringify(result,null,2));
  console.log(JSON.stringify(result));
  process.exitCode=result.passed?0:1;
});
