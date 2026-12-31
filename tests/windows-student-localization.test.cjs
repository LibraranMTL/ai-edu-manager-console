'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto'),ts=require('typescript');
const root=path.resolve(__dirname,'..');
const {businessProjection}=require('../scripts/lib/host-business-projection.cjs');
const {createHostUiLocalizer}=require('../shared/host-ui-localization.cjs');
const {installHostUiShell}=require('../electron/ui-locale-shell.cjs');
const catalogue={'取消':'Cancel','已为“{0}”提交资料。':'Submitted materials for “{0}”.','选择资料':'Select materials'};
test('student presentation preserves the established comparisons and every controlled form value',()=>{
  for(const row of require('../docs/delivery/windows-student-english-business-contract-20261207.json').files){
    let source=fs.readFileSync(path.join(root,row.file),'utf8');
    const tree=ts.createSourceFile(row.file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
    for(const node of [...tree.statements].reverse())if(ts.isFunctionDeclaration(node)&&['TerminalBrand','TerminalLanguageControl','useGrowthReaderLocale'].includes(node.name?.text))source=source.slice(0,node.pos)+source.slice(node.end);
    const digest=crypto.createHash('sha256').update(JSON.stringify(businessProjection(source,row.file))).digest('hex');
    const approved=require('../docs/delivery/windows-academic-functional-approval-20261209.json').changes.some(change=>change.file===row.file&&change.beforeBusinessSha256===row.businessSha256&&change.businessSha256===digest);
    const healthMatch=require('../docs/delivery/windows-health-functional-delta-20261228.json').changes.some(change=>change.file===row.file&&change.beforeBusinessSha256===row.businessSha256&&change.businessSha256===digest);
    assert.ok(digest===row.businessSha256||approved||healthMatch,row.file);
  }
});
test('locale IPC writes only the local UI preference and keeps native dialog data verbatim',()=>{
  const handlers=new Map(),calls=[],broadcasts=[];
  const saved={uiLocale:'zh-CN',token:'synthetic-token',currentStudent:{id:'s1',name:'取消'},learningLanguage:'zh-CN',reportLanguage:'zh-CN',autoDelivery:{folder:'D:\\中文资料',enabled:false}};
  const original=structuredClone(saved);let actual;
  const shell=installHostUiShell({catalogue,dialog:{showOpenDialog:async options=>{actual=options;return {canceled:false,filePaths:['D:\\中文资料\\取消.md']};}},ipcMain:{handle:(name,handler)=>handlers.set(name,handler)},readLanguage:()=>saved.uiLocale,writeLanguage:uiLocale=>{calls.push({uiLocale});saved.uiLocale=uiLocale;},broadcast:value=>broadcasts.push(value),allowedSender:event=>event.local===true});
  const set=handlers.get('host-ui:set-locale');assert.equal(set({local:false},'en').ok,false);assert.equal(set({local:true},'fr').ok,false);
  assert.deepEqual(set({local:true},'en'),{ok:true,locale:'en'});set({local:true},'en');assert.deepEqual(calls,[{uiLocale:'en'}]);assert.deepEqual(broadcasts,['en']);
  assert.deepEqual({...saved,uiLocale:'zh-CN'},original);
  const options={title:'选择资料',defaultPath:'D:\\中文资料\\取消.md',filters:[{name:'选择资料',extensions:['md']}],properties:['openFile']};
  const translated=shell.options(options,'open');assert.equal(translated.title,'Select materials');assert.equal(translated.defaultPath,options.defaultPath);assert.deepEqual(translated.properties,options.properties);assert.deepEqual(translated.filters[0].extensions,['md']);assert.equal(options.title,'选择资料');
});
test('student sandbox preloads bootstrap localization without translating business responses',async()=>{
  const payload={name:'取消',title:'选择资料',answer:'中文作答：取消',content:'请阅读中文学习内容。',language:'zh-CN'};
  for(const file of ['terminal-preload.cjs','terminal-companion-preload.cjs']){
    const exposed=new Map();const electron={contextBridge:{exposeInMainWorld:(name,value)=>exposed.set(name,value)},ipcRenderer:{on(){},send(){},removeListener(){},invoke:async channel=>channel==='host-ui:bootstrap'?{ok:true,locale:'en',catalogue}:payload}};
    const context=vm.createContext({require:name=>{assert.equal(name,'electron');return electron;},console,process:{argv:[],contextIsolated:true},window:{}});
    new vm.Script(fs.readFileSync(path.join(root,'electron',file),'utf8')).runInContext(context);
    const ui=exposed.get('hostUiLocalization');await ui.ready();assert.equal(ui.text('取消'),'Cancel');
    assert.equal(ui.format('已为“{0}”提交资料。',[payload.name]),'Submitted materials for “取消”.');
    if(exposed.has('terminalBridge'))assert.equal(await exposed.get('terminalBridge').getConfig(),payload);
  }
});
test('Chinese learning and material renderers never translate user content fields',()=>{
  for(const file of ['src/terminal-main.tsx','src/StudentPublishedCards.tsx','src/TerminalProjectMaterialsPanel.tsx']){
    const source=fs.readFileSync(path.join(root,file),'utf8');
    assert.doesNotMatch(source,/\bht\((?:selectedStudent\.name|documentContent|documentTitle|course\.(?:name|summary)|(?:card|selected)\.content\.(?:title|prompt|answer)|review\.summary|feedback\.body\?\.answer|item\.(?:observation|title)|suggestion\.reason)\)/,file);
  }
});
test('legacy configuration keeps Chinese UI; an explicit preference overrides the candidate default',()=>{
  const source=fs.readFileSync(path.join(root,'electron/terminal-main.cjs'),'utf8');
  const tree=ts.createSourceFile('terminal-main.cjs',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
  const code=tree.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='readConfig').getText(tree);
  let saved=null;const context=vm.createContext({readJson:()=>saved,configPath:()=>'',candidateUiLocale:()=> 'en',os:{hostname:()=> 'QA'}});new vm.Script(code).runInContext(context);
  assert.equal(vm.runInContext('readConfig().uiLocale',context),'en');saved={currentStudent:{name:'取消'},token:'synthetic'};
  assert.equal(vm.runInContext('readConfig().uiLocale',context),'zh-CN');saved.uiLocale='en';assert.equal(vm.runInContext('readConfig().uiLocale',context),'en');assert.equal(vm.runInContext('readConfig().currentStudent',context),saved.currentStudent);
});
