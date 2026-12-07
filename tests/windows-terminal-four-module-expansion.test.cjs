'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { spawn } = require('node:child_process');
const readline = require('node:readline');
const { once } = require('node:events');
const { createTerminalAgentBridge, sharedStudentKnowledge } = require('../electron/terminal-agent-bridge.cjs');
const { manage } = require('../electron/terminal-agent-install.cjs');

const root = path.resolve(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8');

test('Windows student four-module UI exposes the scoped companion and collection methods', () => {
  const ui = read('src', 'terminal-main.tsx');
  const preload = read('electron', 'terminal-preload.cjs');
  const main = read('electron', 'terminal-main.cjs');
  for (const label of ['资料搜集', '主机连接', '教育档案', '学习行动', '拍照', '录音', '知识点跟踪', '每周知识增长图']) assert.match(ui, new RegExp(label));
  assert.match(ui, /显示学习工具条/);
  assert.match(ui, /立即截屏并上传/);
  assert.match(preload, /showCompanion/);
  assert.match(preload, /uploadCapturedMedia/);
  assert.match(preload, /quickScreenshot/);
  assert.match(main, /windows_terminal_photo/);
  assert.match(main, /windows_terminal_audio/);
  assert.match(main, /windows_terminal_quick_screenshot/);
});

test('knowledge tracking and weekly growth sharing stay inside the student session', () => {
  const ui = read('src', 'terminal-main.tsx');
  const main = read('electron', 'terminal-main.cjs');
  assert.match(main, /requestJson\('\/api\/student-session\/learning-trajectory', \{ token: config\.sessionToken \}\)/);
  assert.match(ui, /不代表已经掌握或遗忘/);
  assert.match(ui, /exportGrowthImage\('copy'\)/);
  assert.match(ui, /exportGrowthImage\('save'\)/);
  assert.match(ui, /exportGrowthImage\('share'\)/);
});

test('external Agent bridge always uses a fixed student session and isolates shared knowledge', () => {
  const main = read('electron', 'terminal-main.cjs');
  assert.match(main, /scopePolicy: 'fixed_student'/);
  const own = { scopeType: 'student', scopeId: 'a', uri: 'edu://student/a/knowledge/notes', title: '本人的资料' };
  const result = sharedStudentKnowledge({
    prompt: 'unscoped host text', learningContext: 'unscoped context',
    resources: [own, { ...own, studentIds: ['a', 'b'] }, { ...own, uri: 'edu://student/b/knowledge/file' },
      { ...own, scopeType: 'project', uri: 'edu://project/p/knowledge/mixed' }, { ...own, studentId: 'b' }],
  }, 'a');
  assert.deepEqual(result.resources.map(item => item.title), ['本人的资料']);
  assert.doesNotMatch(JSON.stringify(result), /unscoped|mixed|student\/b/);
});

test('local Agent bridge binds loopback, uses a private credential file and revokes it on stop', async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'terminal-agent-bridge-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const scope = { studentId: 'student-1', deviceId: 'device-1', hostId: 'host-1', dataGeneration: 'generation-1' };
  const bridge = createTerminalAgentBridge({ root: folder, currentScope: () => scope, invoke: async input => ({ ok: true, echo: input.action }) });
  const state = await bridge.start(scope);
  assert.equal(state.enabled, true);
  const descriptor = JSON.parse(fs.readFileSync(state.descriptorFile, 'utf8'));
  assert.match(descriptor.endpoint, /^http:\/\/127\.0\.0\.1:\d+\/invoke$/);
  assert.equal(descriptor.studentId, 'student-1');
  assert.equal(Object.hasOwn(descriptor, 'hostUrl'), false);
  assert.equal(Object.hasOwn(descriptor, 'sessionToken'), false);
  const token = fs.readFileSync(state.credentialFile, 'utf8').trim();
  const response = await fetch(descriptor.endpoint, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'query' }) });
  assert.deepEqual(await response.json(), { ok: true, echo: 'query' });
  await bridge.stop();
  assert.equal(fs.existsSync(state.credentialFile), false);
});

test('an open MCP process cannot follow another student or resume after the same student logs in again', async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'student-mcp-session-'));
  const script = path.join(root, 'electron', 'terminal-agent-mcp.cjs');
  const scope = { studentId: 'a', deviceId: 'device', hostId: 'host', hostUrl: 'http://host',
    dataGeneration: 'data', terminalMode: 'shared', sessionToken: 'first-session' };
  let current = scope;
  let finish, began;
  const started = new Promise(resolve => { began = resolve; });
  const bridge = createTerminalAgentBridge({ root: folder, currentScope: () => current, invoke: async (input, grant) => {
    if (input.question === 'in-flight') { began(); await new Promise(resolve => { finish = resolve; }); }
    return { ok: true, studentId: grant.studentId };
  } });
  const children = [];
  t.after(async () => {
    bridge.stop();
    for (const child of children) { child.stdin.end(); if (child.exitCode === null) await once(child, 'exit'); }
    fs.rmSync(folder, { recursive: true, force: true });
  });
  const config = path.join(folder, 'consumer.json');
  const state = await bridge.start(current);
  fs.writeFileSync(config, JSON.stringify({ knowledgeConfigPath: state.descriptorFile }));
  const open = () => {
    const child = spawn(process.execPath, [script, config], { stdio: ['pipe', 'pipe', 'inherit'] });
    children.push(child);
    const lines = readline.createInterface({ input: child.stdout });
    let id = 0;
    return async question => {
      const line = once(lines, 'line', { signal: AbortSignal.timeout(5000) });
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method: 'tools/call',
        params: { name: 'query_current_student_education', arguments: { question } } }) + '\n');
      return JSON.parse(JSON.parse((await line)[0]).result.content[0].text);
    };
  };
  const first = open();
  assert.equal((await first('current')).studentId, 'a');
  const inflight = first('in-flight');
  await started;
  current = null;
  bridge.stop();
  finish();
  assert.equal((await inflight).code, 'SESSION_EXPIRED');
  current = { ...scope, studentId: 'b', sessionToken: 'second-session' };
  await bridge.start(current);
  const second = open();
  assert.equal((await first('other student')).code, 'SESSION_EXPIRED');
  assert.equal((await second('current')).studentId, 'b');
  current = { ...scope, sessionToken: 'third-session' };
  await bridge.start(current);
  assert.equal((await first('previous grant')).code, 'SESSION_EXPIRED');
  assert.equal((await second('previous grant')).code, 'SESSION_EXPIRED');
  assert.equal((await open()('current')).studentId, 'a');
});

test('student installation migrates the owned connector and preserves unrelated MCP servers', t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'student-agent-install-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const bridgeRoot = path.join(home, 'bridge');
  const script = path.join(bridgeRoot, 'terminal-agent-mcp.cjs');
  const options = { home, root: bridgeRoot, command: process.execPath };
  const codec = path.join(home, '.codex', 'config.toml');
  fs.mkdirSync(path.dirname(codec));
  const unrelated = '# keep this comment\n[mcp_servers.ai-education-teacher]\ncommand="teacher"\n';
  fs.writeFileSync(codec, '[mcp_servers.ai-education-student]\ncommand="old"\nargs=' +
    JSON.stringify([script, path.join(bridgeRoot, 'focus-codex.json')]) + '\n' + unrelated);
  const codex = { ...options, provider: 'codex' };
  assert.equal(manage(codex, 'inspect').present, true);
  assert.equal(manage(codex, 'install').restartRequired, true);
  assert.equal(manage(codex, 'inspect').configured, true);
  assert.ok(fs.readFileSync(codec, 'utf8').endsWith(unrelated));
  manage(codex, 'remove');
  assert.equal(fs.readFileSync(codec, 'utf8'), unrelated);
  const workbuddy = { ...options, provider: 'workbuddy' };
  const workConfig = path.join(home, '.workbuddy', 'mcp.json');
  fs.mkdirSync(path.dirname(workConfig));
  const original = { mcpServers: { other: { command: 'keep' } }, extra: true };
  fs.writeFileSync(workConfig, JSON.stringify(original));
  manage(workbuddy, 'install');
  assert.equal(manage(workbuddy, 'inspect').configured, true);
  manage(workbuddy, 'remove');
  assert.deepEqual(JSON.parse(fs.readFileSync(workConfig, 'utf8')), original);
  fs.writeFileSync(codec, '[mcp_servers.ai-education-student]\ncommand="foreign"\n');
  assert.throws(() => manage(codex, 'install'), /同名/);
});

test('student installer includes companion and local Agent bridge runtime files', () => {
  const build = read('scripts', 'build-windows-terminal-release.cjs');
  for (const file of ['terminal-companion.html', 'terminal-companion-preload.cjs', 'terminal-companion-renderer.js', 'terminal-agent-bridge.cjs', 'terminal-agent-mcp.cjs']) {
    assert.match(build, new RegExp(file.replaceAll('.', '\\.')));
  }
});

test('external conversation shares are durable, single-instance and confirmation-gated', () => {
  const ui = read('src', 'terminal-main.tsx');
  const preload = read('electron', 'terminal-preload.cjs');
  const main = read('electron', 'terminal-main.cjs');
  assert.match(main, /ai-education-student:\/\//);
  assert.match(main, /requestSingleInstanceLock/);
  assert.match(main, /setAsDefaultProtocolClient\('ai-education-student', path\.resolve\(portableExecutable\)\)/);
  assert.match(main, /conversation-import-drafts\.json/);
  assert.match(main, /writeJson\(conversationImportQueuePath\(\), \{ version: 1, drafts: pendingConversationImports \}\)/);
  assert.match(preload, /takeConversationImport/);
  assert.match(preload, /onConversationImport/);
  assert.match(ui, /请预览并确认后提交/);
  assert.match(ui, /conversationImportActiveRef/);
});

test('learning-cockpit UI keeps five modules, a learning workbench and wide read-only document dialogs', () => {
  const ui = read('src', 'terminal-main.tsx');
  const css = read('src', 'terminal-styles.css');
  const build = read('scripts', 'build-windows-terminal-release.cjs');
  assert.match(ui, /type StudentPrimaryModule = 'collection' \| 'connection' \| 'archive' \| 'learning' \| 'project'/);
  assert.match(ui, /type StudentPrimaryView = 'home' \| StudentPrimaryModule/);
  assert.match(ui, /我的学情工作台/);
  assert.match(ui, /今天最值得推进的一件事/);
  assert.match(ui, /student-app-frame/);
  assert.match(ui, /student-reader-dialog/);
  assert.match(ui, /项目综合报告/);
  assert.match(css, /\.student-primary-nav \{ display: grid; grid-template-columns: repeat\(5, minmax\(0, 1fr\)\)/);
  assert.match(css, /grid-template-columns: 214px minmax\(0, 1fr\)/);
  assert.match(css, /\.student-reader-backdrop/);
  assert.match(css, /@media print/);
  assert.match(build, /const terminalAsarBudgetBytes = 5 \* 1024 \* 1024 \+ 96 \* 1024/);
  assert.match(build, /nodeModuleFiles\.length/);
  assert.match(build, /EDU_WINDOWS_TERMINAL_CANDIDATE_OUTPUT_DIR/);
  assert.match(build, /candidate output path is too long/);
});

test('archive owns knowledge tracking and planning; project material and mentor are in the project workspace', () => {
  const ui = read('src', 'terminal-main.tsx');
  const archiveStart = ui.indexOf("activePrimaryModule === 'archive' ? <section");
  const projectStart = ui.indexOf("activePrimaryModule === 'project' ? <section", archiveStart);
  const learningStart = ui.indexOf("activePrimaryModule === 'learning' ? <section", projectStart);
  const learningEnd = ui.indexOf('</section> : null}', learningStart);
  const archive = ui.slice(archiveStart, projectStart);
  const project = ui.slice(projectStart, learningStart);
  const learning = ui.slice(learningStart, learningEnd);
  assert.match(archive, /title=\{ht\("知识点跟踪"\)\}/);
  assert.match(archive, /title=\{ht\("规划指导"\)\}/);
  assert.doesNotMatch(learning, /title=\{ht\("知识点跟踪"\)\}|title=\{ht\("规划指导"\)\}/);
  assert.doesNotMatch(archive, /title=\{ht\("项目资料"\)\}|title=\{ht\("项目综合报告"\)\}/);
  assert.match(project, /title=\{ht\("项目资料"\)\}/);
  assert.match(project, /title=\{ht\("项目综合报告"\)\}/);
  assert.match(project, /title=\{ht\("项目导师"\)\}/);
  assert.match(learning, /title=\{ht\("学习状态与每周成长"\)\}/);
  assert.match(learning, /title=\{ht\("学习导师"\)\}/);
  assert.doesNotMatch(learning, /title=\{ht\("每周知识增长图"\)\}/);
});

test('conversation collection combines explicit AI share import with personal-session auto capture', () => {
  const ui = read('src', 'terminal-main.tsx');
  assert.match(ui, /title=\{ht\("会话自动采集"\)\}.*revealWorkspace\('conversation'\)/);
  assert.match(ui, /activeWorkspace === 'conversation' \? ht\("对话采集"\)/);
  assert.match(ui, /AI 对话分享导入/);
  assert.match(ui, /会话自动采集/);
  assert.match(ui, /其他 AI 应用分享/);
  assert.match(ui, /共享终端不支持自动会话采集/);
});

test('student companion learning opens the host-style second-level menu and exposes project tutor', () => {
  const toolbar = read('electron', 'terminal-companion.html');
  const terminalMain = read('electron', 'terminal-main.cjs');
  const popover = read('electron', 'companion-popover-renderer.js');
  const build = read('scripts', 'build-windows-terminal-release.cjs');
  assert.match(toolbar, /data-action="learning"/);
  assert.match(toolbar, /data-action="project-tutor"/);
  assert.match(terminalMain, /MODE_GROUPS: COMPANION_MODE_GROUPS/);
  assert.match(terminalMain, /showTerminalCompanionPopover\(value\)/);
  assert.match(terminalMain, /createCompanionPromptPacket/);
  assert.match(terminalMain, /项目引导/);
  assert.match(popover, /renderProjectMentor/);
  for (const file of ['companion-popover.html', 'companion-popover-preload.cjs', 'companion-popover-renderer.js', 'companion-toolbar.cjs']) {
    assert.match(build, new RegExp(file.replaceAll('.', '\\.')));
  }
});

test('course isolation view follows the rendered capture toolbar and keeps native capture controls topmost', () => {
  const ui = read('src', 'terminal-main.tsx');
  const preload = read('electron', 'terminal-preload.cjs');
  const main = read('electron', 'terminal-main.cjs');
  assert.match(ui, /courseBrowserAnchorRef/);
  assert.match(ui, /getBoundingClientRect\(\)\.bottom/);
  assert.match(preload, /setCourseViewTop/);
  assert.match(main, /terminal:set-course-view-top/);
  assert.match(main, /courseViewTop = 300/);
  assert.match(main, /captureControlWindow\.setAlwaysOnTop\(true, 'screen-saver'\)/);
});

test('student terminal preserves its signed course entry and waits for the companion before opening mentors', () => {
  const main = read('electron', 'terminal-main.cjs');
  assert.match(main, /const trustedCourseUrl = courseUrl\.toString\(\)/);
  assert.match(main, /url: trustedCourseUrl, allowedHosts: trustedAllowedHosts/);
  assert.match(main, /async function showTerminalCompanion\(\)/);
  assert.match(main, /await companionWindow\.loadFile\(path\.join\(__dirname, 'terminal-companion\.html'\)\)/);
  assert.match(main, /async function showTerminalCompanionPanel\(mode\)/);
  assert.match(main, /const shown = await showTerminalCompanion\(\)/);
});

test('student terminal keeps capture recovery visible and renders reading views in the requested place', () => {
  const ui = read('src', 'terminal-main.tsx');
  const css = read('src', 'terminal-styles.css');
  const publication = read('src', 'StudentPublishedCards.tsx');
  assert.match(ui, /mediaCaptureRequestRef/);
  assert.match(ui, /授权或设备尚未就绪/);
  assert.match(ui, /重新尝试/);
  assert.match(ui, /setReaderDialogOpen\(false\)/);
  assert.match(ui, /student-document-reader-inline/);
  assert.match(ui, /<MarkdownDocument content=\{item\.fitReason\}/);
  assert.match(css, /student-media-capture-error/);
  assert.match(css, /student-document-reader-inline/);
  assert.match(publication, /function PublicationDialog/);
  assert.match(publication, /title=\{selected\.content\.title\|\|ht\("学习卡片"\)\}/);
  assert.match(publication, /title=\{feedback\.title\|\|ht\("作答与反馈"\)\}/);
});
