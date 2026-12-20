'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHostLearningWorkflow } = require('../electron/host-learning-workflow.cjs');
const { reportLocale, reportDefinition } = require('../shared/host-language.cjs');
const { reportInput, renderReportDraft, generateReportDraft, REPORT_KINDS } = require('../electron/learning-report-generation.cjs');
const { validateReportDraftForAutoPublish } = require('../electron/report-auto-publication.cjs');
const { writeArchiveVersion, restoreArchiveVersion, recoverPlaceholderReportsFromArchive } = require('../electron/education-archive-version.cjs');
const { learningReportHtml } = require('../electron/report-export.cjs');

function fixture(overrides = {}) {
  let students = [], initialized = 0, active = true;
  const service = createHostLearningWorkflow({
    licenseActive: () => active, students: () => students, saveStudents: value => { students = value; }, normalize: s => s,
    workspaceExists: () => false, initialize: name => { initialized++; return { ok: true, rootPath: '/synthetic/' + name }; },
    pickFiles: async () => ({ canceled: true }), importFiles: () => { throw Error('Cancelled import must not write'); },
    digest: id => ({ ok: true, studentId: id }), status: () => ({ ok: true, userStatus: 'completed' }),
    reports: () => ({ ok: true, reports: [] }), generate: (id, kinds) => ({ ok: true, kinds }),
    read: () => ({ ok: true, content: 'synthetic' }), export: () => ({ ok: true, path: '/synthetic/report.md' }),
    ...overrides,
  });
  return { service, count: () => initialized, students: () => students, deactivate: () => { active = false; } };
}
const create = { action: 'create', uiLocale: 'en', requestId: 'synthetic-creation-001', name: 'Synthetic learner', reportLocale: 'en', learningLanguage: 'zh-CN' };

test('creation is serialized and replay-safe; learning and report language stay independent', async () => {
  const f = fixture();
  const [a, b] = await Promise.all([f.service.action(create), f.service.action(create)]);
  assert.equal(a.ok, true); assert.equal(b.replayed, true); assert.equal(f.count(), 1);
  assert.equal(a.student.reportLocale, 'en'); assert.equal(a.student.languageProfile.primaryLanguage, 'zh-CN');
  assert.equal((await f.service.action({ ...create, requestId: 'another-request-0001' })).ok, false);
  assert.equal((await f.service.action({ ...create, name: '../outside' })).ok, false);
});

test('workflow respects licensing, student boundaries, cancellation, and report-type allowlists', async () => {
  const f = fixture(), created = await f.service.action(create), studentId = created.student.id;
  const action = input => f.service.action({ uiLocale: 'en', studentId, ...input });
  assert.equal((await action({ action: 'import' })).cancelled, true);
  assert.equal((await action({ action: 'generate', reportId: 'stage' })).kinds[0], 'learning_stage');
  assert.equal((await action({ action: 'generate', reportId: '__proto__' })).ok, false);
  assert.equal((await action({ action: 'read', studentId: 'another-student' })).ok, false);
  assert.equal((await action({ action: 'language', reportLocale: 'invalid' })).ok, false);
  f.deactivate();
  assert.equal((await action({ action: 'digest' })).messageCode, 'LICENSE_REQUIRED');
  assert.equal((await action({ action: 'students' })).ok, true);
});

test('deferred generation remains queued and is explained in English without reporting a start', async () => {
  const f = fixture({ generate: async () => ({ ok: true, started: [], skipped: [{ deferred: true, code: 'RESOURCE_DEFERRED', message: '合成冷却诊断' }] }) });
  const created = await f.service.action(create);
  const result = await f.service.action({ action: 'generate', studentId: created.student.id, reportId: 'profile', uiLocale: 'en' });
  assert.equal(result.ok, false); assert.equal(result.messageCode, 'REPORTS_WAITING');
  assert.match(result.message, /queued/); assert.equal(result.diagnostic, '合成冷却诊断');
  assert.equal(result.started.length, 0);
});

test('duplicate-only imports succeed without hiding import errors or a rejected scope', async () => {
  for (const [result, expected] of [
    [{ ok: false, imported: 0, skipped: 1, failed: 0 }, true],
    [{ ok: false, imported: 0, skipped: 1, failed: 1 }, false],
    [{ ok: false, imported: 0, skipped: 0, failed: 0 }, false],
  ]) {
    const f = fixture({ pickFiles: async () => ({ canceled: false, filePaths: ['/synthetic/input.md'] }), importFiles: async () => result });
    const created = await f.service.action(create);
    assert.equal((await f.service.action({ action: 'import', uiLocale: 'en', studentId: created.student.id })).ok, expected);
  }
});

const evidence = [{ id: 'e1', status: 'confirmed', observation: 'The learner recorded three loads in a bridge experiment.' }, { id: 'e2', status: 'watching', observation: 'Data organization needs further observation.' }];
const identity = { studentId: 'synthetic', periodStart: '2026-12-01', periodEnd: '2026-12-07', growthFingerprint: 'synthetic-growth' };
function taskFor(kind) { return { kind, sourceType: 'student', sourceId: 'synthetic', input: { ...identity,
  ...(kind === 'weekly_action' ? { date: identity.periodStart, weekStart: identity.periodStart, weekEnd: identity.periodEnd } : {}),
  reportLocale: 'en', eligibleEvidence: evidence, eligibleEvidenceIds: evidence.map(e => e.id) }, expectedOutput: { requiredSections: ['Learning strengths', 'Main challenges', 'Evidence sources'] } }; }
function response(task) { return { ...identity, sections: task.expectedOutput.requiredSections.map((heading, i) => ({ heading, points: i < evidence.length ? [{ text: evidence[i].observation, evidenceIds: [evidence[i].id] }] : [] })) }; }

test('all four report kinds generate English with verifiable citations and conservative observations', async () => {
  for (const kind of REPORT_KINDS) {
    const task = taskFor(kind);
    const content = await generateReportDraft({ task, updated: '2026-12-07', adapter: { generate: async ({ prompt }) => { assert.match(prompt, /Write every text value in English/); return response(task); } } });
    assert.match(content, /report_locale: en/); assert.match(content, /\[Evidence:e1\]/); assert.match(content, /Under observation:/);
    if (kind === 'weekly_action') assert.match(content, /## Evidence sources\n\n- e1 \[Evidence:e1\]/);
    else assert.match(content, /Insufficient evidence/);
    const options = { content, ...identity, reportLocale: 'en', expectedFingerprint: identity.growthFingerprint, growthIndex: { sourceFingerprint: identity.growthFingerprint, evidence }, sourceAccessible: () => true };
    assert.equal(validateReportDraftForAutoPublish(options).valid, true);
    assert.equal(validateReportDraftForAutoPublish({ ...options, content: content.replace('Under observation: ', '') }).valid, false);
    assert.equal(validateReportDraftForAutoPublish({ ...options, studentId: 'another' }).valid, false);
    assert.equal(validateReportDraftForAutoPublish({ ...options, reportLocale: 'zh-CN' }).valid, false);
    assert.equal(validateReportDraftForAutoPublish({ ...options, content: content.replace('report_locale: en', 'report_locale: invalid') }).valid, false);
    assert.equal(validateReportDraftForAutoPublish({ ...options, sourceAccessible: () => false }).valid, false);
    assert.equal(validateReportDraftForAutoPublish({ ...options, content: content + '\nThe learner has mastered every skill.\nInsufficient evidence.\n' }).valid, false);
    const forged = response(task); forged.sections[0].points[0].evidenceIds = ['outside'];
    assert.throws(() => renderReportDraft(reportInput(task), forged, '2026-12-07'));
    assert.throws(() => renderReportDraft(reportInput(task), { ...response(task), periodEnd: '2026-12-09' }, '2026-12-07'));
  }
});

test('English exports retain accessible HTML language and escape student names', () => {
  const html = learningReportHtml({ studentName: '<script>student</script>', reportTitle: 'Learning profile', markdown: '## Learning strengths\n\nRecorded evidence.', locale: 'en', generatedAt: 'December 7, 2026' });
  assert.match(html, /lang="en"/); assert.match(html, /Student:/); assert.doesNotMatch(html, /<script>student/); assert.doesNotMatch(html, /学生：|导出时间：/);
  assert.equal(reportLocale(), 'zh-CN'); assert.throws(() => reportLocale('arbitrary'));
  const definition = { id: 'profile', title: '整体画像', fileName: '整体画像.md', sections: ['学习优势'], summaryHeading: '学习优势' };
  assert.equal(reportDefinition({}, definition).fileName, '整体画像.md');
  assert.equal(reportDefinition({ reportLocale: 'en' }, definition).fileName, 'profile.md');
});

test('a user request shares one cold-cache capability probe and receives its result', async () => {
  const { createDispatchCapabilityGate, waitForCapabilityReady } = require('../electron/agent-capability-readiness.cjs');
  let calls = 0;
  const gate = createDispatchCapabilityGate({ probe: async () => { calls++; await new Promise(resolve => setTimeout(resolve, 30)); return { state: 'available' }; } });
  try {
    const request = { providers: ['llm-api'], profileId: 'learning_report_generation.v1', configRevision: 'synthetic' };
    const results = await Promise.all([waitForCapabilityReady(gate, request), waitForCapabilityReady(gate, request)]);
    assert.equal(calls, 1); assert.ok(results.every(result => result.decision === 'dispatch'));
  } finally { gate.close(); }
});

test('English report work and retry budgets are distinct while old Chinese identities remain stable', () => {
  const { deriveWorkKey, executionBudgetKey } = require('../electron/task-work-identity.cjs');
  for (const kind of REPORT_KINDS) {
    const original = taskFor(kind); delete original.input.reportLocale;
    const chinese = { ...original, input: { ...original.input, reportLocale: 'zh-CN' } };
    const english = { ...original, input: { ...original.input, reportLocale: 'en' } };
    assert.equal(deriveWorkKey(original), deriveWorkKey(chinese));
    assert.notEqual(deriveWorkKey(original), deriveWorkKey(english));
    assert.notEqual(executionBudgetKey(chinese), executionBudgetKey(english));
  }
});

test('a manual report resumes through a cold capability cache after resource cooldown; scheduler remains non-blocking', async () => {
  const ts = require('typescript'), vm = require('node:vm');
  const { createDispatchCapabilityGate, waitForCapabilityReady } = require('../electron/agent-capability-readiness.cjs');
  const source = fs.readFileSync(path.join(__dirname, '../electron/main.cjs'), 'utf8');
  const parsed = ts.createSourceFile('main.cjs', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const declaration = parsed.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'submitScheduledLearningReport');
  for (const [origin, automatic, reachesAdapter] of [['retry', false, true], ['user', false, true], ['retry', true, false], ['scheduler', false, false]]) {
    let probes = 0;
    const gate = createDispatchCapabilityGate({ probe: async () => { probes++; await new Promise(resolve => setTimeout(resolve, 30)); return { state: 'available' }; } });
    try {
      const context = vm.createContext({
        findStudentByKey: () => ({ id: 'synthetic' }), toHostStudent: value => value,
        learningReportGeneration: { PROFILE: 'learning_report_generation.v1', reportInput: () => ({}) },
        checkLearningReportScope: () => ({}), agentControlPolicy: () => ({}),
        require: name => name === './weekly-action-recovery.cjs' ? require('../electron/weekly-action-recovery.cjs') : ({ providersFor: () => ['llm-api'] }),
        recoveryBudget: require('../electron/task-recovery-experience.cjs').recoveryBudget,
        ensureTaskDispatchReadiness: async (_task, providers, profileId, _policy, _locked, wait) => {
          const request = { providers, profileId, configRevision: 'synthetic-after-cooldown' };
          return wait ? waitForCapabilityReady(gate, request) : gate.ensureReady(request);
        },
        learningReportAdapter: async () => ({ generate() {} }),
        captureHeavyWorkGate: { tryAcquire: () => null }, captureTimelineResourceSnapshot: () => ({}), resourceGateMessage: () => 'synthetic busy',
        deferTaskForAdapter: () => ({ code: 'ADAPTER_CHECK_REACHED' }),
      });
      vm.runInContext(declaration.getText(parsed), context);
      const result = await context.submitScheduledLearningReport({ sourceId: 'synthetic', automaticExecution: automatic }, '', origin);
      assert.equal(result.code, reachesAdapter ? 'ADAPTER_CHECK_REACHED' : 'REPORT_PROVIDER_UNAVAILABLE');
      assert.equal(probes, 1);
    } finally { gate.close(); }
  }
});

test('archive recovery cannot copy an English report into a Chinese version', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'host-en-archive-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const version = writeArchiveVersion({ rootDir: path.join(dir, 'versions'), student: { id: 'synthetic', name: 'Synthetic', reportLocale: 'en' }, reports: [{ id: 'profile', content: '# Profile\n\nVerified synthetic evidence.' }] });
  const target = path.join(dir, 'Chinese.md');
  const restore = restoreArchiveVersion({ versionDir: version.versionDir, studentId: 'synthetic', reportPaths: { profile: target } });
  assert.equal(restore.ok, false); assert.equal(fs.existsSync(target), false);
  const recovered = recoverPlaceholderReportsFromArchive({ rootDir: path.join(dir, 'versions'), studentId: 'synthetic', reportPaths: { profile: target } });
  assert.equal(recovered.recovered.length, 0);
  assert.equal(restoreArchiveVersion({ versionDir: version.versionDir, studentId: 'synthetic', reportLocale: 'en', reportPaths: { profile: target } }).ok, true);
});

test('startup retries transient read admission without treating an unavailable license read as inactive', async () => {
  const ts = require('typescript'), vm = require('node:vm'), module = { exports: {} };
  const source = fs.readFileSync(path.join(__dirname, '../src/host-workflow-bootstrap.ts'), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(compiled, { exports: module.exports, setTimeout });
  const read = module.exports.readWorkflowBootstrap;
  const calls = [], waits = []; let studentReads = 0;
  const result = await read(async action => {
    calls.push(action);
    if (action === 'license') return { ok: true, licenseActive: true };
    return ++studentReads === 1 ? { ok: false, code: 'archive_busy' } : { ok: true, students: [{ id: 'synthetic' }] };
  }, () => true, async ms => { waits.push(ms); });
  assert.equal(result.license.licenseActive, true); assert.equal(result.students.students[0].id, 'synthetic');
  assert.deepEqual(waits, [250]); assert.ok(calls.every(action => ['license', 'students'].includes(action)));
  let blockedCalls = 0;
  const blocked = await read(async () => { blockedCalls++; return { ok: false, code: 'archive_recovery_required' }; }, () => true, async () => assert.fail('Recovery blocks must not auto retry'));
  assert.equal(blockedCalls, 2); assert.equal(blocked.license.licenseActive, undefined);
  let bounded = 0;
  await read(async () => { bounded++; return { ok: false, code: 'archive_busy' }; }, () => true, async () => {});
  assert.equal(bounded, 10);
  assert.equal(await read(async () => assert.fail('Unmounted views must not read'), () => false), null);
});

test('local Ollama generates three English evidence-based report kinds', { skip: process.env.EDU_ENGLISH_TEST_OLLAMA !== '1', timeout: 780000 }, async t => {
  const { createLlmApiProvider } = require('../electron/llm-api-provider.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'host-en-ollama-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const provider = createLlmApiProvider({ directory: path.join(dir, 'profile'), request: (url, options) => {
    assert.equal(url, 'http://127.0.0.1:11434/v1/chat/completions');
    return fetch(url, options);
  } });
  await provider.save({ revision: 0, protocol: 'openai-chat', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen4:35b-a3b' });
  for (const kind of REPORT_KINDS) {
    const task = taskFor(kind), started = performance.now();
    const content = await generateReportDraft({ task, adapter: provider, updated: '2026-12-07', timeoutMs: 240000 });
    assert.doesNotMatch(content, /[\u4e00-\u9fff]/u);
    const checked = validateReportDraftForAutoPublish({ content, studentId: 'synthetic', reportLocale: 'en', expectedFingerprint: identity.growthFingerprint, growthIndex: { sourceFingerprint: identity.growthFingerprint, evidence }, sourceAccessible: () => true });
    assert.equal(checked.valid, true, checked.errors.join('; '));
    assert.ok(checked.citedEvidenceIds.length > 0);
    t.diagnostic(`${kind}: ${Math.round(performance.now() - started)} ms, ${checked.citedEvidenceIds.length} evidence IDs`);
  }
});
