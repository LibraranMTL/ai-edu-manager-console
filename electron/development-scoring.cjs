'use strict';
const { canPublishEducationClaim } = require('./education-domain-protocol.cjs');
const DAY = 86400000;
function ageMonths(birth, at) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(birth || ''))) return null;
  const b = new Date(birth), d = new Date(at);
  if (![b.getTime(), d.getTime()].every(Number.isFinite) || d < b) return null;
  return (d.getUTCFullYear()-b.getUTCFullYear())*12+d.getUTCMonth()-b.getUTCMonth()-(d.getUTCDate()<b.getUTCDate()?1:0);
}
function expected(bands, months) { return months === null ? null : bands.find(b => months>=b.minMonths && months<b.maxMonths) || null; }
function weightedMedian(rows) {
  const sorted=rows.slice().sort((a,b)=>a.level-b.level), total=sorted.reduce((n,r)=>n+r.weight,0);let acc=0;
  for(const r of sorted){acc+=r.weight;if(acc>=total/2)return r.level;}return null;
}
function scoreDimension(definition, observations, now = new Date()) {
  const t=+now;
  const valid=observations.filter(o=>o.dimensionId===definition.id&&!o.revoked&&o.rubricVersion&&Number.isInteger(o.level)&&o.level>=0&&o.level<=definition.maxLevel);
  const dated=valid.filter(o=>Number.isFinite(Date.parse(o.observedAt))&&Date.parse(o.observedAt)<=t&&Date.parse(o.observedAt)>=t-90*DAY);
  const groups=new Map();
  for(const o of dated){const key=o.sourceGroupId;const old=groups.get(key);if(!old||Date.parse(o.observedAt)>Date.parse(old.observedAt))groups.set(key,o);}
  const rows=[...groups.values()].map(o=>({...o,weight:(o.confidence==='high'?1:.6)*(o.assistance==='independent'?1:.6)*2**(-(t-Date.parse(o.observedAt))/(30*DAY))}));
  const level=rows.length?weightedMedian(rows):null;
  const times=rows.map(o=>Date.parse(o.observedAt));
  const conflicts=rows.filter(a=>rows.some(b=>a.id!==b.id&&Math.abs(Date.parse(a.observedAt)-Date.parse(b.observedAt))<=7*DAY&&Math.abs(a.level-b.level)>=3)).map(o=>o.id);
  return {dimensionId:definition.id,level,confidence:rows.length>=2&&!conflicts.length?'medium':'low',coverage:{materials:valid.length,groups:groups.size,spanDays:times.length?(Math.max(...times)-Math.min(...times))/DAY:0},evidenceIds:rows.map(o=>o.id),conflicts,validFrom:times.length?new Date(Math.min(...times)).toISOString():'',validTo:times.length?new Date(Math.max(...times)).toISOString():''};
}
function objectiveTotal(defs, scores) { const values=defs.map(d=>scores.find(s=>s.dimensionId===d.id)?.level);return values.length&&values.every(Number.isInteger)?values.reduce((a,b)=>a+b,0):null; }
function classify(value, band){return value===null||!band?'unknown':value<band.low?'below':value>band.high?'above':'within';}
function buildProfile({studentId,score,observations,now,modelId,rubricVersion}) {
  if(score.level===null)return null;
  const evidence=score.evidenceIds.map(id=>observations.find(o=>o.id===id)).filter(Boolean).map(o=>({id:o.id,studentId,sourceUri:o.sourceUri,sourceGroupId:o.sourceGroupId,sourceType:'learning_artifact',actorRole:o.actorRole||'system',excerpt:o.excerpt,observedAt:o.observedAt}));
  const input={id:`development-${score.dimensionId}-${now.getTime()}`,subjectId:studentId,predicate:`development.${score.dimensionId}`,value:{level:score.level,rubricVersion},status:'confirmed',epistemicType:'inference',scope:'profile',confidence:score.confidence,evidence,validFrom:score.validFrom,validTo:score.validTo,expiresAt:new Date(+now+30*DAY).toISOString(),counterEvidenceReviewed:true,counterEvidenceCheck:{status:'completed',checkedAt:now.toISOString(),unresolvedCount:score.conflicts.length},publication:{mode:'automatic',publisherRole:'agent',publisherId:'education-growth',modelId,policyVersion:'development-scoring-v1',publishedAt:now.toISOString()}};
  const check=canPublishEducationClaim(input);return {claim:check.claim,publishable:check.publishable,errors:check.errors};
}
module.exports={DAY,ageMonths,expected,weightedMedian,scoreDimension,objectiveTotal,classify,buildProfile};
