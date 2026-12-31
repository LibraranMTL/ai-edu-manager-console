'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHealthIntake, digest } = require('../electron/health-intake.cjs');
const { consultationManager } = require('../electron/health-consultation.cjs');

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'health-g3-specialty-'));
  const sid = 'STU-004';
  const students = { [sid]: { id: sid, name: 'Synthetic', birthDate: '2020-01-01' }, 'STU-005': { id: 'STU-005', name: 'Synthetic without birthday' } };
  const period = { start: '2025-12-01', end: '2025-12-31' };
  const practiceRoot = path.join(root, 'learning');
  fs.mkdirSync(path.join(practiceRoot, 'practice-cards'), { recursive: true });
  const cards = Array.from({ length: 5 }, (_, i) => ({
    id: 'card-' + i, studentId: sid, status: i < 3 ? 'completed' : 'ready', createdAt: i < 2 ? '2025-12-01T00:00:00Z' : '2025-12-20T00:00:00Z'
  }));
  const attempts = cards.slice(0, 3).map((card, i) => ({
    studentId: sid, cardId: card.id, attemptId: 'attempt-' + i,
    submittedAt: i === 0 ? '2025-12-01T08:00:00Z' : '2025-12-20T08:00:00Z'
  }));
  fs.writeFileSync(path.join(practiceRoot, 'practice-cards', 'store.json'), JSON.stringify({
    schema: 'edu-manager.practice-store.v1', studentId: sid, cards, attempts
  }));
  const tasks = require('../electron/health-learning.cjs').practice(practiceRoot, sid, period);
  assert.equal(tasks.total, 5);
  assert.equal(tasks.submitted, 3);
  const lesson = { published: true, summary: 'Synthetic published learning summary', hash: digest('lesson-1'), kind: 'stage', period, tasks };
  const learning = () => lesson;
  const intake = createHealthIntake({ root, studentById: id => students[id], hostId: () => 'fixture-host', generation: () => 'fixture-gen', learning });
  t.after(() => { intake.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const submit = (op, date, text, id = sid) => intake.submit({ sid: id, actor: () => ({ type: 'admin' }), op, name: op + '.txt',
    bytes: Buffer.from('Student ID: ' + id + '\nRecord date: ' + date + '\nExam context: check-up\n' + text) });
  return { root, sid, intake, learning, submit };
}

test('G3 preschool boundary, missing birth date, deduplication, conflicts and restoration share health sources', async t => {
  const { intake, sid, submit } = setup(t);
  const a = await submit('a', '2025-12-01', 'Height: 110 cm\nWeight: 19 kg');
  const duplicate = await submit('b', '2025-12-01', 'Height: 110 cm\nWeight: 19 kg\nFacility: Synthetic Clinic');
  await submit('c', '2026-01-01', 'Height: 112 cm\nWeight: 20 kg');
  await submit('d', '2025-12-01', 'Height: 110 cm', 'STU-005');
  let rows = intake.preschool(sid).rows;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].months, 71);
  assert.deepEqual(new Set(rows[0].fields.height.sources), new Set([a.assetId, duplicate.assetId]));
  assert.equal(intake.preschool('STU-005').rows.length, 0);
  assert.equal(intake.snapshot(sid).records.find(r => r.date === '2026-01-01').months, 72);
  const conflict = await submit('e', '2025-12-01', 'Height: 115 cm');
  rows = intake.preschool(sid).rows;
  assert(rows.every(r => !r.fields.height));
  assert(rows.some(r => r.fields.weight?.value === 19));
  intake.withdraw(sid, conflict.assetId);
  assert.equal(intake.preschool(sid).rows[0].fields.height.value, 110);
});

test('G3 private Wiki precise date and indicator query, bounded refusal, incremental repair, withdrawal invalidation', async t => {
  const { intake, sid, submit } = setup(t);
  const a = await submit('first', '2025-12-01', 'Height: 110 cm\nAllergies: Synthetic allergy A');
  await submit('second', '2025-12-20', 'Height: 111 cm\nWeight: 20 kg\nAllergies: Synthetic allergy B');
  const view = intake.snapshot(sid);
  const revision = view.revision;
  const query = intake.query(sid, revision, 'height 2025-12-01');
  assert.equal(query.found, true);
  assert.equal(query.detail.sources.length, 1);
  assert.equal(query.detail.sources[0].source, a.assetId);
  assert.equal(query.detail.sources[0].sha256, view.records.find(r => r.source === a.assetId).sha256);
  assert(!query.detail.body.includes('Synthetic allergy'));
  const unknown = intake.query(sid, revision, 'predict what medicine should I take');
  assert.equal(unknown.found, false);
  const index = intake.locate(sid, revision, 'index');
  const raw = intake.original(sid, a.assetId);
  const before = fs.readFileSync(index);
  const mtime = fs.statSync(index).mtimeMs;
  intake.maintainWiki(sid, revision);
  assert.deepEqual(fs.readFileSync(index), before);
  assert.equal(fs.statSync(index).mtimeMs, mtime);
  fs.writeFileSync(index, 'tampered derived index');
  intake.maintainWiki(sid, revision);
  assert.deepEqual(fs.readFileSync(index), before);
  assert(fs.existsSync(intake.locate(sid, revision, 'log')));
  assert(raw);
  intake.withdraw(sid, a.assetId);
  assert.throws(() => intake.query(sid, revision, 'height 2025-12-01'));
  assert.equal(intake.query(sid, intake.snapshot(sid).revision, 'height 2025-12-01').found, false);
});

test('G3 combined report bilingual chart, exact revision, learning and health evidence and task rate', async t => {
  const { intake, sid, learning, submit } = setup(t);
  await submit('first', '2025-12-01', 'Height: 110 cm\nWeight: 19 kg');
  await submit('second', '2025-12-20', 'Height: 111 cm\nWeight: 20 kg');
  await submit('outside', '2026-01-01', 'Height: 112 cm');
  const manager = consultationManager({ intake, learning, cloud: async () => { throw Error('Cloud not needed'); } });
  const snapshot = await manager.snapshot(sid);
  const combined = snapshot.reports.find(r => r.type === 'combined_report');
  assert(combined);
  for (const language of ['zh-CN', 'en']) {
    const html = await manager.act(sid, 'reportDocument', { revision: snapshot.revision, type: combined.type, revisionId: combined.revisionId, language });
    assert.match(html, language === 'en' ? /<html lang="en"/ : /<html lang="zh-CN"/);
    assert.match(html, /<svg/);
    assert.match(html, /60(?:\.0)?%/);
    assert.match(html, /2025-12-01/);
    assert.match(html, /2025-12-20/);
    assert(html.includes(combined.revisionId));
    assert(html.includes(learning().hash));
    assert(html.includes('Synthetic published learning summary'));
    assert(html.includes('default-src'));
    assert(!html.includes('undefined'));
    if (process.env.HEALTH_G3_EVIDENCE) fs.writeFileSync(path.join(process.env.HEALTH_G3_EVIDENCE, 'combined-' + language + '.html'), html);
  }
  await submit('later', '2025-12-25', 'Height: 113 cm');
  await assert.rejects(manager.act(sid, 'reportDocument', { revision: snapshot.revision, type: combined.type, revisionId: combined.revisionId, language: 'en' }));
});
