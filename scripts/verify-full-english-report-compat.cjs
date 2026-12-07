'use strict';
// Reuse previously generated synthetic English reports; never regenerate them.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const option=name=>{const i=process.argv.indexOf(name);if(i<0)throw Error(name+' required');return path.resolve(process.argv[i+1])};
const candidate=option('--candidate'),profile=option('--profile'),{_electron}=require(option('--playwright-module'));
assert.equal(JSON.parse(fs.readFileSync(path.join(profile,'english-synthetic-qa.json'),'utf8')).synthetic,true);
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),indexPath=path.join(profile,'students.json'),indexHash=hash(indexPath);
const result={candidate,profile,startedAt:new Date().toISOString(),reports:[],errors:[]};let app;
(async()=>{try{
 app=await _electron.launch({executablePath:path.join(candidate,'AI Education Manager Console.exe'),args:['--qa-isolated','--user-data-dir='+profile],env:{...process.env,ELECTRON_RUN_AS_NODE:undefined,EDU_DISABLE_TASK_SCHEDULER:'1'},timeout:60000});
 const exportRoot=path.join(profile,'full-host-report-exports-20261207');fs.mkdirSync(exportRoot,{recursive:true});
 await app.evaluate(({app,shell},root)=>{const get=app.getPath.bind(app);app.getPath=name=>['documents','downloads','desktop'].includes(name)?root:get(name);shell.showItemInFolder=()=>{}},exportRoot);
 const page=await app.firstWindow();page.setDefaultTimeout(60000);page.on('pageerror',e=>result.errors.push(e.message));await page.waitForLoadState('domcontentloaded');
 await page.evaluate(async()=>{localStorage.setItem('edu-manager-launcher.language.v1','en');await window.hostUiLocalization.ready();await window.hostUiLocalization.setLocale('en')});await page.reload();
 await page.getByRole('heading',{name:'Your learning workspace',exact:true}).waitFor();
 const list=await page.evaluate(()=>window.hostLearningWorkflow.action({action:'students',uiLocale:'en'}));assert.equal(list.students.length,1);const student=list.students[0];assert.equal(student.id,'09da75c7-9acf-45ec-8441-36ede9fb2b38');
 await page.locator('#workflow-step-1 > label select').selectOption(student.id);
 for(const reportId of ['profile','changes','stage']){
  const report=await page.evaluate(([studentId,reportId])=>window.hostLearningWorkflow.action({action:'read',studentId,reportId,uiLocale:'en'}),[student.id,reportId]);assert.equal(report.status,'published');assert.match(report.content,/report_locale: en/);assert.doesNotMatch(report.content,/[\u3400-\u9fff]/u);
  await page.locator('#workflow-step-4 select').selectOption(reportId);await page.getByRole('button',{name:'Read report',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('#workflow-step-4 button').disabled);
  const exported=[];for(const format of ['markdown','pdf']){
   const output=await page.evaluate(input=>window.hostLearningWorkflow.action(input),{action:'export',studentId:student.id,reportId,format,uiLocale:'en'});assert.equal(output.ok,true,output.diagnostic||output.message);assert.ok(path.resolve(output.path).startsWith(path.resolve(exportRoot)+path.sep));
   if(format==='markdown')assert.equal(fs.readFileSync(output.path,'utf8'),report.content);
   exported.push({format,path:output.path,sha256:hash(output.path)});
  }
  result.reports.push({reportId,status:report.status,contentSha256:crypto.createHash('sha256').update(report.content).digest('hex'),exported});
 }
 assert.equal(hash(indexPath),indexHash,'Reading/exporting changed the synthetic student index');assert.deepEqual(result.errors,[]);result.passed=true;
}catch(error){result.passed=false;result.failure=String(error.stack||error);process.exitCode=1}finally{result.finishedAt=new Date().toISOString();fs.writeFileSync(path.join(profile,'full-host-report-compatibility.json'),JSON.stringify(result,null,2));if(app){let timer;await Promise.race([app.close(),new Promise(resolve=>{timer=setTimeout(()=>{app.process().kill();resolve()},10000)})]);clearTimeout(timer)}console.log(JSON.stringify({passed:result.passed,reports:result.reports.length,failure:result.failure,errors:result.errors}));}})();
