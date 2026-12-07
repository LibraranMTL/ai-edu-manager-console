'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const packageAuditPath = path.resolve(process.argv[2] || '');
if (!process.argv[2]) throw new Error('Pass package-audit.json');
const audit = JSON.parse(fs.readFileSync(packageAuditPath, 'utf8'));
if (audit.schema !== 'edu.windows.0246.package.v1' || audit.version !== '0.24.6' || !audit.installerPayload?.exactRuntimePayloadMatch || !audit.portablePayload?.exactRuntimePayloadMatch) throw new Error('Unaccepted 0.24.6 package');
const base = 'AI-edu-manager-console-Windows-0.24.6';
for (const [kind, suffix] of [['installer', '-Setup.exe'], ['portable', '.exe'], ['zip', '.zip']]) {
  if (path.basename(audit.artifacts[kind].path) !== base + suffix) throw new Error(`Unexpected ${kind} filename`);
}
const manifestPaths = ['release/edu-manager-version.json', 'release/windows/edu-manager-version.json', 'release/网站文件/edu-manager-version.json'];
const manifests = manifestPaths.map(file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')));
if (manifests.some(item => item.windowsVersionCode !== 284 || item.windowsVersionName !== '0.24.5')) throw new Error('Expected 0.24.5 production manifest');
for (let i = 0; i < manifestPaths.length; i++) {
  const item = manifests[i];
  Object.assign(item, {
    windowsVersionCode: 285, windowsVersionName: '0.24.6', windowsReleaseStatus: 'stable',
    windowsUrl: `https://www.greatbg.com/download/${base}.zip`,
    windowsInstallerUrl: `https://www.greatbg.com/download/${base}-Setup.exe`,
    windowsPortableUrl: `https://www.greatbg.com/download/${base}.exe`,
    windowsSha256: audit.artifacts.zip.sha256.toUpperCase(),
    windowsInstallerSha256: audit.artifacts.installer.sha256.toUpperCase(),
    windowsPortableSha256: audit.artifacts.portable.sha256.toUpperCase(),
    windowsNotes: 'Windows 主机端 0.24.6 支持中英文学习流程，保留资料收件箱自动投递和技术恢复；已核验归属明确的资料可自动投递，未知执行保持待核验。Windows 程序未进行 Authenticode 签名。',
    windowsTeacherHostUrl: `https://www.greatbg.com/download/${base}.exe`,
  });
  fs.writeFileSync(path.join(root, manifestPaths[i]), `${JSON.stringify(item, null, 2)}\n`, 'utf8');
}
for (const filename of ['download.html', 'download-en.html']) {
  const file = path.join(root, 'release', '网站文件', filename);
  let content = fs.readFileSync(file, 'utf8');
  if (!content.includes('Windows-0.24.5-Setup.exe') || !content.includes('Windows-0.24.4-Setup.exe')) throw new Error(`Unexpected version links in ${filename}`);
  // Replace the rollback block first so old 0.24.4 becomes the retained 0.24.5.
  content = content.replaceAll('0.24.4', '0.24.5').replaceAll('0.24.5-Setup.exe', '0.24.6-Setup.exe').replaceAll('0.24.5.exe', '0.24.6.exe').replaceAll('0.24.5.zip', '0.24.6.zip');
  // The preceding replacement also touched rollback filenames; put that block back to 0.24.5.
  if (filename === 'download.html') {
    content = content.replace(/(<details><summary>上一正式版 0\.24\.5[\s\S]*?<\/details>)/, block => block.replaceAll('0.24.6', '0.24.5'));
    content = content.replace('v0.24.5 · 智能投递与自动恢复', 'v0.24.6 · 中英文学习与智能投递');
  } else {
    content = content.replace(/(<details><summary>Previous Windows host 0\.24\.5[\s\S]*?<\/details>)/, block => block.replaceAll('0.24.6', '0.24.5'));
    content = content.replace('Version 0.24.5 · Manage', 'Version 0.24.6 · Manage');
  }
  content = content.replaceAll('AI-edu-manager-console-Windows-0.24.6-r8-teacher-r3.exe', `${base}.exe`);
  fs.writeFileSync(file, content, 'utf8');
}
const changelogFile = path.join(root, 'CHANGELOG.md');
let changelog = fs.readFileSync(changelogFile, 'utf8');
const before = '## [0.24.6] Windows 英文闭环候选（未正式发布）';
if (!changelog.includes(before)) throw new Error('Expected 0.24.6 candidate changelog');
changelog = changelog.replace(before, '## [0.24.6] - 2026-12-08（正式版：中英文学习与资料收件箱恢复）')
  .replace('- 沿用当前正式版更新清单；本条不表示候选已部署、签名或通过所有设备验收。', '- 从已验收运行时封装正式安装版、便携版和 ZIP；覆盖升级保留授权、学生档案、资料原件、任务和登记回执。Windows 安装包未签名。');
fs.writeFileSync(changelogFile, changelog, 'utf8');
process.stdout.write('Prepared Windows 0.24.6 manifests, bilingual download pages and changelog.\n');
