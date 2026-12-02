'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const { verifyRuntimePatch, snapshot } = require('./windows-teacher-r8-baseline.cjs');

const root = path.resolve(__dirname, '..');
const teacherVersion = require('../windows-teacher-version.json');
const stable = teacherVersion.releaseStatus === 'stable';
const teacherCopyright = '版权所有 © ' + teacherVersion.copyrightOwner;
const source = path.resolve(process.env.EDU_R8_STAGE || path.join(process.env.LOCALAPPDATA || os.tmpdir(),
  'AI-Education-Manager', 'release-stage', '0.24.6-local-routing-r8-recovery'));
const r8Exe = process.env.EDU_R8_EXE || 'D:/AI-Education-Manager/src/smart-inbox-automation/release/windows/candidates/local-routing-r8-recovery/AI-edu-manager-console-Windows-0.24.6-local-routing-r8-recovery.exe';
const output = path.resolve(process.env.EDU_TEACHER_OUT || path.join(root, stable ? 'release/windows-teacher' : 'release/windows-teacher/candidates/r8-teacher-r3'));
const builder = createRequire(require.resolve('electron-builder'));
const asar = createRequire(builder.resolve('app-builder-lib'))('@electron/asar');
const electronVersion = require('electron/package.json').version;
const esbuild = createRequire(require.resolve('vite/package.json'))('esbuild');
const srpRoot = path.dirname(require.resolve('fast-srp-hap/package.json'));
const staging = fs.mkdtempSync(path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'edu-teacher-build-'));
const teacherStage = path.join(staging, 'teacher');
const hostStage = path.join(staging, 'host');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
const info = {
  schema: 'edu-manager.windows-teacher-candidate.v1',
  teacherTag: 'r8-teacher-r3',
  sourceCommit: 'da1c4bbdb5319d69e5982eaa91eadfe28939de7c',
  r8SourceAudit: '164F9783408961D5662B8543FCBFD21AA3697B3E22C24103A3850F3032D7DA72',
  r8ExeSha256: '3EAC28065A700C70A62843ACED05FC653C57A70DF73BB3D9C4C53C38AD7DADEF',
  r8AsarSha256: '4E63C691F530DB551C0221064F5CCAB70BB65214ED3EBACBF6EF06A61112C774',
};

function run(args, cwd = root, env = process.env) {
  const result = spawnSync(process.execPath, args, { cwd, env, stdio: 'inherit' });
  if (result.error || result.status !== 0) throw result.error || Error('构建命令失败：' + args[0]);
}
function copy(file, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(file, to);
}
function stageHostConnection(stage) {
  const dist = path.join(stage, 'dist');
  const markup = fs.readFileSync(path.join(root, 'electron/windows-teacher-host.html'), 'utf8');
  const styles = markup.match(/<style>([\s\S]*?)<\/style>/)?.[1];
  const body = markup.match(/<body>([\s\S]*?)<script src="windows-teacher-host-ui\.js"/)?.[1];
  if (!styles || !body) throw Error('教师设备管理模板缺失。');
  const html = '<style>' + styles + '.teacher-embedded{color:#2c1634;font:inherit}.teacher-embedded>h1{display:none}</style>' +
    '<div class="teacher-embedded">' + body + '</div>';
  const adapter = fs.readFileSync(path.join(root, 'electron/windows-teacher-connection.js'), 'utf8');
  const placeholder = "/* teacher-admin-template */ ''";
  if (adapter.split(placeholder).length !== 2) throw Error('主机连接页嵌入入口不唯一。');
  fs.writeFileSync(path.join(dist, 'windows-teacher-connection.js'), adapter.replace(placeholder, () => JSON.stringify(html)));
  copy(path.join(root, 'electron/windows-teacher-connection.css'), path.join(dist, 'windows-teacher-connection.css'));
  copy(path.join(root, 'electron/windows-teacher-host-ui.js'), path.join(dist, 'windows-teacher-host-ui.js'));
  const index = path.join(dist, 'index.html');
  const original = fs.readFileSync(index, 'utf8');
  if (original.split('</head>').length !== 2) throw Error('r8 主界面 HTML 入口不唯一。');
  const includes = '<link rel="stylesheet" href="./windows-teacher-connection.css">' +
    '<script defer src="./windows-teacher-host-ui.js"></script><script defer src="./windows-teacher-connection.js"></script>';
  fs.writeFileSync(index, original.replace('</head>', includes + '</head>'));
  const connectionPreload = fs.readFileSync(path.join(root, 'electron/windows-teacher-connection-preload.cjs'), 'utf8');
  fs.appendFileSync(path.join(stage, 'electron/preload.cjs'), '\n;' + connectionPreload);
}

function stagePairingRuntime(stage) {
  esbuild.buildSync({
    entryPoints: [path.join(root, 'electron/windows-teacher-pair-code.cjs')],
    outfile: path.join(stage, 'electron/windows-teacher-pair-code.cjs'),
    bundle: true, platform: 'node', target: 'node22', format: 'cjs',
    nodePaths: [path.dirname(srpRoot)],
  });
  copy(path.join(srpRoot, 'LICENSE'), path.join(stage, 'electron/windows-teacher-pairing-license.txt'));
}
function packageStage(stage, target) {
  const cli = path.join(path.dirname(require.resolve('electron-builder/package.json')), 'cli.js');
  const args = [cli, '--projectDir', stage, '--win', target, '--x64'];
  if (process.env.EDU_ELECTRON_DIST) args.push('--config.electronDist=' + path.resolve(process.env.EDU_ELECTRON_DIST));
  run(args, root, { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: 'false', ELECTRON_BUILDER_7Z_FILTER: 'BCJ2' });
}
function deliver(stage, name) {
  const file = path.join(stage, 'out', name);
  copy(file, path.join(output, name));
  const exe = path.join(output, name);
  return { file: name, bytes: fs.statSync(exe).size, sha256: hash(exe) };
}

function build() {
  if (hash(r8Exe) !== info.r8ExeSha256) throw Error('原始 r8 EXE 哈希不符。');
  const originalAsar = path.join(source, 'out/win-unpacked/resources/app.asar');
  if (hash(originalAsar) !== info.r8AsarSha256) throw Error('原始 r8 app.asar 哈希不符。');
  const originalMain = asar.extractFile(originalAsar, 'electron/main.cjs');
  if (!originalMain.equals(fs.readFileSync(path.join(source, 'electron/main.cjs')))) throw Error('r8 暂存主进程与封包不一致。');
  const basePackage = JSON.parse(asar.extractFile(originalAsar, 'package.json'));
  const stagePackage = JSON.parse(fs.readFileSync(path.join(source, 'package.json')));
  if (basePackage.version !== '0.24.6' || electronVersion !== stagePackage.build.electronVersion) throw Error('r8 Electron 版本不一致。');
  const patched = verifyRuntimePatch(originalMain.toString());

  fs.mkdirSync(output, { recursive: true });
  write(path.join(output, 'r8-baseline.json'), { ...info, source, r8Exe, stage: staging });

  if (!process.argv.includes('--teacher-only')) {
    fs.mkdirSync(hostStage, { recursive: true });
    asar.extractAll(originalAsar, hostStage);
    const hostEntry = path.join(hostStage, 'electron/main.cjs');
    fs.writeFileSync(hostEntry, patched);
    for (const name of fs.readdirSync(path.join(root, 'electron')).filter(file => /^windows-teacher-(?:host|host-preload|host-ui|service|tls)\.(?:cjs|js|html)$/.test(file))) {
      copy(path.join(root, 'electron', name), path.join(hostStage, 'electron', name));
    }
    stagePairingRuntime(hostStage);
    stageHostConnection(hostStage);
    for (const directory of ['material-pdf-runtime', 'inbox-model-runtime']) {
      fs.cpSync(path.join(source, 'out/win-unpacked/resources', directory), path.join(hostStage, directory), { recursive: true });
    }
    copy(path.join(source, 'public/brand/robogala.ico'), path.join(hostStage, 'public/brand/robogala.ico'));
    const hostName = 'AI-edu-manager-console-Windows-0.24.6-r8-teacher-r3.exe';
    stagePackage.build.win.artifactName = hostName;
    write(path.join(hostStage, 'package.json'), stagePackage);
    run(['--check', hostEntry]);
    packageStage(hostStage, 'portable');
    const candidateAsar = path.join(hostStage, 'out/win-unpacked/resources/app.asar');
    const changes = snapshot(asar, originalAsar, candidateAsar);
    write(path.join(output, 'host-build-audit.json'), { ...info, changes, artifact: deliver(hostStage, hostName) });
  }

  if (!process.argv.includes('--host-only')) {
    const revision = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' });
    if (revision.status !== 0) throw Error('无法读取教师端构建提交。');
    fs.mkdirSync(teacherStage, { recursive: true });
    const vite = path.join(path.dirname(require.resolve('vite/package.json')), 'bin/vite.js');
    run([vite, 'build', '--config', 'vite.teacher.config.ts', '--outDir', path.join(teacherStage, 'dist-teacher'), '--emptyOutDir']);
    for (const name of ['main', 'preload', 'mcp', 'tls', 'service', 'collection']) copy(path.join(root, 'electron', 'windows-teacher-' + name + '.cjs'),
      path.join(teacherStage, 'electron', 'windows-teacher-' + name + '.cjs'));
    for (const name of ['lan-discovery.cjs', 'terminal-upload.cjs', 'student-upload-receipt.cjs']) {
      copy(path.join(root, 'electron', name), path.join(teacherStage, 'electron', name));
    }
    stagePairingRuntime(teacherStage);
    esbuild.buildSync({ entryPoints: [path.join(root, 'electron/windows-teacher-agent-install.cjs')],
      outfile: path.join(teacherStage, 'electron/windows-teacher-agent-install.cjs'), bundle: true, platform: 'node', target: 'node22', format: 'cjs' });
    copy(path.join(source, 'public/brand/robogala.ico'), path.join(teacherStage, 'robogala.ico'));
    copy(path.join(root, 'src/assets/windows-teacher/OFL.txt'), path.join(teacherStage, 'licenses/NotoSansSC-OFL.txt'));
    copy(path.join(root, 'src/assets/windows-teacher/NOTICE.txt'), path.join(teacherStage, 'licenses/NotoSansSC-NOTICE.txt'));
    const teacherName = 'AI-edu-manager-teacher-terminal-Windows-' + teacherVersion.versionName + (stable ? '' : '-r8-r3') + '-Setup.exe';
    write(path.join(teacherStage, 'package.json'), {
      name: 'edu-manager-windows-teacher-terminal', private: true, description: 'AI Education Manager Windows Teacher Terminal',
      author: teacherVersion.copyrightOwner, version: teacherVersion.versionName, main: 'electron/windows-teacher-main.cjs', build: {
        appId: 'com.qxmatrix.edumanager.windowsteacherterminal', productName: 'AI Education Teacher Terminal',
        copyright: teacherCopyright,
        electronVersion, electronLanguages: ['zh-CN', 'en-US'], directories: { output: 'out' },
        files: ['dist-teacher/**/*', 'electron/**/*', 'package.json'],
        extraResources: [{ from: 'licenses', to: 'licenses' }],
        win: { target: ['nsis'], icon: 'robogala.ico' },
        nsis: { oneClick: false, perMachine: false, allowToChangeInstallationDirectory: true, artifactName: teacherName },
      },
    });
    packageStage(teacherStage, 'nsis');
    const candidate = path.join(teacherStage, 'out/win-unpacked/resources/app.asar');
    for (const name of ['electron/windows-teacher-main.cjs', 'electron/windows-teacher-mcp.cjs', 'electron/windows-teacher-agent-install.cjs', 'dist-teacher/teacher.html']) asar.extractFile(candidate, name);
    const artifact = deliver(teacherStage, teacherName);
    write(path.join(output, 'teacher-build-audit.json'), { ...info, releaseStatus: teacherVersion.releaseStatus,
      implementationCommit: revision.stdout.trim(), copyright: teacherCopyright, artifact });
    write(path.join(output, stable ? 'windows-teacher-stable-version.json' : 'windows-teacher-candidate-version.json'), { ...teacherVersion, artifact });
  }
}

try { build(); } catch (error) { console.error(error); process.exitCode = 1; }
