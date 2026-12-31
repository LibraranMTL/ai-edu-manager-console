'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),ts=require('typescript'),vm=require('node:vm');
const {businessProjection}=require('./lib/host-business-projection.cjs');
const root=path.resolve(__dirname,'..'),han=/[\u3400-\u9fff]/u;
function auditHostLocalization(){
 const manifest=require('../docs/delivery/windows-host-localization-source-contract-20261207.json');
 const layoutApproval=require('../docs/delivery/windows-host-ui-layout-approval-20261208.json');
 const catalogue=JSON.parse(fs.readFileSync(path.join(root,'shared/host-ui-en.json'),'utf8'));
 const keys=new Set([...manifest.required,...manifest.systemKeys,...manifest.native.required,...(manifest.nativeSystemKeys||[])]);
 const errors=[],protectedBindings={
  'src/main.tsx':['ht(node.label)','ht(state.knowledgePoint.label)','ht(section.label)','ht(task.detail)','ht(selectedTask.detail)','ht(source.label)'],
  'src/ProjectOverallReportPanel.tsx':['ht(report.summary.nextAction)'],
 };
 const protectedTokens=require('../shared/host-localization-policy.json').protectedTokens;
 const preserved=new Set(require('../shared/host-localization-policy.json').preserveLiterals.map(row=>row.source));
 const stripProtected=value=>protectedTokens.reduce((text,token)=>text.split(token).join(''),value);
 const slots=text=>[...text.matchAll(/\{\d+\}/g)].map(m=>m[0]).sort().join('|');
 for(const [key,value] of Object.entries(catalogue)){
  if(preserved.has(key)){if(value!==key)errors.push({code:'LITERAL_DATA_CHANGED',key});continue;}
  if(typeof value!=='string'||!value.trim()||han.test(stripProtected(value)))errors.push({code:'INVALID_ENGLISH_RESOURCE',key});
  else if(slots(key)!==slots(value))errors.push({code:'PLACEHOLDER_CHANGED',key});
  else if(protectedTokens.some(token=>key.includes(token)&&!value.includes(token)))errors.push({code:'LITERAL_CODE_CHANGED',key});
 }
 for(const row of manifest.changes){
  const source=fs.readFileSync(path.join(root,row.file),'utf8');
  const digest=crypto.createHash('sha256').update(JSON.stringify(businessProjection(source,row.file))).digest('hex');
  const approved=[...layoutApproval.changes,...require('../docs/delivery/windows-academic-functional-approval-20261209.json').changes,...require('../docs/delivery/windows-external-connector-scope-approval-20261210.json').changes,...require('../docs/delivery/windows-ai-routing-functional-approval-20261211.json').changes,...require('../docs/delivery/windows-career-functional-approval-20261216.json').changes,...require('../docs/delivery/windows-ai-tool-toolbar-functional-approval-20261228.json').changes,...require('../docs/delivery/windows-health-functional-delta-20261228.json').changes].some(change=>change.file===row.file&&change.beforeBusinessSha256===row.businessSha256&&change.businessSha256===digest);
  const inboxApproved=require('../docs/delivery/windows-inbox-recovery-functional-approval-20261218.json').changes.some(change=>change.file===row.file&&change.beforeBusinessSha256===row.businessSha256&&change.businessSha256===digest);
  if(digest!==row.businessSha256&&!approved&&!inboxApproved)errors.push({code:'BUSINESS_PROJECTION_CHANGED',file:row.file});
  for(const binding of protectedBindings[row.file]||[])if(source.includes(binding))errors.push({code:'USER_CONTENT_TRANSLATION',binding});
  const tree=ts.createSourceFile(row.file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  const programDictionaries=new Set();
  function collectDictionaries(node){
   if(ts.isVariableDeclaration(node)&&ts.isIdentifier(node.name)&&node.initializer){
    let value=node.initializer;while(ts.isAsExpression(value)||ts.isParenthesizedExpression(value))value=value.expression;
    if(ts.isObjectLiteralExpression(value)&&value.properties.length&&value.properties.every(p=>ts.isPropertyAssignment(p)&&ts.isStringLiteral(p.initializer))&&value.properties.some(p=>han.test(p.initializer.text))){programDictionaries.add(node.name.text);for(const p of value.properties)if(han.test(p.initializer.text))keys.add(p.initializer.text)}
   }ts.forEachChild(node,collectDictionaries);
  }collectDictionaries(tree);
  function scan(node){
   if(ts.isFunctionDeclaration(node)&&node.name?.text==='renderInlineMarkdown'&&/\bht\(label\)/.test(node.getText(tree)))errors.push({code:'USER_MARKDOWN_LINK_TRANSLATION',file:row.file});
   if(ts.isCallExpression(node)&&/^(ht|hf|hs)$/.test(node.expression.getText(tree))&&node.arguments[0]&&ts.isStringLiteral(node.arguments[0])&&han.test(node.arguments[0].text))keys.add(node.arguments[0].text);
   if(ts.isJsxAttribute(node)&&['data-label','title','aria-label','placeholder'].includes(node.name.getText(tree))&&node.initializer&&ts.isStringLiteral(node.initializer)&&han.test(node.initializer.text)&&!preserved.has(node.initializer.text))errors.push({code:'RAW_JSX_UI_ATTRIBUTE',file:row.file,line:tree.getLineAndCharacterOfPosition(node.getStart(tree)).line+1,attribute:node.name.getText(tree)});
   if(ts.isJsxText(node)&&han.test(node.text))errors.push({code:'RAW_JSX_UI_TEXT',file:row.file,line:tree.getLineAndCharacterOfPosition(node.getStart(tree)).line+1});
   if(ts.isJsxExpression(node)&&node.expression&&!ts.isJsxAttribute(node.parent)){
    const value=ts.isBinaryExpression(node.expression)?node.expression.left:node.expression;
    if(ts.isElementAccessExpression(value)&&ts.isIdentifier(value.expression)&&programDictionaries.has(value.expression.text))errors.push({code:'RAW_PROGRAM_DICTIONARY_LABEL',file:row.file,label:value.getText(tree)});
   }
   ts.forEachChild(node,scan);
  }scan(tree);
 }
 for(const file of manifest.native.files.filter(file=>/\.html$/.test(file))){
  const source=fs.readFileSync(path.join(root,file),'utf8');
  for(const match of source.matchAll(/data-host-ui-(?:key|title|placeholder|aria-label|alt)="([^"]*)"/g))keys.add(decodeURIComponent(match[1]));
 }
 const {exposeHostUiLocale}=require('../electron/host-ui-preload.cjs'),{createHostUiLocalizer}=require('../shared/host-ui-localization.cjs');
 const expected=`// BEGIN HOST UI LOCALE\n(${exposeHostUiLocale.toString()})(require('electron'), (${createHostUiLocalizer.toString()}));\n// END HOST UI LOCALE`;
 for(const file of manifest.native.files.filter(file=>/preload\.cjs$/.test(file))){
  const source=fs.readFileSync(path.join(root,file),'utf8');
  try{new vm.Script(source,{filename:file})}catch(error){errors.push({code:'PRELOAD_SYNTAX_INVALID',file,message:error.message})}
  if(!source.endsWith(expected+'\n'))errors.push({code:'PRELOAD_GENERATION_DRIFT',file});
 }
 for(const file of manifest.native.files.filter(file=>/\.js$/.test(file))){
  const source=fs.readFileSync(path.join(root,file),'utf8'),tree=ts.createSourceFile(file,source,99,true,ts.ScriptKind.JS);
  function scan(node){if(ts.isCallExpression(node)&&/^(hut|huf)$/.test(node.expression.getText(tree))&&node.arguments[0]&&ts.isStringLiteral(node.arguments[0])&&han.test(node.arguments[0].text))keys.add(node.arguments[0].text);ts.forEachChild(node,scan)}scan(tree);
 }
 const academicScope=require('./audit-academics-localization.cjs').academicsUiTerms();
 for(const key of academicScope.terms)keys.add(key);
 for(const key of keys)if(!catalogue[key])errors.push({code:'MISSING_UI_RESOURCE',key});
 for(const name of ['host-ui-native.js','windows-teacher-host-ui.js','windows-teacher-connection.js'])if(!fs.readFileSync(path.join(root,'public',name)).equals(fs.readFileSync(path.join(root,'electron',name))))errors.push({code:'NATIVE_ASSET_DRIFT',file:name});
 const result={schema:'edu-manager.host-localization-audit.v1',baselineCommit:manifest.baselineCommit,hostComponents:manifest.changes.length,resources:Object.keys(catalogue).length,preservedDataResources:Object.keys(catalogue).filter(key=>preserved.has(key)).length,requiredKeys:keys.size,errors};
 return result;
}
module.exports={auditHostLocalization};
if(require.main===module){const result=auditHostLocalization();console.log(JSON.stringify(result,null,2));if(process.argv.includes('--strict')&&result.errors.length)process.exitCode=1;}
