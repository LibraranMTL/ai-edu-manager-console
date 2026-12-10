'use strict';
const crypto = require('node:crypto');
const { redact } = require('./structured-generation.cjs');
const VERSION = 'guidance-sections-v2';
const LABELS = { pathways: '升学路径', schools: '择校建议', majors: '专业探索', careers: '职业发展' };
const DETAILS = { pathways: ['routeOptions', 'milestones'], schools: ['schoolOptions', 'eligibility'], majors: ['majorOptions', 'trialCourses'], careers: ['roleOptions', 'practiceTasks'] };
const COMMON = ['studentBasis', 'facts', 'inferences', 'missing', 'conditions', 'limitations', 'alternatives', 'actions', 'sourceUrls'];
const strings = { type: 'array', items: { type: 'string' } };
const sectionSchema = key => ({ type: 'object', additionalProperties: false, required: [...COMMON, ...DETAILS[key]], properties: Object.fromEntries([...COMMON, ...DETAILS[key]].map(field => [field, strings])) });
const SECTIONS_SCHEMA = { type: 'object', additionalProperties: false, required: Object.keys(LABELS), properties: Object.fromEntries(Object.keys(LABELS).map(key => [key, sectionSchema(key)])) };
const COMPETITION_FIELDS = ['name', 'category', 'scope', 'organizer', 'officialUrl', 'eligibility', 'deadline', 'season', 'fees', 'matchReasons', 'preparation', 'risks', 'missing', 'sourceUrls'];
const COMPETITIONS_SCHEMA = { type: 'array', items: { type: 'object', additionalProperties: false, required: COMPETITION_FIELDS, properties: {
  ...Object.fromEntries(COMPETITION_FIELDS.map(key => [key, ['matchReasons', 'preparation', 'risks', 'missing', 'sourceUrls'].includes(key) ? strings : { type: 'string' }])),
  category: { type: 'string', enum: ['science_innovation', 'social_practice'] },
  scope: { type: 'string', enum: ['domestic', 'international'] },
} } };
function list(value) { return [...new Set((Array.isArray(value) ? value : []).map(x => String(x || '').trim().slice(0, 1000)).filter(Boolean))].slice(0, 15); }
function sections(raw, sources) {
  if (!raw) return null; // Read legacy plans, but never present shared legacy prose as four independent results.
  const urls = new Set(sources.map(x => x.url));
  const result = {};
  for (const key of Object.keys(LABELS)) {
    const value = raw[key];
    if (!value || typeof value !== 'object') throw new Error(`缺少${LABELS[key]}独立研究结果`);
    if ([...COMMON, ...DETAILS[key]].some(field => !Array.isArray(value[field]))) throw new Error(`${LABELS[key]}字段不符合结构化合同`);
    const section = Object.fromEntries([...COMMON, ...DETAILS[key]].map(field => [field, list(value[field])]));
    if (section.sourceUrls.some(url => !urls.has(url))) throw new Error(`${LABELS[key]}引用了未核验来源`);
    if (section.facts.length && !section.sourceUrls.length) throw new Error(`${LABELS[key]}事实缺少来源`);
    if (!section.missing.length && !section[DETAILS[key][0]].length) throw new Error(`${LABELS[key]}没有专属决策内容或资料不足说明`);
    result[key] = section;
  }
  const signatures = Object.keys(LABELS).filter(key => result[key].facts.length || result[key][DETAILS[key][0]].length).map(key => JSON.stringify([result[key].facts, result[key].actions, result[key][DETAILS[key][0]], result[key][DETAILS[key][1]]]));
  if (new Set(signatures).size !== signatures.length) throw new Error('四类规划结果重复，未形成独立决策；本次结果未保存');
  return result;
}
function competitions(raw, sources, now,locale='zh-CN') {
  if (!Array.isArray(raw)) throw new Error('比赛研究没有返回结构化候选');
  const urls = new Set(sources.map(x => x.url));
  const official = new Set(sources.filter(x => x.official).map(x => x.url));
  const seen = new Set();
  return raw.slice(0, 20).map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw Object.assign(new Error(`第 ${index + 1} 项比赛不是结构化对象，请重新研究`), { code: 'COMPETITION_INVALID_ITEM' });
    const value = Object.fromEntries(COMPETITION_FIELDS.map(key => [key, Array.isArray(item[key]) ? list(item[key]) : String(item[key] || '').trim().slice(0, 1000)]));
    for (const key of ['name', 'category', 'scope']) {
      const valid = key === 'name' ? typeof item.name === 'string' && Boolean(value.name) : COMPETITIONS_SCHEMA.items.properties[key].enum.includes(value[key]);
      if (!valid) throw Object.assign(new Error(`第 ${index + 1} 项比赛字段 ${key} 不符合合同${key === 'name' ? '：须为非空名称' : `：仅允许 ${COMPETITIONS_SCHEMA.items.properties[key].enum.join(' / ')}`}；本次不保存，请重新研究`), { code: 'COMPETITION_INVALID_FIELD', field: key, itemIndex: index });
    }
    if (COMPETITION_FIELDS.filter(key => ['matchReasons', 'preparation', 'risks', 'missing', 'sourceUrls'].includes(key)).some(key => !Array.isArray(item[key]))) throw Object.assign(new Error(`第 ${index + 1} 项比赛列表字段格式无效`), { code: 'COMPETITION_INVALID_FIELD' });
    if (!official.has(value.officialUrl) || !value.sourceUrls.length || value.sourceUrls.some(url => !urls.has(url))) throw new Error('比赛资格和时间必须引用已打开的主办方官方来源');
    if (!value.matchReasons.length || !value.preparation.length || !value.eligibility) throw new Error('比赛缺少个性化依据、资格或准备行动');
    if (seen.has(value.officialUrl)) throw new Error('重复比赛来源');
    seen.add(value.officialUrl);
    if (value.deadline && (!/^\d{4}-\d{2}-\d{2}$/.test(value.deadline) || Number.isNaN(Date.parse(value.deadline)) || new Date(value.deadline).toISOString().slice(0, 10) !== value.deadline)) throw new Error('比赛截止日期无效');
    const expired = value.deadline && new Date(`${value.deadline}T23:59:59Z`) < now;
    return { ...value, id: crypto.createHash('sha256').update(value.officialUrl).digest('hex').slice(0, 20), status: expired ? 'closed' : 'verify_eligibility', missing: [...value.missing, ...(locale==='en'?require('./planning-generated-language.cjs').englishDefaults([...(!value.deadline?['当前届报名截止时间未核实，不代表正在开放报名']:[]),'参赛资格需按官方规则逐项核对；推荐不等于资格确认']):[...(!value.deadline?['当前届报名截止时间未核实，不代表正在开放报名']:[]),'参赛资格需按官方规则逐项核对；推荐不等于资格确认'])] };
  });
}
function shareDocument(kind, value, student, latestCheck) {
  if (!value) throw new Error('尚无可分享的有效建议版本');
  // Locale belongs to this saved version, never to the reader's current UI.
  const locale=require('../shared/report-language-policy.cjs').resolveReportLanguage({reportLocale:value.reportLocale||'zh-CN'}).locale;
  const en=locale==='en', t=(zh,english)=>en?english:zh;
  const heading=kind==='topics'?t('选题建议','Topic suggestions'):t('规划总览','Planning overview');
  const lines=[`# ${heading}`,'',t('版本：','Version: ')+value.version+' · '+t('生成时间：','Generated: ')+value.createdAt,
    t('分享范围：建议摘要，不含原始档案、原始文件或证据快照。','Shared scope: recommendation summary; original records, files and evidence snapshots are excluded.'),
    t('事实、推断与待核实内容应分别阅读；不自动创建项目、报名或申请。','Read facts, inferences and unverified items separately. This document does not create projects, register entries or submit applications.'),''];
  const add=(label,values)=>{if(values?.length)lines.push(`## ${label}`,...values.map(x=>`- ${x}`),'');};
  if(kind==='topics'){
    lines.push(t('本版本为本地学生依据生成的建议，不代表经过最新联网核验。','These recommendations use the saved student evidence and have not undergone a current web verification.'),'');
    for(const item of value.candidates||[]){
      lines.push(`## ${item.title}`,item.realWorldProblem||'',t('适配推断：','Fit inference: ')+(item.fitReason||''));
      add(t('学生依据（事实/推断/缺失）','Student evidence (facts, inferences and gaps)'),(item.studentEvidence||[]).map(x=>`${x.kind}: ${x.text}`));
      add(t('研究与实践路径','Research and practice steps'),item.path);add(t('预期成果','Expected outcomes'),item.expectedOutcomes);
      add(t('安全与伦理','Safety and ethics'),item.safetyEthics);add(t('待核实','To verify'),item.verifyItems);
    }
  }else{
    lines.push(t('版本来源抓取时间：','Saved source retrieval time: ')+(value.verifiedAt||t('未记录','Not recorded')),
      t('该时间只属于保存版本，不表示刚刚联网核验。','This timestamp belongs to the saved version and does not imply a new web check.'),'');
    const fields={routeOptions:['路径选项','Route options'],milestones:['阶段节点','Milestones'],schoolOptions:['院校选项','School options'],eligibility:['准入条件','Eligibility'],majorOptions:['专业选项','Major options'],trialCourses:['试学课程','Trial courses'],roleOptions:['岗位选项','Role options'],practiceTasks:['实践任务','Practice tasks'],studentBasis:['学生依据','Student basis'],facts:['事实','Facts'],inferences:['推断','Inferences'],missing:['缺失信息','Missing information'],conditions:['适用条件','Conditions'],limitations:['局限','Limitations'],alternatives:['备选方案','Alternatives'],actions:['近期行动','Actions'],sourceUrls:['来源链接','Source links']};
    const labels={pathways:'Education pathways',schools:'School recommendations',majors:'Major exploration',careers:'Career roles'};
    if(value.sections)for(const [key,section] of Object.entries(value.sections)){
      lines.push(`## ${en?labels[key]:LABELS[key]}`);
      for(const field of [...DETAILS[key],...COMMON])add(fields[field][en?1:0],section[field]);
    }else add(t('旧版总览（未分模块研究）','Legacy overview (research not separated by module)'),value.findings);
    add(t('可核验来源','Verifiable sources'),(value.sources||[]).map(x=>`${x.title} — ${x.url} · ${x.fetchedAt}`));
  }
  const content=redact(lines.join('\n'),student).replace(/[A-Za-z]:[\\/][^\s)]+/g,t('[本地路径已移除]','[local path removed]')).replace(/student:[^\s]+/g,t('[学生标识已移除]','[student identifier removed]'));
  if(Buffer.byteLength(content)>512*1024)throw new Error('分享摘要超出大小限制');
  return {kind,versionId:value.id,reportLocale:locale,createdAt:value.createdAt,name:`${heading}-v${value.version}.md`,content,sha256:crypto.createHash('sha256').update(content).digest('hex')};
}

module.exports = { VERSION, LABELS, DETAILS, COMMON, SECTIONS_SCHEMA, COMPETITIONS_SCHEMA, sections, competitions, shareDocument };
