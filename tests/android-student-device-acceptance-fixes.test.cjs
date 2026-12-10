const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const activity = read('android-tablet-terminal/src/com/qxmatrix/eduterminal/MainActivity.java');
const learning = read('android-shared/src/com/qxmatrix/terminallearning/TerminalLearningDialog.java');
const host = read('electron/main.cjs');

test('unbound personal terminals keep exact-ID and QR controls visible until the host binds a student', () => {
  assert.match(host, /requiresStudentBinding: terminalMode === 'personal' && !boundStudentId/u);
  assert.match(activity, /boolean canEnterStudent = !active && \("shared"\.equals\(terminalMode\) \|\| personalRequiresBinding\)/u);
  assert.match(activity, /device\.optBoolean\("requiresStudentBinding"/u);
  assert.match(activity, /请输入本人学生 ID 或扫码完成首次绑定/u);
  assert.match(host, /terminalMode === 'personal' && !devices\[index\]\.boundStudentId/u);
});

test('a saved host connection is restored on cold start so a bound personal terminal auto-enters', () => {
  assert.match(activity, /if \(normalizedBaseUrl\(\)\.length\(\) > 0 && apiToken\(\)\.length\(\) > 0\) \{\s*connectAndLoadStudents\(\);/);
  assert.match(activity, /postJson\(base \+ "\/api\/student-session\/auto", new JSONObject\(\), deviceToken\)/);
  const sessionUi = activity.slice(activity.indexOf('void updateStudentSessionUi()'), activity.indexOf('void chooseAutoDeliveryFolder()'));
  assert.match(sessionUi, /updateConversationImportUi\(\)/);
});

test('transport failure and stale bootstrap responses preserve the current student session', () => {
  const bootstrap = activity.slice(activity.indexOf('class BootstrapStudentSessionTask'), activity.indexOf('class StudentLoginTask'));
  assert.match(bootstrap, /if \(error instanceof java\.io\.IOException\) throw error/);
  assert.match(bootstrap, /transportFailure = error instanceof java\.io\.IOException/);
  assert.match(bootstrap, /主机暂不可连接，学生会话和待上传资料已保留/);
  assert.match(bootstrap, /isCurrentBootstrapSession\(existingSessionToken\)/);
  assert.match(bootstrap, /BootstrapSessionApplyTask/);
  assert.match(activity, /expectedToken\.equals\(dataToken\(\)\) && expectedToken\.equals\(savedToken\)/);
});

test('the back-to-top affordance stays above portrait bottom navigation', () => {
  assert.match(activity, /topParams\.setMargins\(0, 0, dp\(20\), dp\(isWideLandscape\(\) \? 20 : 88\)\)/);
});

test('an expired bound personal session renews once with device authorization and preserves student scope', () => {
  assert.match(activity, /renewPersonalStudentSessionAfterUnauthorized\(urlText, token, error\)/u);
  assert.match(activity, /postJsonOnce\(base \+ "\/api\/student-session\/auto", new JSONObject\(\), deviceToken\)/u);
  assert.match(activity, /boolean studentScopedRoute = path\.startsWith\("\/api\/students\/"\)/u);
  assert.match(activity, /!"\/api\/student-session\/auto"\.equals\(path\)/u);
  assert.match(activity, /if \(!studentScopedRoute\) return null/u);
  assert.match(activity, /expectedStudentId\.length\(\) > 0 && !expectedStudentId\.equals\(renewedStudentId\)/u);
  assert.match(activity, /主机返回的学生与当前学生空间不一致，已停止读取/u);
  assert.match(activity, /if \(!"personal"\.equals\(terminalMode\)\) return null/u);
  assert.match(activity, /return getJsonOnce\(urlText, renewedToken\)/u);
  assert.match(activity, /return postJsonOnce\(urlText, body, renewedToken\)/u);
});

test('learning reports and growth details use read-only dialogs instead of the hidden archive card', () => {
  assert.match(activity, /void applyLearningReport\(/u);
  assert.match(activity, /showReadOnlyDetailDialog\(title, metadata, body\)/u);
  assert.match(activity, /new LearningReportResultTask/u);
  assert.match(activity, /showReadOnlyDetailDialog\(com\.qxmatrix\.terminallearning\.TerminalUiLocale\.t\("成长模型"\)/u);
  assert.match(activity, /点击“查看成长模型”阅读详情/u);
});

test('archive requests are generation scoped and each file carries its own source identity', () => {
  assert.match(activity, /long archiveRequestGeneration/u);
  assert.match(activity, /requestGeneration != archiveRequestGeneration \|\| showingProjectKnowledge/u);
  assert.match(activity, /new ArchiveFile\(item, "project", studentId, project\.id\)/u);
  assert.match(activity, /"project"\.equals\(file\.sourceType\)/u);
  assert.match(activity, /refreshProjectKnowledgeAfterConflict/u);
  assert.match(host, /PROJECT_ARCHIVE_CHANGED/u);
  assert.match(host, /sendJson\(response, error\.code === 'PROJECT_ARCHIVE_CHANGED' \? 409 : 400/u);
});

test('structured planning is capability gated and rendered from host sections only', () => {
  assert.match(host, /planningSections: true/u);
  assert.match(learning, /capabilities\.optBoolean\("planningSections"\)/u);
  assert.match(learning, /当前主机尚未提供结构化规划栏目；请先更新主机端/u);
  const planning = host.slice(host.indexOf('function handleTerminalPlanning'), host.indexOf('async function handleTerminalPlanningFavorites'));
  for (const section of ['pathways', 'majors', 'careers']) assert.match(planning, new RegExp(section));
});

test('Android student source matches its candidate and preserves published channels', () => {
  const manifest = read('android-tablet-terminal/AndroidManifest.xml');
  const activity = read('android-tablet-terminal/src/com/qxmatrix/eduterminal/MainActivity.java');
  const build = read('android-tablet-terminal/build.ps1');
  const candidate = require('../android-tablet-terminal/candidate.json');
  const formal = JSON.parse(read('release/edu-manager-version.json'));
  const windows = JSON.parse(read('release/windows/edu-manager-version.json'));
  const published = JSON.parse(read('release/android-student-release.json'));
  assert.equal(Number(manifest.match(/android:versionCode="(\d+)"/)[1]),candidate.code);
  assert.equal(manifest.match(/android:versionName="([^"]+)"/)[1],candidate.name);
  assert.equal(Number(activity.match(/VERSION_CODE = (\d+)/)[1]),candidate.code);
  assert.equal(activity.match(/VERSION_NAME = "([^"]+)"/)[1],candidate.name);
  assert.equal(build.match(/\$versionName = '([^']+)'/)[1],candidate.name);
  assert.match(build, /AI-edu-manager-tablet-terminal-\$versionName\.apk/);
  assert.match(build, /EDU_ANDROID_STUDENT_CANDIDATE_TAG/);
  assert.equal(formal.tabletTerminalVersionCode,published.versionCode);
  assert.equal(formal.tabletTerminalVersionName,published.versionName);
  assert.ok(candidate.code>=published.versionCode);
  if(candidate.code>published.versionCode){
    assert.equal(candidate.status,'candidate');
    assert.equal(candidate.previousPublishedCode,published.versionCode);
    assert.ok(candidate.code>candidate.highestObservedDeviceCode);
  }else assert.equal(candidate.name,published.versionName);
  assert.equal(formal.tabletTerminalSha256,published.sha256);
  assert.equal(formal.tabletTerminalReleaseStatus,'stable');
  for(const key of ['teacherTerminalVersionName','windowsVersionName','windowsTerminalVersionName','standaloneVersionName'])assert.equal(formal[key],windows[key]);
  assert.equal(formal.windowsReleaseStatus,'stable');
  assert.equal(formal.windowsTerminalReleaseStatus,'stable');
  assert.equal(formal.standaloneReleaseStatus,'stable');
});

test('Android student refreshes its scoped v2 course projection every sixty seconds', () => {
  assert.match(activity, /COURSE_PROJECTION_PREFIX = "course_projection_v2_trust1_"/u);
  assert.match(activity, /courseRefreshHandler\.postDelayed\(courseRefreshRunnable, 60_000L\)/u);
  assert.match(activity, /courseRefreshHandler\.removeCallbacks\(courseRefreshRunnable\)/u);
  assert.match(activity, /\/api\/v2\/students\//u);
});

test('Android student release build fails closed without its existing upgrade certificate', () => {
  const build = read('android-tablet-terminal/build.ps1');
  assert.match(build, /EDU_ANDROID_STUDENT_KEYSTORE/u);
  assert.match(build, /EDU_ANDROID_STUDENT_KEYSTORE_PASSWORD/u);
  assert.match(build, /42FF27472C21FD214C17A9DFB153DA0454489D4E2AD70CE823F3369118A5F1CB/u);
  assert.doesNotMatch(build, /-genkeypair/u);
});
