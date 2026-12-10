const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');
const root = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const catalog = JSON.parse(read('android-shared/assets/edu-ui-en.json'));
const main = read('android-tablet-terminal/src/com/qxmatrix/eduterminal/MainActivity.java');
const han = /[\u4e00-\u9fff]/u;

test('all explicit Android student and shared UI resources resolve in English', () => {
  const roots = ['android-tablet-terminal/src', 'android-shared/src'];
  const missing = [], untranslated = [];
  for (const dir of roots) {
    for (const file of fs.readdirSync(path.join(root, dir), { recursive: true }).filter(n => n.endsWith('.java'))) {
      const source = read(path.join(dir, file));
      for (const match of source.matchAll(/TerminalUiLocale\.(?:t|f)\(\s*("(?:\\.|[^"\\])*")/g)) {
        const key = JSON.parse(match[1].replace(/\\'/g, "'"));
        if (!han.test(key)) continue;
        if (!Object.hasOwn(catalog, key)) missing.push(file + ': ' + key);
        else {
          const value = key === '/消化{0}原始资料库中的新资料' ? catalog[key].replace('/消化', '') : catalog[key];
          if (han.test(value)) untranslated.push(file + ': ' + key);
        }
      }
    }
  }
  assert.deepEqual(missing, []);
  assert.deepEqual(untranslated, []);
});

test('every translated format preserves its numbered values', () => {
  const slots = s => (s.match(/\{\d+\}/g) || []).sort();
  for (const [source, translated] of Object.entries(catalog)) assert.deepEqual(slots(translated), slots(source), source);
});

test('the supplied screenshot paths translate at display boundaries', () => {
  for (const key of ['仅局域网', '局域网 + Tailscale', '手动输入远程主机地址',
    '本平板固定机器码：{0}', '{0}\n当前主机：{1} · {2}', '正在尝试{0}主机地址（{1}/{2}）...',
    '候选建议 · 来自 Windows 主机', '推荐比赛', '查看原文', '阅读模式', '管理收藏',
    '已连接，等待 Windows 授权', '主机地址不可达', '连接状态：']) {
    assert.ok(catalog[key] && !han.test(catalog[key]), key);
  }
  assert.match(main, /connectionModeAdapter\.add\(com\.qxmatrix\.terminallearning\.TerminalUiLocale\.t\("局域网 \+ Tailscale"\)\)/);
  assert.match(main, /systemMessage\(state\)/);
  assert.match(main, /systemMessage\(message\)/);
  assert.match(main, /systemMessage\(result\)/);
  assert.match(main, /systemMessage\(autoDeliveryStatus\)/);
  const classifier = main.slice(main.indexOf('String connectionFailureState('), main.indexOf('String connectionChannelLabel('));
  assert.match(classifier, /return "授权失效"/);
  assert.match(classifier, /return "连接超时"/);
  assert.doesNotMatch(classifier, /TerminalUiLocale/);
});

test('report bodies and clipboard copies retain original content, while chrome initializes the selected locale', () => {
  const reader = read('android-shared/src/com/qxmatrix/markdown/MarkdownReadOnlyDialog.java');
  assert.match(reader, /TerminalUiLocale\.initialize\(activity\)/);
  assert.match(reader, /ClipData\.newPlainText\(title, source\)/);
  assert.doesNotMatch(reader, /TerminalUiLocale\.(?:t|systemMessage)\((?:source|markdown)\)/);
  assert.match(main, /MentorTemplates\.scopedPrompt\(templateGroup, which,/);
  assert.match(main, /MentorTemplates\.labels\(templateGroup,/);
  assert.doesNotMatch(main, /MentorTemplates\.PROMPTS\[templateGroup\]/);
});

test('all 42 bilingual mentor templates execute with safe one-pass identity substitution', () => {
  const javaRoot = path.join(root, '.android-tools/jdk/jdk-21.0.11+10/bin');
  const suffix = process.platform === 'win32' ? '.exe' : '';
  const javac = fs.existsSync(path.join(javaRoot, 'javac' + suffix)) ? path.join(javaRoot, 'javac' + suffix) : 'javac';
  const java = fs.existsSync(path.join(javaRoot, 'java' + suffix)) ? path.join(javaRoot, 'java' + suffix) : 'java';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-student-mentor-'));
  const harness = path.join(dir, 'MentorLocaleCheck.java');
  fs.writeFileSync(harness, `package com.qxmatrix.eduterminal;
public class MentorLocaleCheck {
  static void check(boolean ok, String message) { if (!ok) throw new AssertionError(message); }
  public static void main(String[] args) {
    String student = "学生甲{0}PROJECT_ID_TOKEN";
    String project = "项目乙STUDENT_NAME_TOKEN";
    int count = 0;
    for (int group = 0; group < MentorTemplates.LABELS.length; group++) {
      String[] english = MentorTemplates.labels(group, true);
      String[] chinese = MentorTemplates.labels(group, false);
      check(english.length == chinese.length, "menu shape");
      String original = MentorTemplates.LABELS[group][0];
      chinese[0] = "mutated copy";
      check(original.equals(MentorTemplates.LABELS[group][0]), "canonical menus mutated");
      for (int action = 0; action < english.length; action++) {
        check(!english[action].matches("(?s).*[\\\\u4e00-\\\\u9fff].*"), "English caption");
        String text = MentorTemplates.scopedPrompt(group, action, true, student, "student-1", project, "project-2");
        check(text.contains(student), "student original");
        if (group >= 5) { check(text.contains(project), "project original"); check(text.contains("clipboard mode does not read project materials"), "query boundary"); }
        String owned = text.replace(student, "").replace(project, "");
        for (int i = 0; i < owned.length(); i++) check(owned.charAt(i) < 0x4e00 || owned.charAt(i) > 0x9fff, "untranslated full prompt");
        for (String section : new String[]{"# Role and task", "# Current student snapshot", "# Data scope and privacy boundaries", "# Procedure", "# Output requirements", "# Quality and success criteria", "# Educational evidence boundaries", "# Getting started"}) check(text.contains(section), section);
        check(text.contains("Respond in English"), "response language");
        check(text.contains("Do not automatically write back"), "write boundary");
        String originalPrompt = MentorTemplates.scopedPrompt(group, action, false, student, "student-1", project, "project-2");
        check(originalPrompt.contains("# 角色与任务") && originalPrompt.contains(student), "Chinese compatibility");
        count++;
      }
    }
    check(count == 42, "action coverage");
    System.out.println("42 complete English and Chinese prompts passed; original identity tokens preserved");
  }
}`);
  const source = path.join(root, 'android-tablet-terminal/src/com/qxmatrix/eduterminal/MentorTemplates.java');
  const compile = cp.spawnSync(javac, ['-encoding', 'UTF-8', '--release', '8', '-d', dir, source, harness], { encoding: 'utf8' });
  assert.equal(compile.status, 0, compile.stdout + compile.stderr);
  const run = cp.spawnSync(java, ['-cp', dir, 'com.qxmatrix.eduterminal.MentorLocaleCheck'], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /42 complete English and Chinese prompts passed/);
});

test('manual Android builds include the shared translator without API 24 stream dependencies', () => {
  for (const p of ['android-tablet-terminal/build.ps1', 'android-teacher-terminal/build.ps1']) {
    assert.match(read(p), /UiSystemMessageTranslator\.java/);
  }
  const source = read('android-shared/src/com/qxmatrix/terminallearning/UiSystemMessageTranslator.java');
  assert.doesNotMatch(source, /codePoints\(\)|\.stream\(\)|Comparator\.comparingInt|rules\.sort\(/);
});


test('student ID editing uses an editable-safe uppercase filter', () => {
  assert.match(main, /studentLoginInput\.setFilters\(new android\.text\.InputFilter\[\] \{ new android\.text\.InputFilter\.AllCaps\(\) \}\)/);
  assert.doesNotMatch(main, /studentLoginInput\.setAllCaps/);
});
