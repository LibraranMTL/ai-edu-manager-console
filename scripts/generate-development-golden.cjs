'use strict';
const fs=require('node:fs'),path=require('node:path'),s=require('../electron/development-scoring.cjs'),n=require('../electron/career-navigation.cjs');
const definition=require('../shared/development-rubric.json').dimensions.find(d=>d.id==='1a');
const now='2026-12-09T12:00:00.000Z';
const row=(id,level,at,extra={})=>({id,studentId:'synthetic',dimensionId:'1a',level,observedAt:at,sourceGroupId:id,sourceUri:'fixture://'+id,excerpt:'Synthetic observed behavior.',rubricVersion:'fixture-v1',confidence:'high',assistance:'independent',...extra});
const cases=[[],[row('one',4,'2026-12-08')],[row('a',4,'2026-11-10'),row('b',6,'2026-12-08')],
  [row('a',4,'2026-11-10',{sourceGroupId:'same'}),row('b',6,'2026-12-08',{sourceGroupId:'same'})],
  [row('a',2,'2026-12-05'),row('b',7,'2026-12-08')],
  [row('old',8,'2026-01-01'),row('future',5,'2026-12-10'),row('undated',4,''),row('revoked',4,'2026-12-08',{revoked:true})],
  [row('supported',7,'2026-12-08',{assistance:'supported',confidence:'low'}),row('independent',4,'2026-12-06')],
  [row('a',4,'2026-11-10'),row('b',4,'2026-11-17')]];
const scores=cases.map(observations=>({definition,observations,now,expected:s.scoreDimension(definition,observations,new Date(now))}));
const proof={verified:true,reviewStatus:'approved',at:'2026-01-01'};
const navCases=[{records:[],project:null},{records:[{table:'ani',pointId:1,kind:'plan',goal:'g',action:'a',due:'2026-12-31',at:'2026-12-01'}],project:null},
 {records:[{table:'ani',pointId:1,kind:'evidence',reviewStatus:'pending',sourceUri:'fixture://a',at:'2026-01-01'},{table:'fei',pointId:48,kind:'evidence',reviewStatus:'approved',sourceUri:'fixture://b',at:'2026-01-01'}],project:{levels:[proof,null,proof],fields:{name:proof},groups:{4:proof}}},
 {records:[],project:{levels:Array(13).fill(proof),fields:Object.fromEntries(n.CORE.map(k=>[k,proof])),groups:Object.fromEntries(Array.from({length:12},(_,i)=>[i+4,proof]))}}];
const payload={schema:'development-scoring-golden-v1',scores,navigation:navCases.map(input=>({...input,asOf:'2026-12-09',expected:n.navigationMetrics(input.records,input.project,'2026-12-09',true)}))};
const file=path.join(__dirname,'../android-standalone-manager/app/schemas/development-golden.json'),content=JSON.stringify(payload,null,2)+'\n';
if(process.argv.includes('--check')){if(fs.readFileSync(file,'utf8')!==content)throw Error('Development golden fixtures are stale');}else fs.writeFileSync(file,content);
console.log(JSON.stringify({scoreCases:scores.length,navigationCases:navCases.length}));
