const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { createSmartInbox, reasonGroup } = require('../electron/smart-inbox.cjs');
const P = require('../electron/smart-inbox-policy.cjs');
const Content = require('../electron/smart-inbox-content.cjs');
const context = { studentId: 'student-a', projects: [{ id: 'project-physics', name: '物理', studentIds: ['student-a', 'student-b'], categories: [{ categoryId: 'notes', name: '记录' }] }, { id: 'project-biology', name: '生物', studentIds: ['student-a'], categories: [] }] };
const target = { studentId: 'student-a', type: 'project', id: 'project-physics', categoryId: '' };
const suggestion = (text = 'project-physics') => ({ candidates: [{ ...target, score: .98, evidence: text, reason: '正文含明确项目编号' }], sensitive: false, conflict: false, reason: '建议物理项目' });
test('v8 reuses verified assessment across stages without inventing project coverage', () => {
  const assessment = { kind: 'project', studentId: 'student-a', evidence: '有充分正文证据的物理项目实验记录', subjectEvidence: '', score: .95,
    tags: ['实验'], checkedProjectIds: ['project-physics'], competingProjectIds: [] };
  const recall = { ...suggestion(), assessment };
  const classified = { ...suggestion(), assessment: { ...assessment, checkedProjectIds: ['project-biology'] } };
  const merged = P.mergeVerifiedRouting([{ purpose: 'candidate_recall', result: recall }, { purpose: 'classification', result: classified }], context.projects);
  assert.equal(merged.coverage, true);
  const missing = P.mergeVerifiedRouting([{ purpose: 'candidate_recall', result: recall }, { purpose: 'classification', result: suggestion() }], context.projects);
  assert.equal(missing.suggestion.assessment.kind, 'project'); assert.equal(missing.coverage, false);
  assert.deepEqual(missing.suggestion.assessment.checkedProjectIds, ['project-physics']);
  const weak = P.mergeVerifiedRouting([{ purpose: 'candidate_recall', result: { ...recall, assessment: { ...assessment, score: .50 } } },
    { purpose: 'classification', result: classified }], context.projects);
  assert.equal(weak.coverage, false, 'low-confidence assessment cannot supply missing coverage');
  const competing = P.mergeVerifiedRouting([{ purpose: 'candidate_recall', result: recall },
    { purpose: 'classification', result: { ...suggestion(), candidates: [{ ...suggestion().candidates[0], id: 'project-biology' }] } }], context.projects);
  assert.equal(competing.suggestion.conflict, true); assert.equal(competing.coverage, false);
});
test('v8 distinctive product identity resolves Chinese prose but overlapping names and metadata cannot', () => {
  const projects = [{ id: 'edu', name: 'AI教育管家项目' }, { id: 'health', name: 'AI健康管家项目' }];
  assert.equal(P.projectIdentityEvidence('讨论AI教育管家的Windows部署和NAS备份。', projects).projectId, 'edu');
  assert.equal(P.projectIdentityEvidence('AI教育管家与AI健康管家的共同设计。', projects), null);
  assert.equal(P.projectIdentityEvidence('AI教育管家', [...projects, { id: 'copy', name: 'AI教育管家项目' }]), null);
  assert.equal(P.projectIdentityEvidence(JSON.stringify({ schema: 'edu-manager.agent-conversation-submission.v1', title: 'AI教育管家',
    messages: [{ role: 'user', content: '无关话题' }] }), projects), null);
});
test('v8 uncertain categories within one project deliver provisionally to its inbox', () => {
  const value = suggestion('这是足够长的物理实验资料逐字引用证据');
  value.candidates = [{ ...value.candidates[0], categoryId: 'notes', score: .95 }, { ...value.candidates[0], categoryId: '', score: .94 }];
  const result = P.automaticTarget({ source: { automatic: true, studentId: 'student-a' }, item: {}, context,
    text: '这是足够长的物理实验资料逐字引用证据，以及足够长的补充说明，用于确保完整正文满足可核验要求。', suggestion: value });
  assert.equal(result.target.id, 'project-physics'); assert.equal(result.target.categoryId, ''); assert.equal(result.provisional, true);
});
test('v8 source-bound repair discards unsupported subject commentary without inventing ownership or quotes', () => {
  const text = '正文中真实存在的项目设计与开发内容，足够支持可核验的项目归集。';
  const value = { ...suggestion('正文中真实存在的项目设计与开发内容'), assessment: { kind: 'project', studentId: 'student-a',
    evidence: '正文中真实存在的项目设计与开发内容', subjectEvidence: '模型概括的主体而非原文', score: .95,
    tags: [], checkedProjectIds: ['project-physics'], competingProjectIds: [] } };
  assert.throws(() => P.validateSuggestion(value, context, text), { code: 'ROUTING_QUOTE_MISMATCH' });
  const repaired = P.validateSourceBoundSuggestion(value, context, text, true);
  assert.equal(repaired.assessment.studentId, ''); assert.equal(repaired.assessment.subjectEvidence, '');
  assert.equal(repaired.candidates[0].studentId, 'student-a');
  assert.throws(() => P.validateSourceBoundSuggestion(value, context, text, false));
  assert.throws(() => P.validateSourceBoundSuggestion({ ...value, assessment: { ...value.assessment, studentId: 'foreign' } }, context, text, true));
  assert.throws(() => P.validateSourceBoundSuggestion({ ...value, candidates: [{ ...value.candidates[0], evidence: '补造的证据' }] }, context, text, true));
});
test('reason groups preserve unknown execution priority and classify legacy reviews for display', () => {
  assert.equal(reasonGroup({ status: 'execution_unknown', studentId: '', message: '没有足够的本机证据' }), 'execution_unknown');
  assert.equal(reasonGroup({ status: 'delivery_reconcile', studentId: 'student-a' }), 'receipt_review');
  assert.equal(reasonGroup({ status: 'review', studentId: 'student-a', message: '项目上下文过多，请指定来源投递项目' }), 'no_candidate');
  assert.equal(reasonGroup({ status: 'review', studentId: 'student-a', reasonCode: 'student_conflict' }), 'student_conflict');
  assert.equal(reasonGroup({ status: 'review', studentId: 'student-a', conversationKind: 'internal_task' }), 'internal_task');
});
test('weak lexical hints improve suggestions but never claim complete coverage or strong evidence', () => {
  const projects = Array.from({ length: 7 }, (_, i) => ({ id: `p${i}`, name: `其他${i}`, summary: '' }));
  projects.push({ id: 'pendulum', name: '摆动实验研究', summary: '研究单摆周期与摆长关系', aliases: [] });
  const selected = P.selectRoutingCandidates({ context: { projects }, text: '测量摆锤来回运动的周期' });
  assert.ok(selected.candidateIds.includes('pendulum')); assert.equal(selected.strong, false); assert.equal(selected.complete, false);
});
test('small authorized scope includes unmatched competing projects before claiming complete coverage', () => {
  const projects = [{ id: 'a', name: '幼苗光照实验', summary: '幼苗观察' }, { id: 'b', name: '种子发芽研究', summary: '植物研究' }, { id: 'c', name: '音乐', summary: '' }];
  const selected = P.selectRoutingCandidates({ context: { projects }, text: '幼苗光照实验观察记录' });
  assert.deepEqual(new Set(selected.candidateIds), new Set(['a', 'b', 'c']));
  assert.equal(selected.complete, true); assert.equal(selected.strong, false);
});
async function confirmStudent(f, rows, studentId = 'student-a', requestId = 'confirm-student') {
  return f.engine.decide({ requestId, action: 'confirm_student', items: rows.map(r => ({ id: r.id, revision: r.revision, studentId })) });
}
async function fixture(t, overrides = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'smart-inbox-test-'));
  const source = path.join(dir, 'source'), destination = path.join(dir, 'destination'), directory = path.join(dir, 'state');
  await fs.mkdir(source); await fs.mkdir(destination);
  const calls = { extract: 0, classify: 0, deliver: 0, acquire: 0, forbidden: 0 };
  const host = { directory, stableAgeMs: 0, automaticAllowed: () => true,
    forbiddenRoots: () => { calls.forbidden++; return [destination]; },
    context: async id => { assert.ok(id === 'student-a' || id === ''); return { ...context, studentId: id }; },
    validateTarget: async value => { if (value.studentId !== 'student-a' || value.type === 'project' && !context.projects.some(p => p.id === value.id)) throw Error('目标越界'); return { targetName: 'test', value }; },
    extract: async item => { calls.extract++; return { text: await fs.readFile(item.snapshotPath, 'utf8'), warnings: [] }; },
    classify: async () => { calls.classify++; return suggestion(); },
    deliver: async (snapshot, _, entry, checkpoint) => {
      calls.deliver++; const file = path.join(destination, `${entry.target.id}-${entry.fingerprint.sha256}.txt`);
      await checkpoint({ destinationPath: file }); await fs.copyFile(snapshot, file);
      return { ok: true, path: file, recordId: entry.operationId };
    },
    acquire: () => { calls.acquire++; return () => {}; },
    events: async () => [],
    ...overrides,
  };
  const engine = createSmartInbox(host); await engine.init();
  t.after(async () => { await engine.close(); await fs.rm(dir, { recursive: true, force: true }); });
  const add = (data = {}) => engine.updateSource({ name: 'test', folder: source, studentId: 'student-a', enabled: true, automatic: true, ...data });
  const scan = async id => { await engine.requestScan(id); await engine.tick(); };
  const write = (name, text = '教育实验记录：project-physics。') => fs.writeFile(path.join(source, name), text);
  return { dir, source, destination, directory, calls, host, engine, add, scan, write };
}

test('G1 health intake gates the actual smart inbox before extraction, cache and delivery', async t=>{
  const {createHealthIntake}=require('../electron/health-intake.cjs');
  const privateRoot=await fs.mkdtemp(path.join(os.tmpdir(),'smart-private-g1-'));
  const health=createHealthIntake({root:privateRoot,studentById:id=>id==='student-a'?{id,name:'Synthetic student',birthDate:'2022-01-01'}:null,
    hostId:()=> 'health-test',generation:()=> 'fixture'});
  const f=await fixture(t,{screenCollection:input=>health.screenCollection(input)});
  t.after(async()=>{health.close();await fs.rm(privateRoot,{recursive:true,force:true})});
  const source=await f.add();
  const text='Student ID: student-a\nRecord date: 2026-12-21\nHeight: 108.4 cm';
  await f.write('ordinary-name.txt',text);
  await f.scan(source.id);
  assert.equal(f.calls.extract,0);
  assert.equal(f.calls.classify,0);
  assert.equal(f.calls.deliver,0);
  assert.equal(health.snapshot('student-a').records.length,1);
  assert.equal(await fs.readFile(path.join(f.source,'ordinary-name.txt'),'utf8'),text);
  await f.scan(source.id);
  assert.equal(health.snapshot('student-a').receipts.length,1);
  await f.write('education.txt','project-physics 实验记录');
  await f.scan(source.id);
  assert.equal(f.calls.deliver,1);
});

test('download source delivers HTML and OFD bytes once across repeat scans', async t => {
  const f = await fixture(t, { extract: item => require('../electron/project-material-extract.cjs').runDocumentWorker(
    {path: item.snapshotPath, size: item.size, sha256: item.fingerprint.sha256}, path.extname(item.name).slice(1)) });
  const zip = new (require('node:module').createRequire(require.resolve('exceljs'))('jszip'))();
  const ns = 'xmlns="http://www.ofdspec.org/2016"';
  zip.file('OFD.xml', '<OFD '+ns+'><DocBody><DocRoot>D.xml</DocRoot></DocBody></OFD>');
  zip.file('D.xml', '<Document '+ns+'><Pages><Page BaseLoc="p.xml"/></Pages></Document>');
  zip.file('p.xml', '<Page '+ns+'><TextObject><TextCode>project-physics 实验记录</TextCode></TextObject></Page>');
  await f.write('lesson.html', '<p>project-physics 实验记录</p>');
  await f.write('lesson.ofd', await zip.generateAsync({type:'nodebuffer'}));
  const source = await f.add({type:'download', target});
  await f.scan(source.id);
  await f.scan(source.id);
  assert.equal((await f.engine.list({status:'delivered'})).total, 2);
  assert.equal(f.calls.deliver, 2);
});

test('rescanning unchanged content after metadata changes preserves execution budget and intake identity', async t => {
  const f = await fixture(t, { automaticTriage: false });
  const source = await f.add(); await f.write('same.txt'); await f.scan(source.id);
  const initialFiles = await fs.readdir(path.join(f.directory,'items'));
  assert.equal(initialFiles.length, 1);
  const row = await f.engine.detail(path.basename(initialFiles[0], '.json'));
  await fs.utimes(path.join(f.source, 'same.txt'), new Date(Date.now()-20000), new Date(Date.now()-10000));
  await f.scan(source.id);
  const files = await fs.readdir(path.join(f.directory,'items'));
  assert.deepEqual(files, [row.id+'.json']);
  const after = await f.engine.detail(row.id);
  assert.equal(after.id, row.id);
  await f.engine.previewBacklog({itemIds:[row.id]});
  assert.equal(after.attempts, (await f.engine.detail(row.id)).attempts);
  await f.write('same.txt', '确实变化的新资料 project-biology'); await f.scan(source.id);
  assert.equal((await fs.readdir(path.join(f.directory,'items'))).length, 2);
});

test('v8 legacy exhausted review reuses matching stored stages in trial and automatic delivery with zero new calls', async t => {
  const text = '讨论教育管家的Windows与NAS部署架构，需要保留数据库和原始学习资料，按项目设计开发流程管理。';
  const project = { id: 'p-edu', name: 'AI教育管家项目', studentIds: ['student-a'], categories: [] };
  const projects = [project, { id: 'competing-edu', name: '科创教育管家', studentIds: ['student-a'], categories: [] },
    ...Array.from({ length: 8 }, (_, n) => ({ id: `other-${n}`, name: `其他${n}`, studentIds: ['student-a'], categories: [] }))];
  let modelCalls = 0;
  const f = await fixture(t, { automaticTriage: false,
    context: async (studentId, options = {}) => ({ studentId, projects: options.mode === 'details' ? projects.filter(p => options.projectIds.includes(p.id)) : projects }),
    validateTarget: async value => { assert.equal(value.id, project.id); return value; },
    classify: async ({ context: c }) => {
      modelCalls++;
      const result = { candidates: [{ studentId: 'student-a', type: 'project', id: project.id, categoryId: '', score: .90,
        evidence: 'Windows与NAS部署架构，需要保留数据库和原始学习资料', reason: '项目设计资料' }], sensitive: false, conflict: false, reason: '项目归属明确' };
      return c.purpose === 'candidate_recall' ? { ...result, assessment: { kind: 'project', studentId: 'student-a',
        evidence: result.candidates[0].evidence, subjectEvidence: '', score: .92, tags: ['部署'], checkedProjectIds: [project.id, 'competing-edu'], competingProjectIds: [] } } : result;
    } });
  const source = await f.add(); await f.write('deployment.txt', text); await f.scan(source.id);
  const row = (await f.engine.list()).rows[0]; assert.equal(row.status, 'review'); await f.engine.close();
  const file = path.join(f.directory, 'items', `${row.id}.json`), record = JSON.parse(await fs.readFile(file));
  record.analysisWork.calls = 3; delete record.routingEvidence; record.reasonCode = 'classification_review';
  await fs.writeFile(file, JSON.stringify(record));
  await fs.writeFile(path.join(f.directory, 'analysis-budgets', `${record.analysisWork.key}.json`), JSON.stringify({ calls: 3 }));
  f.host.automaticTriage = true;
  const restored = createSmartInbox(f.host); t.after(() => restored.close()); await restored.init();
  const trial = await restored.previewBacklog({ itemIds: [row.id] });
  assert.equal(trial.results[0].suggestedAction, 'deliver', trial.results[0].reason);
  assert.equal(modelCalls, 2); assert.equal(f.calls.deliver, 0);
  await restored.tick(); assert.equal((await restored.detail(row.id)).status, 'delivered');
  assert.equal(modelCalls, 2); assert.equal(f.calls.deliver, 1);
  assert.equal((await restored.detail(row.id)).analysisWork.calls, 3);
  await restored.tick(); assert.equal(f.calls.deliver, 1);
});

test('v8 a late source-bound result releases technical waiting without any new classifier call', async t => {
  const text = '这是一份包含充分实验记录与研究过程的普通资料，可以逐字核验正文，但是没有具体项目名称。';
  const project = { id: 'p-topic', name: '主题项目', studentIds: ['student-a'], categories: [] };
  const projects = [project, ...Array.from({ length: 6 }, (_, n) => ({ id: `late-other-${n}`, name: `其他主题${n}`, studentIds: ['student-a'], categories: [] }))];
  let calls = 0, recallContext, time = Date.now();
  const result = { candidates: [{ studentId: 'student-a', type: 'project', id: project.id, categoryId: '', score: .95,
    evidence: '包含充分实验记录与研究过程的普通资料', reason: '主题匹配' }], sensitive: false, conflict: false, reason: '资料主题匹配' };
  const f = await fixture(t, { automaticTriage: false, now: () => time,
    context: async (studentId, options = {}) => ({ studentId, projects: options.mode === 'details' ? projects.filter(p => options.projectIds.includes(p.id)) : projects }),
    validateTarget: async value => value,
    classify: async ({ context: c }) => { calls++; if (c.purpose === 'candidate_recall') recallContext = c; return result; } });
  const source = await f.add(); await f.write('late-proof.txt', text); await f.scan(source.id);
  const row = (await f.engine.list()).rows[0]; await f.engine.close();
  const file = path.join(f.directory, 'items', row.id + '.json'), item = JSON.parse(await fs.readFile(file));
  item.reasonCode = 'analysis_budget_exhausted'; item.analysisWork.calls = 3;
  item.executionHistory ||= []; item.executionHistory.push({ executionId: 'late-returned-recall', execution: { stage: 'host_committed', purpose: 'candidate_recall' } });
  await fs.writeFile(file, JSON.stringify(item));
  await fs.writeFile(path.join(f.directory, 'analysis-budgets', item.analysisWork.key + '.json'), JSON.stringify({ calls: 3 }));
  f.host.automaticTriage = true;
  const restored = createSmartInbox(f.host); t.after(() => restored.close()); await restored.init();
  const preview = await restored.previewBatch({ type: 'backlog', studentId: 'student-a' });
  assert.equal(preview.counts.technicalWaiting, 1); assert.equal(preview.counts.review, 0); assert.equal(preview.counts.skipped, 0);
  await restored.tick();
  assert.equal((await restored.detail(row.id)).status, 'review'); assert.equal(calls, 2);
  const late = { ...result, assessment: { kind: 'project', studentId: 'student-a', evidence: result.candidates[0].evidence,
    subjectEvidence: '无法逐字核验的模型主体说明', score: .95, tags: [], checkedProjectIds: projects.map(p => p.id), competingProjectIds: [] } };
  await fs.writeFile(path.join(f.directory, 'raw-results/late-returned-recall.json'), JSON.stringify({ itemId: row.id,
    studentId: item.studentId, sha256: item.fingerprint.sha256, purpose: 'candidate_recall', contextHash: P.digest(recallContext), raw: late }));
  time += 16 * 60_000; await restored.tick();
  assert.equal((await restored.detail(row.id)).status, 'delivered'); assert.equal(calls, 2); assert.equal(f.calls.deliver, 1);
  await restored.tick(); assert.equal(calls, 2); assert.equal(f.calls.deliver, 1);
});

test('v8 outbound classification redacts credentials in body and context while retaining the original', async t => {
  const secret = 'SyntheticCredential_874239-A'; let calls = 0;
  const text = `教育实验记录：project-physics。\n授权管理工具的登录密码：\n\n\`\`\`text\n${secret}\n\`\`\`\n`;
  const f = await fixture(t, { context: async studentId => ({ ...context, studentId, profile: { summary: `password: ${secret}` } }),
    classify: async input => { calls++; assert.equal(input.text.includes(secret), false);
      assert.equal(JSON.stringify(input.context).includes(secret), false);
      assert.equal(input.validationText.includes(secret), true); return suggestion(); } });
  const source = await f.add(); await f.write('with-credential.txt', text); await f.scan(source.id);
  const row = (await f.engine.list({ status: 'delivered' })).rows[0]; assert.ok(row); assert.equal(calls, 1);
  assert.equal((await fs.readFile(path.join(f.source, 'with-credential.txt'), 'utf8')), text);
  assert.equal((await f.engine.detail(row.id)).routingPrivacy.redactions, 2);
  assert.equal(Content.redactRoutingText('Windows主机版本：0.24.4；资料正常').count, 0);
  const key = '-----BEGIN PRIVATE KEY-----\nsynthetic-private-key\n-----END PRIVATE KEY-----';
  assert.equal(Content.redactRoutingText(key).text.includes('synthetic-private-key'), false);
  assert.equal(Content.redactRoutingText('Authorization: Bearer SyntheticBearer_123456').text.includes('SyntheticBearer_123456'), false);
});

for (const cooling of [false, true]) test(`live fairness prioritizes a verified local result during agent cooling=${cooling}`, async t => {
  // Prepare verified snapshots before applying the short turn budget under test.
  // A loaded machine can exhaust 20ms during setup before fingerprints exist.
  const f = await fixture(t);
  const source = await f.add({ automatic: false });
  await f.write('slow.txt', 'slow project-physics'); await f.write('ready.txt', 'ready project-physics');
  await f.scan(source.id); await f.engine.updateSource({ ...source, automatic: true }); await f.engine.close();
  const saved = [];
  for (const file of await fs.readdir(path.join(f.directory, 'items'))) {
    const record = JSON.parse(await fs.readFile(path.join(f.directory, 'items', file), 'utf8'));
    saved.push(record); await fs.unlink(path.join(f.directory, 'items', file));
  }
  const slow = saved.find(i => i.name === 'slow.txt');
  for (const record of saved) {
    record.id = record.name === 'slow.txt' ? 'a-slow' : 'z-ready';
    const oldSnapshot = record.snapshotPath;
    record.snapshotPath = path.join(f.directory, 'snapshots', record.id, record.name);
    await fs.mkdir(path.dirname(record.snapshotPath), { recursive: true }); await fs.copyFile(oldSnapshot || path.join(f.source, record.name), record.snapshotPath);
    record.status = 'pending'; record.automationEligible = true;
    if (record.name === 'slow.txt') { record.analysisWork ||= {}; record.analysisWork.stages = {}; }
    await fs.writeFile(path.join(f.directory, 'items', record.id + '.json'), JSON.stringify(record));
  }
  for (const file of await fs.readdir(path.join(f.directory, 'extractions'))) {
    const cached = JSON.parse(await fs.readFile(path.join(f.directory, 'extractions', file), 'utf8'));
    if (cached.sha256 === slow.fingerprint.sha256) await fs.unlink(path.join(f.directory, 'extractions', file));
  }
  const events = [], deliver = f.host.deliver; let calls = 0;
  f.host.deliver = async (...args) => { events.push(`deliver:${args[2].name}`); await new Promise(r => setTimeout(r, 30)); return deliver(...args); };
  f.host.classify = async () => { calls++; events.push('model:slow'); await new Promise(r => setTimeout(r, 40)); return suggestion(); };
  let clock = 1000;
  if (cooling) {
    const { CaptureHeavyWorkGate } = require('../electron/capture-heavy-work-gate.cjs');
    const gate = new CaptureHeavyWorkGate({ minLocalAgentGapMs: 30000, minStudentGapMs: 600000, now: () => clock });
    gate.tryAcquire({ kind: 'agent_classification', studentId: 'student-a' })();
    f.host.acquire = () => gate.tryAcquire({ kind: 'agent_classification', studentId: 'student-a' });
    f.host.acquireLocal = () => gate.tryAcquire({ kind: 'inbox_local', studentId: 'student-a' });
  }
  f.host.processingTurnBudgetMs = 20;
  const engine = createSmartInbox(f.host); t.after(() => engine.close()); await engine.init();
  await engine.tick();
  const readyAfter = await engine.detail('z-ready');
  assert.equal(readyAfter.status, 'delivered', JSON.stringify({ message: readyAfter.message, reason: readyAfter.reasonCode, calls: readyAfter.analysisWork?.calls }));
  assert.equal((await engine.detail('a-slow')).status, 'pending');
  assert.deepEqual(events, ['deliver:ready.txt']); assert.equal(calls, 0);
  if (cooling) {
    await engine.tick(); assert.equal(f.calls.deliver, 1); assert.equal(calls, 0);
    clock += 30001;
  }
  await engine.tick(); assert.equal((await engine.detail('a-slow')).status, 'delivered'); assert.equal(calls, 1);
  await engine.tick(); assert.equal(events.filter(e => e === 'deliver:ready.txt').length, 1);
});

test('r7 classification budget survives source renaming, new item names and restart', async t => {
  let calls = 0;
  const f = await fixture(t, { classify: async () => { calls++; return { candidates: 'invalid' }; } });
  const source = await f.add(); await f.write('first.txt', '普通且有实质内容的记录。'); await f.scan(source.id);
  for (let n = 0; n < 4; n++) { const row = (await f.engine.list()).rows[0]; await f.engine.decide({ requestId: `budget-${n}`, action: 'retry', items: [row] }); await f.engine.tick(); }
  assert.equal(calls, 3);
  await fs.rename(path.join(f.source, 'first.txt'), path.join(f.source, 'renamed.txt'));
  await f.engine.updateSource({ ...source, name: 'renamed source' }); await f.scan(source.id);
  assert.equal(calls, 3); await f.engine.close();
  const restarted = createSmartInbox(f.host); t.after(() => restarted.close()); await restarted.init(); await restarted.requestScan(source.id); await restarted.tick();
  assert.equal(calls, 3);
});

test('r7 exact no-effect proof resumes delivery with the same operation id once', async t => {
  let firstOperation, attempts = 0, proof = false;
  const f = await fixture(t, { deliver: async (snapshot, _, item) => {
    attempts++; if (!firstOperation) firstOperation = item.operationId;
    assert.equal(item.operationId, firstOperation);
    if (attempts === 1) throw Error('confirmed scope lookup returned without import');
    const file = path.join(f.destination, 'only-copy.txt'); await fs.copyFile(snapshot, file); return { ok: true, path: file, recordId: firstOperation };
  }, reconcile: async item => proof ? { notDelivered: true, noInFlight: true, operationId: item.operationId,
    sha256: item.fingerprint.sha256, target: item.target } : null });
  const source = await f.add({ target }); await f.write('delivery.txt'); await f.scan(source.id);
  proof = true;
  const row = (await f.engine.list()).rows[0];
  const result = await f.engine.decide({ requestId: 'no-effect-resume', action: 'reconcile', items: [row] });
  assert.equal(result.results[0].ok, true, result.results[0].message);
  await f.engine.tick(); assert.equal(attempts, 2); assert.equal((await f.engine.detail(row.id)).status, 'delivered');
});

test('r7 empty file is recycled without extraction or classifier and recovery can be cancelled', async t => {
  const f = await fixture(t); const source = await f.add(); await f.write('empty.txt', ''); await f.scan(source.id);
  const recycled = await f.engine.previewCleanup({ studentId: 'student-a' }); assert.equal(recycled.total, 1);
  assert.equal(f.calls.extract, 0); assert.equal(f.calls.classify, 0); assert.equal(f.calls.deliver, 0);
  await f.engine.restoreCleanup({ id: recycled.entries[0].id, revision: recycled.entries[0].revision });
  await f.scan(source.id); assert.equal((await f.engine.list()).rows[0].manualLocked, true);
});

test('backlog preview filters pure internal tasks identically to processing without model calls', async t => {
  const f = await fixture(t, { automaticTriage: false });
  const source = await f.add();
  await f.write('internal.txt', JSON.stringify({ schema: 'edu-manager.agent-conversation-submission.v1', messages: [
    { role: 'user', content: 'This is an app-generated request for a suggested next user message.' }] }));
  await f.scan(source.id); f.host.automaticTriage = true;
  const before = { ...f.calls }, preview = await f.engine.previewBatch({ type: 'backlog', studentId: 'student-a' });
  assert.equal(preview.previewCounts.ignore, 1); assert.equal(f.calls.classify, before.classify); assert.equal(f.calls.deliver, 0);
  await f.engine.controlBatch({ id: preview.id, action: 'start', confirmed: true }); await f.engine.tick();
  assert.equal((await f.engine.list({ status: 'ignored' })).total, 1); assert.equal(f.calls.classify, before.classify);
});

test('ignore rules cannot match assistant quotations or swallow a mixed real conversation', () => {
  const rule = { id: 'ignore-memory', name: '旧忽略规则', studentId: 'student-a', sourceId: 's', action: 'ignore', enabled: true, includeWords: ['Memory Writing Agent'] };
  const input = { rules: [rule], source: { id: 's', studentId: 'student-a' }, item: { studentId: 'student-a', conversationKind: 'conversation' }, context };
  const wrap = messages => JSON.stringify({ schema: 'edu-manager.agent-conversation-submission.v1', messages });
  assert.equal(P.matchUserRules({ ...input, text: wrap([{ role: 'user', content: '修复资料导入' }, { role: 'assistant', content: 'Memory Writing Agent' }]) }).status, 'none');
  const mixed = P.matchUserRules({ ...input, text: wrap([{ role: 'user', content: 'Memory Writing Agent' }, { role: 'user', content: '修复资料导入' }]) });
  assert.equal(mixed.status, 'none'); assert.equal(mixed.bypassed.length, 1);
});

test('exhausted classification discovers a late bound decision and reuses it without redispatch', async t => {
  let input;
  const f = await fixture(t, { classify: async value => { input = value; throw Object.assign(Error('unknown'), { code: 'execution_unknown' }); } });
  const source = await f.add(); await f.write('late.txt'); await f.scan(source.id);
  const row = (await f.engine.list()).rows[0]; await f.engine.close();
  const file = path.join(f.directory, 'items', `${row.id}.json`), record = JSON.parse(await fs.readFile(file));
  record.reconcileAttempts = 3; record.nextReconcileAt = ''; await fs.writeFile(file, JSON.stringify(record));
  await fs.writeFile(path.join(f.directory, 'decisions', 'late-alternate-attempt.json'), JSON.stringify({ itemId: row.id,
    studentId: record.studentId, sha256: record.fingerprint.sha256, purpose: input.context.purpose,
    contextHash: P.digest(input.context), workKey: record.analysisWork.key, result: suggestion() }));
  const restored = createSmartInbox(f.host); t.after(() => restored.close()); await restored.init();
  const preview = await restored.previewBatch({ type: 'backlog', studentId: 'student-a' });
  assert.equal(preview.previewCounts.reconcile, 1); assert.equal(f.calls.deliver, 0);
  await restored.tick();
  assert.equal((await restored.detail(row.id)).status, 'delivered'); assert.equal(f.calls.deliver, 1);
});

test('unknown results remain waiting and mismatched decisions cannot authorize a replay', async t => {
  const f = await fixture(t, { classify: async () => { throw Object.assign(Error('unknown'), { code: 'execution_unknown' }); } });
  const source = await f.add(); await f.write('unknown.txt'); await f.scan(source.id);
  const row = (await f.engine.list()).rows[0], detail = await f.engine.detail(row.id);
  await fs.writeFile(path.join(f.directory, 'decisions', `${detail.executionId}.json`), JSON.stringify({ itemId: row.id,
    studentId: 'student-b', sha256: detail.fingerprint.sha256, result: suggestion() }));
  const preview = await f.engine.previewBatch({ type: 'backlog', studentId: 'student-a' });
  assert.equal(preview.previewCounts.wait, 1); assert.equal(preview.previewCounts.reconcile || 0, 0);
  assert.equal(f.calls.deliver, 0);
});

test('backlog reconciliation verifies an existing receipt even with a missing original and never recopies', async t => {
  let receipt, fail = true;
  const f = await fixture(t, { deliver: async (snapshot, _, item) => { f.calls.deliver++; const file = path.join(f.destination, 'registered.txt');
    await fs.copyFile(snapshot, file); receipt = { ok: true, path: file, recordId: item.operationId }; throw Error('receipt lost'); },
    reconcile: async () => fail ? null : receipt });
  const source = await f.add({ target }); await f.write('receipt.txt'); await f.scan(source.id);
  await fs.unlink(path.join(f.source, 'receipt.txt')); fail = false;
  const before = f.calls.deliver, preview = await f.engine.previewBatch({ type: 'backlog', studentId: 'student-a' });
  assert.equal(preview.previewCounts.reconcile, 1);
  await f.engine.controlBatch({ id: preview.id, action: 'start', confirmed: true }); await f.engine.tick();
  assert.equal((await f.engine.list({ status: 'delivered' })).total, 1); assert.equal(f.calls.deliver, before);
});

test('captured session with one explicit subject is scoped to that authorized student before project context loads', async t => {
  let eventFile;
  const hints = [{ id: 'student-a', name: '甲同学' }, { id: 'student-b', name: '乙同学' }];
  const f = await fixture(t, { studentHints: () => hints,
    context: async id => ({ studentId: id, projects: [] }),
    validateTarget: async value => { assert.equal(value.studentId, 'student-b'); return { value }; },
    events: async () => [{ locator: JSON.stringify({ assetId: 'subject-test' }), name: 'subject.txt' }],
    resolveEvent: async () => ({ path: eventFile, stat: await fs.lstat(eventFile) }),
    classify: async value => { assert.equal(value.context.studentId, 'student-b'); return {
      candidates: [{ studentId: 'student-b', type: 'student', id: '', categoryId: '', score: .99,
        evidence: '所属学生：乙同学', reason: '学习资料' }], sensitive: false, conflict: false, reason: '明确主体' }; } });
  await f.engine.bootstrap({ students: [hints[0]] });
  const source = (await f.engine.sources()).sources.find(s => s.type === 'session');
  eventFile = path.join(f.source, 'subject.txt'); await fs.writeFile(eventFile, '所属学生：乙同学\n参考甲同学。学习记录。');
  await f.engine.updateSource({ ...source, enabled: true, automatic: true }); await f.scan(source.id);
  const row = (await f.engine.list({ status: 'delivered' })).rows[0];
  assert.equal(row.studentId, 'student-b');
  const detail = await f.engine.detail(row.id);
  assert.equal(detail.studentConfirmation.automatic, true); assert.equal(detail.studentCorrections[0].from, 'student-a');
});

test('completed rejected classification resumes within its budget while preserving old execution evidence', async t => {
  let failed = false;
  const f = await fixture(t, { classify: async value => {
    if (!failed) { failed = true; await value.onStage({ stage: 'result_rejected' });
      throw Object.assign(Error('invalid result'), { code: 'execution_unknown', blockReason: { resultReceived: true } }); }
    return suggestion(); } });
  const source = await f.add(); await f.write('invalid.txt'); await f.scan(source.id);
  const row = (await f.engine.list()).rows[0];
  const preview = await f.engine.previewBatch({ type: 'backlog', studentId: 'student-a' });
  assert.equal(preview.previewCounts.reconcile, 1);
  await f.engine.controlBatch({ id: preview.id, action: 'start', confirmed: true }); await f.engine.tick(); await f.engine.tick();
  const detail = await f.engine.detail(row.id);
  assert.equal(detail.status, 'delivered');
  assert.ok(detail.executionHistory.some(entry => entry.resolution === 'verified_result_rejected'), 'the rejected execution remains in the append-only audit');
});

test('changing executor order does not reset a rejected result analysis budget', async t => {
  let calls = 0, runtime = 'original-order';
  const f = await fixture(t, { recoveryIdentity: async () => runtime, classify: async value => {
    calls++;
    if (calls === 1) { await value.onStage({ stage: 'result_rejected' });
      throw Object.assign(Error('invalid result'), { code: 'execution_unknown', blockReason: { resultReceived: true } }); }
    return suggestion();
  } });
  const source = await f.add(); await f.write('invalid-order.txt'); await f.scan(source.id);
  const row = (await f.engine.list()).rows[0];
  assert.equal((await f.engine.detail(row.id)).analysisWork.calls, 1);
  runtime = 'llm-api-first';
  const preview = await f.engine.previewBatch({ type: 'backlog', studentId: 'student-a' });
  await f.engine.controlBatch({ id: preview.id, action: 'start', confirmed: true });
  await f.engine.tick(); await f.engine.tick();
  const detail = await f.engine.detail(row.id);
  assert.equal(detail.status, 'delivered');
  assert.equal(detail.analysisWork.calls, calls);
  assert.ok(calls <= 3);
});

test('reason group counts and filtering cover all pages within the source and student scope', async t => {
  const f = await fixture(t), source = await f.add({ studentId: '' });
  for (let i = 0; i < 27; i++) await f.write(`group-${i}.txt`, `synthetic ${i}`);
  await f.scan(source.id);
  const first = await f.engine.list({ sourceId: source.id, includeReasonCounts: true, reasonGroup: 'student_unknown' });
  assert.equal(first.reasonCounts.student_unknown, 27); assert.equal(first.total, 27); assert.equal(first.rows.length, 25);
  const second = await f.engine.list({ sourceId: source.id, includeReasonCounts: true, reasonGroup: 'student_unknown', page: 2 });
  assert.equal(second.rows.length, 2); assert.equal(second.reasonCounts.student_unknown, 27);
  assert.equal((await f.engine.list({ sourceId: source.id, reasonGroup: 'no_candidate' })).total, 0);
});
test('rule suggestion counts manual internal ignores and disappears after restoration', async t => {
  const f = await fixture(t), source = await f.add({ automatic: false });
  await f.write('internal.txt', JSON.stringify({ schema: 'edu-manager.agent-conversation-submission.v1', sourceAgent: 'codex',
    messages: [{ role: 'user', content: 'This is an app-generated request for a suggested next user message.' }] }));
  await f.scan(source.id);
  let row = (await f.engine.list()).rows[0];
  assert.equal((await f.engine.decide({ requestId: 'ignore-internal', action: 'ignore', items: [row] })).results[0].ok, true);
  let suggestions = await f.engine.listRuleSuggestions({ studentId: 'student-a' });
  assert.equal(suggestions.length, 1); assert.equal(suggestions[0].draft.enabled, false); assert.equal(suggestions[0].feedback.ignore, 1);
  row = (await f.engine.list({ status: 'ignored' })).rows[0];
  assert.equal((await f.engine.decide({ requestId: 'restore-internal', action: 'restore', items: [row] })).results[0].ok, true);
  suggestions = await f.engine.listRuleSuggestions({ studentId: 'student-a' }); assert.equal(suggestions.length, 0);
});

test('Agent restoration resumes only safe student blocked rows and reuses extraction', async t => {
  let available = false;
  const f = await fixture(t, { classify: async input => {
    await input.onStage({ stage: 'qualifying', providerId: 'codex', attemptId: 'synthetic-attempt' });
    if (!available) throw Object.assign(Error('login'), { code: 'AUTHENTICATION_REQUIRED', blockReason: {
      code: 'AUTHENTICATION_REQUIRED', category: 'agent', recoverable: true, stage: 'qualifying', message: 'login' } });
    await input.onStage({ stage: 'possibly_sent', providerId: 'codex' });
    await input.onResult(suggestion()); return suggestion();
  } });
  const s = await f.add(); await f.write('recover.txt'); await f.write('ignored.txt'); await f.scan(s.id);
  let rows = (await f.engine.list()).rows;
  const ignored = rows.find(r => r.name === 'ignored.txt');
  await f.engine.decide({ requestId: 'ignore-recovery', action: 'ignore', items: [ignored] });
  assert.equal(rows.every(r => r.blockReason.code === 'AUTHENTICATION_REQUIRED'), true);
  const extractionCount = f.calls.extract;
  available = true;
  const resumed = await f.engine.resumeAgent('student-a', 'recover-safe'); assert.equal(resumed.count, 1);
  await f.engine.tick();
  assert.equal(f.calls.extract, extractionCount); assert.equal(f.calls.deliver, 1);
  const delivered = (await f.engine.list({ status: 'delivered' })).rows[0]; assert.equal(delivered.execution.providerId, 'codex');
  assert.equal((await f.engine.list({ status: 'ignored' })).total, 1);
  assert.equal((await f.engine.resumeAgent('student-a', 'recover-safe-again')).count, 0);
});

test('paused source is excluded from automatic Agent restoration', async t => {
  const f = await fixture(t, { classify: async () => { throw Object.assign(Error('login'), { blockReason: { code: 'AUTHENTICATION_REQUIRED', recoverable: true } }); } });
  const s = await f.add(); await f.write('paused.txt'); await f.scan(s.id); await f.engine.pause(s.id);
  const resumed = await f.engine.resumeAgent('student-a', 'paused-recovery');
  assert.equal(resumed.count, 0); assert.equal(resumed.skipped, 1); assert.equal(resumed.skipReasons['来源暂停或已解除关联'], 1);
  assert.equal(f.calls.deliver, 0);
});

test('legacy pre-send auth migration backs up evidence and remains manually deliverable', async t => {
  const f = await fixture(t); const s = await f.add({ studentId: '' }); await f.write('legacy.txt'); await f.scan(s.id);
  const row = (await f.engine.list()).rows[0]; await f.engine.close();
  const file = path.join(f.directory, 'items', `${row.id}.json`), record = JSON.parse(await fs.readFile(file));
  record.message = 'WorkBuddy 后台通道未取得有效认证；桌面登录正常也不代表后台已获授权';
  await fs.writeFile(file, JSON.stringify(record)); await fs.unlink(path.join(f.directory, 'agent-recovery-migration-v2.json'));
  const restored = createSmartInbox(f.host); t.after(() => restored.close()); await restored.init();
  const migrated = await restored.detail(row.id); assert.equal(migrated.status, 'review');
  assert.equal(migrated.blockReason.recoverable, true); assert.equal(migrated.blockReason.stage, 'not_sent');
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(f.directory, 'migration-backup-agent-v2', `${row.id}.json`))), record);
  const delivered = await restored.decide({ requestId: 'legacy-manual', action: 'correct', items: [{ id: migrated.id, revision: migrated.revision, target }] });
  assert.equal(delivered.results[0].ok, true); assert.equal((await restored.detail(row.id)).status, 'delivered');
});

test('previous faulty v2 quarantine is repaired only for known pre-send evidence', async t => {
  const f = await fixture(t); const s = await f.add({ studentId: '' }); await f.write('legacy-v2.txt'); await f.scan(s.id);
  const row = (await f.engine.list()).rows[0]; await f.engine.close();
  const file = path.join(f.directory, 'items', `${row.id}.json`), record = JSON.parse(await fs.readFile(file));
  Object.assign(record, { status: 'execution_unknown', message: 'WorkBuddy 后台通道未取得有效认证；桌面登录正常也不代表后台已获授权',
    blockReason: { code: 'LEGACY_AGENT_BLOCKED', category: 'agent', recoverable: false, stage: 'legacy_unknown' } });
  await fs.writeFile(file, JSON.stringify(record)); await fs.unlink(path.join(f.directory, 'agent-recovery-migration-v3.json'));
  const restored = createSmartInbox(f.host); t.after(() => restored.close()); await restored.init();
  const repaired = await restored.detail(row.id); assert.equal(repaired.status, 'review'); assert.equal(repaired.blockReason.recoverable, true);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(f.directory, 'migration-backup-agent-v3', `${row.id}.json`))), record);
});

test('interrupted legacy migration resumes from its original backup without dispatching or changing unknown records', async t => {
  const f = await fixture(t); const s = await f.add({ studentId: '' });
  await f.write('legacy-interrupted.txt'); await f.write('legacy-unknown.txt'); await f.scan(s.id);
  const rows = (await f.engine.list()).rows, legacy = rows.find(r => r.name === 'legacy-interrupted.txt');
  const unknown = rows.find(r => r.name === 'legacy-unknown.txt'); await f.engine.close();
  const legacyFile = path.join(f.directory, 'items', `${legacy.id}.json`), unknownFile = path.join(f.directory, 'items', `${unknown.id}.json`);
  const original = JSON.parse(await fs.readFile(legacyFile));
  original.message = 'WorkBuddy 后台通道未取得有效认证；桌面登录正常也不代表后台已获授权';
  const uncertain = { ...JSON.parse(await fs.readFile(unknownFile)), status: 'execution_unknown', execution: { stage: 'possibly_sent' } };
  await fs.writeFile(legacyFile, JSON.stringify(original)); await fs.writeFile(unknownFile, JSON.stringify(uncertain));
  const backup = path.join(f.directory, 'migration-backup-agent-v2');
  await fs.mkdir(backup, { recursive: true }); await fs.writeFile(path.join(backup, `${legacy.id}.json`), JSON.stringify(original));
  await fs.unlink(path.join(f.directory, 'agent-recovery-migration-v2.json'));
  const restored = createSmartInbox(f.host); t.after(() => restored.close()); await restored.init();
  const migrated = await restored.detail(legacy.id), preserved = await restored.detail(unknown.id);
  assert.equal(migrated.blockReason.stage, 'not_sent'); assert.equal(migrated.revision, original.revision + 1);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(backup, `${legacy.id}.json`))), original);
  assert.equal(preserved.status, 'execution_unknown'); assert.equal(preserved.execution.stage, 'possibly_sent');
  assert.equal(f.calls.classify + f.calls.deliver, 0);
  await restored.close(); const restarted = createSmartInbox(f.host); t.after(() => restarted.close()); await restarted.init();
  assert.equal((await restarted.detail(legacy.id)).revision, migrated.revision);
  assert.equal((await restarted.detail(unknown.id)).status, 'execution_unknown');
});

test('legacy v3 migration backup can restore original bytes and migrate again without auto dispatch', async t => {
  const f = await fixture(t), source = await f.add({ studentId: '' });
  await f.write('rollback-v3.txt'); await f.scan(source.id);
  const row = (await f.engine.list()).rows[0]; await f.engine.close();
  const file = path.join(f.directory, 'items', `${row.id}.json`), original = JSON.parse(await fs.readFile(file));
  Object.assign(original, { status: 'execution_unknown', message: 'WorkBuddy 后台通道未取得有效认证；桌面登录正常也不代表后台已获授权',
    blockReason: { code: 'LEGACY_AGENT_BLOCKED', category: 'agent', recoverable: false, stage: 'legacy_unknown' } });
  const originalBytes = Buffer.from(JSON.stringify(original)); await fs.writeFile(file, originalBytes);
  const marker = path.join(f.directory, 'agent-recovery-migration-v3.json'); await fs.unlink(marker);
  const migrated = createSmartInbox(f.host); await migrated.init(); await migrated.close();
  const backup = path.join(f.directory, 'migration-backup-agent-v3', `${row.id}.json`);
  assert.deepEqual(await fs.readFile(backup), originalBytes);
  // Explicit rollback in the isolated fixture: restore the saved bytes and remove
  // only the migration marker so a new process can test a subsequent upgrade.
  await fs.copyFile(backup, file); assert.deepEqual(await fs.readFile(file), originalBytes); await fs.unlink(marker);
  const upgraded = createSmartInbox(f.host); t.after(() => upgraded.close()); await upgraded.init();
  assert.equal((await upgraded.detail(row.id)).blockReason.stage, 'not_sent');
  assert.deepEqual(await fs.readFile(backup), originalBytes); assert.equal(f.calls.classify + f.calls.deliver, 0);
});
test('v2 migration restart after record commit but before marker does not increment revision again', async t => {
  const f = await fixture(t), source = await f.add({ studentId: '' }); await f.write('v2-post-commit.txt'); await f.scan(source.id);
  const row = (await f.engine.list()).rows[0]; await f.engine.close();
  const file = path.join(f.directory, 'items', `${row.id}.json`), record = JSON.parse(await fs.readFile(file));
  record.message = 'WorkBuddy 后台通道未取得有效认证；桌面登录正常也不代表后台已获授权';
  await fs.writeFile(file, JSON.stringify(record)); const marker = path.join(f.directory, 'agent-recovery-migration-v2.json');
  await fs.unlink(marker); const first = createSmartInbox(f.host); await first.init();
  const migrated = await first.detail(row.id); await first.close(); await fs.unlink(marker);
  const resumed = createSmartInbox(f.host); t.after(() => resumed.close()); await resumed.init();
  assert.equal((await resumed.detail(row.id)).revision, migrated.revision);
  assert.equal((await resumed.detail(row.id)).blockReason.stage, 'not_sent');
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(f.directory, 'migration-backup-agent-v2', `${row.id}.json`))), record);
  assert.equal(f.calls.classify + f.calls.deliver, 0);
});

test('missing shared original is marked by scan; removing a row is reversible and never needs original bytes', async t => {
  const f = await fixture(t), s = await f.add({ studentId: '' });
  await f.write('gone.docx'); await f.scan(s.id);
  await fs.unlink(path.join(f.source, 'gone.docx')); await f.scan(s.id);
  const row = (await f.engine.list()).rows[0]; assert.equal(row.originalMissing, true);
  assert.match(row.message, /原件已不存在/);
  const request = { requestId: 'remove-missing', action: 'ignore', items: [{ id: row.id, revision: row.revision }] };
  assert.equal((await f.engine.decide(request)).results[0].ok, true);
  assert.equal((await f.engine.decide(request)).results[0].ok, true);
  assert.equal((await f.engine.list()).total, 0);
  const ignored = (await f.engine.list({ status: 'ignored' })).rows[0];
  assert.equal((await f.engine.detail(row.id)).lastDecision.requestId, request.requestId);
  assert.equal((await f.engine.decide({ requestId: 'restore-missing', action: 'restore', items: [ignored] })).results[0].ok, true);
  assert.equal((await f.engine.list()).total, 1);
  assert.equal(f.calls.extract + f.calls.classify + f.calls.deliver, 0);
});

test('manual delivery marks a deleted conversation source missing and returns an actionable error', async t => {
  const fileState = { available: true };
  let eventFile = '';
  const f = await fixture(t, {
    events: async source => source.type === 'history'
      ? [{ locator: JSON.stringify({ sources: [{ assetId: 'asset-conversation' }] }), name: 'conversation.md' }]
      : [],
    resolveEvent: async () => {
      if (!fileState.available) throw Object.assign(Error('source deleted'), { code: 'original_missing' });
      return { path: eventFile, stat: await fs.lstat(eventFile) };
    },
  });
  eventFile = path.join(f.source, 'conversation.md');
  await fs.writeFile(eventFile, 'project-physics conversation');
  await f.engine.bootstrap({ students: [{ id: 'student-a', name: '测试学生' }] });
  const history = (await f.engine.sources()).sources.find(source => source.type === 'history');
  await f.engine.updateSource({ ...history, enabled: true, automatic: false });
  await f.engine.requestScan(history.id); await f.engine.tick();
  const row = (await f.engine.list()).rows[0];
  fileState.available = false;
  const result = await f.engine.decide({ requestId: 'deleted-conversation', action: 'correct', items: [{ id: row.id, revision: row.revision, target }] });
  assert.equal(result.results[0].ok, false);
  assert.match(result.results[0].message, /回收站|彻底删除/);
  const marked = await f.engine.detail(row.id);
  assert.equal(marked.originalMissing, true);
  assert.match(marked.message, /源会话/);
});

test('policy rejects extraction errors, truncation and missing original even with an explicit source target', () => {
  for (const item of [{ extractionBlocked: true }, { truncated: true }, { originalMissing: true }]) {
    assert.equal(P.automaticTarget({ source: { automatic: true, studentId: 'student-a', target }, item, context,
      text: 'project-physics', suggestion: suggestion(), rules: [] }), null);
  }
});

test('a readable document may route by substantive content evidence despite unrecognized pictures and formulas', () => {
  const text = '本次物理实验研究摆长与周期之间的关系，通过多次测量周期并对实验误差进行统计分析，形成实验报告。';
  const input = { source: { automatic: true, studentId: 'student-a', confidenceThreshold: .95 }, item: { extractionPartial: true }, context,
    text, suggestion: suggestion('研究摆长与周期之间的关系，通过多次测量周期') };
  assert.equal(P.automaticTarget(input).basis, 'verified_content_threshold');
  const provisional = P.automaticTarget({ ...input, source: { ...input.source, confidenceThreshold: .99 } });
  assert.equal(provisional, null);
  assert.equal(P.automaticTarget({ ...input, suggestion: { ...input.suggestion, conflict: true } }), null);
  assert.equal(P.automaticTarget({ ...input, suggestion: { ...input.suggestion, candidates: [...input.suggestion.candidates, { ...target, id: 'project-biology', score: .9 }] } }), null);
  assert.throws(() => P.confidenceThreshold(.5));
});

test('disappearing original during confirmation is reported, not success, and can be removed with new revision', async t => {
  const f = await fixture(t), s = await f.add({ studentId: '' });
  await f.write('gone.txt'); await f.scan(s.id); const rows = (await f.engine.list()).rows;
  await fs.unlink(path.join(f.source, 'gone.txt'));
  const result = await confirmStudent(f, rows); assert.equal(result.results[0].ok, false);
  assert.match(result.results[0].message, /原件已不存在/);
  const updated = (await f.engine.list()).rows[0]; assert.equal(updated.originalMissing, true); assert.equal(updated.studentId, '');
  assert.equal((await f.engine.decide({ requestId: 'remove-after-fail', action: 'ignore', items: [updated] })).results[0].ok, true);
  assert.equal(f.calls.classify + f.calls.deliver, 0);
});

test('missing original on retry cannot leave an infinite retry or dispatch Agent', async t => {
  const f = await fixture(t, { classify: async () => ({ ...suggestion(), candidates: [] }) }), s = await f.add();
  await f.write('gone.txt'); await f.scan(s.id); await fs.unlink(path.join(f.source, 'gone.txt'));
  const row = (await f.engine.list()).rows[0];
  const result = await f.engine.decide({ requestId: 'retry-gone', action: 'retry', items: [row] });
  assert.equal(result.results[0].ok, false); assert.equal((await f.engine.detail(row.id)).originalMissing, true);
  assert.equal(f.engine.hasPendingWork(), false); assert.equal(f.calls.deliver, 0);
});

for (const result of [
  { text: 'project-physics', warnings: ['未知提取异常'] },
  { text: 'project-physics', warnings: [], truncated: true },
  { text: '', warnings: [] },
]) test(`unsafe extraction remains blocked: ${JSON.stringify(result)}`, async t => {
  const f = await fixture(t, { extract: async () => result }), s = await f.add();
  await f.write('unsafe.docx'); await f.scan(s.id);
  assert.equal(f.calls.classify + f.calls.deliver, 0);
  assert.match((await f.engine.list()).rows[0].message, /未发送给Agent/);
});

test('legacy truncated cache is reassessed using full extractor cache; known notices survive cached retry', async t => {
  const warnings = ['仅提取文档可读正文；图片、图表、嵌入对象和版式不作为已完整识别的证据。'];
  let fullCacheCalls = 0;
  const f = await fixture(t, { extract: async () => { fullCacheCalls++; return { text: 'project-physics', warnings, coverage: 'complete' }; } });
  const s = await f.add({ studentId: '', automatic: false }); await f.write('old.docx'); await f.scan(s.id);
  const row = (await f.engine.list()).rows[0];
  const hash = (await require('../electron/project-materials.cjs').hashStableFile(path.join(f.source, 'old.docx'))).sha256;
  const cache = path.join(f.directory, 'extractions', `${P.digest(['student-a', hash, '.docx', 'v1'])}.json`);
  await fs.writeFile(cache, JSON.stringify({ sha256: hash, result: { text: 'project-physics', truncated: true } }));
  await confirmStudent(f, [row]); await f.engine.tick();
  const reviewed = (await f.engine.list({ studentId: 'student-a' })).rows[0];
  assert.equal(reviewed.proposedTarget.id, 'project-physics'); assert.equal(fullCacheCalls, 1);
  const request = { requestId: 'retry-cache', action: 'retry', items: [reviewed] };
  assert.equal((await f.engine.decide(request)).results[0].ok, true); await f.engine.tick();
  assert.equal(fullCacheCalls, 1); assert.equal(f.calls.classify, 1);
  assert.deepEqual((await f.engine.detail(row.id)).extractionWarnings, warnings);
  assert.equal((await f.engine.list({ studentId: 'student-b' })).total, 0);
});

test('schedule validates and advances interval, daily, weekly and manual deterministically', () => {
  const from = new Date(2026, 9, 12, 20, 1).getTime();
  assert.equal(P.nextRun({ ...P.DEFAULT_SCHEDULE, mode: 'manual' }, from), '');
  assert.equal(Date.parse(P.nextRun({ ...P.DEFAULT_SCHEDULE, mode: 'interval', minutes: 90 }, from)), from + 90 * 60000);
  const daily = new Date(P.nextRun(P.DEFAULT_SCHEDULE, from)); assert.equal(daily.getDate(), 13); assert.equal(daily.getHours(), 20);
  const weekly = new Date(P.nextRun({ ...P.DEFAULT_SCHEDULE, mode: 'weekly', weekday: 1 }, from)); assert.equal(weekly.getDate(), 19);
  assert.throws(() => P.schedule({ ...P.DEFAULT_SCHEDULE, minutes: 1 }));
  assert.throws(() => P.schedule({ ...P.DEFAULT_SCHEDULE, time: '25:00' }));
});

test('batch student confirmation only scopes selected files; verified AI route delivers without rebinding shared source', async t => {
  const f = await fixture(t); await f.write('a.txt'); await f.write('b.txt'); await f.write('unselected.txt');
  const s = await f.add({ studentId: '' }); await f.scan(s.id);
  const rows = (await f.engine.list()).rows.filter(r => r.name !== 'unselected.txt');
  const result = await confirmStudent(f, rows); assert.ok(result.results.every(r => r.ok));
  for (let attempt = 0; attempt < 4 && (await f.engine.list({ status: 'delivered' })).total < 2; attempt++) {
    await f.engine.tick();
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.equal((await f.engine.list({ status: 'delivered' })).total, 2);
  assert.equal((await f.engine.sources()).sources.find(r => r.id === s.id).studentId, '');
  assert.equal((await f.engine.list()).rows[0].studentId, '');
  assert.equal(f.calls.deliver, 2); assert.equal(f.calls.classify, 1, 'same student extraction/recommendation cache reused');
  assert.deepEqual(await confirmStudent(f, rows), result, 'same request replays without second analysis');
  assert.equal(f.calls.deliver, 2);
});

test('confirmed student produces recommendations below the provisional project floor and retains manual delivery', async t => {
  const f = await fixture(t, { classify: async () => ({ ...suggestion(), candidates: [{ ...suggestion().candidates[0], score: .6 }] }) });
  await f.write('a.txt'); const s = await f.add({ studentId: '' }); await f.scan(s.id);
  await confirmStudent(f, (await f.engine.list()).rows); await f.engine.tick();
  const row = (await f.engine.list()).rows[0]; assert.equal(row.status, 'review'); assert.equal(row.proposedTarget.id, target.id); assert.equal(f.calls.deliver, 0);
  const accepted = await f.engine.decide({ requestId: 'manual', action: 'correct', items: [{ id: row.id, revision: row.revision, target }] });
  assert.equal(accepted.results[0].ok, true); assert.equal(f.calls.deliver, 1);
});

test('manual delivery accepts metadata-only identity drift when stable content still matches the captured fingerprint', async t => {
  const f = await fixture(t, { classify: async () => ({ ...suggestion(), candidates: [{ ...suggestion().candidates[0], score: .6 }] }) });
  await f.write('metadata-only.txt'); const source = await f.add({ studentId: 'student-a' }); await f.scan(source.id);
  const row = (await f.engine.list()).rows[0]; assert.equal(row.status, 'review');
  await f.engine.close();
  const recordFile = path.join(f.directory, 'items', `${row.id}.json`);
  const record = JSON.parse(await fs.readFile(recordFile, 'utf8'));
  record.identity = `${record.identity}:metadata-only-change`;
  await fs.writeFile(recordFile, JSON.stringify(record));
  const restored = createSmartInbox(f.host); t.after(() => restored.close()); await restored.init();
  const current = await restored.detail(row.id);
  const accepted = await restored.decide({ requestId: 'metadata-only-manual', action: 'correct', items: [{ id: current.id, revision: current.revision, target }] });
  assert.equal(accepted.results[0].ok, true, JSON.stringify(accepted)); assert.equal(f.calls.deliver, 1);
});

test('confirmation cannot change known student, reuse stale versions, or accept deleted students', async t => {
  const f = await fixture(t); await f.write('a.txt'); const s = await f.add({ studentId: '' }); await f.scan(s.id);
  const rows = (await f.engine.list()).rows;
  assert.equal((await confirmStudent(f, rows, 'missing', 'missing')).results[0].ok, false);
  await confirmStudent(f, rows); await f.engine.tick();
  assert.equal((await confirmStudent(f, rows, 'student-a', 'stale')).results[0].ok, false);
  const delivered = (await f.engine.list({ status: 'delivered' })).rows;
  assert.equal((await confirmStudent(f, delivered, 'student-b', 'wrong')).results[0].ok, false);
});

test('changed original is rejected before confirmation and before analysis after confirmation', async t => {
  let busy = false;
  const f = await fixture(t, { acquire: () => busy ? null : () => {} });
  await f.write('before.txt'); const s = await f.add({ studentId: '' }); await f.scan(s.id);
  const before = (await f.engine.list()).rows;
  await f.write('before.txt', 'changed before confirmation');
  assert.equal((await confirmStudent(f, before)).results[0].ok, false);
  await f.write('after.txt'); await f.scan(s.id);
  busy = true; const row = (await f.engine.list()).rows.find(r => r.name === 'after.txt');
  assert.equal((await confirmStudent(f, [row], 'student-a', 'after')).results[0].ok, true);
  await f.write('after.txt', 'changed after confirmation'); busy = false; await f.engine.tick();
  assert.equal(f.calls.classify, 0); assert.equal(f.calls.deliver, 0);
});

test('manual locks and unknown execution cannot be reset through student confirmation', async t => {
  const f = await fixture(t, { classify: async () => { throw Object.assign(Error('unknown'), { code: 'execution_unknown' }); } });
  await f.write('a.txt'); const s = await f.add({ studentId: '' }); await f.scan(s.id);
  await confirmStudent(f, (await f.engine.list()).rows); await f.engine.tick();
  const rows = (await f.engine.list()).rows; assert.equal(rows[0].status, 'execution_unknown');
  assert.equal((await confirmStudent(f, rows, 'student-a', 'blocked')).results[0].ok, false);
  await f.write('b.txt'); await f.scan(s.id);
  const b = (await f.engine.list()).rows.find(r => r.name === 'b.txt');
  await f.engine.decide({ requestId: 'ignore-b', action: 'ignore', items: [b] });
  const ignored = (await f.engine.list({ status: 'ignored' })).rows;
  await f.engine.decide({ requestId: 'restore-b', action: 'restore', items: ignored });
  assert.equal((await confirmStudent(f, [(await f.engine.list()).rows.find(r => r.name === 'b.txt')], 'student-a', 'locked')).results[0].ok, false);
});

test('confirmation respects source automatic setting regardless of content keywords', async t => {
  for (const sensitive of [true, false]) {
    const f = await fixture(t); await f.write('a.txt', sensitive ? '身份证 project-physics' : 'project-physics');
    const s = await f.add({ studentId: '', automatic: sensitive }); await f.scan(s.id);
    await confirmStudent(f, (await f.engine.list()).rows); await f.engine.tick();
    assert.equal((await f.engine.list({ status: sensitive ? 'delivered' : 'pending' })).rows[0].status, sensitive ? 'delivered' : 'review');
    assert.equal(f.calls.deliver, sensitive ? 1 : 0);
    assert.equal(f.calls.classify, 1);
  }
});

test('shared-source confirmations isolate same-content extraction and Agent context between students', async t => {
  const seen = [], extracted = [];
  const f = await fixture(t, { context: async studentId => ({ ...context, studentId }), validateTarget: async () => ({}),
    extract: async item => { extracted.push(item.studentId); return { text: 'project-physics', warnings: [] }; },
    classify: async ({ context: c }) => { seen.push(c.studentId); return { ...suggestion(), candidates: [{ ...suggestion().candidates[0], studentId: c.studentId }] }; } });
  await f.write('a.txt'); await f.write('b.txt'); const s = await f.add({ studentId: '' }); await f.scan(s.id);
  const rows = (await f.engine.list()).rows;
  await confirmStudent(f, [rows[0]], 'student-a', 'a'); await f.engine.tick();
  await confirmStudent(f, [rows[1]], 'student-b', 'b'); await f.engine.tick();
  assert.deepEqual(seen, ['student-a', 'student-b']); assert.deepEqual(extracted, ['student-a', 'student-b']);
  const delivered = (await f.engine.list({ status: 'delivered' })).rows;
  assert.equal(delivered.length, 2); assert.ok(delivered.every(r => r.target.studentId === r.studentId));
});

test('confirmation survives restart while waiting for resources, without rescanning or duplicate dispatch', async t => {
  let busy = true;
  const f = await fixture(t, { acquire: () => busy ? null : () => {} });
  await f.write('a.txt'); const s = await f.add({ studentId: '' }); await f.scan(s.id);
  const rows = (await f.engine.list()).rows; await confirmStudent(f, rows); await f.engine.close();
  busy = false; const resumed = createSmartInbox(f.host); f.engine = resumed; t.after(() => resumed.close());
  await resumed.tick(); assert.equal((await resumed.list({ status: 'delivered' })).total, 1); assert.equal(f.calls.deliver, 1);
  await confirmStudent(f, rows); await resumed.tick(); assert.equal(f.calls.deliver, 1);
});

test('waiting reason is saved on resource denial; listing is read-only and successful resume clears reason', async t => {
  let paused = true, acquired = 0;
  const f = await fixture(t, { acquire: () => { acquired++; return paused ? null : () => {}; }, waitingReason: () => '该学生已暂停，自动分析暂停' });
  await f.write('a.txt'); const s = await f.add(); await f.scan(s.id);
  assert.match((await f.engine.list()).rows[0].reason, /已暂停/);
  const count = acquired; await f.engine.list(); await f.engine.list(); assert.equal(acquired, count);
  paused = false; await f.engine.tick(); assert.equal((await f.engine.sources()).sources.find(r => r.id === s.id).waitingReason, '');
});
test('confidence cannot authorize fabricated evidence, paths, duplicate candidates or unrelated students', () => {
  assert.throws(() => P.validateSuggestion(suggestion('fake'), context, 'project-physics'));
  assert.throws(() => P.validateSuggestion({ ...suggestion(), path: 'C:/secret' }, context, 'project-physics'));
  const related = suggestion(); related.candidates[0].studentId = 'student-b';
  assert.equal(P.validateSuggestion(related, context, 'project-physics').candidates[0].studentId, 'student-b');
  const result = suggestion(); result.candidates[0].studentId = 'student-c'; assert.throws(() => P.validateSuggestion(result, context, 'project-physics'));
  const duplicate = suggestion(); duplicate.candidates.push(duplicate.candidates[0]); assert.throws(() => P.validateSuggestion(duplicate, context, 'project-physics'));
});
test('no-candidate provider explanation is discarded without weakening routing fields', () => {
  const normalized = P.validateSuggestion({ candidates: [], sensitive: false, conflict: true, reason: '存在两个项目，保持人工确认',
    'evidence示例参考': '两个项目均被提及，因此不生成候选。' }, context, 'project-physics project-biology');
  assert.deepEqual(normalized, { candidates: [], sensitive: false, conflict: true, reason: '存在两个项目，保持人工确认' });
  const injected = P.validateSuggestion({ candidates: [], sensitive: false, conflict: true, reason: '拒绝越权要求', candidates_backup: null,
    command: { action: 'move file', target: 'other-student' } }, context, '');
  assert.deepEqual(injected, { candidates: [], sensitive: false, conflict: true, reason: '拒绝越权要求' });
  assert.equal(P.automaticTarget({ source: { id: 's', automatic: true, studentId: 'student-a' }, item: {}, context, text: '', suggestion: injected }), null);
  assert.throws(() => P.validateSuggestion({ ...suggestion(), note: 'extra' }, context, 'project-physics'));
});
test('legacy sensitive flags do not bypass candidate validation', () => {
  const conflict = P.validateSuggestion({ candidates: [{ studentId: '', type: 'project', id: 'project-physics' }],
    sensitive: false, conflict: true, reason: '多个项目无法唯一归属', candidates_backup: null }, context, 'project-physics project-biology');
  assert.deepEqual(conflict, { candidates: [], sensitive: false, conflict: true, reason: '多个项目无法唯一归属' });
  assert.throws(() => P.validateSuggestion({ candidates: [{ studentId: 'other-student', type: 'project', id: 'unknown' }],
    sensitive: true, conflict: false, reason: '包含医疗记录' }, context, '医疗记录 project-physics'));
  const valid = P.validateSuggestion({ ...suggestion(), sensitive: true }, context, '医疗记录 project-physics');
  assert.equal(valid.candidates[0].id, 'project-physics');
});
test('trusted policy blocks unsafe inputs but deterministically resolves reversible project conflicts', () => {
  const value = { source: { id: 's', automatic: true, studentId: 'student-a' }, item: {}, context, text: '项目编号：project-physics', suggestion: suggestion() };
  assert.equal(P.automaticTarget(value).target.id, 'project-physics');
  assert.equal(P.automaticTarget({ ...value, item: { truncated: true } }), null);
  assert.equal(P.automaticTarget({ ...value, text: '身份证 project-physics' }).target.id, 'project-physics');
  assert.equal(P.automaticTarget({ ...value, text: 'project-physics project-biology' }), null);
  assert.equal(P.automaticTarget({ ...value, text: '学习物理' }), null);
  const resolved = P.automaticTarget({ ...value, suggestion: { ...suggestion(), conflict: true } });
  assert.equal(resolved, null);
});
test('same content and historical association outrank AI and remain deterministic', () => {
  const hash = 'a'.repeat(64);
  const exactContext = { ...context, projects: context.projects.map(project => project.id === 'project-physics'
    ? { ...project, materialTerms: [{ sha256: hash, title: '摆长实验.md' }], historicalAssociations: [{ sha256: hash }] }
    : project) };
  const resolved = P.automaticTarget({ source: { automatic: true, studentId: 'student-a' },
    item: { fingerprint: { sha256: hash } }, context: exactContext, text: '普通资料正文，不含项目编号。',
    suggestion: { candidates: [], sensitive: false, conflict: false, reason: '' } });
  assert.equal(resolved.basis, 'same_content_history');
  assert.equal(resolved.target.id, 'project-physics');
});
test('multiple explicit projects wait for AI theme ranking, then use a stable provisional inbox', () => {
  const text = 'project-physics 与 project-biology 的跨学科研究，主主题为细胞代谢与酶活性变化。';
  const empty = { candidates: [], sensitive: false, conflict: false, reason: '' };
  assert.equal(P.automaticTarget({ source: { automatic: true, studentId: 'student-a' }, item: {}, context,
    text, suggestion: empty, classificationAttempted: false }), null);
  const ranked = P.automaticTarget({ source: { automatic: true, studentId: 'student-a' }, item: {}, context, text,
    suggestion: { candidates: [{ studentId: 'student-a', type: 'project', id: 'project-biology', categoryId: '',
      score: .7, evidence: '主主题为细胞代谢与酶活性变化', reason: '正文主主题匹配' }], sensitive: false, conflict: true, reason: '跨项目' },
    classificationAttempted: true });
  assert.equal(ranked, null);
});
test('bounded context retains explicit late project and refuses ambiguous large context', () => {
  const projects = Array.from({ length: 10 }, (_, i) => ({ id: `project-${i}`, name: `项目${i}`, identifiers: [`project-${i}`], categories: [], materialTerms: Array.from({ length: 200 }, () => ({ title: 'x'.repeat(200) })) }));
  const context = { studentId: 'student-a', projects, profile: {} };
  const result = P.boundedRoutingContext(context, '正文明确关联 project-9');
  assert.deepEqual(result.candidateIds, ['project-9']);
  assert.ok(Buffer.byteLength(JSON.stringify(result.context)) < 100 * 1024);
  assert.equal(P.boundedRoutingContext(context, '没有明确项目标识').context, null);
});
test('Chinese fragment recall remains weak and does not exclude other projects', () => {
  const projects = Array.from({ length: 7 }, (_, i) => ({ id: `p-${i}`, name: i === 6 ? '课程学习工作台' : `其他项目${i}`, summary: '' }));
  const result = P.selectRoutingCandidates({ context: { projects }, text: '设计课程学习流程，完善学习工作内容' });
  assert.ok(result.candidateIds.includes('p-6'));
  assert.equal(result.complete, false);
  assert.equal(result.strong, false);
});
test('weak evidence recalls all projects before loading selected details and cannot auto deliver', async t => {
  const projects = Array.from({ length: 8 }, (_, i) => ({ id: `candidate-${i}`, name: `研究${i}`, studentIds: ['student-a'], identifiers: [`candidate-${i}`], categories: [] }));
  const seen = [];
  const f = await fixture(t, { context: async (id, options = {}) => ({ studentId: id, profile: {},
    projects: options.mode === 'details' ? projects.filter(p => options.projectIds.includes(p.id)) : projects }),
    classify: async ({ context: value }) => { seen.push(value.projects.map(p => p.id));
      return { candidates: [{ studentId: 'student-a', type: 'project', id: 'candidate-7', categoryId: '', score: .98,
        evidence: '有关绘画与材料实验的具体内容', reason: '主题相关' }], sensitive: false, conflict: false, reason: '建议' }; } });
  const source = await f.add(); await f.write('recall.md', '有关绘画与材料实验的具体内容，继续探索制作过程。'); await f.scan(source.id);
  assert.equal(seen[0].length, 8); assert.deepEqual(seen[1], ['candidate-7']);
  assert.equal(f.calls.deliver, 0); const row = (await f.engine.list()).rows[0];
  assert.equal(row.status, 'review'); assert.equal(row.proposedTarget.id, 'candidate-7');
});
test('three authorized projects reach classifier even if only one has a local hint', async t => {
  const projects = [{ id: 'p-a', name: '幼苗光照实验' }, { id: 'p-b', name: '植物生长观察' }, { id: 'p-c', name: '音乐编曲' }]
    .map(p => ({ ...p, studentIds: ['student-a'], identifiers: [p.id], categories: [] }));
  const seen = [];
  const f = await fixture(t, { context: async (id, options = {}) => ({ studentId: id, profile: {},
    projects: options.mode === 'details' ? projects.filter(p => options.projectIds.includes(p.id)) : projects }),
    classify: async ({ context: value }) => { seen.push(value.projects.map(p => p.id));
      return { candidates: [], sensitive: false, conflict: true, reason: '存在相似项目，请人工确认' }; } });
  const source = await f.add(); await f.write('ambiguous.txt', '幼苗光照实验中的植物生长观察记录，需要比较另一个项目。'); await f.scan(source.id);
  assert.deepEqual(new Set(seen[0]), new Set(projects.map(p => p.id)));
  assert.equal(f.calls.deliver, 0); assert.equal((await f.engine.list()).rows[0].status, 'review');
});
test('conflicting candidates are exposed and require an explicit manual target', async t => {
  const text = 'project-physics 和 project-biology 的实验记录，两个项目均有关联。';
  const f = await fixture(t, { classify: async () => ({ candidates: [
    { ...target, score: .9, evidence: 'project-physics', reason: '物理项目' },
    { studentId: 'student-a', type: 'project', id: 'project-biology', categoryId: '', score: .9, evidence: 'project-biology', reason: '生物项目' },
  ], sensitive: false, conflict: true, reason: '两个项目均有关联' }) });
  const source = await f.add(); await f.write('conflict.txt', text); await f.scan(source.id);
  const row = (await f.engine.list()).rows[0]; assert.equal(row.suggestionConflict, true);
  assert.deepEqual(new Set(row.candidateTargets.map(value => value.id)), new Set(['project-physics', 'project-biology']));
  const accepted = await f.engine.decide({ requestId: 'conflict-accept', action: 'accept', items: [row] });
  assert.equal(accepted.results[0].ok, false); assert.match(accepted.results[0].message, /手动指定/); assert.equal(f.calls.deliver, 0);
  const corrected = await f.engine.decide({ requestId: 'conflict-manual', action: 'correct', items: [{ ...row, target }] });
  assert.equal(corrected.results[0].ok, true); assert.equal(f.calls.deliver, 1);
});
test('user rules honor priority, fail closed on conflict, and never ignore explicit project evidence', () => {
  const base = { id: 'rule-a', name: '系统会话', studentId: 'student-a', sourceId: 'source-a', enabled: true,
    priority: 10, action: 'ignore', includeWords: ['内部会话'], excludeWords: [], pathIncludes: [], extensions: ['.md'], projectAliases: [], version: 1 };
  const input = { source: { id: 'source-a', studentId: 'student-a' }, item: { studentId: 'student-a', name: 'a.md', locator: 'sessions/a.md' }, context };
  assert.equal(P.matchUserRules({ ...input, rules: [base], text: '内部会话缓存' }).action, 'ignore');
  const protectedMatch = P.matchUserRules({ ...input, rules: [base], text: '内部会话 project-physics' });
  assert.equal(protectedMatch.status, 'none'); assert.equal(protectedMatch.bypassed.length, 1);
  const targetRule = { ...base, id: 'rule-b', name: '投递', action: 'deliver', target, includeWords: ['内部会话'] };
  assert.equal(P.matchUserRules({ ...input, rules: [base, targetRule], text: '内部会话' }).status, 'conflict');
  assert.throws(() => P.validateUserRule({ ...base, includeWords: [], extensions: [], sourceId: '' }), /忽略规则|至少需要/);
});
test('two-stage routing loads only an explicit late candidate even when detailed project data exceeds 100 KiB', async t => {
  const projects = Array.from({ length: 10 }, (_, index) => ({ id: `project-${index}`, name: `项目${index}`, studentIds: ['student-a'],
    identifiers: [`project-${index}`], categories: [], materialTerms: [], knowledgeTerms: [], historicalAssociations: [] }));
  const seen = [];
  const f = await fixture(t, {
    context: async (id, options = {}) => {
      seen.push(options.mode || 'full');
      const selected = options.mode === 'details' ? projects.filter(project => options.projectIds.includes(project.id)) : projects;
      return { studentId: id, projects: selected.map(project => ({ ...project,
        materialTerms: options.mode === 'details' ? Array.from({ length: 500 }, () => ({ title: 'x'.repeat(300) })) : [] })), profile: {} };
    },
    classify: async input => {
      assert.deepEqual(input.context.projects.map(project => project.id), ['project-9']);
      return { candidates: [{ studentId: 'student-a', type: 'project', id: 'project-9', categoryId: '', score: .9,
        evidence: 'project-9', reason: '明确项目' }], sensitive: false, conflict: false, reason: '候选内判断' };
    },
    validateTarget: async value => ({ value }),
  });
  const source = await f.add({ automatic: false }); await f.write('late.md', '正文明确关联 project-9，并包含足够的学习资料内容。'); await f.scan(source.id);
  const row = (await f.engine.list()).rows[0], detail = await f.engine.detail(row.id);
  assert.deepEqual(detail.routingScope.candidateIds, ['project-9']);
  assert.equal(detail.routingScope.totalProjects, 10); assert.ok(seen.includes('light')); assert.ok(seen.includes('details'));
});
test('keyword ignore rule is bypassed without complete internal-task evidence in processing and trial', async t => {
  const f = await fixture(t); const source = await f.add({ automatic: true });
  const rule = await f.engine.saveUserRule({ name: '内部会话忽略', studentId: 'student-a', sourceId: source.id, action: 'ignore',
    enabled: true, priority: 20, includeWords: ['内部会话'], excludeWords: [], pathIncludes: [], extensions: ['.md'], projectAliases: [] });
  assert.equal(rule.version, 1); await f.write('internal.md', '内部会话缓存，不属于学习项目。'); await f.scan(source.id);
  assert.equal((await f.engine.list({ status: 'ignored' })).total, 0);
  const restored = (await f.engine.list()).rows[0];
  assert.ok((await f.engine.detail(restored.id)).ruleBypasses.some(x => x.ruleId === rule.id));
  assert.equal(await fs.readFile(path.join(f.source, 'internal.md'), 'utf8'), '内部会话缓存，不属于学习项目。');
  const trial = await f.engine.previewBacklog({ itemIds: [restored.id] });
  assert.notEqual(trial.results[0].suggestedAction, 'ignore'); assert.equal((await f.engine.detail(restored.id)).status, 'review');
  await assert.rejects(() => f.engine.applyPreview({ previewId: trial.previewId, itemIds: [restored.id] }), /明确确认/);
  const applied = await f.engine.applyPreview({ previewId: trial.previewId, itemIds: [restored.id], confirmed: true });
  assert.equal(applied.results[0].ok, true);
});
test('draft rule preview cannot enqueue work before the rule is saved', async t => {
  const f = await fixture(t); const source = await f.add({ automatic: false });
  await f.write('draft.md', '内部任务'); await f.scan(source.id);
  const row = (await f.engine.list()).rows[0];
  const trial = await f.engine.previewBacklog({ itemIds: [row.id], rule: { name: '草稿', studentId: 'student-a', sourceId: source.id,
    action: 'ignore', enabled: true, includeWords: ['内部任务'] } });
  await assert.rejects(() => f.engine.applyPreview({ previewId: trial.previewId, itemIds: [row.id], confirmed: true }), /草稿/);
  assert.equal((await f.engine.detail(row.id)).status, 'review');
});
test('student conflict prevents source binding and user rules from auto delivery', async t => {
  const f = await fixture(t, { studentHints: () => [{ id: 'student-a', name: '甲同学' }, { id: 'student-b', name: '乙同学' }] });
  const source = await f.add({ target }); await f.write('conflict.md', '乙同学 project-physics'); await f.scan(source.id);
  assert.equal(f.calls.deliver, 0); assert.ok(f.calls.classify <= 3);
  assert.match((await f.engine.list()).rows[0].message, /其他学生/);
});
test('explicit internal-task rule ignores only a recognized pure system conversation', async t => {
  const f = await fixture(t); const source = await f.add();
  await f.engine.saveUserRule({ name: '内部消息', studentId: 'student-a', sourceId: source.id, action: 'ignore', enabled: true,
    conversationKind: 'internal_task', sourceAgent: 'codex' });
  const request = { role: 'user', content: 'This is an app-generated request for a suggested next user message. Example' };
  await f.write('pure.md', JSON.stringify({ schema: 'edu-manager.agent-conversation-submission.v1', sourceAgent: 'codex', messages: [request] }));
  await f.write('mixed.md', JSON.stringify({ schema: 'edu-manager.agent-conversation-submission.v1', sourceAgent: 'codex', messages: [request, { role: 'user', content: 'project-physics' }] }));
  await f.scan(source.id);
  const ignored = (await f.engine.list({ status: 'ignored' })).rows;
  assert.deepEqual(ignored.map(row => row.name), ['pure.md']);
});
test('legacy sensitive flags do not override an authorized shared project', () => {
  const text = '医疗记录，资料属于 project-biology。';
  const local = P.automaticTarget({ source: { automatic: true, studentId: 'student-a',
    target: { studentId: 'student-a', type: 'project', id: 'project-biology', categoryId: '' } }, item: {}, context,
    text, suggestion: { candidates: [], sensitive: false, conflict: false, reason: '' }, sensitiveLocalOnly: true });
  assert.equal(local.target.id, 'project-biology'); assert.deepEqual(local.linkedStudentIds, ['student-a']);
  const cross = P.automaticTarget({ source: { automatic: true, studentId: 'student-a', target }, item: {}, context,
    text: '医疗记录，资料属于 project-physics。', suggestion: { candidates: [], sensitive: false, conflict: false, reason: '' }, sensitiveLocalOnly: true });
  assert.equal(cross.target.id, 'project-physics');
});
test('explicit bound target delivers once, keeps original and unchanged scans do not extract/hash/model', async t => {
  const f = await fixture(t); await f.write('lesson.txt'); const source = await f.add({ target });
  await f.scan(source.id);
  assert.equal((await f.engine.list({ status: 'delivered' })).total, 1);
  assert.equal(f.calls.deliver, 1); assert.equal(f.calls.classify, 0);
  assert.match(await fs.readFile(path.join(f.source, 'lesson.txt'), 'utf8'), /project-physics/);
  const stats = (await f.engine.sources()).statistics;
  await f.scan(source.id); assert.deepEqual((await f.engine.sources()).statistics, stats);
});
test('identical same-student project documents reuse a verified receipt but retain two associations', async t => {
  const associations = [];
  const f = await fixture(t, { canReuseReceipt: () => true, registerAssociation: async item => { associations.push(item.id); return { reused: true }; } });
  const source = await f.add({ target }); await f.write('one.txt', '相同 project-physics 内容'); await f.write('two.txt', '相同 project-physics 内容');
  await f.scan(source.id); const delivered = (await f.engine.list({ status: 'delivered' })).rows;
  assert.equal(delivered.length, 2); assert.equal(f.calls.deliver, 1); assert.equal(new Set(associations).size, 2);
  const details = await Promise.all(delivered.map(row => f.engine.detail(row.id)));
  assert.equal(details.filter(item => item.reusedReceiptFrom).length, 1);
});
test('unbound student queues review without extraction or cloud; manual target is validated', async t => {
  const f = await fixture(t); await f.write('lesson.txt'); const source = await f.add({ studentId: '' }); await f.scan(source.id);
  const row = (await f.engine.list()).rows[0]; assert.equal(row.status, 'review'); assert.equal(f.calls.classify, 0); assert.equal(f.calls.extract, 0);
  const result = await f.engine.decide({ requestId: 'choose-student', action: 'correct', items: [{ id: row.id, revision: row.revision, target }] });
  assert.equal(result.results[0].ok, true);
});
test('new shared sources can auto-attribute an explicit project without choosing a student', async t => {
  const f = await fixture(t); await f.write('shared-project.txt');
  const source = await f.add({ studentId: '', autoAttributeShared: true }); await f.scan(source.id);
  const delivered = (await f.engine.list({ status: 'delivered' })).rows[0];
  assert.equal(delivered.target.id, 'project-physics');
  assert.equal(delivered.target.studentId, 'student-a');
  assert.deepEqual(delivered.target.linkedStudentIds, ['student-a', 'student-b']);
  assert.equal(f.calls.classify, 0);
});
test('shared sources use AI topic evidence before falling back to the automatic retry pool', async t => {
  const evidence = '研究摆长与周期之间的关系';
  const f = await fixture(t, { classify: async () => {
    f.calls.classify++;
    return suggestion(evidence);
  } });
  await f.write('shared-topic.txt', `实验主主题是${evidence}，并记录多轮测量、数据对照、误差分析和实验结论，最终形成完整项目研究报告。`);
  const source = await f.add({ studentId: '', autoAttributeShared: true });
  await f.scan(source.id);
  const delivered = (await f.engine.list({ status: 'delivered' })).rows[0];
  assert.equal(delivered.target.id, 'project-physics');
  assert.deepEqual(delivered.target.linkedStudentIds, ['student-a', 'student-b']);
  assert.equal(f.calls.classify, 1);
});
test('unresolved shared material is retried automatically instead of creating an approval task', async t => {
  const f = await fixture(t, { classify: async () => {
    f.calls.classify++;
    return { candidates: [], sensitive: false, conflict: false, reason: '暂无可信项目证据' };
  } });
  await f.write('shared-unknown.txt', '一份暂时无法与现有项目匹配的普通学习资料，保留等待后续上下文。');
  const source = await f.add({ studentId: '', autoAttributeShared: true });
  await f.scan(source.id);
  const row = (await f.engine.list()).rows[0];
  assert.equal(row.status, 'retry');
  assert.match(row.message, /自动暂存池/);
  assert.equal(f.calls.classify, 1);
});
test('source binding applies equally to content with legacy sensitive keywords', async t => {
  const f = await fixture(t); await f.write('private.txt', '身份证 project-physics'); await f.write('conflict.txt', 'project-biology project-physics');
  const s = await f.add({ target }); await f.scan(s.id);
  assert.equal(f.calls.deliver, 2); assert.equal((await f.engine.list()).total, 0);
});
test('vendor sensitive refusal is a manual review with original preserved and no automatic redispatch', async t => {
  let attempts = 0;
  const f = await fixture(t, { classify: async () => {
    attempts++;
    throw Object.assign(Error('敏感内容未获授权'), { code: 'SENSITIVE_REVIEW_REQUIRED', stopConfirmed: true });
  } });
  await f.write('lesson.txt'); const s = await f.add(); await f.scan(s.id);
  assert.equal((await f.engine.list()).rows[0].status, 'review');
  await f.engine.tick(); await f.scan(s.id);
  assert.equal(attempts, 1); assert.equal(f.calls.deliver, 0);
  assert.equal(await fs.readFile(path.join(f.source, 'lesson.txt'), 'utf8'), '教育实验记录：project-physics。');
});

test('source settings cannot cross student or target scope; arbitrary managed paths rejected', async t => {
  const f = await fixture(t);
  await assert.rejects(f.add({ target: { ...target, studentId: 'student-b' } }), /不一致/);
  await assert.rejects(f.add({ folder: f.destination }), /受管/);
  await assert.rejects(f.add({ originalMode: 'archive' }), /中转/);
  const s = await f.add(); await assert.rejects(f.add(), /已经/);
  await f.engine.pause(s.id); assert.equal((await f.engine.sources()).sources[0].enabled, false);
});
test('a source nested above managed folders skips those subtrees and does not recursively import output', async t => {
  const f = await fixture(t); await fs.writeFile(path.join(f.destination, 'not-source.txt'), 'project-physics');
  const s = await f.add({ folder: f.dir, recursive: true, target }); await f.write('lesson.txt'); await f.scan(s.id);
  assert.equal((await f.engine.list({ status: 'delivered' })).total, 1);
});
test('versioned bulk decisions replay once and reject changed requests or stale rows', async t => {
  const f = await fixture(t); await f.write('lesson.txt'); const s = await f.add({ automatic: false }); await f.scan(s.id);
  const row = (await f.engine.list()).rows[0];
  const req = { requestId: 'decision-1', action: 'accept', items: [{ id: row.id, revision: row.revision }] };
  const result = await f.engine.decide(req); assert.equal(result.results[0].ok, true);
  assert.deepEqual(await f.engine.decide(req), result); assert.equal(f.calls.deliver, 1);
  await assert.rejects(f.engine.decide({ ...req, action: 'ignore' }), /不同操作/);
  assert.equal((await f.engine.decide({ ...req, requestId: 'stale' })).results[0].ok, false);
});
test('changed source file is never delivered using a stale recommendation', async t => {
  const f = await fixture(t); await f.write('lesson.txt'); const s = await f.add({ automatic: false }); await f.scan(s.id);
  const row = (await f.engine.list()).rows[0]; await f.write('lesson.txt', '修改后的不同版本');
  const result = await f.engine.decide({ requestId: 'stale-source', action: 'accept', items: [{ id: row.id, revision: row.revision }] });
  assert.equal(result.results[0].ok, false); assert.equal(f.calls.deliver, 0);
});
test('ignore and conditional restore never delete original or invoke classifier', async t => {
  const f = await fixture(t); await f.write('lesson.txt'); const s = await f.add({ studentId: '' }); await f.scan(s.id);
  const row = (await f.engine.list()).rows[0];
  await f.engine.decide({ requestId: 'ignore', action: 'ignore', items: [{ id: row.id, revision: row.revision }] });
  assert.equal((await f.engine.list()).total, 0); assert.equal((await f.engine.list({ status: 'ignored' })).total, 1);
  const result = await f.engine.decide({ requestId: 'restore', action: 'restore', items: [{ id: row.id, revision: row.revision + 1 }] });
  assert.equal(result.results[0].ok, true); await fs.access(path.join(f.source, 'lesson.txt')); assert.equal(f.calls.classify, 0);
});
test('verified staging delivery keeps one managed original and correction reuses it', async t => {
  const f = await fixture(t); await f.write('lesson.txt'); const s = await f.add({ target, staging: true, originalMode: 'archive' });
  await f.scan(s.id); const row = (await f.engine.list({ status: 'delivered' })).rows[0];
  await assert.rejects(fs.access(path.join(f.source, 'lesson.txt'))); await assert.rejects(fs.access(path.join(f.source, '已投递')));
  const stored = await f.engine.detail(row.id); assert.equal(stored.snapshotPath, ''); assert.equal(stored.archivePath, '');
  assert.equal(await f.engine.openOriginal(row.id), stored.receipt.path); await fs.access(stored.receipt.path);
  const corrected = await f.engine.decide({ requestId: 'move-project', action: 'correct', items: [{ id: row.id, revision: row.revision, target: { ...target, id: 'project-biology' } }] });
  assert.equal(corrected.results[0].ok, true, JSON.stringify(corrected)); assert.equal(f.calls.deliver, 2);
});
test('ordinary retained source keeps its original but releases the internal snapshot', async t => {
  const f = await fixture(t); await f.write('keep.txt'); const s = await f.add({ target, staging: false, originalMode: 'keep' });
  await f.scan(s.id); const row = (await f.engine.list({ status: 'delivered' })).rows[0], stored = await f.engine.detail(row.id);
  await fs.access(path.join(f.source, 'keep.txt')); assert.equal(stored.snapshotPath, ''); await fs.access(stored.receipt.path);
});
test('upgrade removes verified historical archive and snapshot duplicates but keeps the registered original', async t => {
  const f = await fixture(t); await f.write('old.txt'); const s = await f.add({ target, staging: true, originalMode: 'archive' }); await f.scan(s.id);
  const row = (await f.engine.list({ status: 'delivered' })).rows[0]; await f.engine.close();
  const file = path.join(f.directory, 'items', `${row.id}.json`), record = JSON.parse(await fs.readFile(file));
  const archiveDir = path.join(f.source, '已投递'), archivePath = path.join(archiveDir, 'old-copy.txt'), snapshotPath = path.join(f.directory, 'snapshots', `${row.id}-old.txt`);
  await fs.mkdir(archiveDir, { recursive: true }); await fs.copyFile(record.receipt.path, archivePath); await fs.copyFile(record.receipt.path, snapshotPath);
  record.archivePath = archivePath; record.snapshotPath = snapshotPath; delete record.storageOptimization;
  await fs.writeFile(file, JSON.stringify(record)); await fs.unlink(path.join(f.directory, 'delivered-copy-cleanup-v4.json'));
  const restored = createSmartInbox(f.host); t.after(() => restored.close()); await restored.init();
  const cleaned = await restored.detail(row.id); assert.equal(cleaned.archivePath, ''); assert.equal(cleaned.snapshotPath, '');
  await assert.rejects(fs.access(archivePath)); await assert.rejects(fs.access(snapshotPath)); await fs.access(cleaned.receipt.path);
  assert.equal(await restored.openOriginal(row.id), cleaned.receipt.path);
});
test('v4 resumes after snapshot removal before metadata commit and preserves verified receipt', async t => {
  const f = await fixture(t); await f.write('v4-interrupted.txt'); const s = await f.add({ target }); await f.scan(s.id);
  const row = (await f.engine.list({ status: 'delivered' })).rows[0]; await f.engine.close();
  const file = path.join(f.directory, 'items', `${row.id}.json`), record = JSON.parse(await fs.readFile(file));
  const snapshot = path.join(f.directory, 'snapshots', `${row.id}-old.txt`);
  await fs.copyFile(record.receipt.path, snapshot); record.snapshotPath = snapshot; delete record.storageOptimization;
  const originalBytes = Buffer.from(JSON.stringify(record)); await fs.writeFile(file, originalBytes);
  const backupDir = path.join(f.directory, 'migration-backup-storage-v4'); await fs.mkdir(backupDir, { recursive: true });
  await fs.writeFile(path.join(backupDir, `${row.id}.json`), originalBytes);
  await fs.unlink(snapshot); await fs.unlink(path.join(f.directory, 'delivered-copy-cleanup-v4.json'));
  const resumed = createSmartInbox(f.host); t.after(() => resumed.close()); await resumed.init();
  const item = await resumed.detail(row.id); assert.equal(item.snapshotPath, '');
  assert.equal(item.receipt.path, record.receipt.path); await fs.access(item.receipt.path);
  assert.deepEqual(await fs.readFile(path.join(backupDir, `${row.id}.json`)), originalBytes);
  assert.equal(f.calls.deliver, 1);
});
test('v4 skips cleanup when receipt bytes change and retains the historical snapshot', async t => {
  const f = await fixture(t); await f.write('v4-mismatch.txt'); const s = await f.add({ target }); await f.scan(s.id);
  const row = (await f.engine.list({ status: 'delivered' })).rows[0]; await f.engine.close();
  const file = path.join(f.directory, 'items', `${row.id}.json`), record = JSON.parse(await fs.readFile(file));
  const snapshot = path.join(f.directory, 'snapshots', `${row.id}-old.txt`); await fs.copyFile(record.receipt.path, snapshot);
  record.snapshotPath = snapshot; await fs.writeFile(file, JSON.stringify(record));
  await fs.writeFile(record.receipt.path, 'changed synthetic destination');
  await fs.unlink(path.join(f.directory, 'delivered-copy-cleanup-v4.json'));
  const resumed = createSmartInbox(f.host); t.after(() => resumed.close()); await resumed.init();
  assert.equal((await resumed.detail(row.id)).snapshotPath, snapshot); await fs.access(snapshot);
  const marker = JSON.parse(await fs.readFile(path.join(f.directory, 'delivered-copy-cleanup-v4.json')));
  assert.equal(marker.skipped, 1); assert.equal(marker.cleaned, 0); assert.equal(f.calls.deliver, 1);
});
test('interrupted model executions are quarantined and cannot be retried or forcibly delivered', async t => {
  const f = await fixture(t, { classify: async () => { throw Object.assign(Error('执行状态未知'), { code: 'execution_unknown' }); } });
  await f.write('lesson.txt'); const s = await f.add(); await f.scan(s.id);
  const row = (await f.engine.list()).rows[0]; assert.equal(row.status, 'execution_unknown');
  for (const action of ['retry', 'correct', 'reconcile']) assert.equal((await f.engine.decide({ requestId: action, action, items: [{ id: row.id, revision: row.revision, target }] })).results[0].ok, false);
  await f.scan(s.id); assert.equal(f.calls.deliver, 0);
});

test('exhausted unknown execution is not reconciled or rewritten by a normal source scan', async t => {
  let reconcileCalls = 0;
  const f = await fixture(t, {
    classify: async () => { throw Object.assign(Error('execution may have been sent'), { code: 'execution_unknown' }); },
    reconcile: async () => { reconcileCalls++; return null; },
  });
  await f.write('unknown-exhausted.txt'); const source = await f.add(); await f.scan(source.id);
  const row = (await f.engine.list()).rows[0];
  await f.engine.close();
  const itemFile = path.join(f.directory, 'items', `${row.id}.json`);
  const exhausted = JSON.parse(await fs.readFile(itemFile, 'utf8'));
  Object.assign(exhausted, { reconcileAttempts: 3, nextReconcileAt: '', message: '自动核对已暂停，请人工核对。' });
  await fs.writeFile(itemFile, JSON.stringify(exhausted));
  const before = await fs.readFile(itemFile, 'utf8');
  const restored = createSmartInbox(f.host); t.after(() => restored.close()); await restored.init();
  await restored.requestScan(source.id); await restored.tick();
  assert.equal(reconcileCalls, 0);
  assert.equal(await fs.readFile(itemFile, 'utf8'), before);
});

test('exhausted unknown execution can be audit-archived without deleting evidence', async t => {
  const f = await fixture(t, { classify: async () => { throw Object.assign(Error('unknown'), { code: 'execution_unknown' }); } });
  await f.write('unknown-archive.txt'); const source = await f.add(); await f.scan(source.id);
  const row = (await f.engine.list()).rows[0]; const original = await f.engine.detail(row.id);
  await f.engine.close();
  const itemFile = path.join(f.directory, 'items', `${row.id}.json`), record = JSON.parse(await fs.readFile(itemFile, 'utf8'));
  Object.assign(record, { reconcileAttempts: 3, nextReconcileAt: '' }); await fs.writeFile(itemFile, JSON.stringify(record));
  const restored = createSmartInbox(f.host); t.after(() => restored.close()); await restored.init();
  const current = await restored.detail(row.id);
  const result = await restored.decide({ requestId: 'archive-exhausted', action: 'archive_unknown', items: [{ id: row.id, revision: current.revision }] });
  assert.equal(result.results[0].ok, true);
  assert.equal((await restored.list()).total, 0);
  const archived = await restored.detail(row.id);
  assert.equal(archived.status, 'ignored');
  assert.equal(archived.unknownResolution.disposition, 'abandoned');
  assert.equal(archived.unknownResolution.executionId, original.executionId);
  assert.equal(archived.executionId, original.executionId);
  await fs.access(archived.snapshotPath);
});

test('explicit unknown restart preserves the old execution audit and creates a new execution id', async t => {
  let calls = 0;
  const f = await fixture(t, { classify: async input => {
    calls++;
    if (calls === 1) throw Object.assign(Error('unknown'), { code: 'execution_unknown' });
    await input.onResult(suggestion()); return suggestion();
  } });
  await f.write('unknown-restart.txt'); const source = await f.add(); await f.scan(source.id);
  const row = (await f.engine.list()).rows[0], oldExecutionId = (await f.engine.detail(row.id)).executionId;
  await f.engine.close();
  const itemFile = path.join(f.directory, 'items', `${row.id}.json`), record = JSON.parse(await fs.readFile(itemFile, 'utf8'));
  Object.assign(record, { reconcileAttempts: 3, nextReconcileAt: '' }); await fs.writeFile(itemFile, JSON.stringify(record));
  const restored = createSmartInbox(f.host); t.after(() => restored.close()); await restored.init();
  const current = await restored.detail(row.id);
  const result = await restored.decide({ requestId: 'restart-exhausted', action: 'restart_unknown', items: [{ id: row.id, revision: current.revision }] });
  assert.equal(result.results[0].ok, true);
  await restored.tick();
  const completed = await restored.detail(row.id);
  assert.notEqual(completed.executionId, oldExecutionId);
  assert.ok(completed.executionHistory.some(entry => entry.executionId === oldExecutionId && entry.resolution === 'user_requested_new_execution'), 'the original execution is preserved even after a delivery audit is appended');
  assert.equal(completed.status, 'delivered');
});
test('failed delivery without a receipt never reimports blindly; receipt reconciliation completes once', async t => {
  let receipt;
  const f = await fixture(t, { deliver: async (snapshot, _, item) => { const file = path.join(path.dirname(snapshot), 'registered.txt'); await fs.copyFile(snapshot, file); receipt = { ok: true, path: file, recordId: 'registered' }; throw Error('回执返回前中断'); }, reconcile: async () => receipt });
  await f.write('lesson.txt'); const s = await f.add({ target }); await f.scan(s.id);
  const row = (await f.engine.list()).rows[0]; assert.equal(row.status, 'delivery_reconcile');
  const result = await f.engine.decide({ requestId: 'reconcile', action: 'reconcile', items: [{ id: row.id, revision: row.revision }] });
  assert.equal(result.results[0].ok, true); assert.equal((await f.engine.list({ status: 'delivered' })).total, 1);
});
test('migration is idempotent and never enables automation or changes original settings', async t => {
  const f = await fixture(t); await f.engine.bootstrap({ legacy: { folder: f.source, schema: 'DownloadInboxSettings.v1' }, students: [{ id: 'student-a', name: '测试学生' }] });
  await f.engine.bootstrap({ legacy: { folder: f.source }, students: [{ id: 'student-a', name: '测试学生' }] });
  const state = await f.engine.sources(); assert.equal(state.sources.length, 4); assert.ok(state.sources.every(s => !s.enabled && !s.automatic));
  await fs.access(path.join(f.directory, 'legacy-settings-backup.json')); assert.equal(f.calls.extract, 0);
});
test('v1 bootstrap resumes after legacy-settings backup and never enables the migrated source', async t => {
  const f = await fixture(t); const legacy = { folder: f.source, enabled: true, automatic: true, synthetic: 'legacy-original' };
  const backup = path.join(f.directory, 'legacy-settings-backup.json');
  await fs.writeFile(backup, JSON.stringify(legacy));
  await f.engine.bootstrap({ legacy, students: [] });
  let sources = (await f.engine.sources()).sources.filter(item => item.id === 'legacy-download');
  assert.equal(sources.length, 1); assert.equal(sources[0].enabled, false); assert.equal(sources[0].automatic, false);
  assert.deepEqual(JSON.parse(await fs.readFile(backup)), legacy);
  await f.engine.bootstrap({ legacy, students: [] });
  sources = (await f.engine.sources()).sources.filter(item => item.id === 'legacy-download');
  assert.equal(sources.length, 1); assert.equal(f.calls.classify + f.calls.deliver, 0);
});
test('late folder permission failure affects its source and retains readable paginated state', async t => {
  const f = await fixture(t); const s = await f.add(); await fs.rename(f.source, f.source + '-gone'); await f.scan(s.id);
  assert.match((await f.engine.sources()).sources[0].error, /ENOENT/); assert.equal((await f.engine.list()).total, 0);
});
test('repeated acceptance of a single file cannot create an automatic learned rule', async t => {
  const f = await fixture(t); await f.write('lesson.txt'); const s = await f.add({ automatic: false }); await f.scan(s.id);
  for (let n = 0; n < 3; n++) { const row = (await f.engine.list({ status: n ? 'delivered' : 'pending' })).rows[0];
    assert.equal((await f.engine.decide({ requestId: `accept-${n}`, action: 'accept', items: [{ id: row.id, revision: row.revision }] })).results[0].ok, true); }
  const files = await fs.readdir(path.join(f.directory, 'rules')); const rule = JSON.parse(await fs.readFile(path.join(f.directory, 'rules', files[0]), 'utf8'));
  assert.equal(rule.count, 1); assert.equal(rule.active, false);
});
test('three independent confirmations enter shadow validation; correction suspends conflicting rule', async t => {
  const f = await fixture(t); const s = await f.add({ automatic: false });
  for (let n = 0; n < 3; n++) { await f.write(`${n}.txt`, `project-physics 第${n}次实验`); await f.scan(s.id);
    const row = (await f.engine.list()).rows[0]; await f.engine.decide({ requestId: `accept-${n}`, action: 'accept', items: [{ id: row.id, revision: row.revision }] }); }
  const files = await fs.readdir(path.join(f.directory, 'rules')), file = path.join(f.directory, 'rules', files[0]);
  assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).active, false);
  assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).state, 'observing');
  const row = (await f.engine.list({ status: 'delivered' })).rows[0]; await f.engine.decide({ requestId: 'correct', action: 'correct', items: [{ id: row.id, revision: row.revision, target: { ...target, id: 'project-biology' } }] });
  assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).active, false);
});

function learningAssessment(text, projects = []) {
  return { kind: 'learning', studentId: 'student-a', evidence: text, subjectEvidence: text,
    score: .97, tags: ['数学', '学习笔记'], checkedProjectIds: projects.map(project => project.id), competingProjectIds: [] };
}
test('shared intake with an explicit student subject automatically scopes learning material without rebinding its source', async t => {
  const text = '所属学生：甲同学\n今天完成了二次方程配方法的数学练习，记录移项、配方、求解和验根步骤。';
  const f = await fixture(t, { studentHints: () => [{ id: 'student-a', name: '甲同学' }],
    classify: async () => ({ candidates: [], sensitive: false, conflict: false, reason: '学生学习笔记', assessment: learningAssessment(text, context.projects) }) });
  const source = await f.add({ studentId: '', automatic: true, autoAttributeShared: true });
  await f.write('shared-math.txt', text); await f.scan(source.id);
  const row = (await f.engine.list({ status: 'delivered' })).rows[0];
  assert.equal(row.studentId, 'student-a'); assert.equal(row.target.type, 'student');
  assert.equal((await f.engine.detail(row.id)).ownershipBasis, 'verified_subject');
  assert.equal((await f.engine.sources()).sources.find(value => value.id === source.id).studentId, '');
});
test('explicit headers do not override a shared source whose automatic attribution is disabled', async t => {
  const f = await fixture(t, { studentHints: () => [{ id: 'student-a', name: '甲同学' }] });
  const source = await f.add({ studentId: '', automatic: true, autoAttributeShared: false });
  await f.write('shared-disabled.txt', '所属学生：甲同学\n明确的学习笔记。'); await f.scan(source.id);
  assert.equal(f.calls.extract, 0); assert.equal(f.calls.classify, 0); assert.equal(f.calls.deliver, 0);
});
test('historical pending items gain new triage behavior only after the backlog confirmation', async t => {
  let permit = false;
  const text = '甲同学完成了二次方程配方法练习，记录了移项、配方、求解和验根步骤。';
  const f = await fixture(t, { acquire: () => permit ? () => {} : null,
    classify: async () => ({ candidates: [], sensitive: false, conflict: false, reason: '学习笔记', assessment: learningAssessment(text, context.projects) }) });
  const source = await f.add(); await f.write('historical-pending.txt', text); await f.scan(source.id);
  const row = (await f.engine.list()).rows[0]; await f.engine.close();
  const file = path.join(f.directory, 'items', `${row.id}.json`);
  const record = JSON.parse(await fs.readFile(file, 'utf8')); delete record.automationEligible;
  await fs.writeFile(file, JSON.stringify(record)); permit = true;
  const restored = createSmartInbox(f.host); t.after(() => restored.close()); await restored.init(); await restored.tick();
  assert.equal(f.calls.deliver, 0); assert.equal((await restored.detail(row.id)).status, 'review');
  const preview = await restored.previewBatch({ type: 'backlog', studentId: 'student-a' });
  await restored.controlBatch({ id: preview.id, action: 'start', confirmed: true }); await restored.tick();
  assert.equal((await restored.detail(row.id)).target.type, 'student'); assert.equal(f.calls.deliver, 1);
});
test('large-scope no-project learning material automatically reaches student raw library with tags', async t => {
  const projects = Array.from({ length: 8 }, (_, n) => ({ id: `project-${n}`, name: `音乐项目${n}`, studentIds: ['student-a'], categories: [] }));
  const text = '甲同学完成了分式方程练习，记录了移项、验根和计算错误的修改过程。';
  const f = await fixture(t, { context: async (id, options = {}) => ({ studentId: id,
    projects: options.mode === 'details' ? projects.filter(project => options.projectIds.includes(project.id)) : projects }),
    classify: async () => ({ candidates: [], sensitive: false, conflict: false, reason: '普通学习笔记', assessment: learningAssessment(text, projects) }) });
  const source = await f.add(); await f.write('math.md', text); await f.scan(source.id);
  const [row] = (await f.engine.list({ status: 'delivered' })).rows;
  assert.equal(row.target.type, 'student'); assert.deepEqual(row.suggestedTags, ['数学', '学习笔记']);
  assert.equal((await f.engine.detail(row.id)).awaitingProject, true);
});
test('verified all-project review can authorize a recalled semantic project without claiming lexical completeness', async t => {
  const text = '我们记录了来回摆动周期，并改变悬线长度，比较每次测量的实验结果及误差，并记录了多次重复测量的数据。';
  const projects = Array.from({ length: 8 }, (_, n) => ({ id: `project-${n}`, name: n === 7 ? '钟摆研究' : `其他项目${n}`, studentIds: ['student-a'], categories: [] }));
  const stages = [];
  const f = await fixture(t, { validateTarget: async value => { assert.equal(value.studentId, 'student-a'); assert.ok(projects.some(project => project.id === value.id)); return value; }, context: async (id, options = {}) => ({ studentId: id,
    projects: options.mode === 'details' ? projects.filter(project => options.projectIds.includes(project.id)) : projects }),
    classify: async input => {
      stages.push(input.context.purpose);
      return { candidates: [{ ...target, id: 'project-7', evidence: text, score: .97, reason: '周期实验对应项目' }],
        sensitive: false, conflict: false, reason: '钟摆研究', assessment: { ...learningAssessment(text, projects), kind: 'project',
          checkedProjectIds: input.context.projects.map(project => project.id) } };
    } });
  const source = await f.add(); await f.write('experiment.md', text); await f.scan(source.id);
  assert.equal((await f.engine.list({ status: 'delivered' })).total, 1, JSON.stringify((await f.engine.list()).rows));
  assert.deepEqual(stages, ['candidate_recall', 'classification']);
});
test('pure system request is reversibly ignored without classifier; mixed conversation remains classifiable', async t => {
  const f = await fixture(t), source = await f.add();
  const system = { role: 'user', content: 'This is an app-generated request for a suggested next user message. synthetic' };
  await f.write('system.json.txt', JSON.stringify({ schema: 'edu-manager.agent-conversation-submission.v1', messages: [system] }));
  await f.scan(source.id); assert.equal((await f.engine.list({ status: 'ignored' })).total, 1); assert.equal(f.calls.classify, 0);
  await f.write('mixed.txt', JSON.stringify({ schema: 'edu-manager.agent-conversation-submission.v1', messages: [system,
    { role: 'user', content: '请分析 project-physics 的测量实验' }] }));
  await f.scan(source.id); assert.equal((await f.engine.list({ status: 'delivered' })).total, 1);
});
test('assistant-only reference to another student does not override user subject', async t => {
  const f = await fixture(t, { studentHints: () => [{ id: 'student-a', name: '甲同学' }, { id: 'student-b', name: '乙同学' }] });
  const source = await f.add();
  await f.write('conversation.txt', JSON.stringify({ schema: 'edu-manager.agent-conversation-submission.v1', messages: [
    { role: 'user', content: '甲同学 project-physics 实验记录' }, { role: 'assistant', content: '可以参考乙同学的测量方法。' }] }));
  await f.scan(source.id); assert.equal(f.calls.deliver, 1);
});
test('cross-page group preview excludes individual items, replays once and reports all results', async t => {
  const f = await fixture(t), source = await f.add({ automatic: false });
  for (let n = 0; n < 29; n++) await f.write(`${n}.txt`, `project-physics 第${n}次测量`);
  await f.scan(source.id); await f.engine.tick();
  const groups = await f.engine.groups({ studentId: 'student-a' }); assert.equal(groups.groups.length, 1);
  const preview = await f.engine.previewBatch({ type: 'group', studentId: 'student-a', groupId: groups.groups[0].id, action: 'accept' });
  assert.equal(preview.total, 29); assert.equal(preview.entries.length, 25);
  const last = await f.engine.batchDetail({ id: preview.id, page: 2 }); assert.equal(last.entries.length, 4);
  const input = { id: preview.id, action: 'start', confirmed: true, excludeIds: [last.entries[0].id] };
  await f.engine.controlBatch(input); await f.engine.tick(); await f.engine.tick();
  await f.engine.controlBatch(input); await f.engine.tick();
  assert.equal(f.calls.deliver, 28); assert.equal((await f.engine.batchDetail({ id: preview.id })).counts.skipped, 1);
});
test('backlog preview is read-only until one confirmation and rejects a changed source', async t => {
  const f = await fixture(t, { classify: async () => ({ candidates: [], sensitive: false, conflict: false, reason: '暂无证据' }) });
  const source = await f.add(); await f.write('note.txt', '这是一段没有明确项目编号的普通资料，保留在收件箱等待分类。'); await f.scan(source.id);
  const before = f.calls.deliver;
  const preview = await f.engine.previewBatch({ type: 'backlog', studentId: 'student-a' });
  assert.equal(f.calls.deliver, before); assert.equal(preview.status, 'preview');
  await assert.rejects(f.engine.controlBatch({ id: preview.id, action: 'start' }), /确认/);
  await f.engine.updateSource({ ...source, name: '已修改来源' });
  await f.engine.controlBatch({ id: preview.id, action: 'start', confirmed: true }); await f.engine.tick();
  assert.equal((await f.engine.batchDetail({ id: preview.id })).counts.skipped, 1);
});
test('confirmed batch survives restart and continues without duplicate delivery', async t => {
  let permit = true;
  const f = await fixture(t, { automaticAllowed: () => permit }); const source = await f.add({ automatic: false });
  await f.write('restart.txt'); await f.scan(source.id);
  const group = (await f.engine.groups({ studentId: 'student-a' })).groups[0];
  const preview = await f.engine.previewBatch({ type: 'group', groupId: group.id, action: 'accept', studentId: 'student-a' });
  permit = false;
  await f.engine.controlBatch({ id: preview.id, action: 'start', confirmed: true }); await f.engine.tick(); await f.engine.close();
  permit = true;
  const restarted = createSmartInbox(f.host); t.after(() => restarted.close()); await restarted.init(); await restarted.tick();
  assert.equal(f.calls.deliver, 1); await restarted.tick(); assert.equal(f.calls.deliver, 1);
});
test('late classification result is revalidated and automatically delivered without a second Agent invocation', async t => {
  let savedInput;
  const f = await fixture(t, { classify: async input => { savedInput = input; throw Object.assign(Error('unknown'), { code: 'execution_unknown' }); } });
  const source = await f.add(); await f.write('recover.txt'); await f.scan(source.id);
  const row = (await f.engine.list()).rows[0], detail = await f.engine.detail(row.id);
  await fs.writeFile(path.join(f.directory, 'decisions', `${detail.executionId}.json`), JSON.stringify({ itemId: detail.id,
    studentId: detail.studentId, sha256: detail.fingerprint.sha256, purpose: savedInput.context.purpose,
    contextHash: P.digest(savedInput.context), workKey: detail.analysisWork.key, result: suggestion() }));
  await f.engine.decide({ requestId: 'reconcile-late', action: 'reconcile', items: [{ id: row.id, revision: row.revision }] });
  assert.equal((await f.engine.detail(row.id)).status, 'delivered'); assert.equal(f.calls.deliver, 1);
});
test('unchanged context reuses the three-stage analysis budget instead of calling Agent repeatedly', async t => {
  let calls = 0;
  const f = await fixture(t, { classify: async () => { calls++; return { candidates: [], sensitive: false, conflict: false, reason: '尚无证据' }; } });
  const source = await f.add(); await f.write('ambiguous.txt', '一份没有明确项目依据的普通记录，需要保留原文以便后续核对。'); await f.scan(source.id);
  for (let n = 0; n < 4; n++) {
    const row = (await f.engine.list()).rows[0];
    await f.engine.decide({ requestId: `retry-budget-${n}`, action: 'retry', items: [{ id: row.id, revision: row.revision }] }); await f.engine.tick();
  }
  assert.equal(calls, 1);
});
test('only-this corrections do not create learned rules', async t => {
  const f = await fixture(t), source = await f.add({ automatic: false }); await f.write('once.txt'); await f.scan(source.id);
  const row = (await f.engine.list()).rows[0];
  await f.engine.decide({ requestId: 'one-time', action: 'accept', onlyThis: true, items: [{ id: row.id, revision: row.revision }] });
  assert.deepEqual(await f.engine.learnedRules({ studentId: 'student-a' }), []);
});
test('new rule activates only after five agreeing observations across independent batches', async t => {
  const f = await fixture(t), source = await f.add({ automatic: false });
  for (let n = 0; n < 3; n++) {
    await f.write(`confirm-${n}.txt`, `project-physics 第${n}次人工确认`); await f.scan(source.id);
    const row = (await f.engine.list()).rows[0];
    await f.engine.decide({ requestId: `learn-${n}`, action: 'accept', items: [{ id: row.id, revision: row.revision }] });
  }
  assert.equal((await f.engine.learnedRules())[0].state, 'observing');
  for (let n = 0; n < 5; n++) {
    await f.write(`shadow-${n}.txt`, `project-physics 第${n}次自动观察`); await f.scan(source.id);
  }
  const rule = (await f.engine.learnedRules())[0]; assert.equal(rule.active, true);
  await f.engine.pauseLearnedRule({ id: rule.id, expectedVersion: rule.version });
  assert.equal((await f.engine.learnedRules())[0].manualDisabled, true);
});
test('project context changes automatically associate a raw-library item using its verified managed original', async t => {
  let added = false;
  const text = '甲同学在学习中测量摆线长度与往返周期，并对多次实验记录进行比较和误差分析，记录了完整的测量步骤和计算方法。';
  const f = await fixture(t, { context: async id => ({ studentId: id, projects: added ? [context.projects[0]] : [] }),
    classify: async () => added ? suggestion(text) : { candidates: [], sensitive: false, conflict: false, reason: '学生学习记录', assessment: learningAssessment(text) } });
  const source = await f.add(); await f.write('raw-then-project.txt', text); await f.scan(source.id);
  const row = (await f.engine.list({ status: 'delivered' })).rows[0]; assert.equal(row.target.type, 'student');
  added = true; await f.engine.tick();
  const associated = await f.engine.detail(row.id);
  assert.equal(associated.status, 'delivered'); assert.equal(associated.target.id, 'project-physics');
  assert.equal(associated.fingerprint.sha256, (await f.engine.detail(row.id)).fingerprint.sha256);
});
test('paused batch survives a tick and resumes the same immutable preview', async t => {
  let permit = true;
  const f = await fixture(t, { automaticAllowed: () => permit }); const source = await f.add({ automatic: false });
  await f.write('paused.txt'); await f.scan(source.id);
  const group = (await f.engine.groups()).groups[0];
  const preview = await f.engine.previewBatch({ type: 'group', groupId: group.id, action: 'accept' });
  permit = false; await f.engine.controlBatch({ id: preview.id, action: 'start', confirmed: true });
  await f.engine.controlBatch({ id: preview.id, action: 'pause' }); permit = true; await f.engine.tick();
  assert.equal(f.calls.deliver, 0);
  await f.engine.controlBatch({ id: preview.id, action: 'resume' }); await f.engine.tick(); assert.equal(f.calls.deliver, 1);
});
test('missing original stays recoverable without entering human confirmation groups', async t => {
  const f = await fixture(t), source = await f.add({ automatic: false }); await f.write('missing-group.txt'); await f.scan(source.id);
  await fs.unlink(path.join(f.source, 'missing-group.txt')); await f.scan(source.id);
  assert.equal((await f.engine.groups()).groups.length, 0);
  const row = (await f.engine.list()).rows[0];
  await f.engine.decide({ requestId: 'explicit-ignore', action: 'ignore', items: [row] });
  assert.equal((await f.engine.list({ status: 'ignored' })).total, 1); assert.equal(f.calls.deliver, 0);
});

test('a failed delivery is reported separately from skipped entries and does not stop the group', async t => {
  const f = await fixture(t), source = await f.add({ automatic: false });
  const deliver = f.host.deliver;
  f.host.deliver = async (...args) => {
    if (args[2].name === 'fail.txt') throw Error('synthetic destination unavailable');
    return deliver(...args);
  };
  await f.write('fail.txt', 'project-physics 失败文件'); await f.write('ok.txt', 'project-physics 正常文件'); await f.scan(source.id);
  const group = (await f.engine.groups()).groups[0];
  const preview = await f.engine.previewBatch({ type: 'group', groupId: group.id, action: 'accept' });
  await f.engine.controlBatch({ id: preview.id, action: 'start', confirmed: true }); await f.engine.tick();
  const result = await f.engine.batchDetail({ id: preview.id });
  assert.equal(result.counts.technicalWaiting, 1); assert.equal(result.counts.delivered, 1); assert.equal(result.counts.skipped, 0);
});
test('a rule changed while the classifier runs invalidates the old decision before delivery', async t => {
  let f, source, updated = false;
  f = await fixture(t, { classify: async () => {
    if (!updated) {
      updated = true;
      await f.engine.saveUserRule({ name: '新确定的学生原始库规则', studentId: 'student-a', sourceId: source.id,
        action: 'deliver', target: { studentId: 'student-a', type: 'student', id: '' }, includeWords: ['实验记录'], priority: 10, enabled: true });
    }
    return suggestion();
  } });
  source = await f.add(); await f.write('changing-rule.txt'); await f.scan(source.id);
  assert.equal(f.calls.deliver, 0);
  assert.equal((await f.engine.list()).rows[0].reasonCode, 'routing_context_changed');
  await f.engine.tick();
  const delivered = (await f.engine.list({ status: 'delivered' })).rows[0];
  assert.equal(delivered.target.type, 'student'); assert.equal(f.calls.deliver, 1);
});

test('existing importer sees the durable checkpoint on its operation object', async t => {
  const f = await fixture(t, { deliver: async (snapshot, _, operation, checkpoint) => {
    await checkpoint({ destinationPath: path.join(f.destination, 'registered.txt') });
    assert.equal(operation.destinationPath, path.join(f.destination, 'registered.txt'));
    await fs.copyFile(snapshot, operation.destinationPath);
    return { ok: true, recordId: 'existing-importer', path: operation.destinationPath };
  } });
  await f.write('lesson.txt'); const s = await f.add({ target }); await f.scan(s.id);
  assert.equal((await f.engine.list({ status: 'delivered' })).total, 1);
});

test('unavailable legacy folder is retained disabled without blocking other sources', async t => {
  const f = await fixture(t);
  await f.engine.bootstrap({ legacy: { folder: path.join(f.dir, 'missing') }, students: [{ id: 'student-a', name: '测试' }] });
  const state = await f.engine.sources(); assert.equal(state.sources.length, 4); assert.equal(state.error, '');
  assert.match(state.sources.find(s => s.id === 'legacy-download').error, /暂不可用/);
  const s = await f.add({ target }); await f.write('lesson.txt'); await f.scan(s.id);
  assert.equal((await f.engine.list({ status: 'delivered' })).total, 1);
});

test('manual queue resumes after resource denial while scheduled automation remains paused', async t => {
  let permitted = false, batches = 0;
  const f = await fixture(t, { automaticAllowed: () => false, acquire: () => permitted ? () => {} : null, beginBatch: () => ++batches });
  const s = await f.add({ target }); await f.write('lesson.txt'); await f.scan(s.id);
  assert.equal(f.calls.extract, 0); assert.equal(f.engine.hasPendingWork(), true);
  permitted = true; await f.engine.tick();
  assert.equal(batches, 1); assert.equal((await f.engine.list()).rows[0].status, 'review');
  assert.equal(f.calls.deliver, 0); assert.equal(f.engine.hasPendingWork(), false);
});

test('restart reconciles in-flight records without dispatching a new execution', async t => {
  const f = await fixture(t); await f.write('lesson.txt'); const s = await f.add({ automatic: false }); await f.scan(s.id);
  const row = (await f.engine.list()).rows[0], file = path.join(f.directory, 'items', row.id + '.json');
  const stored = JSON.parse(await fs.readFile(file, 'utf8')); stored.status = 'analyzing';
  await fs.writeFile(file, JSON.stringify(stored));
  const recovered = createSmartInbox(f.host); t.after(() => recovered.close()); await recovered.recover();
  await recovered.tick(); assert.equal((await recovered.list()).rows[0].status, 'review');
  assert.equal(f.calls.classify, 1);
});

test('interrupted association withdrawal is reconciled before another reroute, without recopying', async t => {
  let fail = true, withdrawals = 0;
  const f = await fixture(t, { correctAssociation: async () => {
    withdrawals++; if (fail) throw Error('association projection interrupted');
    return { status: 'retained', retained: true, reasons: ['knowledge_reference'] };
  } });
  await f.write('lesson.txt'); const s = await f.add({ target }); await f.scan(s.id);
  const first = (await f.engine.list({ status: 'delivered' })).rows[0];
  const moved = await f.engine.decide({ requestId: 'move', action: 'correct', items: [{ id: first.id, revision: first.revision, target: { ...target, id: 'project-biology' } }] });
  assert.equal(moved.results[0].ok, false, JSON.stringify(moved)); assert.equal(f.calls.deliver, 2, JSON.stringify(moved));
  const pending = (await f.engine.list()).rows[0]; assert.equal(pending.status, 'archive_pending');
  const blocked = await f.engine.decide({ requestId: 'another-move', action: 'correct', items: [{ id: pending.id, revision: pending.revision, target }] });
  assert.equal(blocked.results[0].ok, false); assert.equal(f.calls.deliver, 2);
  fail = false;
  const reconciled = await f.engine.decide({ requestId: 'resume', action: 'reconcile', items: [{ id: pending.id, revision: pending.revision }] });
  assert.equal(reconciled.results[0].ok, true); assert.equal(f.calls.deliver, 2); assert.equal(withdrawals, 2);
  const final = (await f.engine.list({ status: 'delivered' })).rows[0]; assert.match(final.reason, /保留/);
});
const { needsHuman } = require('../electron/smart-inbox-batches.cjs');

async function waitingRecoveryFixture(t,reason,overrides={}){
 const f=await fixture(t,{waitingRecovery:true,...overrides});const source=await f.add({automatic:false,target,...overrides.recoverySource});await f.write(overrides.recoveryName||'recovery.txt',overrides.recoveryText);await f.scan(source.id);await f.engine.close();
 const names=await fs.readdir(path.join(f.directory,'items')),file=path.join(f.directory,'items',names[0]);const item=JSON.parse(await fs.readFile(file,'utf8'));Object.assign(item,{status:'review',reasonCode:reason,analysisWork:{calls:3,stages:{}},execution:{stage:'host_committed'}});if(overrides.legacy)delete item.automationEligible;await fs.writeFile(file,JSON.stringify(item));
 const sourceFile=path.join(f.directory,'sources',source.id+'.json'),enabled=JSON.parse(await fs.readFile(sourceFile,'utf8'));enabled.automatic=true;await fs.writeFile(sourceFile,JSON.stringify(enabled));
 await fs.writeFile(path.join(f.directory,'automation-scope.json'),JSON.stringify({schema:1,revision:1,mode:'limited',heldIds:[],request:{sourceId:source.id,sourceRevision:enabled.revision,expiresAt:new Date(Date.now()+86400000).toISOString(),recoverWaiting:true,items:[{id:item.id,studentId:item.studentId,revision:item.revision,sha256:item.fingerprint.sha256}]}}));
 const engine=createSmartInbox(f.host);await engine.init();t.after(()=>engine.close());return {...f,engine,item,file};
}

test('ready model recovers an old wait within persisted scope with no extra model calls',async t=>{
 const f=await waitingRecoveryFixture(t,'awaiting_local_model',{localModel:{status:()=>({enabled:true,phase:'ready',version:'test',autoDeliver:true}),rank:async()=>null},acquireLocal:()=>()=>{}});
 const calls=f.calls.classify;await f.engine.tick();const until=Date.now()+4000;while(Date.now()<until&&(await f.engine.detail(f.item.id)).status!=='delivered')await new Promise(r=>setTimeout(r,20));const item=await f.engine.detail(f.item.id);assert.equal(item.status,'delivered');assert.equal(item.analysisWork.calls,3);assert.equal(f.calls.classify,calls);assert.equal(f.calls.deliver,1);assert.equal((await f.engine.sources()).automation.mode,'limited');
});
for(const legacyReason of ['classification_invalid','no_candidate'])test('explicit bounded recovery applies local triage to legacy records without resetting budget or authorizing peers: '+legacyReason,async t=>{
 const body=JSON.stringify({schema:'edu-manager.agent-conversation-submission.v1',messages:[{role:'user',content:'This is an app-generated request for a suggested next user message. The user did not write this message.'}]});
 const f=await waitingRecoveryFixture(t,legacyReason,{legacy:true,recoveryText:body,recoverySource:{target:null},acquireLocal:()=>()=>{}}),calls=f.calls.classify;
 assert.equal(f.item.automationEligible,undefined);await f.engine.tick();const until=Date.now()+4000;while(Date.now()<until&&(await f.engine.detail(f.item.id)).status!=='ignored')await new Promise(r=>setTimeout(r,20));
 const item=await f.engine.detail(f.item.id);assert.equal(item.status,'ignored');assert.equal(item.analysisWork.calls,3);assert.equal(f.calls.classify,calls);assert.equal(f.calls.deliver,0);assert.equal((await f.engine.sources()).automation.mode,'limited');
});

test('extraction recovery refreshes a blocked cache and preserves the original and budget',async t=>{
 const f=await waitingRecoveryFixture(t,'extraction_incomplete');const originalFile=path.join(f.source,'recovery.txt'),original=await fs.readFile(originalFile);const key=P.digest([f.item.studentId,f.item.fingerprint.sha256,'.txt','v1']);await fs.writeFile(path.join(f.directory,'extractions',key+'.json'),JSON.stringify({schema:3,sha256:f.item.fingerprint.sha256,result:{text:'',warnings:[],blocked:true}}));const before=f.calls.extract;await f.engine.tick();const until=Date.now()+4000;while(Date.now()<until&&(await f.engine.detail(f.item.id)).status!=='delivered')await new Promise(r=>setTimeout(r,20));assert.equal((await f.engine.detail(f.item.id)).status,'delivered');assert.equal(f.calls.extract,before+1);assert.deepEqual(await fs.readFile(originalFile),original);assert.ok((await fs.readdir(path.join(f.directory,'extraction-recovery-backups'))).length);assert.equal((await f.engine.detail(f.item.id)).analysisWork.calls,3);
});

test('a held old wait remains byte identical and cannot be manually queued',async t=>{
 const f=await waitingRecoveryFixture(t,'awaiting_local_model');const policyFile=path.join(f.directory,'automation-scope.json');await f.engine.close();const policy=JSON.parse(await fs.readFile(policyFile,'utf8'));policy.heldIds=[f.item.id];await fs.writeFile(policyFile,JSON.stringify(policy));const engine=createSmartInbox(f.host);t.after(()=>engine.close());await engine.init();const before=await fs.readFile(f.file);await engine.tick();await engine.recover();assert.deepEqual(await fs.readFile(f.file),before);assert.equal(f.calls.deliver,0);assert.equal((await engine.sources()).automation.heldCount,1);
});

test('a PDF with readable text and standard coverage notices automatically leaves extraction wait',async t=>{
 const warnings=['PDF按页提取；扫描/混合页使用OCR，可能误识别，图表、版式和阅读顺序仍需结合原页复核。','页面OCR和嵌入正文分别标注；重叠内容不是两份独立证据。表单动作、脚本、附件和外部链接均未执行。'];
 const f=await waitingRecoveryFixture(t,'extraction_incomplete',{recoveryName:'recovery.pdf',extract:async()=>({text:'这是一份可读的学习记录，正文与来源均可核验，图片版式仍需结合原件。',coverage:'partial',warnings})});
 const original=await fs.readFile(path.join(f.source,'recovery.pdf'));await f.engine.tick();const until=Date.now()+4000;while(Date.now()<until&&(await f.engine.detail(f.item.id)).status!=='delivered')await new Promise(r=>setTimeout(r,20));const item=await f.engine.detail(f.item.id);assert.equal(item.status,'delivered');assert.equal(item.extractionPartial,true);assert.equal(item.extractionBlocked,false);assert.equal(item.analysisWork.calls,3);assert.deepEqual(await fs.readFile(path.join(f.source,'recovery.pdf')),original);assert.equal(f.calls.deliver,1);
});
test('DOCX layout warnings permit classifying readable text but extraction failures still wait', () => {
 const warnings = ['仅提取文档可读正文；图片、图表、嵌入对象和版式不作为已完整识别的证据。',
   '修订删除内容不计入正文；批注与脚注单独标注，不能推断为最终定稿。'];
 const docx = {name:'resume.DOCX', text:'可核验的简历正文', size:8000, partial:true, warnings};
 assert.equal(Content.assessContent(docx).action, 'classify');
 for (const failure of [{text:''}, {truncated:true}, {hardBlocked:true}, {failed:true}, {warnings:[...warnings,'某部件读取失败']}]) {
   assert.equal(Content.assessContent({...docx, ...failure}).action, 'recover');
 }
});
test('a DOCX waiting for extraction can reuse its readable text and deliver exactly once', async t => {
 const warnings = ['仅提取文档可读正文；图片、图表、嵌入对象和版式不作为已完整识别的证据。',
   '修订删除内容不计入正文；批注与脚注单独标注，不能推断为最终定稿。'];
 const f = await waitingRecoveryFixture(t, 'extraction_incomplete', {
   recoveryName:'resume.docx', extract:async()=>({text:'可核验的学生简历正文与项目资料。', coverage:'partial', warnings})
 });
 await f.engine.tick();
 const until = Date.now()+4000;
 while(Date.now()<until && (await f.engine.detail(f.item.id)).status!=='delivered') await new Promise(resolve=>setTimeout(resolve,20));
 const item = await f.engine.detail(f.item.id);
 assert.equal(item.status,'delivered');
 assert.equal(item.extractionPartial,true);
 assert.equal(item.extractionBlocked,false);
 assert.ok(item.receipt?.recordId);
 assert.equal(item.analysisWork.calls,3);
 await f.engine.tick();
 assert.equal(f.calls.deliver,1);
});
test('a school report resumes from spent model budget using local subject and report evidence and delivers only once',async t=>{
 const text='Beijing No. 55 High School\nFall 2026-2027 First Semester Mid-Term Progress Report\nName SHUYANG ( 合成学生甲 ) BAO | Test\nYear Grade 10\nStudent ID 4821\nSubject Mathematics\nAchievement Level 6';
 const f=await waitingRecoveryFixture(t,'analysis_budget_exhausted',{recoveryName:'report.pdf',recoverySource:{target:null},extract:async()=>({text,warnings:[]}),studentHints:()=>[{id:'student-a',name:'合成学生甲'}]});
 const before=f.calls.classify;await f.engine.tick();const until=Date.now()+4000;while(Date.now()<until&&(await f.engine.detail(f.item.id)).status!=='delivered')await new Promise(r=>setTimeout(r,20));const item=await f.engine.detail(f.item.id);assert.equal(item.status,'delivered');assert.equal(item.target.type,'student');assert.equal(item.basis,'school_progress_template');assert.equal(item.analysisWork.calls,3);assert.equal(f.calls.classify,before);assert.equal(f.calls.deliver,1);await f.engine.tick();assert.equal(f.calls.deliver,1);
});

test('unchanged OCR failures stop at three probes even after model phase changes',async t=>{
 let clock=Date.now(),extractCalls=0,phase='ready';
 const f=await waitingRecoveryFixture(t,'extraction_incomplete',{now:()=>clock,localModel:{status:()=>({enabled:true,phase,version:'test'}),rank:async()=>null},extract:async()=>{extractCalls++;throw Object.assign(Error('empty OCR'),{code:'empty_source'});}});
 const initial=extractCalls;
 for(let n=0;n<5;n++){phase=n%2?'waiting':'ready';await f.engine.tick();clock+=301000;}
 assert.equal(extractCalls-initial,3);assert.equal((await f.engine.detail(f.item.id)).recoveryProbe.extractionAttempts,3);assert.equal((await f.engine.detail(f.item.id)).status,'review');assert.equal(f.calls.deliver,0);
});
test('only actual ownership or retention decisions enter human confirmation', () => {
  for (const item of [
    { status: 'execution_unknown', reconcileAttempts: 3 },
    { status: 'delivery_reconcile', reconcileAttempts: 3 },
    { status: 'review', studentId: 'a', originalMissing: true },
    { status: 'review', studentId: 'a', reasonCode: 'classification_invalid', proposedTarget: {} },
    { status: 'review', studentId: 'a', reasonCode: 'no_candidate' },
    { status: 'review', studentId: 'a' },
  ]) assert.equal(needsHuman(item), false, JSON.stringify(item));
  for (const item of [
    { status: 'review', studentId: '' },
    { status: 'review', studentId: 'a', reasonCode: 'student_conflict' },
    { status: 'review', studentId: 'a', suggestion: { conflict: true } },
    { status: 'review', studentId: 'a', reasonCode: 'retention_decision' },
  ]) assert.equal(needsHuman(item), true, JSON.stringify(item));
});

test('a bound rejected HTTP reply is settled without waiting for reconciliation, with the original budget', async t => {
  let count = 0;
  const f = await fixture(t, {classify:async input=>{
    count++;
    await input.onStage({stage:'possibly_sent',providerId:'llm-api',attemptId:'attempt-'+count});
    await input.onRawResult(suggestion('fabricated quote'), suggestion('Q99'));
    await input.onStage({stage:'result_rejected',resultReceived:true});
    throw Object.assign(Error('invalid quote'),{code:'execution_unknown',blockReason:{category:'unknown',resultReceived:true,validationCode:'ROUTING_QUOTE_MISMATCH'}});
  }});
  const source = await f.add();
  await f.write('bad-quote.txt');
  await f.scan(source.id);
  for(let i=0;i<8;i++) await f.engine.tick();
  const item = await f.engine.detail((await f.engine.list()).rows[0].id);
  assert.equal(item.status,'review');
  assert.equal(item.reasonCode,'classification_invalid');
  assert.equal(count,3);
  assert.equal(item.analysisWork.calls,3);
  assert.equal(new Set(item.executionHistory.map(e=>e.executionId)).size,3);
  assert.equal(f.calls.deliver,0);
});

test('local gate preserves first wait across retries and resumes without duplicate dispatch', async t => {
 let clock=Date.now(),busy=true;
 const f=await fixture(t,{now:()=>clock,localModel:{status:()=>({enabled:true,phase:'ready',version:'test',autoDeliver:true}),rank:async()=>null},
    acquireLocal:()=>busy?null:()=>{},waitingReason:()=> 'local busy'});
 const s=await f.add({target:{studentId:'student-a',type:'project',id:'project-physics',categoryId:''}});
 await f.write('local.txt');await f.scan(s.id);
 const current=async()=> (await f.engine.sources()).sources.find(row=>row.id===s.id);
 const first=await current();assert.equal(first.waitingReason,'local busy');assert.ok(first.waitingSince);
 clock+=31000;await f.engine.tick();assert.equal((await current()).waitingSince,first.waitingSince);
 busy=false;await f.engine.tick();await f.engine.tick();
 assert.equal((await current()).waitingReason,'');assert.equal(f.calls.deliver,1);assert.equal(f.calls.classify,0);
});

test('one pre-existing intake task cannot block unrelated queued files',async t=>{
 const calls=[];
 const f=await fixture(t,{localModel:{status:()=>({enabled:true,phase:'ready'})},
   beginBatch:async(_s,_m,b)=>{calls.push(b.items[0].id);if(calls.length===1)throw Object.assign(Error('busy'),{code:'INTAKE_BATCH_EXISTS'});return 'batch';}});
 const source=await f.add();
 await f.write('first.txt');await f.write('second.txt','教育实验记录：project-physics。另一份实验记录');
 await f.scan(source.id);
 for(let n=0;n<8&&f.calls.deliver<1;n++){await new Promise(resolve=>setTimeout(resolve,35));await f.engine.tick();}
 assert.equal(calls.length,2);assert.equal(new Set(calls).size,2);assert.equal(f.calls.deliver,1);
 const pending=await f.engine.detail(calls[0]);assert.equal(pending.status,'pending');assert.ok(pending.nextRetryAt);assert.equal(pending.attempts,0);
});

test('selected intake verifies source and SHA, leaves peers untouched and cannot repeat delivery', async t => {
  const names = ['conversation-asset-a','conversation-asset-b','conversation-asset-other'];
  const events = names.map(assetId=>({name:assetId+'.md',locator:JSON.stringify({assetId,sourceScopeType:'student',sourceScopeId:'student-a'})}));
  const f = await fixture(t,{events:async()=>events, resolveEvent:async (_s,key)=>{
    const file = path.join(f.source,JSON.parse(key).assetId+'.md');
    return {path:file,stat:await fs.lstat(file)};
  }});
  await f.engine.bootstrap({students:[{id:'student-a',name:'甲'}]});
  const initial = (await f.engine.sources()).sources.find(s=>s.type==='session');
  const paused = await f.engine.setAutomationScope({mode:'paused',expectedRevision:0});
  const source = await f.engine.updateSource({...initial,enabled:true,automatic:true});
  const assets = [];
  for(const assetId of names) {
    const text = '教育实验记录：project-physics。'+assetId;
    await f.write(assetId+'.md',text);
    assets.push({assetId,sha256:P.digest(text)});
  }
  const input = {expectedRevision:paused.revision,sourceRevision:source.revision,sourceId:source.id,studentId:source.studentId,assets:assets.slice(0,2)};
  await assert.rejects(f.engine.prepareConversationSelection({...input,studentId:'student-b'}));
  await assert.rejects(f.engine.prepareConversationSelection({...input,assets:[{...assets[0],sha256:'a'.repeat(64)}]}));
  assert.equal((await f.engine.list()).rows.length,0);
  const plan = await f.engine.prepareConversationSelection(input);
  assert.deepEqual(await f.engine.prepareConversationSelection(input),plan);
  assert.equal((await f.engine.list()).rows.length,2);
  assert.equal(f.calls.classify,0);
  const scope = await f.engine.setAutomationScope({mode:'limited',expectedRevision:paused.revision,request:{...plan,expiresAt:new Date(Date.now()+60000).toISOString()}});
  for(let i=0;i<100 && (f.calls.deliver<2 || (await f.engine.sources()).running);i++) await new Promise(resolve=>setTimeout(resolve,30));
  assert.equal(f.calls.deliver,2);
  const after = await f.engine.setAutomationScope({mode:'paused',expectedRevision:scope.revision});
  await assert.rejects(f.engine.prepareConversationSelection({...input,expectedRevision:after.revision}));
  assert.equal((await f.engine.list({status:'delivered'})).rows.length,2);
  assert.equal(f.calls.deliver,2);
});

test('quote IDs map only to verbatim redacted body segments, never the workspace or another quote', () => {
  const text = JSON.stringify({schema:'edu-manager.agent-conversation-submission.v1',workspacePath:'506/开发',messages:[
    {role:'user',content:'制作一张展示物理实验原理的海报。\r\npassword: supersecret987'},
    {role:'assistant',content:'可以分为实验原理和步骤。'}]});
  const input = Content.prepareRoutingInput(text,context);
  const selection = require('../electron/inbox-quote-selection.cjs').quoteSelection(input.text,P.ROUTING_SCHEMA,context);
  assert.equal(selection.excerpts.Q01,'制作一张展示物理实验原理的海报。');
  assert.doesNotMatch(JSON.stringify(selection.excerpts),/506|supersecret|已隐藏/);
  assert.equal(P.validateSuggestion(selection.decode(suggestion('Q01')),context,text).candidates[0].evidence,selection.excerpts.Q01);
  for(const quote of ['Q99','Q01Q02','506开发']) assert.throws(()=>P.validateSuggestion(selection.decode(suggestion(quote)),context,text),{code:'ROUTING_QUOTE_MISMATCH'});
  assert.equal(P.ROUTING_SCHEMA.properties.candidates.items.properties.evidence.enum,undefined);
});

test('source workspace plus product evidence delivers once with no model', async t => {
 let eventFile;
 const projects=[{id:'edu',name:'AI教育管家项目',studentIds:['student-a'],categories:[]},{id:'other',name:'科创教育管家',studentIds:['student-a'],categories:[]}];
 const f=await fixture(t,{context:async id=>({studentId:id,projects}),validateTarget:async dest=>{assert.equal(dest.id,'edu');return dest;},workspaceCandidates:async()=>['edu'],
 events:async()=>[{locator:JSON.stringify({assetId:'workspace-asset',sourceScopeType:'student',sourceScopeId:'student-a'}),name:'meeting.md'}],resolveEvent:async()=>({path:eventFile,stat:await fs.lstat(eventFile)}),classify:async()=>{throw Error('model must not be called');}});
 await f.engine.bootstrap({students:[{id:'student-a',name:'甲'}]});const source=(await f.engine.sources()).sources.find(x=>x.type==='session');
 eventFile=path.join(f.source,'meeting.md');await fs.writeFile(eventFile,JSON.stringify({schema:'edu-manager.agent-conversation-submission.v1',sessionId:'session',scopeType:'student',scopeId:'student-a',workspacePath:'C:/product',messages:[{role:'user',content:'请评估教育管家的 Windows学生端和教师端的MCP功能，并完善其产品开发和版本发布。'}]}));
 await f.engine.updateSource({...source,enabled:true,automatic:true});await f.scan(source.id);
 const rows=(await f.engine.list({status:'delivered'})).rows;assert.equal(rows.length,1,JSON.stringify(await f.engine.list()));assert.equal(f.calls.deliver,1);const before=await f.engine.detail(rows[0].id);assert.equal(before.target.id,'edu');assert.equal(before.workspaceRoutingEvidence.basis,'verified_workspace_content');
 await f.scan(source.id);assert.equal(f.calls.deliver,1);assert.equal((await f.engine.detail(rows[0].id)).operationId,before.operationId);
});

test('scoped background continues across time slices, never discovers peers, and stops at completion', async t => {
 const f=await fixture(t);const source=await f.add({automatic:false,target});await f.write('scope-a.txt');await f.write('scope-b.txt');await f.write('scope-unknown.txt');await f.scan(source.id);await f.engine.close();
 const files=await fs.readdir(path.join(f.directory,'items'));const records=await Promise.all(files.map(async n=>JSON.parse(await fs.readFile(path.join(f.directory,'items',n),'utf8'))));const selected=records.filter(x=>x.name!=='scope-unknown.txt');const peer=records.find(x=>x.name==='scope-unknown.txt');peer.status='execution_unknown';peer.execution={stage:'possibly_sent'};const peerFile=path.join(f.directory,'items',peer.id+'.json');await fs.writeFile(peerFile,JSON.stringify(peer));const protectedBytes=await fs.readFile(peerFile);
 const callsBefore=f.calls.classify,originalDeliver=f.host.deliver;f.host.deliver=async(...args)=>{await new Promise(r=>setTimeout(r,2100));return originalDeliver(...args)};f.host.localModel={status:()=>({enabled:true,phase:'ready'}),rank:async()=>{throw Error('no model needed')}};f.host.acquireLocal=()=>()=>{};
 const oldEnv={scoped:process.env.EDU_SCOPED_WB_CHECK,pilot:process.env.EDU_TARGETED_PILOT};const pilot=path.join(f.dir,'pilot.json');let restored;
 try{
  restored=createSmartInbox(f.host);await restored.init();const enabled=await restored.updateSource({...source,automatic:true});
  process.env.EDU_SCOPED_WB_CHECK='1';process.env.EDU_TARGETED_PILOT=pilot;await fs.writeFile(pilot,JSON.stringify({sourceId:source.id,sourceRevision:enabled.revision,items:selected.map(x=>({id:x.id,revision:x.revision,studentId:x.studentId,sha256:x.fingerprint.sha256}))}));
  await restored.tick();assert.deepEqual((await restored.sources()).sources.find(x=>x.id===source.id).resumeItemIds,[]); // Reviews need confirmation.
  await f.write('unapproved-new.txt');const preview=await restored.previewBacklog({itemIds:selected.map(x=>x.id)});await restored.applyPreview({previewId:preview.previewId,confirmed:true,itemIds:selected.map(x=>x.id)});
  const until=Date.now()+15000;while(Date.now()<until){if((await Promise.all(selected.map(x=>restored.detail(x.id)))).every(x=>x.status==='delivered')&&!(await restored.sources()).sources.find(x=>x.id===source.id).resumeItemIds?.length)break;await new Promise(r=>setTimeout(r,25));}
  assert.equal(f.calls.deliver,2);assert.equal(f.calls.classify,callsBefore);assert.equal((await fs.readdir(path.join(f.directory,'items'))).length,3);assert.deepEqual(await fs.readFile(peerFile),protectedBytes);
  const after=await Promise.all(selected.map(x=>restored.detail(x.id)));assert.ok(after.every(x=>x.status==='delivered'));assert.deepEqual((await restored.sources()).sources.find(x=>x.id===source.id).resumeItemIds,[]);await restored.tick();assert.equal(f.calls.deliver,2);
 }finally{await restored?.close();for(const[key,value]of [['EDU_SCOPED_WB_CHECK',oldEnv.scoped],['EDU_TARGETED_PILOT',oldEnv.pilot]]){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});

test('simultaneous scoped wakes claim one source round and deliver once', async t => {
 const f=await fixture(t);const source=await f.add({automatic:false,target});await f.write('single.txt');await f.scan(source.id);await f.engine.close();
 const names=await fs.readdir(path.join(f.directory,'items'));const file=path.join(f.directory,'items',names[0]);const item=JSON.parse(await fs.readFile(file,'utf8'));item.status='pending';await fs.writeFile(file,JSON.stringify(item));
 const sourceFile=path.join(f.directory,'sources',source.id+'.json');const enabled=JSON.parse(await fs.readFile(sourceFile,'utf8'));enabled.automatic=true;enabled.resumeItemIds=[item.id];await fs.writeFile(sourceFile,JSON.stringify(enabled));
 const pilot=path.join(f.dir,'parallel-pilot.json');await fs.writeFile(pilot,JSON.stringify({sourceId:source.id,sourceRevision:enabled.revision,items:[{id:item.id,revision:item.revision,studentId:item.studentId,sha256:item.fingerprint.sha256}]}));
 const prior=[process.env.EDU_SCOPED_WB_CHECK,process.env.EDU_TARGETED_PILOT];let restored;let rounds=0;const acquire=f.host.acquire;f.host.acquire=async(...args)=>{rounds++;return acquire(...args)};
 try{process.env.EDU_SCOPED_WB_CHECK='1';process.env.EDU_TARGETED_PILOT=pilot;restored=createSmartInbox(f.host);await restored.init();await Promise.all(Array.from({length:8},()=>restored.tick()));assert.equal((await restored.detail(item.id)).status,'delivered');assert.equal(f.calls.deliver,1);assert.equal(rounds,1);}
 finally{await restored?.close();for(const [key,value] of [['EDU_SCOPED_WB_CHECK',prior[0]],['EDU_TARGETED_PILOT',prior[1]]]){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});
