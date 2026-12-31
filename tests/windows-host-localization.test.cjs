'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');
const ts = require('typescript');
const { createHostUiLocalizer } = require('../shared/host-ui-localization.cjs');
const { installHostUiShell } = require('../electron/host-ui-shell.cjs');
const { exposeHostUiLocale } = require('../electron/host-ui-preload.cjs');
const { buildLearningWorkbenchProjection } = require('../electron/learning-workbench.cjs');
const { projectReportMarkdown, projectReportHtml } = require('../electron/project-report-export.cjs');
const { installerConfig } = require('../scripts/build-windows-installer.cjs');
const root = path.resolve(__dirname, '..');
const vm = require('node:vm');
const catalogue = { '取消': 'Cancel', '确认删除': 'Confirm deletion', '选择资料': 'Select materials', '已导入 {0} 份资料。': 'Imported {0} materials.', '为“{0}”选择文件': 'Choose a file for “{0}”', '全部资料': 'All materials' };

test('presentation localization preserves Chinese names and learning content passed as parameters', () => {
  const ui = createHostUiLocalizer(catalogue, { locale: 'en' });
  const name = '确认删除';
  assert.equal(ui.format('为“{0}”选择文件', [name]), 'Choose a file for “确认删除”');
  assert.equal(ui.text('已导入 3 份资料。'), 'Imported 3 materials.');
  const raw = { name, content: '取消：阅读中文题目并保留原文。', subject: '语文', path: 'D:\\学生资料\\确认删除.md' };
  assert.equal(ui.text(raw), raw);
  assert.equal(ui.text(raw.content), raw.content);
  ui.setLocale('zh-CN'); assert.equal(ui.text('取消'), '取消');
});

test('sandbox language bootstrap is asynchronous and leaves business messages and payloads verbatim', async () => {
  let api; const listeners = new Map(), calls = [];
  const original = { name: '取消', learningLanguage: 'zh-CN', reportLocale: 'zh-CN', content: '确认删除', path: 'D:\\中文资料\\语文.md' };
  exposeHostUiLocale({ contextBridge: { exposeInMainWorld: (name, value) => { assert.equal(name, 'hostUiLocalization'); api = value; } }, ipcRenderer: {
    on: (name, fn) => listeners.set(name, fn),
    invoke: async (name, input) => { calls.push([name, input]); return name === 'host-ui:bootstrap' ? { ok: true, catalogue, locale: 'en' } : { ok: true }; },
  } }, createHostUiLocalizer);
  await api.ready(); assert.equal(api.text('取消'), 'Cancel');
  assert.equal(api.format('为“{0}”选择文件', [original.name]), 'Choose a file for “取消”');
  assert.equal(api.text(original), original);
  listeners.get('host-ui:locale')({}, 'zh-CN'); assert.equal(api.text('取消'), '取消');
  await api.setLocale('en'); assert.equal(calls.at(-1)[0], 'host-ui:set-locale');
  assert.deepEqual(original, { name: '取消', learningLanguage: 'zh-CN', reportLocale: 'zh-CN', content: '确认删除', path: 'D:\\中文资料\\语文.md' });
});

test('workbench distinguishes a user title from an identical system phrase', () => {
  const title = '当前没有足够证据形成结论。';
  const projection = buildLearningWorkbenchProjection({ student: { id: 'synthetic', name: '取消' }, fiveDimensions: { dimensions: {
    goals: { status: 'available', items: [{ title }] }, mindset: { status: 'insufficient_evidence' },
  } } });
  const goal = projection.dimensions.find(item => item.key === 'goals');
  assert.equal(goal.summary, title); assert.equal(goal.summaryIsSystem, false);
  assert.equal(projection.dimensions.find(item => item.key === 'mindset').summaryIsSystem, true);
});

test('shared native windows retain their original UI when an older client has no host locale service', async () => {
  let api;
  exposeHostUiLocale({ contextBridge: { exposeInMainWorld: (_name,value) => { api=value; } }, ipcRenderer: {
    on() {}, invoke: async () => { throw Error('No handler registered'); },
  } }, createHostUiLocalizer);
  await api.ready(); assert.equal(api.getLocale(),'zh-CN'); assert.equal(api.text('取消'),'取消');
});

test('all seven shipped sandbox preloads execute and keep original business payloads separate from English presentation', async () => {
  const files=require('../docs/delivery/windows-host-localization-source-contract-20261207.json').native.files.filter(file=>/preload\.cjs$/.test(file));
  assert.equal(files.length,7);
  for(const file of files){
    const exposed=new Map(),original=JSON.stringify({ok:true,students:[{name:'确认删除',content:'取消',languageProfile:{primaryLanguage:'zh-CN'}}]});
    const electron={contextBridge:{exposeInMainWorld:(name,value)=>exposed.set(name,value)},ipcRenderer:{on(){},removeListener(){},send(){},invoke:async channel=>channel==='host-ui:bootstrap'?{ok:true,catalogue,locale:'en'}:original}};
    const context=vm.createContext({require:name=>{assert.equal(name,'electron',file+' required an unsupported sandbox module');return electron},window:{},process:{argv:[],contextIsolated:true},console});
    new vm.Script(fs.readFileSync(path.join(root,file),'utf8'),{filename:file}).runInContext(context);
    const api=exposed.get('hostUiLocalization');assert.ok(api,file);await api.ready();assert.equal(api.text('取消'),'Cancel',file);
    assert.equal(api.format('为“{0}”选择文件',['确认删除']),'Choose a file for “确认删除”',file);
    if(exposed.has('AndroidBridge'))assert.equal(await exposed.get('AndroidBridge').getStudents(),original);
  }
});

test('English project export translates the frame and preserves Chinese learning content', () => {
  const report = { project: { name: '取消', objective: '阅读中文原文并独立解释。' }, reportType: 'student',
    sections: [{ title: '语文学习', items: [{ status: 'verified', statement: '确认删除' }] }] };
  const before = structuredClone(report);
  const markdown = projectReportMarkdown(report, { locale: 'en' });
  assert.match(markdown, /^# 取消/m); assert.match(markdown, /## Project Summary/);
  assert.match(markdown, /阅读中文原文并独立解释。/); assert.match(markdown, /## 语文学习/); assert.match(markdown, /\[Confirmed\]/); assert.match(markdown, /确认删除/);
  const html = projectReportHtml(report, { locale: 'en' }); assert.match(html, /<html lang="en">/); assert.match(html, /AI Education Manager · Project Report/);
  assert.deepEqual(report, before);
  assert.match(projectReportMarkdown(report), /## 项目摘要/);
});

test('English installer retains application identity and uninstall data preservation', () => {
  const chinese = installerConfig('0.24.6', 'out', 'icon.ico'), english = installerConfig('0.24.6', 'out', 'icon.ico', '', 'en');
  assert.equal(english.appId, chinese.appId); assert.equal(english.nsis.deleteAppDataOnUninstall, false);
  assert.equal(english.nsis.language, '1033'); assert.equal(english.nsis.shortcutName, 'AI Education Manager');
  assert.deepEqual(english.nsis.installerLanguages, ['en_US']);
});

test('candidate installers exclude acceptance files and default to rejecting unconfirmed installation', () => {
  const {isWindowsRuntimeMember}=require('../scripts/lib/windows-runtime-envelope.cjs');
  for(const name of ['ui-e2e.json','english-host-build.json','profile-pdf-1.png','qa/license.enc','student-data/students.json','installer.exe'])assert.equal(isWindowsRuntimeMember(name),false,name);
  for(const name of ['AI Education Manager Console.exe','resources/app.asar','resources/app.asar.unpacked/electron/invoke-agent.ps1','locales/en-US.pak','vk_swiftshader_icd.json','LICENSE.electron.txt'])assert.equal(isWindowsRuntimeMember(name),true,name);
  const include=fs.readFileSync(path.join(root,'scripts/english-host-candidate.nsh'),'utf8');
  assert.match(include,/!macro customInit/);assert.match(include,/MB_DEFBUTTON2/);assert.match(include,/\/SD IDNO IDYES \+2\s+Quit/);assert.match(include,/!ifndef BUILD_UNINSTALLER/);
  const builder=fs.readFileSync(path.join(root,'scripts/build-english-host-installer.cjs'),'utf8');
  assert.match(builder,/config\.nsis\.include=.*english-host-candidate\.nsh/);assert.match(builder,/verifyEnglishInstallerPayload\(file,staging\)/);
});

test('native dialogs translate labels while retaining original paths, button indices and file types', () => {
  let received, saved;
  const handlers = {}, events = {};
  const dialog = { showOpenDialogSync: (...args) => { received = args.at(-1); return ['D:\\资料\\语文.md']; }, showMessageBoxSync: (...args) => { received = args.at(-1); return 1; } };
  const shell = installHostUiShell({ dialog, catalogue, ipcMain: { on: (key, fn) => { events[key] = fn; }, handle: (key, fn) => { handlers[key] = fn; } }, readLanguage: () => 'en', writeLanguage: locale => { saved = locale; } });
  const original = { title: '选择资料', defaultPath: 'D:\\资料\\语文.md', filters: [{ name: '全部资料', extensions: ['md'] }] };
  const snapshot = structuredClone(original);
  assert.deepEqual(dialog.showOpenDialogSync(original), ['D:\\资料\\语文.md']);
  assert.equal(received.title, 'Select materials'); assert.equal(received.defaultPath, original.defaultPath);
  assert.equal(received.buttonLabel, 'Open'); assert.deepEqual(received.filters[0].extensions, ['md']); assert.deepEqual(original, snapshot);
  assert.equal(dialog.showMessageBoxSync({ message: '确认删除', buttons: ['取消', '确认删除'], defaultId: 0, cancelId: 0 }), 1);
  assert.deepEqual(received.buttons, ['Cancel', 'Confirm deletion']); assert.equal(received.defaultId, 0); assert.equal(received.cancelId, 0);
  assert.equal(handlers['host-ui:set-locale']({ senderFrame: { url: 'https://untrusted.example' } }, 'en').ok, false);
  assert.equal(saved, undefined);
  assert.equal(handlers['host-ui:set-locale']({ senderFrame: { url: 'file:///qa/index.html' } }, 'zh-CN').ok, true);
  assert.equal(saved, 'zh-CN'); assert.equal(shell.localizer.getLocale(), 'zh-CN');
});

const { businessProjection } = require('../scripts/lib/host-business-projection.cjs');
const crypto = require('node:crypto');

test('presentation edits preserve the baseline or an explicitly approved layout projection', () => {
  const manifest = path.join(root, 'docs/delivery/windows-host-localization-source-contract-20261207.json');
  const approval = require('../docs/delivery/windows-host-ui-layout-approval-20261208.json');
  for (const { file, businessSha256 } of JSON.parse(fs.readFileSync(manifest)).changes) {
    const after = fs.readFileSync(path.join(root, file), 'utf8');
    const digest = crypto.createHash('sha256').update(JSON.stringify(businessProjection(after, file))).digest('hex');
    const approved = [...approval.changes,...require('../docs/delivery/windows-academic-functional-approval-20261209.json').changes,...require('../docs/delivery/windows-ai-routing-functional-approval-20261211.json').changes,...require('../docs/delivery/windows-external-connector-scope-approval-20261210.json').changes,...require('../docs/delivery/windows-career-functional-approval-20261216.json').changes,...require('../docs/delivery/windows-ai-tool-toolbar-functional-approval-20261228.json').changes].some(change => change.file === file && change.beforeBusinessSha256 === businessSha256 && change.businessSha256 === digest);
    const inboxApproved=require('../docs/delivery/windows-inbox-recovery-functional-approval-20261218.json').changes.some(change=>change.file===file&&change.beforeBusinessSha256===businessSha256&&change.businessSha256===digest);
    const healthChange=require('../docs/delivery/windows-health-functional-delta-20261228.json').changes.find(change=>change.file===file);
    const healthMatch=healthChange&&healthChange.beforeBusinessSha256===businessSha256&&healthChange.businessSha256===digest;
    assert.ok(digest === businessSha256 || approved || inboxApproved || healthMatch, file);
  }
});


test('built-in generic Agent labels translate while custom Agent names remain original', () => {
  const ts = require('typescript');
  const english = require('../shared/host-ui-en.json');
  for (const [file, name] of [['src/host-ui-locale.ts','hostTargetDisplayName'],['electron/companion-popover-renderer.js','targetDisplayName']]) {
    const text = fs.readFileSync(path.join(root,file),'utf8');
    const tree = ts.createSourceFile(file,text,99,true);
    let declaration;
    function find(node) { if(ts.isFunctionDeclaration(node) && node.name?.text===name) declaration=node; ts.forEachChild(node,find); }
    find(tree);
    assert.ok(declaration,file);
    const source = ts.transpile(declaration.getText(tree).replace(/^export /,''),{target:ts.ScriptTarget.ES2020});
    const context = vm.createContext({ht:value=>english[value]||value,hut:value=>english[value]||value});
    new vm.Script(source).runInContext(context);
    assert.equal(context[name]({id:'generic',kind:'generic',displayName:'通用 Agent'}),'General Agent');
    assert.equal(context[name]({id:'custom-1',kind:'custom',displayName:'通用 Agent'}),'通用 Agent');
    assert.equal(context[name]({id:'generic',kind:'custom',displayName:'确认删除'}),'确认删除');
    if(name==='hostTargetDisplayName')assert.equal(context[name]({id:'generic',displayName:'通用 Agent'}),'General Agent');
  }
});

test('custom provider labels remain original even when identical to a program label', () => {
  const tree=ts.createSourceFile('locale.ts',fs.readFileSync(path.join(root,'src/host-ui-locale.ts'),'utf8'),99,true);
  const declaration=tree.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text==='hostProviderDisplayName');
  const english=require('../shared/host-ui-en.json');
  const context=vm.createContext({ht:value=>english[value]||value});
  new vm.Script(ts.transpile(declaration.getText(tree).replace(/^export /,''),{target:ts.ScriptTarget.ES2020})).runInContext(context);
  assert.equal(context.hostProviderDisplayName({label:'取消',custom:true}),'取消');
  assert.equal(context.hostProviderDisplayName({label:'豆包',custom:false}),'Doubao');
});
