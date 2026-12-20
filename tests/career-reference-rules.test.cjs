'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const nav=require('../electron/career-navigation.cjs');
const at='2026-12-01';
const quantification={tool:'校验工具原文',data:'结构化数据原文',curve:'学习曲线原文'};
const proof=(table,pointId,extra={})=>({id:table+pointId,table,pointId,kind:'evidence',sourceUri:'fixture://source',at,reviewStatus:'approved',...extra});

test('plans, future, revoked, rejected and pending evidence do not increase actual scores',()=>{
  const rows=[{table:'ani',pointId:13,kind:'plan',goal:'目标',action:'行动',due:'2027-01-01',at},
    proof('ani',14,{effectiveDate:'2026-12-17'}),proof('ani',15,{reviewStatus:'pending'}),proof('ani',16,{revoked:true}),proof('ani',17,{reviewStatus:'rejected'})];
  const n=nav.navigationMetrics(rows,null,'2026-12-16',true);
  assert.equal(n.ani.score,0);assert.equal(n.ani.plans,1);assert.equal(n.ani.points[14].pending.length,1);
  assert.equal(n.ani.reference.completed,0);assert.equal(n.ani.reference.score,0);
  assert.equal(n.ani.reference.plans,1);
});
test('24/16 aggregation deduplicates grade sub-stages and keeps preschool preparation separate',()=>{
  const rows=[proof('ani',13,{quantification}),proof('ani',19,{quantification}),proof('ani',1,{quantification}),
    proof('fei',11,{quantification})];
  const n=nav.navigationMetrics(rows,null,'2026-12-16',true);
  assert.equal(n.ani.reference.total,24);assert.equal(n.fei.reference.total,16);
  assert.equal(n.ani.reference.completed,1);assert.equal(n.ani.reference.score,100/24);
  assert.equal(n.ani.facts,3);assert.equal(n.fei.reference.completed,1);
  assert.equal(n.fei.reference.score,6.25);assert.equal(n.fei.reference.weightedScore,15);
});
test('evidence without quantification is visible without being silently upgraded to a quantified tool',()=>{
  const n=nav.navigationMetrics([proof('ani',13)],null,'2026-12-16',true);
  assert.equal(n.ani.reference.facts,1);assert.equal(n.ani.reference.completed,0);
  assert.equal(n.ani.reference.score,0);assert.equal(n.ani.score,100/72);
});
test('complete reference coverage reaches 100 without mixing PMI denominators or a synthetic LSI',()=>{
  const rows=[];
  for(const table of ['ani','fei'])for(const stage of [2,5,7,9])for(let c=0;c<nav.COLUMNS[table].length;c++)rows.push(proof(table,stage*nav.COLUMNS[table].length+c+1,{quantification}));
  const n=nav.navigationMetrics(rows,{levels:[],fields:{},groups:{}},'2026-12-16',true);
  assert.equal(n.ani.reference.score,100);assert.equal(n.fei.reference.score,100);assert.equal(n.fei.reference.weightedScore,100);
  assert.equal(n.pmi.coverage90,null);assert.equal(n.pmi.coverage130,null);assert.equal(n.reference.lsi,null);
});
test('project levels are continuous and revoked proofs cannot contribute even in compatibility mode',()=>{
  const p={verified:true,at,reviewStatus:'approved'};
  const n=nav.navigationMetrics([],{levels:[p,{...p,revoked:true},p],fields:{name:p,baseline:{...p,reviewStatus:'rejected'},qcd:{...p,effectiveDate:'2026-12-17'}},groups:{}},'2026-12-16');
  assert.equal(n.pmi.level,1);assert.equal(n.pmi.coreCount,1);
});
test('quantification excerpts must be source-bound and cannot smuggle unrecognized keys',()=>{
  assert.deepEqual(nav.validateQuantification(quantification,Object.values(quantification).join('；')),quantification);
  assert.throws(()=>nav.validateQuantification(quantification,'其他原文'),/原文/);
  assert.throws(()=>nav.validateQuantification({score:100},''),/字段/);
  assert.equal(nav.validateQuantification({},''),undefined);
});
