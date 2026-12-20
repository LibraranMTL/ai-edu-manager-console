'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { collectWeeklyKnowledgeEvidence, weeklyKnowledgeFingerprint, verifyWeeklyKnowledgeEvidence } = require('../electron/weekly-knowledge-evidence.cjs');
const { reportInput, renderReportDraft } = require('../electron/learning-report-generation.cjs');
const { validateReportDraftForAutoPublish } = require('../electron/report-auto-publication.cjs');

test('recent current student knowledge links to verified originals, then becomes invalid when a source changes', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'weekly-knowledge-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const summaryPath = path.join(root, '知识汇总');
  const summaryDir = path.join(summaryPath, '摘要库');
  const rawDir = path.join(root, 'raw');
  fs.mkdirSync(summaryDir, { recursive: true });
  fs.mkdirSync(rawDir);
  const raw = path.join(rawDir, 'practice.txt');
  fs.writeFileSync(raw, '学生练习原件：对数题第 3 小问留空。');
  const rawHash = crypto.createHash('sha1').update(fs.readFileSync(raw)).digest('hex');
  const summary = path.join(summaryDir, 'practice.md');
  const content = (status, studentId = 'student-a') => `---\nstudent_id: ${studentId}\ntype: summary\nstatus: ${status}\nupdated: 2026-12-10\ntitle: 对数题摘要\nsource_path:\n  - raw/practice.txt\nsource_sha1:\n  - ${rawHash}\n---\n\n## TL;DR\n\n照片所示第 3 小问留空；仅记录一次练习，不判断稳定掌握。\n`;
  fs.writeFileSync(summary, content('needs-review'));
  const query = () => collectWeeklyKnowledgeEvidence({ studentId: 'student-a', studentRoot: root, summaryPath, today: '2026-12-18' });
  assert.deepEqual(query(), []);
  fs.writeFileSync(summary, content('current', 'student-b'));
  assert.deepEqual(query(), []);
  fs.writeFileSync(summary, content('current'));
  const rows = query();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, 'watching');
  assert.equal(verifyWeeklyKnowledgeEvidence({ rows, studentId: 'student-a', studentRoot: root, summaryPath, today: '2026-12-18' }), true);
  const fp = weeklyKnowledgeFingerprint(rows);
  const task = { kind: 'weekly_action', sourceType: 'student', sourceId: 'student-a',
    input: { studentId: 'student-a', weekStart: '2026-12-14', weekEnd: '2026-12-20', date: '2026-12-14',
      growthFingerprint: 'growth-a', weeklyKnowledgeEvidence: rows, weeklyKnowledgeFingerprint: fp },
    expectedOutput: { requiredSections: ['本周重点', '观察点'] } };
  const input = reportInput(task);
  assert.equal(input.evidence[0].id, rows[0].id);
  const draft = renderReportDraft(input, { ...input.identity, sections: [
    { heading: '本周重点', points: [{ text: '复测对数题第 3 小问并保存完整步骤，核对是否仍留空。', evidenceIds: [rows[0].id] }] },
    { heading: '观察点', points: [] }] }, '2026-12-18');
  const checked = validateReportDraftForAutoPublish({ content: draft, studentId: 'student-a',
    expectedFingerprint: 'growth-a', growthIndex: { sourceFingerprint: 'growth-a', evidence: rows },
    sourceAccessible: evidence => evidence.id === rows[0].id && verifyWeeklyKnowledgeEvidence({ rows, studentId: 'student-a', studentRoot: root, summaryPath, today: '2026-12-18' }) });
  assert.equal(checked.valid, true, checked.errors.join('; '));
  assert.equal(checked.citedEvidenceIds.length, 1);
  const unsafe = { ...input.identity, sections: [
    { heading: '本周重点', points: [
      { text: '此前一次练习说明表现稳定。', evidenceIds: [rows[0].id] },
      { text: '复测对数题第 3 小问并保存完整步骤。', evidenceIds: [rows[0].id] },
      { text: '句子未写完', evidenceIds: [rows[0].id] }] },
    { heading: '观察点', points: [] }] };
  const filtered = renderReportDraft(input, unsafe, '2026-12-18');
  assert.doesNotMatch(filtered, /表现稳定|句子未写完/u);
  assert.match(filtered, /复测对数题/u);
  assert.match(filtered, /## 观察点\n\n资料不足。/u);
  fs.writeFileSync(raw, '原件被修改');
  assert.equal(verifyWeeklyKnowledgeEvidence({ rows, studentId: 'student-a', studentRoot: root, summaryPath, today: '2026-12-18' }), false);
  assert.deepEqual(query(), []);
});

test('scheduled summary enters the next weekly cycle while older hosts safely exclude it', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'weekly-knowledge-next-cycle-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const summaryPath = path.join(root, '知识汇总');
  const summaryDir = path.join(summaryPath, '摘要库');
  const rawDir = path.join(root, 'raw');
  fs.mkdirSync(summaryDir, { recursive: true });
  fs.mkdirSync(rawDir);
  const raw = path.join(rawDir, 'school-report.pdf');
  fs.writeFileSync(raw, 'School report dated 2026-11-23');
  const rawHash = crypto.createHash('sha1').update(fs.readFileSync(raw)).digest('hex');
  const summary = path.join(summaryDir, 'school-report.md');
  const page = availableFrom => `---\nstudent_id: student-a\ntype: summary\nstatus: scheduled\nupdated: 2026-12-19\navailable_from: ${availableFrom}\ntitle: 学校期中报告\nsource_path:\n  - raw/school-report.pdf\nsource_sha1:\n  - ${rawHash}\n---\n\n## TL;DR\n\n学校期中报告只说明十一月的成绩与教师建议，不能证明十二月本周已经完成学习任务。\n`;
  fs.writeFileSync(summary, page('2026-12-21'));
  const query = today => collectWeeklyKnowledgeEvidence({ studentId: 'student-a', studentRoot: root, summaryPath, today });
  assert.deepEqual(query('2026-12-19'), []);
  assert.deepEqual(query('2026-12-20'), []);
  assert.equal(query('2026-12-21').length, 1);
  fs.writeFileSync(summary, page('invalid-date'));
  assert.deepEqual(query('2026-12-21'), []);
});
