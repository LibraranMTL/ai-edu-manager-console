'use strict';
// Real Electron renderer/IPC against a loopback HTTP contract fixture. No real
// students, host credentials, external agent configuration or installers are used.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const arg=(name,fallback)=>process.argv.includes(name)?process.argv[process.argv.indexOf(name)+1]:fallback;
const out=path.resolve(arg('--out',path.join(root,'output/playwright/windows-student-english-'+Date.now())));
const { _electron }=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const catalogue=require('../shared/terminal-ui-en.json'),t=key=>catalogue[key]||key;
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
const student={id:'english-qa-student',name:'取消',grade:'七年级',rawFileCount:2,archiveFileCount:1,processedDigestCount:1,progress:{submittedTodayCount:1,recentUploadCount7:2,activeDays30:3,knowledgeAssetCount:1}};
const project={id:'english-qa-project',name:'确认分类',studentIds:[student.id],status:'active',materialStorageMode:'unified',materialCapabilities:{supported:true,operations:{list:true,knowledgeRead:true,evidenceRead:true}}};
const original='# 中文学习内容\n\n确认分类：保留题目、中文作答和报告正文。\n\n$E=mc^2$\n';
const card={id:'eec9d301-50d7-4098-bd54-f55073375b12',studentId:student.id,status:'started',purpose:'practice',resourceType:'structured',languagePolicy:{instructionLanguage:'zh-CN',targetLanguage:'zh-CN'},content:{title:'选择资料',subject:'语文',knowledgePoint:'中文阅读',prompt:original,hint:'中文提示保持原文',answer:'中文参考答案',explanation:'中文解析'}};
const checks=[],requests=[],uploads=[],submissions=[],leaks=[],pageErrors=[];
let mode='shared',sessionToken='',hostUiLocale='zh-CN';
function check(name,condition){assert.ok(condition,name);checks.push(name);}
async function fixture(){
 const server=http.createServer(async(req,res)=>{
   const url=new URL(req.url,'http://localhost');const route=url.pathname;const chunks=[];for await(const chunk of req)chunks.push(chunk);const bytes=Buffer.concat(chunks);let body={};try{body=JSON.parse(bytes.toString())}catch{}
   requests.push({method:req.method,route,hostUiLocale});
   const send=(value,status=200)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(value));};
   if(route==='/api/health')return send({ok:true,hostId:'english-qa-host',dataGeneration:'qa-generation',uiLocale:hostUiLocale});
   if(route==='/api/pair/confirm')return send({ok:true,token:'synthetic-device-token',device:{terminalMode:mode}});
   if(route==='/api/device/mode'){if(req.method==='POST')mode=body.terminalMode;return send({ok:true,device:{terminalMode:mode,boundStudentId:mode==='personal'?student.id:''}});}
   if(route==='/api/student-session/login'||route==='/api/student-session/auto'){sessionToken='synthetic-session-'+Date.now();return send({ok:true,token:sessionToken,terminalMode:mode,student,students:[student],projects:[project]});}
   if(route==='/api/student-session/logout'){sessionToken='';return send({ok:true});}
   if(route==='/api/student-session/me')return sessionToken?send({ok:true,student,students:[student],projects:[project]}):send({ok:false,message:'Student session ended'},401);
   if(route==='/api/student-session/capabilities')return send({ok:true,capabilities:{publications:true,practice:true,planningRead:true,planningFavorites:true,remoteInbox:true,learningStatus:true,learningTrajectory:true,projectComprehensiveReport:true,conversationImport:true,preschoolGrowthRead:true,careerNavigationRead:true,academicReportRead:true}});
   if(route==='/api/student-session/academics-growth'){
     const module=url.searchParams.get('module')||'preschool';
     const rubric=require('../android-standalone-manager/app/src/main/assets/academic-rubric.json');
     const ids=[...new Set(rubric.dimensions.filter(row=>row.status==='active').map(row=>row.objectiveId))];
     const objectives=ids.map(id=>({id,labels:rubric.dimensions.find(row=>row.objectiveId===id).labels.objective,total:null,band:null,classification:'unknown'}));
     const nav={...require('../electron/career-navigation.cjs').navigationMetrics([],null,'2026-12-09'),assessed:true,scope:{term:'QA',asOf:'2026-12-09'},projectName:project.name,
       stageNames:require('../electron/career-navigation.cjs').STAGES,columns:require('../electron/career-navigation.cjs').COLUMNS,milestones:require('../electron/career-navigation.cjs').MILESTONES,requirements:require('../electron/career-navigation.cjs').REQUIREMENTS,projectProof:null};
     return send(await require('../electron/academic-terminal-read.cjs').readAcademicTerminal(async()=>module==='career'?{ok:true,navigation:nav,careerHistory:[]}:{ok:true,objectives,observations:[],materials:[],dashboard:{observed:0,tracked:0,materialCount:0,activities:0,checkpoints:[]},preschoolReports:[]},student.id,{module}));
   }
   if(route==='/api/student-session/learning-status'){if(req.method==='POST')submissions.push(body);return send({ok:true,entries:[],entry:{...body,id:'qa-status',createdAt:new Date().toISOString()}});}
   if(route.includes('knowledge-growth/weeks'))return send({ok:true,weeks:[]});
   if(route==='/api/student-session/learning-trajectory')return send({ok:true,status:'available',states:[]});
   if(route==='/api/student-session/practice')return send({ok:true,studentId:student.id,dashboard:{current:card,history:[card]}});
   if(route.includes('/planning-favorites/'))return send({ok:true,studentId:student.id,favorites:[]});
   if(route.includes('/planning/'))return send({ok:true,studentId:student.id,current:{id:'qa-plan',version:1,findings:['中文规划建议保留原文'],nearTermActions:[],candidates:[]}});
   if(route==='/api/student-session/inbox')return send({ok:true,studentId:student.id,items:[]});
   if(route==='/api/student-session/publications'){
     const a=body.action;const result={list:{items:[{key:'qa-card',title:card.content.title,subject:'语文',publisherName:'合成教师',version:1}],total:1,subjects:['语文']},detail:{...card,key:'qa-card',type:'structured'},startResource:{card},workspace:{current:card},history:[{...card,title:card.content.title}],assistance:{hint:card.content.hint},attempts:{items:[],total:0},printable:{card},submit:{attemptId:'qa-attempt',processingStatus:'submitted'}}[a];
     if(a==='submit')submissions.push(body.input);
     return send({ok:true,studentId:student.id,data:result||{ok:true}});
   }
   if(route.endsWith('/reports'))return send({ok:true,reports:[{id:'qa-report',title:'查看反馈',summary:'中文报告摘要保留原文'}]});
   if(route.endsWith('/reports/qa-report'))return send({ok:true,id:'qa-report',title:'查看反馈',content:original});
   if(route.endsWith('/archive/files'))return send({ok:true,files:[{path:'中文知识.md',name:'中文知识'}]});
   if(route.endsWith('/archive/file'))return send({ok:true,path:'中文知识.md',content:original});
   if(route.endsWith('/growth-summary'))return send({ok:true,summary:{evidenceCount:1},abilities:[{name:'取消',evidenceCount:1,projectNames:['确认分类']}],projects:[],recentEvidence:[]});
   if(route.endsWith('/comprehensive-report'))return send({ok:true,title:'中文项目报告',status:'ready',content:original});
   if(route.endsWith('/material-views'))return send({ok:true,total:0,counts:{materials:0,pending:0,knowledge:0,contributions:0},categories:[{categoryId:'qa-category',name:'中文自定义分类'}],items:[]});
   if(route.endsWith('/classification-suggestions'))return send({ok:true,items:[]});
   if(route.startsWith('/api/v2/students/')&&route.endsWith('/courses'))return send({ok:true,schemaVersion:2,hostId:'english-qa-host',studentId:student.id,trustPolicyRevision:'course-trust-transition-2026-11-06-v1',publisherKeyId:'course-catalog-primary-2026',projectionRevision:'qa-projection',courses:[{courseId:'qa-course',name:'中文课程原文',provider:'中文课程提供方',summary:'中文课程介绍保持原文',url:'https://example.com/',allowedHosts:['example.com'],languages:['zh-CN'],gradeRange:['七年级'],accountRequirement:'课程中文说明',offlineOpenUntil:'2099-01-01T00:00:00Z'}]});
   if(req.method==='POST'&&route.endsWith('/materials')){
     const uploadId=req.headers['x-upload-id'];const receipt={status:'received_verified',hostId:'english-qa-host',dataGeneration:'qa-generation',targetType:'student',targetId:student.id,studentId:student.id,uploadId,size:bytes.length,sha256:hash(bytes),materialId:'qa-material',materialVersion:1};uploads.push({bytes,receipt,url:url.toString()});return send({ok:true,receipt});
   }
   return send({ok:false,message:'Optional fixture endpoint unavailable'},404);
 });await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));return {server,url:'http://127.0.0.1:'+server.address().port};
}
async function run(){
 fs.mkdirSync(out,{recursive:true});const profile=path.join(out,'isolated-profile');fs.mkdirSync(profile,{recursive:true});
 const source=path.join(out,'中文资料-取消.md');fs.writeFileSync(source,original);const sourceHash=hash(fs.readFileSync(source));
 if(!process.argv.includes('--runtime'))fs.writeFileSync(path.join(profile,'terminal-config.json'),JSON.stringify({uiLocale:'en',deviceName:'English QA terminal'}));
 const f=await fixture();const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
 const executable=arg('--runtime',require('electron'));const args=process.argv.includes('--runtime')?[]:[path.join(root,'electron/terminal-main.cjs')];
 const launch=(directory=profile)=>_electron.launch({executablePath:executable,args:[...args,'--user-data-dir='+directory,'--disable-gpu'],env,timeout:60000});
 let app=await launch();
 try{
  const page=await app.firstWindow();page.on('pageerror',error=>pageErrors.push(error.message));page.setDefaultTimeout(12000);
  async function snap(name){await page.waitForTimeout(180);const body=await page.locator('body').innerText();fs.writeFileSync(path.join(out,name+'.txt'),body);await page.screenshot({path:path.join(out,name+'.png'),fullPage:true});
    const allowedRaw=['中文资料-取消.md','中文学习内容','确认分类：保留题目、中文作答和报告正文。','中文报告摘要保留原文','中文项目报告','中文课程原文','中文课程提供方','中文课程介绍保持原文','课程中文说明','中文规划建议保留原文','中文学习状态保持原文','中文自定义分类','中文知识','中文提示保持原文','中文作答：取消，保持原文。','中文解析','中文参考答案','合成教师','取消','确认分类','七年级','选择资料','查看反馈','语文','中文'].sort((a,b)=>b.length-a.length);
    const chinese=body.split('\n').filter(line=>/[\u3400-\u9fff]/u.test(allowedRaw.reduce((text,raw)=>text.split(raw).join(''),line)));if(chinese.length)leaks.push({name,lines:chinese});
  }
  const click=async key=>page.getByRole('button',{name:t(key),exact:true}).last().click();
  const tile=async key=>page.locator('.student-action-tile').filter({has:page.locator('strong',{hasText:t(key)})}).first().click();
  const closeWorkspace=async()=>page.locator('.student-workspace-close').last().click();
  const module=async id=>page.locator('.student-primary-nav button').nth(id).click();
  await page.waitForSelector('.connection-card');check('English connection title',await page.title()==='AI Education Manager · Windows Student Terminal');
  check('English supplied logo',await page.locator('.terminal-wordmark').getAttribute('src')==='brand/robogala-wordmark-en.png');await snap('01-connection');
  await page.evaluate(async url=>{await window.terminalBridge.pair({hostUrl:url,pairCode:'123456',connectionMethod:'lan',deviceName:'English QA terminal'});},f.url);await page.reload();await page.waitForSelector('.student-login-card');
  await page.locator('.student-login-card input').fill('S-QA-0001');await click('进入');await page.waitForSelector('.student-primary-nav');check('Student name equal to UI phrase stays Chinese',await page.locator('.student-identity-chip strong').innerText()==='取消');await snap('02-home');
  for(const hostLocale of ['zh-CN','en']){
   hostUiLocale=hostLocale;
   for(const ui of ['en','zh-CN']){await page.locator('.terminal-language-control select').selectOption(ui);await page.waitForTimeout(50);check(hostLocale+'/'+ui+' independently selected',await page.locator('html').getAttribute('lang')===ui);check(hostLocale+'/'+ui+' original student name',await page.locator('.student-identity-chip strong').innerText()==='取消');check(hostLocale+'/'+ui+' correct wordmark',(await page.locator('.terminal-wordmark').getAttribute('src')).endsWith(ui==='en'?'wordmark-en.png':'wordmark.png'));await page.evaluate(()=>window.terminalBridge.loadState());}
  }
  await page.locator('.terminal-language-control select').selectOption('en');
  await module(0);await snap('03-collection');
  await app.evaluate(({dialog},file)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]});},source);
  await page.locator('.student-action-tile').filter({has:page.locator('strong',{hasText:t('上传资料')})}).first().click();await page.waitForTimeout(600);
  check('Original upload content reaches HTTP fixture',uploads.length===1&&hash(uploads[0].bytes)===sourceHash);check('Source file is unchanged',hash(fs.readFileSync(source))===sourceHash);
  const queue=await page.evaluate(()=>window.terminalBridge.getUploadQueue());check('Verified receipt retained',queue.items.some(item=>item.state==='received'&&item.filename==='中文资料-取消.md'));
  await module(2);await snap('04-archive');await page.locator('.student-action-tile').filter({has:page.locator('strong',{hasText:t('学情报告')})}).first().click();await page.waitForTimeout(200);await page.getByRole('button',{name:/查看反馈/}).last().click();await page.waitForSelector('.student-document-reader-inline .terminal-markdown');check('Chinese report body stays Chinese',(await page.locator('.student-document-reader-inline .terminal-markdown').innerText()).includes('确认分类：保留题目'));await snap('05-report');
  await page.locator('.student-workspace-close').last().click();await module(3);await snap('06-learning');
  await page.locator('.student-action-tile').filter({has:page.locator('strong',{hasText:t('精选课程')})}).first().click();await snap('07-courses');check('Chinese course content retained',(await page.locator('body').innerText()).includes('中文课程原文'));await page.locator('.student-workspace-close').last().click();
  await page.locator('.student-action-tile').filter({has:page.locator('strong',{hasText:t('学习卡片')})}).first().click();await page.waitForSelector('.student-publications');await click('查看卡片');await page.waitForSelector('.student-publication-dialog');check('Chinese question preserved',(await page.locator('.student-publication-dialog').innerText()).includes('确认分类：保留题目'));await click('开始练习');await page.getByRole('textbox',{name:t('我的作答'),exact:true}).fill('中文作答：取消，保持原文。');
  await page.locator('.terminal-language-control select').selectOption('zh-CN');check('Language switch preserves typed Chinese answer',await page.getByRole('textbox',{name:'我的作答',exact:true}).inputValue()==='中文作答：取消，保持原文。');await page.locator('.terminal-language-control select').selectOption('en');await click('提交作答');await page.waitForTimeout(350);check('Chinese answer reaches host unchanged',submissions.some(input=>input.submission?.answer==='中文作答：取消，保持原文。'||input.answer==='中文作答：取消，保持原文。'));await snap('08-practice');
  const pdf=path.join(out,'中文学习卡片.pdf');await app.evaluate(({dialog},file)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath:file});},pdf);await click('导出 PDF');await page.waitForTimeout(1500);check('Native PDF export contains a real PDF',fs.existsSync(pdf)&&fs.readFileSync(pdf).subarray(0,5).toString()==='%PDF-');
  check('Math still renders with staged WOFF2 fonts',await page.locator('.katex').count()>0);
  await page.locator('.student-workspace-close').last().click();await module(4);await page.locator('.student-action-tile').filter({has:page.locator('strong',{hasText:t('项目资料')})}).first().click();await snap('09-projects');check('Chinese project name retained',(await page.locator('body').innerText()).includes('确认分类'));check('Project tile passes the project ID, not the click event',requests.some(request=>request.route==='/api/projects/english-qa-project/archive/files')&&!(await page.locator('body').innerText()).includes('could not be cloned'));
  await closeWorkspace();await module(1);await snap('14-connection-settings');
  await module(0);await tile('会话自动采集');await snap('15-conversation');await closeWorkspace();await tile('分享收件箱');await snap('16-inbox');await closeWorkspace();
  await module(2);await tile('知识点跟踪');await snap('17-trajectory');await closeWorkspace();await tile('规划指导');await snap('18-planning');await click('选题');await snap('19-topics');await click('比赛');await snap('20-competitions');await closeWorkspace();await tile('能力模型');await snap('21-growth');await page.locator('.terminal-language-control select').selectOption('zh-CN');await page.waitForTimeout(100);check('Generated growth frame switches to Chinese',await page.locator('.student-document-reader-inline h1').innerText()==='我的能力模型');await page.locator('.terminal-language-control select').selectOption('en');await page.waitForTimeout(100);check('Generated growth frame switches to English without translating raw names',(await page.locator('.student-document-reader-inline').innerText()).includes('取消')&&!(await page.locator('.student-document-reader-inline h1').innerText()).includes('我的能力模型'));await closeWorkspace();
  await tile('学前成长');await page.locator('.academic-read tbody tr').last().waitFor();check('Preschool reader reaches real preload IPC',await page.locator('.academic-read tbody tr').count()===25);check('Preschool reader uses English program labels',!(await page.locator('.academic-read').innerText()).match(/[\u3400-\u9fff]/));await snap('21a-preschool');await closeWorkspace();
  await tile('生涯导航');await page.getByRole('button',{name:'Academic navigation',exact:true}).click();await page.locator('.academic-read tbody tr').last().waitFor();check('Career reader reaches all 72 ANI points through real IPC',await page.locator('.academic-read tbody tr').count()===72);await page.getByRole('button',{name:'Career readiness',exact:true}).click();check('Career reader reaches 48 FEI points',await page.locator('.academic-read tbody tr').count()===48);await snap('21b-career');await closeWorkspace();
  await module(3);await tile('学习状态与每周成长');await page.locator('.student-tool-form textarea').first().fill('中文学习状态保持原文');await click('提交学习状态');await page.waitForTimeout(200);check('Chinese learning-status submission stays verbatim',submissions.some(value=>value.currentContent==='中文学习状态保持原文'));await snap('22-status');await closeWorkspace();
  await module(4);await tile('项目综合报告');await click('打开项目综合报告');await page.waitForSelector('.student-reader-dialog');check('Project report content stays Chinese',(await page.locator('.student-reader-dialog').innerText()).includes('确认分类：保留题目'));await page.locator('.terminal-language-control select').selectOption('zh-CN');await page.locator('.terminal-language-control select').selectOption('en');check('Growth frame never replaces an original project report',(await page.locator('.student-reader-dialog').innerText()).includes('确认分类：保留题目'));await snap('23-project-report');await page.getByRole('button',{name:t('关闭'),exact:true}).last().click();await closeWorkspace();
  await page.evaluate(()=>window.terminalBridge.showCompanion());const toolbar=app.windows().find(window=>window.url().endsWith('terminal-companion.html'));await toolbar.waitForSelector('#wordmark');check('Native toolbar English logo',(await toolbar.locator('#wordmark').getAttribute('src')).endsWith('wordmark-en.png'));check('Native toolbar logo actually decodes',await toolbar.locator('#wordmark').evaluate(img=>img.complete&&img.naturalWidth===1024));await toolbar.screenshot({path:path.join(out,'10-toolbar.png')});
  for(const mode of ['learning','project-tutor']){
    await page.evaluate(value=>window.terminalBridge.showCompanionPanel(value),mode);let panel;for(let i=0;i<40&&!panel;i++){await page.waitForTimeout(100);panel=app.windows().find(window=>window.url().includes('companion-popover.html'));}
    check(mode+' native panel opens',Boolean(panel));await panel.waitForTimeout(200);check(mode+' native panel English',await panel.locator('html').getAttribute('lang')==='en');
    if(mode==='learning')check('Student learning panel does not advertise unsupported host-only mentor actions',await panel.locator('[data-command="open-project-mentor"]').count()===0);
    else{
      await panel.waitForSelector('#terminal-project');check('Student mentor displays its original four actions',await panel.locator('[data-command="terminal-project-action"]').count()===4);check('Native mentor project name stays Chinese',await panel.locator('#terminal-project option:checked').innerText()==='确认分类');
      await panel.locator('#terminal-project-goal').fill('中文导师目标保持原文');await page.locator('.terminal-language-control select').selectOption('zh-CN');await page.locator('.terminal-language-control select').selectOption('en');check('Native locale switch preserves the typed learning goal',await panel.locator('#terminal-project-goal').inputValue()==='中文导师目标保持原文');
      await app.evaluate(({clipboard})=>{globalThis.__studentQaClipboard='';clipboard.writeText=value=>{globalThis.__studentQaClipboard=value};clipboard.readText=()=>globalThis.__studentQaClipboard;});
      await panel.locator('[data-command="terminal-project-copy"]').click();await panel.waitForTimeout(100);const copied=await app.evaluate(()=>globalThis.__studentQaClipboard);check('Native mentor copies an original Chinese goal for the correct project',copied.includes('中文导师目标保持原文')&&copied.includes('确认分类'));
    }
    await panel.screenshot({path:path.join(out,'24-'+mode+'.png'),fullPage:true});
  }
  await page.locator('.terminal-language-control select').selectOption('zh-CN');check('Native toolbar switches back to Chinese logo',(await toolbar.locator('#wordmark').getAttribute('src')).endsWith('wordmark.png'));await page.locator('.terminal-language-control select').selectOption('en');
  await page.evaluate(()=>window.terminalBridge.openLearningMode());let focus;for(let i=0;i<40&&!focus;i++){await page.waitForTimeout(100);focus=app.windows().find(window=>window.url().includes('learning-mode-ui.html'));}check('Native focus window opens',Boolean(focus));await focus.waitForSelector('body');await focus.waitForTimeout(200);await focus.screenshot({path:path.join(out,'11-focus.png')});check('Native focus dialog English',await focus.locator('html').getAttribute('lang')==='en');await focus.close();
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(window=>!window.isDestroyed()&&!window.webContents.isDestroyed()&&window.webContents.getURL().endsWith('terminal.html')).setContentSize(900,800));check('Supported narrow English window has no horizontal overflow',await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));await snap('12-narrow');
  await page.evaluate(()=>window.terminalBridge.logoutStudent());await page.reload();await page.waitForSelector('.student-login-card');check('Language survives reload and shared logout',await page.locator('html').getAttribute('lang')==='en');
  await page.evaluate(()=>window.terminalBridge.setMode('personal'));await page.reload();await page.waitForSelector('.student-primary-nav');check('Personal mode auto-login retains English and original name',await page.locator('html').getAttribute('lang')==='en'&&await page.locator('.student-identity-chip strong').innerText()==='取消');await snap('13-personal');
  check('No renderer exceptions',pageErrors.length===0);
  const config=JSON.parse(fs.readFileSync(path.join(profile,'terminal-config.json'),'utf8'));check('Saved UI locale remains independent',config.uiLocale==='en'&&config.currentStudent?.name==='取消');
  await app.close();app=await launch();const restarted=await app.firstWindow();await restarted.waitForSelector('.student-primary-nav');check('English persists across a real process restart',await restarted.locator('html').getAttribute('lang')==='en');check('Restart preserves original student identity',await restarted.locator('.student-identity-chip strong').innerText()==='取消');
  const legacyProfile=path.join(out,'isolated-legacy-profile');fs.mkdirSync(legacyProfile,{recursive:true});fs.writeFileSync(path.join(legacyProfile,'terminal-config.json'),JSON.stringify({version:2,deviceName:'中文设备名',terminalMode:'shared'}));
  await app.close();app=await launch(legacyProfile);const legacy=await app.firstWindow();await legacy.waitForSelector('.connection-card');check('Legacy configuration without a UI preference opens in Chinese',await legacy.locator('html').getAttribute('lang')==='zh-CN');check('Legacy configuration uses the Chinese logo',(await legacy.locator('.terminal-wordmark').getAttribute('src')).endsWith('wordmark.png'));await legacy.locator('.terminal-language-control select').selectOption('en');const legacyConfig=await legacy.evaluate(()=>window.terminalBridge.getConfig());check('Language switch preserves the original device name',legacyConfig.deviceName==='中文设备名');
  check('No untranslated program UI in covered windows',leaks.length===0);
 }finally{await app.close();await new Promise(resolve=>f.server.close(resolve));fs.writeFileSync(path.join(out,'acceptance.json'),JSON.stringify({checks,leaks,pageErrors,requests,uploads:uploads.map(value=>({receipt:value.receipt,sha256:hash(value.bytes)})),sourceSha256:sourceHash,boundary:'Real local Electron and HTTP contract fixture, not physical second-PC, vendor agent, camera/microphone or production-host acceptance.'},null,2)+'\n');}
 console.log(JSON.stringify({checks:checks.length,leaks,pageErrors,out}));
}
run().catch(error=>{console.error(error.stack);process.exitCode=1;});
