'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {academicsUiTerms} = require('../scripts/audit-academics-localization.cjs');
const {createHostUiLocalizer} = require('../shared/host-ui-localization.cjs');
const catalog = require('../shared/host-ui-en.json');
const {reportDefinition} = require('../shared/host-language.cjs');
const {generateReportDraft} = require('../electron/learning-report-generation.cjs');

test('standard grade captions translate without rewriting custom profile text', () => {
  const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
  const file = path.resolve(__dirname, '../src/host-ui-locale.ts');
  const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,esModuleInterop:true,resolveJsonModule:true}}).outputText;
  const context = {exports:{},require:require('node:module').createRequire(file),window:{},navigator:{userAgent:'Windows NT'}};
  vm.runInNewContext(compiled, context);
  context.exports.setHostUiLocale('en', true);
  assert.equal(context.exports.hostGradeDisplayName('研究生'), 'Postgraduate');
  assert.equal(context.exports.hostGradeDisplayName('10年级'), 'Grade 10');
  assert.equal(context.exports.hostGradeDisplayName('缺资料'), '缺资料');
  assert.equal(context.exports.hostGradeDisplayName('研究生实验班'), '研究生实验班');
});

test('academic screens, dialogs, domain labels and native diagnostics have English resources', () => {
  const localizer = createHostUiLocalizer(catalog, {locale:'en'});
  const {terms} = academicsUiTerms();
  assert.ok(terms.size > 250);
  for (const value of terms) {
    assert.ok(catalog[value], 'Missing resource: '+value);
    assert.doesNotMatch(localizer.text(value), /[\u3400-\u9fff]/u, value);
  }
  for (const text of ['全部点位','点位','学段','缺资料','请真人专家解读']) assert.notEqual(localizer.text(text), text);
});

test('UI language alone does not choose the narrative report language', () => {
  const definition = {id:'profile',title:'整体画像',summaryHeading:'一句话画像',sections:['学习优势'],fileName:'整体画像.md'};
  assert.equal(reportDefinition({uiLocale:'en'}, definition), definition);
  assert.equal(reportDefinition({reportLocale:'en'}, definition).title, 'Learning profile');
});

test('English report tasks request English prose and render English missing-evidence text', async () => {
  for (const kind of ['learning_profile','learning_changes','learning_stage']) {
    const task = {kind, sourceType:'student', sourceId:'qa-student', input:{studentId:'qa-student',studentName:'原名保留',periodStart:'2026-12-01',periodEnd:'2026-12-31',growthFingerprint:'qa-fingerprint',reportLocale:'en',eligibleEvidenceIds:[],eligibleEvidence:[]},expectedOutput:{requiredSections:['Evidence summary']}};
    let requested = false;
    const result = await generateReportDraft({task,updated:'2026-12-09',adapter:{generate:async input=>{
      requested = true;
      assert.match(JSON.stringify(input), /Write every text value in English/);
      return {studentId:'qa-student',periodStart:'2026-12-01',periodEnd:'2026-12-31',growthFingerprint:'qa-fingerprint',sections:[{heading:'Evidence summary',points:[]}]};
    }}});
    assert.ok(requested);
    assert.match(result, /report_locale: en/);
    assert.match(result, /Insufficient evidence\./);
    assert.doesNotMatch(result, /[\u3400-\u9fff]/u);
  }
});
