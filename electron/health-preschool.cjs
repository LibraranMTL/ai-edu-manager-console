'use strict';
const {createHash}=require('node:crypto');
const scoring=require('./development-scoring.cjs');
const rubric=require('../shared/development-rubric.json');
const {portableStudentIdentity}=require('./education-growth-compatibility.cjs');
const {anchors}=require('./health-semantics.cjs');
const key=arr=>createHash('sha256').update(JSON.stringify(arr)).digest('hex').slice(0,26);
const norm=x=>x.normalize('NFKC').toLowerCase().replace(/[\s,.，。！!：:;；]/g,'');
const excluded=/建议|计划|目标|尝试|可能|不会|不能|未能|无法|没有|辅助|帮助|需扶|练习|训练|not |never |cannot|can't|should |plan |with help|unable /i;
function observation(note,record,semantic){
  const match=semantic?.evidence?.find(e=>e.source===record.source&&e.offset===note.offset&&e.text===note.value&&e.dimension);
  const exact=anchors.filter(a=>a.text.split(/\n\s*(?=[一-龥])/).some(x=>norm(x).length>=4&&norm(note.value)===norm(x)));
  const anchor=exact.length===1?exact[0]:null;
  const dims=[...new Set([...note.dimensions,anchor?.dimension,match?.dimension].filter(Boolean))];
  const incompatible=match&&anchor&&(match.dimension!==anchor.dimension||match.level!==anchor.level);
  // Model-only similarity does not establish a rubric level. Use only an exact
  // bilingual anchor or a source-labelled rubric observation with matching wording.
  const eligible=!!anchor&&!incompatible&&!excluded.test(note.value)&&!!note.group;
  return {dimensions:dims,excerpt:note.value,group:note.group||null,
    reason:!note.group?'missing_group':incompatible?'conflict':!eligible?'evidence_only':'anchored',
    ...(eligible?{level:anchor.level,dimensionId:anchor.dimension}:{})};
}
const groupId=x=>String(x||'').normalize('NFKC').trim().toLowerCase().replace(/^(?:活动编号|activity id)\s*:\s*/,'');
function assess(id,rows,educational,birthday,now=new Date(),healthRevision=null){
  const birth=Number.isFinite(Date.parse(birthday))&&new Date(birthday).toISOString().slice(0,10)===birthday?birthday:null;
  const definitions=rubric.dimensions.filter(d=>d.status==='active'&&/^[4-7]/.test(d.id));
  const materials=new Map((educational?.materials||[]).map(m=>[m.id,m]));
  const pool=[],index=new Map(),parent=[],affected=new Set(),conflicts=new Set();
  function root(i){
    while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}
    return i;
  }
  function offer(o,domain,materialGroup){
    const d=definitions.find(d=>d.id===o.dimensionId);
    const age=scoring.ageMonths(birth,o.observedAt),day=o.observedAt?.slice(0,10),time=Date.parse(o.observedAt);
    if(!d||!Number.isInteger(age)||age<0||age>=72||time>+now||time<+now-90*scoring.DAY||
        !Number.isInteger(o.level)||o.level<0||o.level>d.maxLevel||!groupId(o.sourceGroupId)||!norm(o.excerpt))return;
    if(domain==='health')affected.add(d.id);
    const i=pool.length;parent.push(i);pool.push({...o,domain,day});
    const tokens=['id:'+groupId(o.sourceGroupId),'text:'+day+':'+norm(o.excerpt.normalize('NFKC'))];
    if(materialGroup)tokens.push('id:'+groupId(materialGroup));
    if(o.sha256)tokens.push('file:'+day+':'+o.sha256);
    for(const token of tokens){
      const k=key([id,d.id,token]);
      if(index.has(k))parent[root(i)]=root(index.get(k));
      else index.set(k,i);
    }
  }
  if(educational?.studentId===id&&educational.rubricVersion===rubric.version){
    for(const o of educational.observations||[]){
      const m=materials.get(o.materialId);
      if(o.studentId!==id||o.rubricVersion!==rubric.version||o.revoked||!m?.activityGroupKnown||
          !m.sha256||m.sha256!==o.sha256||!o.excerpt||!o.sourceUri||!['high','medium'].includes(o.confidence))continue;
      offer(o,'education',m.sourceGroupId);
    }
  }
  for(const r of rows)for(const o of r.observations){
    if(!o.dimensionId||!o.group||!Number.isInteger(r.months)||r.months<0||r.months>=72)continue;
    offer({id:'h-'+key([r.source,o.dimensionId,o.group,o.excerpt]),studentId:id,dimensionId:o.dimensionId,level:o.level,
      sha256:r.sha256,observedAt:r.date+'T00:00:00.000Z',sourceUri:'health://source/'+r.source,sourceGroupId:o.group,
      excerpt:o.excerpt,confidence:'high',assistance:'unknown',rubricVersion:rubric.version},'health');
  }
  const clusters=new Map(),observations=[],sources=new Map(),scores=[],combined=[];
  let deduplicated=0,ambiguousGroups=0;
  pool.forEach((o,i)=>{
    const k=root(i);
    if(!clusters.has(k))clusters.set(k,[]);
    clusters.get(k).push(o);
  });
  for(const group of clusters.values()){
    const first=group[0];
    if(group.some(o=>o.level!==first.level||o.day!==first.day)){
      conflicts.add(first.dimensionId);ambiguousGroups++;continue;
    }
    deduplicated+=group.length-1;
    observations.push({...first,sourceGroupId:key([id,first.dimensionId,group.map(o=>o.id).sort()])});
    sources.set(first.id,group.map(o=>({domain:o.domain,id:o.id,source:o.domain==='health'?o.sourceUri.split('/').pop():o.materialId})));
  }
  for(const def of definitions){
    const value=scoring.scoreDimension(def,observations,now);
    const result=scoring.buildProfile({studentId:portableStudentIdentity(id).id,score:value,observations,now,
      modelId:'health-grounded-anchor-v2',rubricVersion:rubric.version});
    const conflict=conflicts.has(def.id)||!!value.conflicts.length;
    const approved=!!result?.publishable&&!conflict&&value.coverage.groups>=2&&value.coverage.spanDays>=7;
    const score={dimensionId:def.id,level:approved?value.level:null,groups:value.coverage.groups,
      spanDays:Math.floor(value.coverage.spanDays),sources:value.evidenceIds.flatMap(k=>sources.get(k)||[]),
      status:approved?'eligible':conflict?'conflict':'insufficient'};
    combined.push(score);
    if(affected.has(def.id))scores.push(score);
  }
  const objectives=[],age=scoring.ageMonths(birth,now);
  for(const objectiveId of ['4','5','6','7']){
    const defs=definitions.filter(d=>d.objectiveId===objectiveId);
    if(!defs.some(d=>affected.has(d.id)))continue;
    const total=scoring.objectiveTotal(defs,combined);
    const band=Number.isInteger(age)&&age>=0&&age<72?scoring.expected(rubric.objectiveExpectations[objectiveId]||[],age):null;
    objectives.push({id:objectiveId,total,band,classification:scoring.classify(total,band)});
  }
  const revision=key([id,birth,healthRevision,rows,rubric.version,now.toISOString().slice(0,10),pool,combined,objectives]);
  return {scores,objectives,ambiguousGroups,deduplicated,revision,rubricVersion:rubric.version};
}
module.exports={observation,assess};

