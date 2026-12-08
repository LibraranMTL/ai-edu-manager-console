'use strict';
// Reproducible candidate build: verified Electron/dependency envelope plus a
// complete rebuild of the maintained host sources, never function-slot patches.
const fs = require('node:fs');
const { isWindowsRuntimeMember } = require('./lib/windows-runtime-envelope.cjs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { createRequire } = require('node:module');
const builder = createRequire(require.resolve('electron-builder'));
const asar = createRequire(builder.resolve('app-builder-lib'))('@electron/asar');
const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const option = name => { const index = args.indexOf(name); return index < 0 ? null : args[index + 1]; };
const baseline = JSON.parse(fs.readFileSync(path.resolve(option('--baseline-manifest') || path.join(root, 'docs/delivery/windows-english-baseline-20261207.json'))));
const label = option('--label') || '0.24.6-english-loop';
const versionCode = option('--version-code') || '285';
const fullHostEnglish = args.includes('--full-host-english');
const defaultUiLocale = option('--default-ui-locale') || (fullHostEnglish ? 'en' : 'zh-CN');
if (!['en','zh-CN'].includes(defaultUiLocale)) throw Error('Unsupported candidate default UI locale');
let localizationAudit;
if (fullHostEnglish) {
  localizationAudit = require('./audit-host-localization.cjs').auditHostLocalization();
  if (localizationAudit.errors.length) throw Error(`Full-host English acceptance blocked by ${localizationAudit.errors.length} localization audit errors`);
  const dirty = execFileSync('git', ['status','--porcelain'], {cwd:root,encoding:'utf8',windowsHide:true}).trim();
  if (dirty) throw Error('A full-host English acceptance candidate requires a committed, clean source tree');
}
const envelope = path.resolve(option('--baseline') || baseline.runtimeRoot);
const output = path.resolve(option('--output') || path.join(root, 'release/windows/candidates/english-loop'));
const comparedOutput = process.platform === 'win32' ? output.toLowerCase() : output;
const comparedEnvelope = process.platform === 'win32' ? envelope.toLowerCase() : envelope;
if (comparedOutput === comparedEnvelope || comparedOutput.startsWith(comparedEnvelope + path.sep) || comparedEnvelope.startsWith(comparedOutput + path.sep)) throw Error('Candidate output must be independent of the baseline');
if (fs.existsSync(output)) throw Error('Choose a fresh output directory; existing candidates are never overwritten');
const archive = path.join(envelope, 'resources/app.asar');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const cataloguePath = path.join(root, 'shared/host-ui-en.json');
const catalogueHash = fs.existsSync(cataloguePath) ? hash(cataloguePath) : null;
function verifyCatalogueSnapshot() { if (catalogueHash && hash(cataloguePath) !== catalogueHash) throw Error('Localization catalogue changed during the build. Freeze the translation worker and rebuild.'); }
function verifyEnvelope() {
  if (hash(archive) !== baseline.archiveSha256) throw Error('Baseline ASAR changed. Reconcile the newer candidate first.');
  if (hash(path.join(envelope, 'AI Education Manager Console.exe')) !== baseline.wrapperExecutableSha256) throw Error('Baseline executable changed');
  for (const member of asar.listPackage(archive).map(name => name.slice(1))) {
    const stat = asar.statFile(archive, member);
    if (stat.files || !stat.unpacked) continue;
    const actual = crypto.createHash('sha256').update(asar.extractFile(archive, member)).digest('hex');
    if (stat.integrity?.algorithm !== 'SHA256' || stat.integrity.hash !== actual) throw Error(`Baseline unpacked resource changed: ${member}`);
  }
}
verifyEnvelope();
execFileSync(process.execPath, [require.resolve('typescript/bin/tsc'), '--noEmit', '--pretty', 'false'], { cwd: root, stdio: 'inherit', windowsHide: true });
execFileSync(process.execPath, [path.join(path.dirname(require.resolve('vite/package.json')), 'bin/vite.js'), 'build'], { cwd: root, stdio: 'inherit', windowsHide: true, env: { ...process.env, EDU_WINDOWS_CANDIDATE_VERSION_CODE: versionCode, EDU_WINDOWS_CANDIDATE_TAG: label } });
verifyCatalogueSnapshot();
const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'education-english-build-'));
asar.extractAll(archive, stage);
const oldDist = path.resolve(stage, 'dist');
if (path.dirname(oldDist) !== path.resolve(stage)) throw Error('Unsafe build staging path');
fs.rmSync(oldDist, { recursive: true, force: true });
for (const folder of ['electron', 'shared', 'cloud-report-service', 'dist']) {
  fs.cpSync(path.join(root, folder), path.join(stage, folder), { recursive: true });
}
const oldPackage = JSON.parse(fs.readFileSync(path.join(stage, 'package.json')));
oldPackage.version = require('../package.json').version;
const git = (...command) => execFileSync('git', command, { cwd: root, encoding: 'utf8', windowsHide: true }).trim();
const sourceFiles = [];
for (const folder of ['src', 'electron', 'shared', 'public', 'cloud-report-service']) {
  for (const name of fs.readdirSync(path.join(root, folder), { recursive: true })) {
    const file = path.join(root, folder, name);
    if (fs.statSync(file).isFile()) sourceFiles.push([`${folder}/${name}`.replaceAll('\\', '/'), hash(file)]);
  }
}
sourceFiles.sort((a, b) => a[0].localeCompare(b[0], 'en'));
const sourceDigest = crypto.createHash('sha256').update(JSON.stringify(sourceFiles)).digest('hex');
const buildInputs = ['package.json', 'pnpm-lock.yaml', 'tsconfig.json', 'vite.config.ts', 'index.html', 'scripts/build-english-host-candidate.cjs']
  .map(name => [name, hash(path.join(root, name))]);
oldPackage.hostCandidate = { label, defaultUiLocale, baselineAsarSha256: baseline.archiveSha256, sourceCommit: git('rev-parse', 'HEAD'), sourceDigest };
fs.writeFileSync(path.join(stage, 'package.json'), JSON.stringify(oldPackage, null, 2));
fs.mkdirSync(output, { recursive: true });
fs.cpSync(envelope, output, { recursive: true, filter: file => file !== archive && !file.startsWith(archive + '.unpacked') && isWindowsRuntimeMember(path.relative(envelope,file)) });
const next = path.join(output, 'resources/app.asar');
const unpacked = asar.listPackage(archive).map(n => n.slice(1)).filter(n => !asar.statFile(archive, n).files && asar.statFile(archive, n).unpacked).map(n => path.basename(n));
(async () => {
  await asar.createPackageWithOptions(stage, next, { unpack: `{${unpacked.join(',')}}` });
  const members = asar.listPackage(next).map(n => n.slice(1));
  // Every maintained runtime file must be exactly represented in the new ASAR.
  for (const folder of ['electron', 'shared', 'cloud-report-service', 'dist']) {
    for (const name of fs.readdirSync(path.join(root, folder), { recursive: true })) {
      const file = path.join(root, folder, name);
      if (!fs.statSync(file).isFile()) continue;
      const relative = `${folder}/${name}`.replaceAll('\\', '/');
      const member = members.find(m => m.replaceAll('\\', '/') === relative);
      if (!member || !asar.extractFile(next, member).equals(fs.readFileSync(file))) throw Error(`Packaged source mismatch: ${relative}`);
    }
  }
  verifyEnvelope();
  verifyCatalogueSnapshot();
  const audit = { ...oldPackage.hostCandidate, archiveSha256: hash(next), executable: path.join(output, 'AI Education Manager Console.exe'),
    buildType: 'local-unpacked-candidate', baselineEnvelopeVerified: true, sourceDirty: Boolean(git('status', '--porcelain')), sourceFiles,
    fullHostEnglish, localizationAudit, buildInputs, buildEnvironment: { node: process.version, platform: process.platform, arch: process.arch,
      vite: require('vite/package.json').version, typescript: require('typescript/package.json').version } };
  fs.writeFileSync(path.join(output, 'english-host-build.json'), JSON.stringify(audit, null, 2));
  console.log(JSON.stringify({ executable: audit.executable, archiveSha256: audit.archiveSha256, sourceDigest }));
})().catch(error => { console.error(error); process.exitCode = 1; });
