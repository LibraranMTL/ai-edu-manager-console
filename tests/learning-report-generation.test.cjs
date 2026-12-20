'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { REPORT_KINDS, PROFILE, reportInput, renderReportDraft, generateReportDraft } = require('../electron/learning-report-generation.cjs');
const { validateReportDraftForAutoPublish, frontmatterValue } = require('../electron/report-auto-publication.cjs');
const { publishValidatedReport } = require('../electron/learning-report-workflow.cjs');
const { createLlmApiProvider } = require('../electron/llm-api-provider.cjs');
const { resolvePolicy, providersFor } = require('../electron/agent-control-plane.cjs');

const identity = { studentId: 'synthetic-student', periodStart: '2026-12-01', periodEnd: '2026-12-07', growthFingerprint: 'synthetic-growth' };
const evidence = [
  { id: 'e11', status: 'confirmed', title: '实验日志', observation: '独立完成纸桥承重实验，记录了三组载荷。' },
  { id: 'e12', status: 'watching', title: '复测记录', observation: '重新整理数据的能力尚待复测。' },
];
const headings = [
  ['一句话画像', '学习优势', '当前短板', '兴趣与动力', '学习习惯与执行力', '适合的学习方式', '家长沟通注意点', '依据来源'],
  ['最近 7 天变化', '最近 30 天变化', '能力变化', '习惯变化', '问题变化', '目标变化', '依据来源'],
  ['本阶段核心进展', '主要问题', '关键证据', '下一阶段目标', '建议行动', '依据来源'],
  ['本周重点', '建议行动', '依据来源'],
];
const taskFor = (kind, index) => ({ kind, sourceType: 'student', sourceId: identity.studentId,
  input: { ...identity, ...(kind === 'weekly_action' ? { date: identity.periodStart, weekStart: identity.periodStart, weekEnd: identity.periodEnd } : {}), eligibleEvidenceIds: evidence.map(item => item.id), eligibleEvidence: evidence },
  expectedOutput: { requiredSections: headings[index] } });
const response = task => ({ ...identity, sections: task.expectedOutput.requiredSections.map((heading, i) => ({
  heading, points: i < evidence.length ? [{ text: evidence[i].observation, evidenceIds: [evidence[i].id] }] : [],
})) });
const verify = (content, overrides) => validateReportDraftForAutoPublish({
  content, studentId: identity.studentId, expectedFingerprint: identity.growthFingerprint,
  growthIndex: { sourceFingerprint: identity.growthFingerprint, evidence }, sourceAccessible: () => true, ...overrides,
});

test('报告使用调度中心顺序并保留明确关闭的报告合同', () => {
  const scope = { studentId: identity.studentId };
  const global = { enabled: true, order: ['llm-api', 'workbuddy', 'codex'], providerModes: { workbuddy: 'manual_only' } };
  assert.deepEqual(providersFor(resolvePolicy({ global }, scope, PROFILE), PROFILE), ['llm-api', 'codex']);
  global.learningReportProfilesInitialized = true;
  global.providerProfiles = { 'llm-api': ['classification_readonly.v1'] };
  assert.deepEqual(providersFor(resolvePolicy({ global }, scope, PROFILE), PROFILE), ['codex']);
});

test('拒绝跨学生、跨周期、伪造引用和已经失效的证据', () => {
  const task = taskFor(REPORT_KINDS[0], 0), input = reportInput(task);
  for (const override of [{ studentId: 'other' }, { periodEnd: '2026-12-12' }, { growthFingerprint: 'changed' }]) {
    assert.throws(() => renderReportDraft(input, { ...response(task), ...override }, '2026-12-07'));
  }
  const forged = response(task);
  forged.sections[0].points[0].evidenceIds = ['outside'];
  assert.throws(() => renderReportDraft(input, forged, '2026-12-07'));
  const draft = renderReportDraft(input, response(task), '2026-12-07');
  assert.match(draft, /待观察：/);
  assert.equal(verify(draft, { sourceAccessible: () => false }).valid, false);
  assert.equal(verify(draft, { growthIndex: { sourceFingerprint: 'latest', evidence } }).valid, false);
});

test('四类报告通过生成、证据核对和正式发布函数', { timeout: 1_020_000 }, async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'education-report-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const live = process.env.EDU_REPORT_TEST_OLLAMA === '1';
  const provider = live ? createLlmApiProvider({ directory: path.join(dir, 'profile'), request: async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:11434/v1/chat/completions');
    const payload = JSON.parse(options.body);
    assert.equal(payload.model, 'qwen4:35b-a3b');
    assert.equal(payload.response_format.json_schema.name, 'learning_report');
    const result = await fetch(url, options);
    assert.equal((await result.clone().json()).model, 'qwen4:35b-a3b');
    return result;
  } }) : null;
  if (provider) await provider.save({ revision: 0, protocol: 'openai-chat', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen4:35b-a3b' });
  for (const [index, kind] of REPORT_KINDS.entries()) {
    await t.test(kind, async () => {
      const task = taskFor(kind, index);
      const adapter = provider || { generate: async () => response(task) };
      const start = performance.now();
      const draft = await generateReportDraft({ adapter, task, updated: '2026-12-07', timeoutMs: 240_000 });
      const checked = verify(draft);
      assert.equal(checked.valid, true, checked.errors.join('; '));
      assert.ok(checked.citedEvidenceIds.length > 0);
      const stagingPath = path.join(dir, `${kind}.draft.md`);
      const publishPath = path.join(dir, `${kind}.md`);
      fs.writeFileSync(stagingPath, draft);
      assert.equal(publishValidatedReport({ stagingPath, publishPath, updated: '2026-12-07' }).ok, true);
      const published = fs.readFileSync(publishPath, 'utf8');
      assert.equal(frontmatterValue(published, 'status'), 'published');
      assert.equal(verify(published).valid, true);
      t.diagnostic(`${kind}: ${Math.round(performance.now() - start)}ms, ${checked.citedEvidenceIds.length} evidence IDs`);
    });
  }
});
