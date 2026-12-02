'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createTeacherService } = require('../electron/windows-teacher-service.cjs');

const { _electron } = require(process.env.EDU_TEACHER_PLAYWRIGHT || 'playwright');
const [hostExe, teacherExe, reportFile, originalExe] = process.argv.slice(2);
if (![hostExe, teacherExe, reportFile].every(value => value && path.isAbsolute(value))) throw Error('请提供主机、教师端和验收报告绝对路径。');
const hostPort = Number(process.env.EDU_TEACHER_TEST_HOST_PORT || 18779);
const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-teacher-packaged-'));
const testHome = path.join(testRoot, 'operator-home');
const preview = process.env.EDU_TEACHER_SCREENSHOTS;
if (preview) fs.mkdirSync(preview, { recursive: true });
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jL2gAAAAASUVORK5CYII=';
const reportText = '# 合成学情报告\n\n## 学习优势\n\n| 维度 | 依据 |\n| --- | --- |\n| 表达 | **合成示例** |\n\n- 课后整理\n- 每周复盘';
const output = { scope: '同机隔离 Windows 运行时与合成资料', checks: [], vendors: {}, environment: { physicalSecondPc: false, tailscale: false } };
const code = 'QA-TEACHER-' + crypto.randomUUID();
const fixtures = [{ id: 'test-a', name: '合成学生甲' }, { id: 'test-b', name: '合成学生乙' }, { id: 'test-c', name: '未授权学生丙' }];
const observed = [];
const uploaded = new Map();
const uploadTrace = [];
let teacher, host, original, service;

function call(command, args, env, timeout = 130000) {
  return new Promise(resolve => {
    const child = /\.js$/i.test(command)
      ? spawn(process.execPath, [command, ...args], { cwd: testRoot, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env })
      : spawn(command, args, { cwd: testRoot, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env });
    const chunks = [];
    const timer = setTimeout(() => { child.kill(); resolve({ code: -1, output: Buffer.concat(chunks).toString() }); }, timeout);
    const append = chunk => { if (chunks.length < 500) chunks.push(chunk); };
    child.stdout.on('data', append);
    child.stderr.on('data', append);
    child.once('error', () => { clearTimeout(timer); resolve({ code: -2 }); });
    child.once('close', code => { clearTimeout(timer); resolve({ code, output: Buffer.concat(chunks).toString() }); });
  });
}

function vendorResult(result, start) {
  const events = observed.slice(start);
  return { exitCode: result.code, stdoutHasProof: Boolean(result.output?.includes(code)),
    authenticationRequired: /authentication required|not logged in|unauthorized|登录/i.test(result.output || ''),
    ...(result.code !== 0 && result.output ? { diagnostic: result.output.split(/\r?\n/).filter(line => /error|permission|missing|auth|timed out|unexpected/i.test(line)).slice(0, 2).map(line => line.replace(/Bearer\s+\S+/gi, 'Bearer [redacted]').slice(0, 220)) } : {}),
    observed: events.map(event => ({ operation: event.operation, studentIds: event.studentIds })),
    passed: result.code === 0 && Boolean(result.output?.includes(code)) && events.some(event => event.operation === 'student.overview' && event.studentIds?.length === 2) &&
      events.some(event => event.operation === 'report.list') && events.some(event => event.operation === 'report.read') };
}

async function stdio(name, args) {
  const config = path.join(testRoot, 'teacher', 'mcp', 'codex.json');
  const cmd = path.join(path.dirname(config), 'windows-teacher-mcp.cjs');
  const request = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
  const text = await new Promise((resolve, reject) => {
    const child = spawn(teacherExe, [cmd, config], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
    let stdout = '';
    const timer = setTimeout(() => { child.kill(); reject(Error('MCP 实际工具调用超时')); }, 20000);
    child.stdout.on('data', part => { stdout += part; });
    child.stderr.resume();
    child.on('error', cause => { clearTimeout(timer); reject(cause); });
    child.stdin.on('error', reject);
    child.on('close', code => {
      clearTimeout(timer);
      if (code !== 0) reject(Error('MCP 进程退出 ' + code));
      else resolve(stdout);
    });
    child.stdin.end(request + '\n');
  });
  const result = JSON.parse(text.trim()).result;
  return { ...result, value: JSON.parse(result.content[0].text) };
}

async function runVendors() {
  const allow = ['education_open_session', 'list_authorized_students', 'education_query_students', 'education_report_list', 'education_report_read'];
  const prompt = '只使用 ai-education-teacher 的只读 MCP 工具。先打开会话，再列出授权学生。实际调用 education_query_students，设置 name="student.overview"、studentIds=["test-a","test-b"]，不要传 input。然后给 test-a 调用 education_report_list 和 education_report_read 读取 profile。回复两名合成学生及报告的校验码。';
  const settings = provider => ({ command: teacherExe, args: [path.join(testRoot, 'teacher', 'mcp', 'windows-teacher-mcp.cjs'),
    path.join(testRoot, 'teacher', 'mcp', provider + '.json')], env: { ELECTRON_RUN_AS_NODE: '1' } });
  if (process.env.EDU_TEACHER_CODEX) {
    const config = settings('codex');
    const approvals = allow.map(name => name + ' = {approval_mode="approve"}').join(',');
    const override = 'mcp_servers = {"ai-education-teacher" = {command=' + JSON.stringify(config.command) + ',args=' + JSON.stringify(config.args)
      + ',env={ELECTRON_RUN_AS_NODE="1"},enabled_tools=' + JSON.stringify(allow) + ',tools={' + approvals + '}}}';
    const start = observed.length;
    output.vendors.codex = vendorResult(await call(process.env.EDU_TEACHER_CODEX, ['exec', '--ignore-user-config', '--ignore-rules', '--ephemeral',
      '--skip-git-repo-check', '--json', '-s', 'read-only', '-c', 'features.shell_tool=false', '-c', 'web_search="disabled"', '-c', override, prompt], process.env), start);
  }
  if (process.env.EDU_TEACHER_WORKBUDDY) {
    const { discoverWorkBuddyRuntime, buildControlledWorkBuddyInvocation } = require('../electron/workbuddy-runtime.cjs');
    let runtime = discoverWorkBuddyRuntime(process.env.EDU_TEACHER_WORKBUDDY, {
      findExecutable: names => names.includes('node.exe') ? process.execPath : '',
    });
    if (process.env.EDU_TEACHER_WORKBUDDY_AUTH) {
      const { createClassificationAuth } = require('../electron/classification-auth.cjs');
      const auth = createClassificationAuth({ directory: process.env.EDU_TEACHER_WORKBUDDY_AUTH });
      runtime = auth.apply(runtime, await auth.read('workbuddy'));
    }
    const invocation = buildControlledWorkBuddyInvocation(runtime, { cwd: testRoot, command: prompt });
    if (!invocation) { output.vendors.workbuddy = { status: 'cli_not_detected' }; return; }
    const configFile = path.join(testRoot, 'isolated-workbuddy-mcp.json');
    fs.writeFileSync(configFile, JSON.stringify({ mcpServers: { 'ai-education-teacher': settings('workbuddy') } }));
    const allowed = ['ToolSearch', 'DeferExecuteTool', ...allow.map(name => 'mcp__ai-education-teacher__' + name)];
    const denied = ['Read', 'Write', 'Edit', 'Bash', 'PowerShell', 'Glob', 'Grep', 'WebFetch', 'WebSearch', 'Agent'];
    for (const [flag, value] of [['--mcp-config', configFile], ['--max-turns', '14'], ['--tools', 'ToolSearch,DeferExecuteTool'],
      ['--output-format', 'stream-json']]) invocation.args[invocation.args.indexOf(flag) + 1] = value;
    const i = invocation.args.indexOf('--settings') + 1;
    invocation.args[i] = JSON.stringify({ ...JSON.parse(invocation.args[i]), permissions: { allow: allowed, deny: denied } });
    invocation.args.push('--verbose', '--allowedTools', allowed.join(','), '--disallowedTools', denied.join(','), '--', prompt);
    const start = observed.length;
    output.vendors.workbuddy = vendorResult(await call(invocation.executable, invocation.args, invocation.env), start);
  }
}

async function main() {
  const baseEnv = { ...process.env, EDU_DISABLE_TASK_SCHEDULER: '1' };
  delete baseEnv.ELECTRON_RUN_AS_NODE;
  fs.mkdirSync(testHome, { recursive: true });
  if (originalExe) {
    original = await _electron.launch({ executablePath: originalExe, args: ['--user-data-dir=' + path.join(testRoot, 'original'), '--qa-isolated'], env: baseEnv, timeout: 30000 });
    const initial = await original.firstWindow({ timeout: 20000 });
    await initial.waitForLoadState('domcontentloaded');
    assert.ok((await initial.title()).length);
    await original.close();
    original = undefined;
    output.checks.push('原始 r8 打包窗口在独立配置目录启动。');
  }
  host = await _electron.launch({ executablePath: hostExe, args: ['--user-data-dir=' + path.join(testRoot, 'host'), '--qa-isolated', '--windows-teacher-settings'], env: baseEnv, timeout: 30000 });
  const adminWindow = async () => {
    for (const page of host.windows()) if ((await page.title()).includes('教师设备管理')) return page;
    return host.waitForEvent('window', { predicate: async page => { await page.waitForLoadState('domcontentloaded'); return (await page.title()).includes('教师设备管理'); }, timeout: 15000 });
  };
  if (hostPort !== 18779) {
    // Redirect only in this isolated Electron test process. Leave the live
    // application port untouched while exercising the packaged admin window.
    await host.evaluate((_electronApi, port) => {
      const { Server } = process.getBuiltinModule('node:net');
      const listen = Server.prototype.listen;
      Server.prototype.listen = function (first, ...args) {
        return listen.call(this, first === 18779 ? port : first, ...args);
      };
    }, hostPort);
  }
  const admin = await adminWindow();
  const hostPage = host.windows().find(item => item.url().includes('/dist/index.html'));
  assert.ok(hostPage);
  const entry = hostPage.getByRole('button', { name: '主机连接', exact: true });
  if (!await entry.count()) await hostPage.getByRole('button', { name: /系统设置/ }).first().click();
  await entry.first().click();
  await hostPage.getByRole('tab', { name: '学生端连接', exact: true }).waitFor();
  await hostPage.getByRole('heading', { name: '主机连接', level: 1, exact: true }).waitFor();
  await hostPage.getByText('主机服务', { exact: true }).waitFor();
  const teacherTab = hostPage.getByRole('tab', { name: '教师端连接', exact: true });
  await teacherTab.click();
  await hostPage.getByRole('button', { name: '生成配对码', exact: true }).waitFor();
  await hostPage.getByText('教师服务已停止').waitFor();
  assert.equal(await hostPage.getByText('主机服务', { exact: true }).isVisible(), false);
  if (preview) await hostPage.screenshot({ path: path.join(preview, '主机-教师端连接.png') });
  await hostPage.getByRole('tab', { name: '学生端连接', exact: true }).click();
  await hostPage.getByText('主机服务', { exact: true }).waitFor();
  output.checks.push('实际主机菜单「主机连接」下切换学生端和教师端；教师配对管理在同一页面。');
  await admin.getByText('暂无教师设备或待审批申请。').waitFor();
  await admin.getByRole('button', { name: '启动服务' }).click();
  await admin.getByText('教师服务在线').waitFor();
  const cert = JSON.parse(fs.readFileSync(path.join(testRoot, 'host/windows-teacher/https-identity.json'))).cert;
  const { callHost } = require('../electron/windows-teacher-tls.cjs');
  const health = await callHost({ address: 'https://127.0.0.1:' + hostPort, cert }, '/api/windows-teacher/v1/health');
  assert.deepEqual([health.protocol, health.version], [1, '0.24.6']);
  await admin.getByRole('button', { name: '停止服务' }).click();
  await admin.getByText('教师服务已停止').waitFor();
  output.checks.push('配套 r8 实际窗口打开、HTTPS 教师服务启动、固定证书握手和关闭。');
  if (hostPort === 18779 && process.env.EDU_TEACHER_TEST_RESTART === '1') {
    await admin.getByRole('button', { name: '启动服务' }).click();
    await admin.getByText('教师服务在线').waitFor();
    await host.close();
    host = undefined;
    const persistent = path.join(testRoot, 'host');
    const isolatedFiles = path.join(testRoot, 'host-archive');
    fs.mkdirSync(isolatedFiles, { recursive: true });
    const settings = path.join(persistent, 'settings.json');
    const existing = fs.existsSync(settings) ? JSON.parse(fs.readFileSync(settings, 'utf8')) : {};
    fs.writeFileSync(settings, JSON.stringify({ ...existing, studentBaseDir: isolatedFiles, archiveRoot: isolatedFiles }));
    host = await _electron.launch({ executablePath: hostExe, args: ['--user-data-dir=' + persistent, '--windows-teacher-settings'],
      env: { ...baseEnv, USERPROFILE: testHome, HOME: testHome }, timeout: 30000 });
    const restarted = await adminWindow();
    await restarted.getByText('教师服务在线').waitFor();
    const resumed = await callHost({ address: 'https://127.0.0.1:' + hostPort, cert }, '/api/windows-teacher/v1/health');
    assert.equal(resumed.hostId, health.hostId);
    await restarted.getByRole('button', { name: '停止服务' }).click();
    await restarted.getByText('教师服务已停止').waitFor();
    output.checks.push('同一隔离主机重启后自动恢复教师服务，并使用原证书与主机身份。');
  }
  await host.close();
  host = undefined;

  service = createTeacherService({
    root: path.join(testRoot, 'fixture'), address: '127.0.0.1', port: 0, ready: () => true,
    protect: value => value, unprotect: value => value,
    identity: () => ({ hostId: 'test-fixture', hostName: '合成测试主机', dataGeneration: 'fixture-g1' }),
    students: () => fixtures, projects: () => [{ id: 'test-project', name: '合成项目', status: 'active', studentIds: ['test-a'] }],
    audit(event, detail) { if (event === 'teacher_agent_read') observed.push(detail); },
    read(req, student, section, item) {
      if (section === 'archives') return { ok: true, files: [{ path: '合成目录/合成资料 #1.md', name: '合成资料' }] };
      if (section === 'archive-file') {
        assert.equal(item, '合成目录/合成资料 #1.md');
        return { ok: true, content: '## ' + student + ' Markdown\n\n**档案正文**' };
      }
      if (section === 'reports') return item ? { ok: true, result: { content: reportText } }
        : { ok: true, result: { reports: [{ id: 'profile', title: '整体画像', available: true }] } };
      if (section === 'growth') return { ok: true, growth: { summary: { evidenceCount: 4 },
        abilities: [{ name: '能力示例', maturityLabel: '正在形成', trendLabel: '保持稳定', evidenceCount: 4 }],
        projects: [{ projectName: '合成项目贡献', reviewStatusLabel: '已发布', confirmedEvidenceCount: 1 }],
        recentEvidence: [{ title: '合成证据', ability: '能力示例', statusLabel: '已确认' }] } };
      if (section === 'guidance') return { ok: true, current: { findings: ['规划依据示例'], nearTermActions: ['每日练习'],
        sections: { pathways: { routeOptions: ['升学路线示例'] } } } };
      if (section === 'topics') return { ok: true, current: { candidates: [{ title: '合成选题', fitReason: '选题理由示例' }] } };
      if (section === 'competitions') return { ok: true, current: { candidates: [{ name: '合成比赛', matchReasons: ['赛事匹配示例'],
        officialUrl: 'https://example.test/competition' }] } };
      if (section === 'project-files') return { ok: true, files: [{ name: '合成项目知识', path: '专题/知识.md' }] };
      if (section === 'project-file') return { ok: true, content: '## 项目知识正文\n\n- 项目方法示例' };
      if (section === 'project-report') return { ok: true, content: '## 项目综合报告正文\n\n节选内容', status: 'published' };
      if (section === 'growth-weeks') return { ok: true, weeks: ['2026-W49'] };
      if (section === 'growth-image') return { ok: true, imageBase64: png, mimeType: 'image/png' };
      throw Error('Unexpected fixture section ' + section);
    },
    async upload(req, res, url, target) {
      uploadTrace.push({ method: req.method, studentId: target.studentId, uploadId: target.uploadId });
      if (req.method === 'GET') {
        res.end(JSON.stringify(uploaded.has(target.uploadId) ? uploaded.get(target.uploadId) : { ok: true, status: 'not_found' }));
        return;
      }
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const payload = Buffer.concat(chunks);
      assert.equal(req.headers['x-edu-content-sha256'], crypto.createHash('sha256').update(payload).digest('hex'));
      const receipt = { ok: true, hostId: 'test-fixture', dataGeneration: 'fixture-g1', targetType: 'student',
        targetId: target.studentId, studentId: target.studentId, uploadId: target.uploadId, receiptId: target.uploadId,
        filename: target.filename, size: payload.length, sha256: req.headers['x-edu-content-sha256'], assetId: 'qa-asset',
        status: 'received_verified', receiptStatus: 'received_verified' };
      uploaded.set(target.uploadId, receipt);
      req.socket.destroy();
    },
    query(id, name) {
      if (name === 'report.list') return { ok: true, result: { reports: [{ id: 'profile', title: '整体画像', available: true }] } };
      if (name === 'report.read') return { ok: true, result: { content: code, uri: 'edu://student/' + id + '/report/profile' } };
      return { ok: true, result: { name: fixtures.find(item => item.id === id).name, uri: 'edu://student/' + id } };
    },
  });
  await service.start();
  const address = 'https://127.0.0.1:' + service.snapshot().port;
  teacher = await _electron.launch({ executablePath: teacherExe, args: ['--user-data-dir=' + path.join(testRoot, 'teacher')],
    env: { ...baseEnv, USERPROFILE: testHome, HOME: testHome, CODEX_HOME: path.join(testHome, '.codex') }, timeout: 30000 });
  await teacher.evaluate((_electronApi, fixturePort) => {
    const { Socket } = process.getBuiltinModule('node:dgram');
    const send = Socket.prototype.send;
    Socket.prototype.send = function (message, port, address, callback) {
      if (port === 18779 && message === 'AI_EDU_WINDOWS_TEACHER_V1') {
        return send.call(this, message, fixturePort, '127.0.0.1', callback);
      }
      return send.apply(this, arguments);
    };
  }, service.snapshot().port);
  const page = await teacher.firstWindow();
  await page.getByRole('heading', { name: '主机连接' }).waitFor();
  if (process.env.EDU_TEACHER_EXPECT_RELEASE === '1') {
    const footer = page.locator('.app-legal');
    await footer.getByText('版权所有 © 嘉玛蓝(北京)科技有限公司', { exact: true }).waitFor();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const { root: document } = await cdp.send('DOM.getDocument');
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: document.nodeId, selector: '.app-legal span:last-child' });
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
    assert.ok(fonts.some(font => font.isCustomFont && font.familyName.includes('Noto Sans SC') && font.glyphCount > 0), JSON.stringify(fonts));
    await cdp.detach();
    if (preview) await page.screenshot({ path: path.join(preview, '教师端-版权与字体.png') });
    output.checks.push('正式教师端显示嘉玛蓝(北京)科技有限公司版权，Chromium 实际使用安装包中的 Noto Sans SC 绘制应用文字。');
  }
  const { code: pairCode } = service.issueCode({ scope: 'selected', studentIds: ['test-a', 'test-b'], agent: true });
  await page.getByLabel('六位配对码').fill(pairCode);
  await page.getByRole('button', { name: '连接主机', exact: true }).click();
  await page.getByRole('heading', { name: '合成学生甲', exact: true }).waitFor();
  const device = service.snapshot().devices[0];
  assert.equal(device.status, 'active');
  assert.equal(service.snapshot().pairCode, null);
  assert.equal(await page.getByText('合成测试主机 · 在线').count(), 1);
  await page.getByRole('button', { name: '主机连接' }).click();
  await page.getByLabel('主机地址', { exact: true }).fill(address);
  const replacement = service.issueCode({ scope: 'selected', studentIds: ['test-a', 'test-b'], agent: true });
  await page.getByLabel('六位配对码').fill(replacement.code);
  await page.getByRole('button', { name: '重新配对' }).click();
  await page.getByRole('heading', { name: '合成学生甲', exact: true }).waitFor();
  assert.deepEqual(service.snapshot().devices.map(item => item.id), [device.id]);
  output.checks.push('六位码通过 UDP 发现单一主机并直接连接，重新配对同一主机保留原设备身份。');
  await page.getByRole('heading', { name: '合成学生甲', exact: true }).waitFor();
  assert.equal(await page.getByText('未授权学生丙').count(), 0);
  const document = page.getByRole('dialog');
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  const button = name => page.getByRole('button', { name, exact: true });
  const open = async (name, heading) => {
    await button(name).click();
    await document.getByRole('heading', { name: heading, exact: true }).waitFor();
  };
  const close = () => document.getByRole('button', { name: '关闭详情' }).click();
  await button('学情报告').click();
  await open('整体画像', '学习优势');
  await document.getByRole('table').waitFor();
  assert.equal(await document.getByRole('columnheader', { name: '维度' }).count(), 1);
  if (preview) await page.screenshot({ path: path.join(preview, '教师端-学情报告.png') });
  await page.keyboard.press('Escape');
  assert.equal(await document.count(), 0);
  await button('成长档案').click();
  await page.getByRole('heading', { name: '能力画像' }).waitFor();
  await page.getByText('合成项目贡献').waitFor();
  await page.getByText('合成证据', { exact: true }).waitFor();
  await button('规划与推荐').click();
  for (const [label, text] of [['成长规划', '升学路线示例'], ['推荐选题', '选题理由示例'], ['推荐比赛', '赛事匹配示例']]) {
    await page.getByRole('button', { name: new RegExp(label) }).click();
    await document.getByText(text, { exact: true }).waitFor();
    await close();
  }
  await button('关联项目').click();
  await button('合成项目').click();
  await open('合成项目知识', '项目知识正文');
  await close();
  await open('查看项目综合报告', '项目综合报告正文');
  await close();
  await button('每周知识增长图').click();
  await button('查看 2026-W49').click();
  const image = document.getByRole('img', { name: '每周知识增长图 · 2026-W49' });
  await image.waitFor();
  await image.evaluate(img => img.decode());
  await close();
  await button('教育档案').click();
  await page.getByRole('button', { name: '合成学生乙' }).click();
  await open('合成资料', 'test-b Markdown');
  await document.getByText('档案正文', { exact: true }).waitFor();
  await close();
  assert.deepEqual(pageErrors, []);
  output.checks.push('打包教师端打开教育档案与学情报告弹窗，渲染标题、表格和列表；成长档案、规划、推荐选题、推荐比赛、项目知识、项目报告与周增长 PNG 全部通过。');
  const file = path.join(testRoot, 'upload-qateacher.txt');
  fs.writeFileSync(file, 'Synthetic Windows Teacher upload');
  await teacher.evaluate(({ dialog }, filePath) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] }); }, file);
  await page.getByRole('button', { name: '上传资料', exact: true }).click();
  await page.getByRole('button', { name: '选择文件' }).click();
  await page.getByText('upload-qateacher.txt', { exact: true }).waitFor();
  page.once('dialog', dialog => void dialog.accept());
  await page.getByRole('button', { name: '确认上传' }).click();
  await page.getByRole('button', { name: '核对回执并重试' }).click();
  await page.getByText('已收到', { exact: true }).waitFor({ timeout: 30000 });
  assert.equal(uploadTrace.filter(item => item.method === 'POST').length, 1);
  assert.ok(uploadTrace.every(item => item.studentId === 'test-b'));
  assert.ok(uploadTrace.filter(item => item.method === 'GET').length >= 2);
  output.checks.push('教师端真实上传流程在服务已接收但响应丢失后核对回执，只投递一次到原学生。');
  const picture = path.join(testRoot, 'upload-qa.png');
  fs.writeFileSync(picture, Buffer.from(png, 'base64'));
  await teacher.evaluate(({ dialog, desktopCapturer, nativeImage }, setup) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [setup.file] });
    const capture = nativeImage.createFromBitmap(Buffer.from([150, 80, 150, 255]), { width: 1, height: 1 });
    desktopCapturer.getSources = async () => [{ id: 'screen:qa:0', name: '合成显示器', thumbnail: capture }];
  }, { file: picture });
  await button('选择图片').click();
  await page.getByText('upload-qa.png', { exact: true }).waitFor();
  await button('屏幕采集 / 截屏').click();
  await button('截取一张').click();
  await page.getByText(/^屏幕截屏.*\.png$/).waitFor();
  await button('导入智能体对话').click();
  await page.getByLabel('对话标题').fill('合成试验');
  await page.getByLabel('对话正文').fill('# 合成对话\n\n教师：请比较本周进展。');
  await button('加入待上传').click();
  await page.getByText('智能体对话-合成试验.md', { exact: true }).waitFor();
  if (preview) await page.screenshot({ path: path.join(preview, '教师端-资料上传.png') });
  await page.getByRole('button', { name: '合成学生甲' }).click();
  await page.getByRole('heading', { name: '上传到 合成学生甲' }).waitFor();
  assert.equal(await page.getByText('智能体对话-合成试验.md', { exact: true }).count(), 0);
  await page.getByRole('button', { name: '合成学生乙' }).click();
  await page.getByText('智能体对话-合成试验.md', { exact: true }).waitFor();
  const watched = path.join(testRoot, 'watched-folder');
  fs.mkdirSync(watched);
  await teacher.evaluate(({ dialog }, folder) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] }); }, watched);
  await button('自动投递文件夹').click();
  page.once('dialog', dialog => void dialog.accept());
  await button('选择文件夹并启用').click();
  await page.getByText('正在投递到 合成学生乙 · 学生原始资料库').waitFor();
  fs.writeFileSync(path.join(watched, 'qa-自动投递.txt'), 'watch acceptance');
  await page.getByText('qa-自动投递.txt', { exact: true }).waitFor({ timeout: 43000 });
  assert.equal(uploadTrace.filter(item => item.method === 'POST').length, 2);
  assert.ok(uploadTrace.every(item => item.studentId === 'test-b'));
  await button('停止自动投递').click();
  output.checks.push('打包教师端选择图片、截屏和导入对话生成草稿，切换学生后正确隔离；自动投递文件夹使用固定学生并提交新文件。');
  await page.getByRole('button', { name: '外部 Agent', exact: true }).click();
  await page.getByRole('button', { name: '开启查询' }).click();
  await page.getByText('本机桥接已开启').waitFor();
  for (const name of ['Codex', 'WorkBuddy']) {
    const card = page.locator('section').filter({ has: page.getByRole('heading', { name, exact: true }) });
    await card.getByRole('button', { name: '一键安装' }).click();
    await card.getByRole('button', { name: '验证连接' }).click();
    await page.getByText('本机 MCP 与主机授权均已通过检查。', { exact: false }).waitFor();
  }
  output.checks.push('教师端实际界面输入六位配对码后直接连接、命中授权学生列表、切换档案、两款 Agent 配置写入及打包 stdio MCP 握手。');
  const session = (await stdio('education_open_session', {})).value;
  const context = { sessionId: session.sessionId, contextRevision: session.contextRevision };
  assert.deepEqual((await stdio('list_authorized_students', context)).value.students.map(student => student.studentId), ['test-a', 'test-b']);
  const cross = await stdio('education_query_students', { ...context, studentIds: 'all', name: 'student.overview' });
  assert.deepEqual(cross.value.results.map(row => row.result.result.uri), ['edu://student/test-a', 'edu://student/test-b']);
  const report = await stdio('education_report_read', { ...context, studentId: 'test-a', reportId: 'profile' });
  assert.equal(report.value.results[0].result.result.content, code);
  output.checks.push('最终教师端 EXE 启动实际 stdio MCP，跨两名学生返回来源并读取报告校验码。');
  await runVendors();
  service.update(device.id, { revoke: true });
  assert.equal((await stdio('list_authorized_students', context)).isError, true);
  await page.getByRole('button', { name: '主机连接' }).click();
  await page.getByRole('button', { name: '检查连接' }).click();
  await page.getByText('教师设备尚未配对或授权已撤销。', { exact: false }).waitFor();
  output.checks.push('主机撤销设备后，教师端界面拒绝访问。');
}

main().catch(error => {
  output.error = String(error.message || error).slice(0, 500);
  process.exitCode = 1;
}).finally(async () => {
  await Promise.allSettled([teacher?.close(), host?.close(), original?.close(), service?.stop()]);
  fs.mkdirSync(path.dirname(reportFile), { recursive: true });
  fs.writeFileSync(reportFile, JSON.stringify(output, null, 2) + '\n');
  console.log(JSON.stringify(output));
});
