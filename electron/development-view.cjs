'use strict';
const DAY = 86400000;
const translations = require('./development-text-translations.cjs');
const OBJECTIVE_IDS = [...Array.from({length:23}, (_, index) => String(index + 1)), '37', '38'];
const DOMAINS = [
  {id:'social', name:'社会情绪', objectives:['1','2','3']},
  {id:'physical', name:'身体运动', objectives:['4','5','6','7']},
  {id:'language', name:'语言交流', objectives:['8','9','10']},
  {id:'cognition', name:'认知探索', objectives:['11','12','13','14']},
  {id:'literacy', name:'早期读写', objectives:['15','16','17','18','19']},
  {id:'math', name:'数学思维', objectives:['20','21','22','23']},
  {id:'english', name:'英语发展', objectives:['37','38']},
];
function splitText(value) {
  const zh = [], en = [];
  let chineseBlock = false;
  for (const raw of String(value || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const index = line.search(/[\u3400-\u9fff]/);
    if (index < 0) {
      (chineseBlock ? zh : en).push(line);
      continue;
    }
    const prefix = line.slice(0,index).trim();
    if (/[a-z]{3}/i.test(prefix) && !chineseBlock) en.push(prefix);
    zh.push(line.slice(index).trim());
    chineseBlock = true;
  }
  return {zh:zh.join('\n'), en:en.join('\n')};
}
function titleText(value) {
  const text = splitText(value);
  return Object.fromEntries(Object.entries(text).map(([language, value]) => [language,
    value.replace(/^(?:Objective\s*\d+|目标\s*\d+|[a-z]\s*\.)\s*/i,'').trim()]));
}
function localizeDefinitions(dimensions) {
  return dimensions.map(definition => {
    const objectiveLines = String(definition.objectiveName || '').split(/\r?\n/).slice(0,2).join('\n');
    const title = titleText(definition.name);
    const objective=titleText(objectiveLines);
    if(definition.objectiveId==='16')objective.en='Chinese character recognition';
    const overrides={'16a':'Early Chinese character recognition','19a':'Early Chinese writing','38a':'Progress in speaking English','38c':'Progress in speaking English'};
    if(overrides[definition.id])title.en=overrides[definition.id];
    if (definition.id === '37a') title.en = 'Basic progress in listening to English';
    return {...definition, labels:{title, objective},
      anchors:definition.anchors.map(anchor => {
        const labels=splitText(anchor.description);
        for(const language of ['zh','en'])if(!labels[language])labels[language]=translations[definition.id]?.[language]?.[anchor.level]||'';
        return {...anchor,labels};
      })};
  });
}
function retainedSnapshot(snapshot) {
  return {...snapshot, objectives:snapshot.objectives.filter(o => OBJECTIVE_IDS.includes(o.id))};
}
function dashboard({objectives,scores,observations,snapshots,materials,rubricVersion,now,days=90}) {
  const cutoff = +now - days*DAY;
  const within = value => Number.isFinite(Date.parse(value)) && Date.parse(value)>=cutoff && Date.parse(value)<=+now;
  const evidenceIds = new Set(scores.flatMap(score => score.evidenceIds));
  const valid = observations.filter(row => evidenceIds.has(row.id) && row.rubricVersion===rubricVersion && within(row.observedAt));
  const byDimension = new Map(observations.map(row=>[row.id,row.dimensionId]));
  const observed = new Set(objectives.filter(o => valid.some(row => o.dimensionIds.includes(row.dimensionId))).map(o=>o.id));
  const daysMap = new Map();
  for (const snapshot of snapshots) {
    if (snapshot.rubricVersion!==rubricVersion || !within(snapshot.at)) continue;
    daysMap.set(new Date(Date.parse(snapshot.at)+8*60*60*1000).toISOString().slice(0,10),snapshot);
  }
  const checkpoints = [...daysMap.values()].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
  const changes = [];
  for (const objective of objectives) {
    const comparable = checkpoints.flatMap(snapshot => {
      const point = snapshot.objectives.find(o => o.id===objective.id);
      if (!point || point.total===null || JSON.stringify(point.dimensionIds)!==JSON.stringify(objective.dimensionIds)) return [];
      // A withdrawn source cannot continue supporting a current change summary.
      const evidence = snapshot.scores.filter(s=>objective.dimensionIds.includes(s.dimensionId)).flatMap(s=>s.evidenceIds);
      if (!evidence.length || evidence.some(id=>!byDimension.has(id))) return [];
      return [{at:snapshot.at,total:point.total}];
    });
    if (comparable.length<2) continue;
    const first=comparable[0], last=comparable.at(-1);
    changes.push({objectiveId:objective.id,delta:last.total-first.total,first,last});
  }
  const recentMaterials = materials.filter(material=>within(material.recordedAt));
  const uniqueMaterials = [...new Map(recentMaterials.map(row=>[row.sha256,row])).values()];
  return {
    total:OBJECTIVE_IDS.length, observed:observed.size,
    tracked:changes.length, up:changes.filter(row=>row.delta>0).length,
    stable:changes.filter(row=>row.delta===0).length, down:changes.filter(row=>row.delta<0).length,
    materialCount:uniqueMaterials.length, activities:new Set(uniqueMaterials.filter(row=>row.activityGroupKnown).map(row=>row.sourceGroupId)).size,
    undatedMaterials:materials.filter(row=>!row.recordedAt).length,
    domains:DOMAINS.map(domain=>({...domain,observed:domain.objectives.filter(id=>observed.has(id)).length})),
    changes, checkpoints,
  };
}
module.exports = {OBJECTIVE_IDS,DOMAINS,splitText,localizeDefinitions,retainedSnapshot,dashboard};
