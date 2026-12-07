'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),ts=require('typescript');
const {stripTypeScriptTypes}=require('node:module');
const source=fs.readFileSync(path.join(__dirname,'../src/main.tsx'),'utf8'),tree=ts.createSourceFile('main.tsx',source,99,true,ts.ScriptKind.TSX);
function declaration(name){let found;function visit(node){if(ts.isVariableDeclaration(node)&&node.name.getText(tree)===name)found='const '+node.getText(tree)+';';else ts.forEachChild(node,visit)}visit(tree);assert.ok(found,name);return stripTypeScriptTypes(found)}
let bootstrap;function findEffect(node){if(ts.isCallExpression(node)&&node.expression.getText(tree)==='useEffect'&&node.arguments[0].getText(tree).includes('getAppBootstrap'))bootstrap=node.arguments[0].getText(tree);ts.forEachChild(node,findEffect)}findEffect(tree);assert.ok(bootstrap);
test('cold-start storage discovery cannot replace the native student index with a stale renderer cache',async()=>{
 const existing=[{id:'existing',name:'确认删除',rootPath:'D:\\既有资料\\语文',reportLocale:'zh-CN',languageProfile:{primaryLanguage:'zh-CN'}}];
 let native=structuredClone(existing),cache=[{id:'demo-zhangsan',name:'张三'}],state=structuredClone(cache),writes=0,bootstrapReads=0;
 const context=vm.createContext({navigator:{userAgent:'Windows NT synthetic'},hostStudentIndexReady:{current:false},defaultStorageConfig:{},activeStorageConfig:{},
  bridge:()=>({getAppBootstrap:async()=>JSON.stringify(++bootstrapReads<2?{ok:false,code:'archive_busy'}:{ok:true,students:existing}),getStorageConfig:async()=>JSON.stringify({platform:'windows',baseDir:'D:\\新配置'}),
   syncStudents:async raw=>{writes++;native=JSON.parse(raw);return JSON.stringify({ok:true})}}),
  setStorageConfig(){},setDraft:fn=>fn({name:'cache'}),pathsFor:name=>({root:'D:\\新配置\\'+name}),
  setStudents:value=>{state=typeof value==='function'?value(state):value},saveStudents:value=>{cache=structuredClone(value)},normalizeStudents:value=>value,
  setLicenseStatus(){},setHostPortDraft(){},setHostServiceMessage(){},setTimeout:fn=>setTimeout(fn,0),JSON});
 vm.runInContext(declaration('syncStudentsToHost')+'\n'+declaration('applyStorageConfig')+'\n('+stripTypeScriptTypes(bootstrap)+')();',context);
 for(let i=0;i<20&&!context.hostStudentIndexReady.current;i++)await new Promise(resolve=>setTimeout(resolve,2));
 assert.equal(bootstrapReads,2);
 assert.equal(writes,0);assert.deepEqual(native,existing);assert.deepEqual(state,existing);assert.deepEqual(cache,existing);
 assert.equal(context.hostStudentIndexReady.current,true);
 // A subsequent explicit edit can synchronize once native authority is known.
 await vm.runInContext('syncStudentsToHost([{id:"existing",name:"确认删除",grade:"八年级"}])',context);
 assert.equal(writes,1);assert.equal(native[0].name,'确认删除');assert.equal(native[0].grade,'八年级');
});
