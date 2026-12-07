'use strict';
const fs=require('node:fs'),path=require('node:path'),ts=require('typescript'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),han=/[\u3400-\u9fff]/u;
function audit(){
 const manifest=require('../docs/delivery/windows-student-english-source-contract-20261207.json'),catalogue=JSON.parse(fs.readFileSync(path.join(root,'shared/terminal-ui-en.json'),'utf8'));
 const required=new Set(manifest.required),errors=[];
 const slots=value=>[...value.matchAll(/\{\d+\}/g)].map(m=>m[0]).sort().join('|');
 const protectedTokens=require('../shared/host-localization-policy.json').protectedTokens;
 for(const [key,value] of Object.entries(catalogue)){
  if(typeof value!=='string'||!value.trim()||han.test(protectedTokens.reduce((s,t)=>s.split(t).join(''),value)))errors.push({code:'INVALID_ENGLISH_RESOURCE',key});
  else if(slots(key)!==slots(value))errors.push({code:'PLACEHOLDER_CHANGED',key});
 }
 for(const file of manifest.files.filter(file=>/\.[jt]sx?$/.test(file))){
  const source=fs.readFileSync(path.join(root,file),'utf8'),tree=ts.createSourceFile(file,source,99,true,file.endsWith('tsx')?ts.ScriptKind.TSX:ts.ScriptKind.JS);
  function scan(node){
   if(ts.isCallExpression(node)&&/^(ht|hf|hs|hut|huf|terminalUiText)$/.test(node.expression.getText(tree))&&node.arguments[0]&&ts.isStringLiteral(node.arguments[0])&&han.test(node.arguments[0].text))required.add(node.arguments[0].text);
   if(ts.isJsxText(node)&&han.test(node.text)&&node.text.trim()!=='中文')errors.push({code:'RAW_JSX_UI',file,line:tree.getLineAndCharacterOfPosition(node.getStart(tree)).line+1});
   ts.forEachChild(node,scan);
  }scan(tree);
 }
 for(const file of manifest.files.filter(file=>file.endsWith('.html'))){
  for(const match of fs.readFileSync(path.join(root,file),'utf8').matchAll(/data-host-ui-(?:key|title|placeholder|aria-label|alt)="([^"]*)"/g))required.add(decodeURIComponent(match[1]));
 }
 for(const key of required)if(!catalogue[key])errors.push({code:'MISSING_UI_RESOURCE',key});
 const {exposeHostUiLocale}=require('../electron/host-ui-preload.cjs'),{createHostUiLocalizer}=require('../shared/host-ui-localization.cjs');
 const expected=`// BEGIN HOST UI LOCALE\n(${exposeHostUiLocale.toString()})(require('electron'), (${createHostUiLocalizer.toString()}));\n// END HOST UI LOCALE`;
 for(const name of ['terminal-preload.cjs','terminal-companion-preload.cjs']){
  const file=path.join(root,'electron',name),source=fs.readFileSync(file,'utf8');try{new vm.Script(source)}catch(error){errors.push({code:'PRELOAD_INVALID',file:name,message:error.message});}
  if(!source.endsWith(expected+'\n'))errors.push({code:'PRELOAD_GENERATION_DRIFT',file:name});
 }
 return {schema:'edu-manager.student-ui-localization-audit.v1',resources:Object.keys(catalogue).length,requiredKeys:required.size,errors};
}
module.exports={audit};
if(require.main===module){const result=audit();console.log(JSON.stringify(result,null,2));if(result.errors.length)process.exitCode=1;}
