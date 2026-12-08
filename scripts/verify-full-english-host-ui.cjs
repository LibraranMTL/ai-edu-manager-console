'use strict';
// Native, isolated Windows acceptance. All writes use a synthetic QA profile.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const option=name=>{const i=process.argv.indexOf(name);if(i<0)throw Error(name+' required');return path.resolve(process.argv[i+1])};
const candidate=option('--candidate'),profile=option('--profile'),{_electron}=require(option('--playwright-module'));
const production=path.join(process.env.APPDATA,'edu-manager-launcher');
if(profile===production||profile.startsWith(production+path.sep)||profile===candidate||profile.startsWith(candidate+path.sep))throw Error('Independent QA profile required');
if(fs.existsSync(profile)&&!fs.existsSync(path.join(profile,'english-synthetic-qa.json')))throw Error('Refusing an unmarked existing profile');
fs.mkdirSync(profile,{recursive:true});fs.writeFileSync(path.join(profile,'english-synthetic-qa.json'),JSON.stringify({synthetic:true}));
const stored=JSON.parse(fs.readFileSync(path.join(production,'settings.json'),'utf8'));
fs.writeFileSync(path.join(profile,'settings.json'),JSON.stringify({license:stored.license,...(process.argv.includes('--assert-default-english')?{}:{uiLocale:'en'}),taskAutomationEnabled:false,usageMode:'host',captureVisionConsent:{enabled:false},licenseActivationAutoResumeDisabled:true}));
fs.copyFileSync(path.join(production,'host-identity.json'),path.join(profile,'host-identity.json'));
const build=JSON.parse(fs.readFileSync(path.join(candidate,'english-host-build.json'),'utf8'));
const findings={candidate,profile,archiveSha256:build.archiveSha256,startedAt:new Date().toISOString(),steps:[],screens:[],errors:[],chinese:[],uiLabelFailures:[]};let app;
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
(async()=>{try{
 app=await _electron.launch({executablePath:path.join(candidate,'AI Education Manager Console.exe'),args:['--qa-isolated','--user-data-dir='+profile],env:{...process.env,ELECTRON_RUN_AS_NODE:undefined,EDU_DISABLE_TASK_SCHEDULER:'1'},timeout:60000});
 app.process().stderr.on('data',chunk=>{const text=chunk.toString();if(/Unable to load preload|Uncaught|ReferenceError/.test(text))findings.errors.push(text.slice(-1200))});
 await app.evaluate(({app,shell},root)=>{const get=app.getPath.bind(app);app.getPath=name=>['documents','downloads','desktop'].includes(name)?root:get(name);shell.showItemInFolder=()=>{}},profile);
 let page=await app.firstWindow();page.setDefaultTimeout(60000);page.on('pageerror',e=>findings.errors.push(e.message));
 await page.waitForLoadState('domcontentloaded');
 if(process.argv.includes('--assert-default-english')){
  await page.getByRole('heading',{name:'Your learning workspace',exact:true}).waitFor();
  findings.steps.push({step:'Fresh English candidate defaults to English without a stored UI preference',ok:true});
 }
 await page.evaluate(async()=>{localStorage.setItem('edu-manager-launcher.language.v1','en');await window.hostUiLocalization.ready();await window.hostUiLocalization.setLocale('en')});await page.reload();
 await page.getByRole('heading',{name:'Your learning workspace',exact:true}).waitFor();
 const readWorkflow=async input=>{let r;for(let i=0;i<60;i++){const raw=await page.evaluate(input=>window.hostLearningWorkflow.action(input),input);r=typeof raw==='string'?JSON.parse(raw):raw;if(!['archive_busy','business_initializing','startup_initializing'].includes(r.code))return r;await page.waitForTimeout(250)}return r};
 let license=await readWorkflow({action:'license',uiLocale:'en'});assert.equal(license.licenseActive,true,'Real machine license must validate in the QA environment');
 let list=await readWorkflow({action:'students',uiLocale:'en'});
 let student=list.students?.find(s=>s.name==='确认删除');
 if(!student){const result=await page.evaluate(()=>window.hostLearningWorkflow.action({action:'create',name:'确认删除',grade:'八年级',school:'合成验收学校',learningLanguage:'zh-CN',reportLocale:'zh-CN',requestId:'full-english-chinese-qa-20261207',uiLocale:'en'}));assert.equal(result.ok,true,result.diagnostic||result.message);student=result.student;}
 findings.studentId=student.id;
 await page.reload();await page.getByRole('button',{name:'Full workspace',exact:true}).click();
 async function checkShellLayout(locale){
  const previous=page.viewportSize();await page.setViewportSize({width:1194,height:597});
  const layout=await page.evaluate(()=>{const rect=selector=>{const r=document.querySelector(selector).getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height}};return{sidebar:rect('.sidebar'),workspace:rect('.workspace'),launcherPosition:getComputedStyle(document.querySelector('.workflow-launch')).position}});
  assert.equal(layout.launcherPosition,'fixed','Learning workflow entry entered the shell grid');
  assert.ok(Math.abs(layout.sidebar.x)<2,`${locale} sidebar shifted right: ${layout.sidebar.x}`);
  assert.ok(Math.abs(layout.workspace.x-layout.sidebar.width)<2,`${locale} workspace is outside the second column`);
  assert.ok(Math.abs(layout.workspace.y-layout.sidebar.y)<2,`${locale} workspace dropped below the sidebar`);
  if(previous)await page.setViewportSize(previous);else await page.setViewportSize({width:1280,height:820});
  findings.steps.push({step:`${locale} expanded shell at 1194px CSS viewport`,ok:true,layout});
 }
 await checkShellLayout('en');
 const readStudent=()=>page.evaluate(async id=>{for(let i=0;i<60;i++){const r=JSON.parse(await window.AndroidBridge.getStudents());if(r.ok&&Array.isArray(r.students))return r.students.find(s=>s.id===id);if(!['archive_busy','business_initializing','startup_initializing'].includes(r.code))throw Error('Student read failed: '+r.code);await new Promise(resolve=>setTimeout(resolve,250))}throw Error('Student records did not become ready')},student.id);
 const before=await readStudent();assert.equal(before.name,'确认删除');assert.equal(before.reportLocale,'zh-CN');assert.equal(before.languageProfile.primaryLanguage,'zh-CN');
 assert.ok(path.resolve(before.rootPath).startsWith(profile+path.sep),'Synthetic workspace must stay inside QA');
 const sample=path.join(profile,'中文学习原文.md');fs.writeFileSync(sample,'# 语文学习\n\n确认删除\n\n取消\n\n阅读中文原文，保留作者表述。此为合成验收资料。\n');
 const sourceHash=hash(sample);await app.evaluate(({dialog},sample)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[sample]})},sample);
 const imported=await page.evaluate(id=>window.hostLearningWorkflow.action({action:'import',studentId:id,uiLocale:'en'}),student.id);assert.equal(imported.ok,true,imported.diagnostic||imported.message);
 const importedPath=path.join(before.rawPath,path.basename(sample));assert.equal(hash(importedPath),sourceHash);
 findings.steps.push({step:'Chinese original import',ok:true,sha256:sourceHash});
 async function capture(name){
  await page.evaluate(()=>{if(document.getElementById('qa-mask-secrets'))return;const style=document.createElement('style');style.id='qa-mask-secrets';style.textContent='input[readonly],textarea[readonly],input[type="password"]{color:transparent!important;text-shadow:none!important}';document.head.append(style)});
  const texts=await page.locator('body').evaluate(body=>{const walker=document.createTreeWalker(body,NodeFilter.SHOW_TEXT),result=[];let node;while(node=walker.nextNode()){const text=node.textContent.trim(),parent=node.parentElement;if(text&&/[\u3400-\u9fff]/u.test(text)&&parent?.getClientRects().length&&!['SCRIPT','STYLE','OPTION'].includes(parent.tagName))result.push({text,tag:parent.tagName,cls:parent.className})}return result});
  findings.chinese.push({screen:name,texts});
  const image=await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('/dist/index.html')).capturePage().then(bitmap=>bitmap.toPNG().toString('base64')));
  const labels=await page.locator('aside button.nav-item:visible, .topbar h1, .workspace-page-tabs button:visible, [role=tablist] button:visible, .research-provider small:visible, .research-capability-banner span:visible, .external-agent-connector [role=status]:visible, .skill-lib-provider p:visible, .pc-workspace .agent-settings-tabs button:visible, .learning-companion-context small:visible, .learning-companion-context strong:visible, .warning-text:visible, .success-text:visible').allTextContents();
  for(const text of labels)if(/[\u3400-\u9fff]/u.test(text))findings.uiLabelFailures.push({screen:name,text});
  const file=path.join(profile,name.replace(/[^\w-]/g,'_')+'.png');fs.writeFileSync(file,Buffer.from(image,'base64'));findings.screens.push({name,file});
 }
 await page.getByRole('button',{name:'Learning Progress Workspace',exact:true}).click();await capture('01-home');
 const groups=['Collection and Organization','Learning Progress','Projects and Outcomes','Planning and Guidance','Knowledge and Collaboration','Featured Courses','System Settings'];
 for(let index=0;index<groups.length;index++){
  const nav=groups[index]==='System Settings' ? page.locator('aside button.nav-item:visible').filter({hasText:'System Settings'}).first() : page.locator('aside').getByRole('button',{name:groups[index],exact:true});await nav.click();
  await page.waitForTimeout(250);await capture(`${String(index+2).padStart(2,'0')}-${groups[index]}`);
  findings.steps.push({step:groups[index],ok:true,title:await page.locator('.topbar h1').innerText()});
  if(process.argv.includes('--deep')){
    const tabCount=await page.locator('.workspace-page-tabs').first().locator('button:visible').count();
    for(let tab=0;tab<tabCount;tab++){
      const button=page.locator('.workspace-page-tabs').first().locator('button:visible').nth(tab);
      if(await button.isDisabled())continue;
      const label=await button.innerText();await button.click();await page.waitForTimeout(350);
      await capture(`${String(index+2).padStart(2,'0')}-${String(tab+1).padStart(2,'0')}-${label}`);
      findings.steps.push({step:`${groups[index]} / ${label}`,ok:true});
      if(label==='Materials Inbox'){
       const tabs=page.locator('.smart-inbox > [role=tablist] button');const count=await tabs.count();
       for(let sub=0;sub<count;sub++){const name=await tabs.nth(sub).innerText();await tabs.nth(sub).click();await page.waitForTimeout(250);await capture('inbox-'+sub+'-'+name);findings.steps.push({step:'Materials Inbox / '+name,ok:true})}
      }
      const childSelector=label==='Learning Cards'?'.pc-workspace .agent-settings-tabs button':label==='Growth model'?'.growth-view-tabs button':label==='Learning mode'?'.learning-companion-groups button':null;
      if(childSelector){const children=page.locator(childSelector);const count=await children.count();for(let sub=0;sub<count;sub++){const name=await children.nth(sub).innerText();await children.nth(sub).click();if(label==='Learning Cards'&&name==='Card resources')await page.locator('.pc-workspace .pc-toolbar').first().waitFor();await page.waitForTimeout(250);await capture(label+'-'+sub+'-'+name);findings.steps.push({step:label+' / '+name,ok:true})}}
    }
  }
 }
 if(process.argv.includes('--deep')){
  const settingsButtons=page.locator('.settings-sub-nav-list button:visible');
  const settingsCount=await settingsButtons.count();
  for(let i=0;i<settingsCount;i++){
   const label=await settingsButtons.nth(i).innerText();await settingsButtons.nth(i).click();await page.waitForTimeout(350);await capture('settings-'+i+'-'+label);
   const agentTabs=page.locator('.agent-settings-tabs:not(.agent-settings-subtabs) button');
   const agentCount=await agentTabs.count();
   for(let j=0;j<agentCount;j++){
    const agentLabel=await agentTabs.nth(j).innerText();await agentTabs.nth(j).click();await page.waitForTimeout(350);await capture('agent-'+j+'-'+agentLabel);
    const subTabs=page.locator('.agent-settings-subtabs button');const subCount=await subTabs.count();
    for(let k=0;k<subCount;k++){const subLabel=await subTabs.nth(k).innerText();await subTabs.nth(k).click();await page.waitForTimeout(250);await capture('agent-'+j+'-'+k+'-'+subLabel);findings.steps.push({step:`Agent settings / ${agentLabel} / ${subLabel}`,ok:true})}
    findings.steps.push({step:`Agent settings / ${agentLabel}`,ok:true});
   }
   findings.steps.push({step:'Settings / '+label,ok:true});
  }
  if(settingsCount)await settingsButtons.first().click();
 }
 const language=page.locator('.topbar .language-picker select');await language.waitFor();
 const theme=page.locator('.settings-theme-panel select');await theme.waitFor();
 assert.equal(await page.locator('.topbar .theme-picker').count(),0,'Windows theme selector remains in topbar');
 assert.equal(await page.locator('.settings-language-panel').count(),0,'Windows language selector remains in settings');
 const previousTheme=await theme.inputValue();await theme.selectOption(previousTheme==='green'?'blue':'green');
 assert.equal(await page.locator('.app-shell').getAttribute('data-theme'),previousTheme==='green'?'blue':'green');
 await theme.selectOption(previousTheme);
 findings.steps.push({step:'Windows language selector in topbar; theme selector in Basic Settings',ok:true});
 await language.selectOption('zh-CN');await page.locator('aside button.nav-item:visible').filter({hasText:'系统设置'}).waitFor();await checkShellLayout('zh-CN');await language.selectOption('en');await page.locator('aside button.nav-item:visible').filter({hasText:'System Settings'}).waitFor();
 const after=await readStudent();for(const key of ['name','grade','school','rootPath','rawPath','summaryPath','reportLocale','languageProfile'])assert.deepEqual(after[key],before[key],key+' changed during UI language switch');
 assert.equal(hash(sample),sourceHash);assert.equal(hash(importedPath),sourceHash);
 findings.steps.push({step:'UI language switch preserves Chinese identity, learning/report languages, paths and original bytes',ok:true});
 await page.getByRole('button',{name:'Collection and Organization',exact:true}).click();await page.getByRole('button',{name:'Show / locate quick capture toolbar',exact:true}).click();
 let toolbar;for(let i=0;i<30;i++){toolbar=(await app.windows()).find(w=>w.url().endsWith('/electron/quick-capture.html'));if(toolbar)break;await page.waitForTimeout(100)}assert.ok(toolbar,'Native capture toolbar missing');
 await toolbar.evaluate(()=>window.hostUiLocalization.ready());assert.equal(await toolbar.evaluate(()=>window.hostUiLocalization.getLocale()),'en');
 findings.toolbarText=await toolbar.locator('body').innerText();assert.match(findings.toolbarText,/确认删除/);
 const toolbarLayout=await toolbar.evaluate(()=>({width:innerWidth,contentWidth:document.querySelector('.bar').scrollWidth,right:document.querySelector('.bar > button:last-child').getBoundingClientRect().right}));
 assert.ok(toolbarLayout.contentWidth<=toolbarLayout.width,`English toolbar content is clipped: ${JSON.stringify(toolbarLayout)}`);
 assert.ok(toolbarLayout.right<=toolbarLayout.width,`English toolbar close control is clipped: ${JSON.stringify(toolbarLayout)}`);
 const toolbarImage=path.join(profile,'native-toolbar.png');await toolbar.screenshot({path:toolbarImage});findings.screens.push({name:'native-toolbar',file:toolbarImage});
 await page.evaluate(()=>window.hostUiLocalization.setLocale('zh-CN'));await toolbar.waitForFunction(()=>window.hostUiLocalization.getLocale()==='zh-CN'&&innerWidth<=300);
 await page.evaluate(()=>window.hostUiLocalization.setLocale('en'));await toolbar.waitForFunction(()=>window.hostUiLocalization.getLocale()==='en'&&innerWidth>=350);
 findings.steps.push({step:'English quick capture toolbar fits and resizes on live language switching',ok:true,layout:toolbarLayout});
 if(process.argv.includes('--deep')){
  for(const action of ['ai-settings','open-targets','scope','learning','project-mentor','collect-menu','organize-menu']){
   await toolbar.evaluate(action=>window.QuickCapture.invoke(action==='open-targets'?'ai-settings':action),action);await page.waitForTimeout(200);
   let popup;for(let wait=0;wait<30;wait++){popup=(await app.windows()).find(w=>w.url().endsWith('/electron/companion-popover.html'));if(popup)break;await page.waitForTimeout(100)}assert.ok(popup,'Native popover missing: '+action);
   await popup.evaluate(()=>window.hostUiLocalization.ready());
   popup.setDefaultTimeout(10000);
   if(action==='open-targets'){
    const opened=app.waitForEvent('window',{timeout:10000});
    await popup.evaluate(()=>{const button=document.querySelector('[data-command=open-targets]');if(!button)throw Error('Target selector entry missing');button.click()});
    popup=await opened;popup.setDefaultTimeout(10000);await popup.waitForLoadState();await popup.evaluate(()=>window.hostUiLocalization.ready());await popup.locator('[data-command=select-target]').first().waitFor({state:'attached'});
   }
   const body=await popup.locator('body').innerText();
   if(['open-targets','scope'].includes(action))assert.doesNotMatch(body,/[\u3400-\u9fff]/u,'Program-only native target/scope panel contains untranslated text');
   const controls=await popup.locator('[data-command=group],[data-command=choose-action],[data-command=mentor-stage],[data-command=copy-mode],[data-command=copy-project-mentor], [data-command=toolbar-action], #quantity option, #style option, #mentor-target option').allTextContents();
   for(const text of controls)if(/[\u3400-\u9fff]/u.test(text))findings.uiLabelFailures.push({screen:'native-'+action,text});
   const picture=await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('/electron/companion-popover.html')).capturePage().then(bitmap=>bitmap.toPNG().toString('base64')));
   const picturePath=path.join(profile,'native-'+action+'.png');fs.writeFileSync(picturePath,Buffer.from(picture,'base64'));findings.screens.push({name:'native-'+action,file:picturePath});
   findings.chinese.push({screen:'native-'+action,texts:[{text:body,tag:'BODY',cls:'native-popup'}]});
   if(action==='project-mentor'){assert.doesNotMatch(body,/通用 Agent/);assert.match(body,/General Agent/);}
   if(action==='learning'){
    const {ACTIONS,MODE_GROUPS}=require('../electron/companion-toolbar.cjs');const sessionGroup=MODE_GROUPS.find(group=>!['verify','plan'].includes(group.id)&&group.actions.some(id=>!['visual','goal'].includes(ACTIONS[id]?.configMode)));const sessionId=sessionGroup.actions.find(id=>!['visual','goal'].includes(ACTIONS[id]?.configMode));
    await popup.locator('[data-command=group]').first().waitFor();
    await popup.evaluate(({group,id})=>{document.querySelector(`[data-command=group][data-input='${JSON.stringify({id:group})}']`).click();document.querySelector(`[data-command=choose-action][data-input='${JSON.stringify({id})}']`).click()},{group:sessionGroup.id,id:sessionId});
    const values=await popup.locator('#difficulty option').evaluateAll(nodes=>nodes.map(n=>n.value));assert.deepEqual(values,['基础','适中','进阶']);
    const labels=await popup.locator('#difficulty option').allTextContents();assert.ok(labels.every(t=>!/[\u3400-\u9fff]/u.test(t)),'Native difficulty labels remain Chinese');
   }
   findings.steps.push({step:'Native popover / '+action,ok:true});await toolbar.evaluate(()=>window.QuickCapture.invoke('close-popover'));
  }
  const photoResult=await toolbar.evaluate(()=>window.QuickCapture.invoke('photo'));assert.equal(photoResult.ok,true,photoResult.message);
  let photo;for(let wait=0;wait<30;wait++){photo=(await app.windows()).find(w=>w.url().endsWith('/electron/quick-photo.html'));if(photo)break;await page.waitForTimeout(100)}assert.ok(photo,'Native photo window missing');
  await photo.evaluate(()=>window.hostUiLocalization.ready());await photo.getByRole('button',{name:'Turn On Camera',exact:true}).waitFor();
  await photo.evaluate(()=>document.getElementById('stop').click());assert.equal(await photo.locator('#message').innerText(),'Camera closed.');
  const photoImage=path.join(profile,'native-photo-operations.png');await photo.screenshot({path:photoImage});findings.screens.push({name:'native-photo-operations',file:photoImage});
  findings.steps.push({step:'Native photo operation status translates without opening a camera',ok:true});await photo.evaluate(()=>window.QuickPhoto.close());
 }
 if(process.argv.includes('--cold-start')){
  for(let round=1;round<=3;round++){
   const indexPath=path.join(profile,'students.json'),indexBefore=hash(indexPath);
   await page.evaluate(()=>localStorage.setItem('edu-manager-launcher.students.v2',JSON.stringify([{id:'stale-synthetic-cache',name:'过期缓存示例'}])));
   await app.close();
   app=await _electron.launch({executablePath:path.join(candidate,'AI Education Manager Console.exe'),args:['--qa-isolated','--user-data-dir='+profile],env:{...process.env,ELECTRON_RUN_AS_NODE:undefined,EDU_DISABLE_TASK_SCHEDULER:'1'},timeout:60000});
   page=await app.firstWindow();page.setDefaultTimeout(60000);page.on('pageerror',e=>findings.errors.push(e.message));
   await page.getByRole('button',{name:'Full workspace',exact:true}).click();
   await page.waitForTimeout(1000);
   assert.equal(hash(indexPath),indexBefore,'Cold start replaced the authoritative student index');
   const restored=await readStudent();assert.equal(restored.name,'确认删除');assert.equal(restored.reportLocale,'zh-CN');
   assert.equal(hash(importedPath),sourceHash);findings.steps.push({step:`Cold start ${round} rejects stale renderer cache`,ok:true,indexSha256:indexBefore});
  }
  const indexBeforePreferenceRestart=hash(path.join(profile,'students.json'));
  await page.evaluate(async()=>{localStorage.setItem('edu-manager-launcher.language.v1','zh-CN');await window.hostUiLocalization.setLocale('zh-CN')});
  await app.close();app=await _electron.launch({executablePath:path.join(candidate,'AI Education Manager Console.exe'),args:['--qa-isolated','--user-data-dir='+profile],env:{...process.env,ELECTRON_RUN_AS_NODE:undefined,EDU_DISABLE_TASK_SCHEDULER:'1'},timeout:60000});
  page=await app.firstWindow();page.setDefaultTimeout(60000);page.on('pageerror',e=>findings.errors.push(e.message));
  await page.locator('aside button.nav-item:visible').filter({hasText:'系统设置'}).waitFor();assert.equal(await page.evaluate(()=>window.hostUiLocalization.getLocale()),'zh-CN');
  assert.equal(hash(path.join(profile,'students.json')),indexBeforePreferenceRestart);
  findings.steps.push({step:'English candidate preserves an existing Chinese UI preference on cold restart',ok:true});
  await page.evaluate(async()=>{localStorage.setItem('edu-manager-launcher.language.v1','en');await window.hostUiLocalization.setLocale('en')});await page.reload();await page.getByRole('button',{name:'Full workspace',exact:true}).click();
 }
 if(process.argv.includes('--deep')){
  await page.locator('aside button.nav-item:visible').first().click();
  for(const zoom of [1.25,1.5]){
   await app.evaluate(({BrowserWindow},zoom)=>{const win=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().includes('/dist/index.html'));win.setContentSize(980,780);win.webContents.setZoomFactor(zoom)},zoom);
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));await capture('zoom-'+zoom);
   await page.locator('.app-shell.sidebar-collapsed').waitFor({timeout:10000});
   assert.ok(await page.locator('.app-shell').evaluate(node=>node.classList.contains('sidebar-collapsed')),'English sidebar did not collapse in the narrow zoomed viewport');
   assert.ok((await page.locator('.topbar').boundingBox()).y<200,'Sidebar pushed the workspace below the viewport');
  }
  findings.steps.push({step:'Native 980px window at 125% and 150% zoom',ok:true});
 }
 assert.deepEqual(findings.errors,[]);assert.deepEqual(findings.uiLabelFailures,[]);
 assert.equal(hash(path.join(candidate,'resources/app.asar')),build.archiveSha256,'Candidate changed during UI acceptance');findings.accepted=true;
}catch(error){findings.accepted=false;findings.failure=String(error.stack||error);process.exitCode=1;}finally{
 findings.finishedAt=new Date().toISOString();fs.writeFileSync(path.join(profile,'full-host-ui-acceptance.json'),JSON.stringify(findings,null,2));if(app){let timer;await Promise.race([app.close().catch(()=>{}),new Promise(resolve=>{timer=setTimeout(()=>{app.process()?.kill();resolve()},10000)})]);clearTimeout(timer)}console.log(JSON.stringify({accepted:findings.accepted,steps:findings.steps.length,errors:findings.errors,failure:findings.failure,profile}));
}})();
