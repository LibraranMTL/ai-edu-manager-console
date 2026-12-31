'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{test}=require('node:test');
const main=fs.readFileSync(path.join(__dirname,'../electron/main.cjs'),'utf8');
function load(name,ctx={}){
 const start=main.indexOf('function '+name+'(');assert(start>=0);
 return Function(...Object.keys(ctx),'return ('+main.slice(start,main.indexOf('\n}',start)+2)+')')(...Object.values(ctx));
}
test('profile: both optional fields normalize, survive an old writer and clear independently',()=>{
 const residenceFields=load('residenceFields',{normalizeResidenceField:load('normalizeResidenceField')});
 const host=load('toHostStudent',{path,residenceFields,sanitizeName:x=>x,isKnownAgentSource:()=>true,isActiveAgentTool:()=>true,studentActivity:()=> 'active',
 disabledPeriodicTaskGroups:()=>[],normalizeMaterialSources:()=>[],require:require('node:module').createRequire(path.resolve(__dirname,'../electron/main.cjs'))});
 const before=host({name:'A',id:'a',rootPath:'root',summaryPath:'summary',rawPath:'raw'});
 assert.equal(before.nationality,'');assert.equal(before.residenceVisaStatus,'');
 const saved=JSON.parse(JSON.stringify(host({...before,nationality:'  Canada  ',residenceVisaStatus:'Study permit'})));
 assert.deepEqual(residenceFields({},saved),{nationality:'Canada',residenceVisaStatus:'Study permit'});
 assert.deepEqual(residenceFields({residenceVisaStatus:''},saved),{nationality:'Canada',residenceVisaStatus:''});
 assert.equal(residenceFields({nationality:'x'.repeat(200)}).nationality.length,100);
 assert.match(main,/residenceFields\(student,existing\)/);
});
test('terminal projection excludes nationality and visa, cloud fields have no default inclusion',()=>{
 const project=load('terminalStudentRecord',{readUploadRecords:()=>[],readStudentMaterials:()=>[],readStudentDigestState:()=>({}),
 studentTerminalProgress:()=>({}),terminalFileStats:()=>({}),studentLoginQrPayload:()=>''});
 const view=project({id:'a',name:'A',nationality:'Canadian',residenceVisaStatus:'Study permit'});
 assert(!('nationality' in view||'residenceVisaStatus' in view));
 assert(!require('../electron/cloud-report-runtime.cjs').DEFAULT_PROFILE_FIELDS.some(x=>/visa|nationality/i.test(x)));
});
