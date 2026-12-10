const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const sourceRoot = path.join(root, 'android-standalone-manager/app/src/main/java/com/qxmatrix/edumanager/standalone');
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'android-shared/assets/edu-ui-en.json'), 'utf8'));
const read = name => fs.readFileSync(path.join(sourceRoot, name), 'utf8');
const han = /[\u4e00-\u9fff]/;

test('all explicitly localized standalone UI and tutor resources have complete English text', () => {
  const missing = [], chinese = [], dynamic = [];
  for (const name of fs.readdirSync(sourceRoot).filter(n => n.endsWith('.kt'))) {
    const source = read(name);
    const calls = /(?:TerminalUiLocale\.(?:t|f)|\btranslate|\bformatted\(translate,)\s*\(?(\s*"(?:\\.|[^"\\])*")/g;
    for (const match of source.matchAll(calls)) {
      let key;
      try { key = JSON.parse(match[1].trim().replace(/\\\$/g, '$')); } catch { continue; }
      if (!han.test(key)) continue;
      if (/(?<!\\)\$[A-Za-z_{]/.test(match[1])) { dynamic.push(name + ': ' + key); continue; }
      if (!Object.hasOwn(catalog, key)) missing.push(name + ': ' + key);
      else if (han.test(catalog[key])) chinese.push(name + ': ' + key);
    }
  }
  assert.deepEqual(dynamic, [], 'Use a stable format key, then interpolate original values');
  assert.deepEqual(missing, [], 'Unmapped program-owned UI text');
  assert.deepEqual(chinese, [], 'Untranslated program-owned English UI text');
});

test('translations preserve every numbered format token', () => {
  const tokens = value => (value.match(/\{\d+\}/g) || []).sort();
  for (const [source, english] of Object.entries(catalog)) {
    assert.deepEqual(tokens(english), tokens(source), source);
  }
});

test('screenshot routes cover nested menus, asynchronous controls and copied tutor prompts', () => {
  for (const value of ['项目名称（必填）', '项目类型（默认：学习项目）', '项目说明', '项目目标',
    '新建学习项目', '接管已有项目知识库', '选择项目与导师模板', '学习导师 · 学习模式',
    '横屏', '竖屏', '自适应', '紫色', '粉色', '绿色', '蓝色', '橙色',
    '每周行动建议', '报告只读查看', '查看原文', '阅读模式',
    '来源未在输入或检索回执中出现', '此供应商未接入真实搜索来源合同']) {
    assert.ok(catalog[value] && !han.test(catalog[value]), value);
  }
  const mentor = read('MentorDialogs.kt');
  assert.match(mentor, /MentorTemplates\.learning\([^\n]+TerminalUiLocale::t\)/);
  assert.match(mentor, /MentorTemplates\.project\([^\n]+TerminalUiLocale::t\)/);
  assert.match(mentor, /ClipData\.newPlainText\(title, markdown\)/);
  assert.match(mentor, /student\.id in fresh\.studentIds/);
  assert.match(mentor, /if \(check\(activity, student, project\)\)/);
  const studio = read('LearningStudioActivity.kt');
  assert.match(studio, /moduleLabels\.values\.map \{ TerminalUiLocale\.t\(it\) \}/);
  assert.match(studio, /identity\.text = name\.fold\(\{ TerminalUiLocale\.f/);
  assert.match(studio, /systemMessage\(diagnostic\)/);
  const reader = read('MarkdownBrowserActivity.kt');
  assert.match(reader, /modeButton\.text = if \(rendered\) TerminalUiLocale\.t/);
  assert.doesNotMatch(reader, /TerminalUiLocale\.(?:t|systemMessage)\((?:currentText|document\.content)\)/);
  assert.match(read('ProjectMaterialsActivity.kt'), /TerminalUiLocale\.systemMessage\(digestJob\.optString\("message"\)\)/);
  assert.equal(catalog['已处理 {0} 份固定资料'], 'Processed {0} pinned materials');
  for (const message of ['卡片复核未通过，原版本保留', '模型请求结果未知，未自动重试；请检查联网和任务诊断。',
    '处理 {0} 份', '处理 {0} 份；未完成 {1} 组', '等待系统执行', '用户授权固定资料单次重试；原结果仍为未知']) {
    assert.ok(catalog[message] && !han.test(catalog[message]), message);
  }
});

test('direct dialog captions and widget labels cannot silently add Chinese literals', () => {
  const violations = [];
  for (const name of fs.readdirSync(sourceRoot).filter(n => /(?:Activity|Dialogs)\.kt$/.test(n))) {
    const source = read(name);
    for (const match of source.matchAll(/\.(?:setTitle|setMessage|setHint|setError|setPositiveButton|setNegativeButton|setNeutralButton)\("((?:\\.|[^"\\])*)"/g)) {
      if (han.test(match[1])) violations.push(name + ': ' + match[1]);
    }
  }
  assert.deepEqual(violations, []);
});
