'use strict';
// Package the already accepted 0.24.6 runtime without rebuilding its ASAR.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { installerConfig } = require('./build-windows-installer.cjs');
const { isWindowsRuntimeMember } = require('./lib/windows-runtime-envelope.cjs');
const { verifyEnglishInstallerPayload } = require('./lib/verify-english-installer-payload.cjs');

const repo = path.resolve(__dirname, '..');
const version = require('../package.json').version;
if (version !== '0.24.6') throw new Error('This packaging procedure is specific to Windows 0.24.6.');
function option(name) { const i = process.argv.indexOf(name); if (i < 0 || !process.argv[i + 1]) throw new Error(`${name} required`); return path.resolve(process.argv[i + 1]); }
function sha(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
function walk(folder) { return fs.readdirSync(folder, { recursive: true }).filter(name => fs.statSync(path.join(folder, name)).isFile()); }
function hashes(folder) { return Object.fromEntries(walk(folder).map(name => [name, sha(path.join(folder, name))])); }
async function main() {
  const runtime = option('--runtime'), uiPath = option('--ui'), output = option('--output');
  if (fs.existsSync(output)) throw new Error('Output must be a new directory');
  const build = JSON.parse(fs.readFileSync(path.join(runtime, 'english-host-build.json'), 'utf8'));
  const ui = JSON.parse(fs.readFileSync(uiPath, 'utf8'));
  if (!build.fullHostEnglish || build.sourceDirty || build.defaultUiLocale !== 'en' || build.localizationAudit?.errors?.length) throw new Error('Runtime not accepted for packaging');
  if (!ui.accepted || path.resolve(ui.candidate) !== runtime || ui.archiveSha256 !== build.archiveSha256 || ui.errors?.length || ui.uiLabelFailures?.length || ui.steps?.length < 80) throw new Error('UI acceptance does not match runtime');
  const asar = path.join(runtime, 'resources', 'app.asar');
  if (sha(asar) !== build.archiveSha256) throw new Error('Runtime ASAR hash mismatch');
  const staged = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-windows-0246-formal-'));
  fs.cpSync(runtime, staged, { recursive: true, filter: file => isWindowsRuntimeMember(path.relative(runtime, file)) });
  const stageCount = walk(staged).length;
  for (const name of walk(staged)) if (sha(path.join(staged, name)) !== sha(path.join(runtime, name))) throw new Error(`Staged runtime changed: ${name}`);
  const { build: packageApp, Platform, Arch } = require('electron-builder');
  const icon = path.join(repo, 'public', 'brand', 'robogala.ico');
  const config = installerConfig(version, output, icon, '', 'zh-CN');
  const target = names => Platform.WINDOWS.createTarget(names, Arch.x64);
  await packageApp({ projectDir: repo, prepackaged: staged, targets: target(['nsis']), config, publish: 'never' });
  const portableConfig = {
    appId: config.appId, productName: config.productName,
    directories: { output },
    win: { icon, target: ['portable'], artifactName: `AI-edu-manager-console-Windows-${version}.\${ext}` },
    publish: null,
  };
  await packageApp({ projectDir: repo, prepackaged: staged, targets: target(['portable']), config: portableConfig, publish: 'never' });
  const base = `AI-edu-manager-console-Windows-${version}`;
  const installer = path.join(output, `${base}-Setup.exe`), portable = path.join(output, `${base}.exe`), zip = path.join(output, `${base}.zip`);
  const installerPayload = verifyEnglishInstallerPayload(installer, staged);
  const portablePayload = verifyEnglishInstallerPayload(portable, staged);
  if (!installerPayload.exactRuntimePayloadMatch || !portablePayload.exactRuntimePayloadMatch) throw new Error('Packaged payload mismatch');
  const zipResult = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Compress-Archive -LiteralPath '${portable.replaceAll("'", "''")}' -DestinationPath '${zip.replaceAll("'", "''")}' -CompressionLevel Optimal`], { encoding: 'utf8', windowsHide: true });
  if (zipResult.status !== 0) throw new Error(`ZIP creation failed: ${zipResult.stderr}`);
  const stagedAfter = hashes(staged);
  if (Object.keys(stagedAfter).length !== stageCount) throw new Error('Staged runtime file count changed');
  for (const [name, digest] of Object.entries(stagedAfter)) if (digest !== sha(path.join(runtime, name))) throw new Error(`Staged runtime changed: ${name}`);
  const artifacts = Object.fromEntries([['installer', installer], ['portable', portable], ['zip', zip]].map(([kind, file]) => [kind, { path: file, sha256: sha(file), bytes: fs.statSync(file).size }]));
  const report = { schema: 'edu.windows.0246.package.v1', version, runtimeAsarSha256: build.archiveSha256, runtime, uiPath, sourceCommit: build.sourceCommit, stageCount, artifacts, installerPayload, portablePayload, packagedAt: new Date().toISOString(), signed: false, published: false };
  fs.writeFileSync(path.join(output, 'package-audit.json'), `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
