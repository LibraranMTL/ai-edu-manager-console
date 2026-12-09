const test=require('node:test'),assert=require('node:assert/strict');
const {dashboard,localizeDefinitions,OBJECTIVE_IDS}=require('../electron/development-view.cjs');
const rubric=require('../shared/development-rubric.json');
test('retained rubric has 25 original objective IDs and separate Chinese/English texts',()=>{
  assert.equal(OBJECTIVE_IDS.length,25);
  assert.deepEqual(OBJECTIVE_IDS.slice(-2),['37','38']);
  const defs=localizeDefinitions(rubric.dimensions);
  for(const def of defs){
    assert.ok(def.labels.title.zh&&def.labels.title.en,def.id);
    assert.doesNotMatch(def.labels.title.en,/[\u3400-\u9fff]/);
    for(const anchor of def.anchors){
      assert.ok(anchor.labels.zh&&anchor.labels.en,def.id+' '+anchor.level);
      assert.doesNotMatch(anchor.labels.en,/[\u3400-\u9fff]/);
      assert.equal(anchor.description,rubric.dimensions.find(d=>d.id===def.id).anchors.find(a=>a.level===anchor.level).description);
    }
  }
});
test('dashboard counts complete comparable objectives, distinct days and deduplicated material groups',()=>{
  const now=new Date('2026-12-09'),version='test',objectives=[{id:'7',dimensionIds:['7a','7b']}];
  const scores=[{dimensionId:'7a',evidenceIds:['a']},{dimensionId:'7b',evidenceIds:['b']}];
  const observations=['a','b'].map((id,i)=>({id,dimensionId:'7'+(i?'b':'a'),observedAt:'2026-12-08',rubricVersion:version}));
  const point=(id,at,total,revision=version)=>({id,at,rubricVersion:revision,scores,objectives:[{id:'7',dimensionIds:['7a','7b'],total}]});
  const materials=[{sha256:'one',sourceGroupId:'activity',activityGroupKnown:true,recordedAt:'2026-12-08'},{sha256:'one',sourceGroupId:'activity',activityGroupKnown:true,recordedAt:'2026-12-08'},{sha256:'two',sourceGroupId:'activity',activityGroupKnown:true,recordedAt:'2026-12-08'},{sha256:'old',sourceGroupId:'old',recordedAt:'2025-01-01'},{sha256:'unknown',sourceGroupId:'unknown',recordedAt:''}];
  const input={objectives,scores,observations,materials,rubricVersion:version,now,
    snapshots:[point('first','2026-11-01',8),point('same-day','2026-11-01T08:00Z',9),point('missing','2026-11-12',null),point('last','2026-12-08',12),point('other-rule','2026-12-08T02:00Z',1,'other')]};
  const d=dashboard(input);
  assert.equal(d.observed,1);assert.equal(d.total,25);assert.equal(d.tracked,1);assert.equal(d.up,1);assert.equal(d.changes[0].delta,3);
  assert.equal(d.materialCount,2);assert.equal(d.activities,1);assert.equal(d.undatedMaterials,1);
  assert.equal(dashboard({...input,days:30}).tracked,0);
  assert.equal(dashboard({...input,observations:observations.slice(1)}).tracked,0);
  assert.equal(dashboard({...input,snapshots:[point('one','2026-12-08',12)]}).tracked,0);
});
