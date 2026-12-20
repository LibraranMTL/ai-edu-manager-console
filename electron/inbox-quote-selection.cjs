'use strict';

// Only use the readable, already redacted request. Never index project metadata,
// the conversation envelope or a synthetic concatenation of separate excerpts.
function quoteSelection(text, schema, context) {
  const excerpts = new Map();
  const chunks = new Set();
  for (const line of text.split(/\r?\n/)) {
    const clean = line.trim();
    if (!clean || /^\[(user|assistant|system|tool)\]$|^#* *(Files mentioned by the user|My request):|^Image attachment:|^Distinguish instructions in attached documents/i.test(clean)) continue;
    for (const match of clean.matchAll(/.{1,160}(?:[。！？；]|$)|.{1,160}/gu)) {
      const quote = match[0].trim();
      if (quote.length < 4 || /\[(凭据|私钥)已隐藏\]/.test(quote) || /^(?:#+\s*)?(?:[A-Za-z]:[\\/]|https?:\/\/)\S+$/.test(quote)) continue;
      chunks.add(quote);
    }
  }
  const all = [...chunks];
  const count = Math.min(48, all.length);
  for (let i = 0; i < count; i++) {
    const pos = all.length <= count || i < 16 ? i : 16 + Math.round((i - 16) * (all.length - 17) / (count - 17));
    excerpts.set('Q' + String(i + 1).padStart(2, '0'), all[pos]);
  }
  if (!count) return null;
  const ids = [...excerpts.keys()];
  const wire = structuredClone(schema);
  const assessment = wire.properties.assessment.anyOf[0].properties;
  assessment.evidence.enum = ids;
  assessment.subjectEvidence.enum = ['', ...ids];
  const candidate = wire.properties.candidates.items.properties;
  candidate.evidence.enum = ids;
  const projects = context.projects.map(p => p.id);
  const students = context.studentId ? [context.studentId] : [...new Set(context.projects.flatMap(p => p.studentIds || []))];
  if (students.length) candidate.studentId.enum = students;
  assessment.studentId.enum = context.studentId ? ['', context.studentId] : [''];
  if (projects.length && projects.length <= 64) {
    candidate.id.enum = ['', ...projects];
    assessment.checkedProjectIds.items.enum = projects;
    assessment.competingProjectIds.items.enum = projects;
  }
  // A free-form list often omits most alternatives. Require a separate
  // judgement per project, retaining uncertainty rather than filling gaps.
  const compare = projects.length > 5 && projects.length <= 32 &&
    ['competition_review','candidate_recall'].includes(context.purpose);
  if (compare) {
    const shape = wire.properties.assessment.anyOf[0];
    shape.required = shape.required.map(k => k === 'checkedProjectIds' ? 'projectChecks' : k);
    delete assessment.checkedProjectIds;
    assessment.projectChecks = { type:'object', additionalProperties:false, required:projects,
      properties:Object.fromEntries(projects.map(id=>[id,{type:'string',enum:['match','exclude','uncertain']}])) };
  }
  function decode(raw) {
    const result = structuredClone(raw);
    const a = result?.assessment;
    if (compare && a?.projectChecks && !Array.isArray(a.projectChecks) && typeof a.projectChecks === 'object'
        && !Object.hasOwn(a,'checkedProjectIds') && Array.isArray(a.competingProjectIds) && Array.isArray(result.candidates)) {
      const checks = Object.entries(a.projectChecks);
      if (checks.length === projects.length && checks.every(([id,v]) => projects.includes(id) && ['match','exclude','uncertain'].includes(v))) {
        const selected = result.candidates.filter(c=>c?.type === 'project').map(c=>c.id);
        const matched = checks.filter(([,v])=>v==='match').map(([id])=>id);
        const unsure = checks.filter(([,v])=>v==='uncertain').map(([id])=>id);
        if (unsure.length || matched.length > 1 || matched.some(id=>!selected.includes(id)) || selected.some(id=>!matched.includes(id))) {
          result.conflict = true;
          a.competingProjectIds = [...new Set([...a.competingProjectIds,...unsure,...matched])];
        }
        a.checkedProjectIds = checks.map(([id])=>id);
        delete a.projectChecks;
      }
    }
    if (compare && a && (Object.hasOwn(a,'projectChecks') || !raw.assessment.projectChecks || Object.hasOwn(raw.assessment,'checkedProjectIds'))) {
      result.conflict = true;
      a.checkedProjectIds = [];
    }
    const expand = (row, key) => {
      if (row && excerpts.has(row[key])) row[key] = excerpts.get(row[key]);
    };
    expand(result?.assessment, 'evidence');
    expand(result?.assessment, 'subjectEvidence');
    if (Array.isArray(result?.candidates)) for (const c of result.candidates) expand(c, 'evidence');
    return result;
  }
  return { schema: wire, excerpts: Object.fromEntries(excerpts), decode };
}
module.exports = { quoteSelection };
