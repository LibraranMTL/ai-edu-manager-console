'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createRequire } = require('node:module');
const { spawnSync } = require('node:child_process');
const ts = require('typescript');
const builderRequire = createRequire(require.resolve('electron-builder'));
const asar = createRequire(builderRequire.resolve('app-builder-lib'))('@electron/asar');

const root = path.resolve(__dirname, '..');
const stage = path.join(process.env.LOCALAPPDATA, 'AI-Education-Manager/recovery-stage/r8-teacher-r8-four-source');
const unpacked = path.join(stage, 'wrapper');
const archive = path.join(unpacked, 'resources/app.asar');
const baseline = path.join(stage, 'r7-app.asar');
const expected = 'b01e4d27920194cd347edcc732f8cc2cda27f183b2ed529d1ed8b1fcf1284b67';
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const output = 'D:/AI-Education-Manager/acceptance/inbox-four-source-20261205';
const name = 'AI-edu-manager-console-Windows-0.24.6-r8-teacher-r8-four-source.exe';

function declaration(source, name) {
  const ast = ts.createSourceFile('engine.cjs', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const matches = [];
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) matches.push(node);
    ts.forEachChild(node, visit);
  }
  visit(ast);
  if (matches.length !== 1) throw Error(`Expected one declaration of ${name}`);
  return [matches[0].getStart(ast), matches[0].end];
}

function editDeclaration(source, name, transform) {
  const [start, end] = declaration(source, name);
  return source.slice(0, start) + transform(source.slice(start, end)) + source.slice(end);
}

function replace(source, from, to) {
  if (source.split(from).length !== 2) throw Error(`Package patch anchor is not unique: ${from}`);
  return source.replace(from, () => to);
}

async function main() {
  if (!fs.existsSync(baseline)) {
    if (hash(archive) !== expected) throw Error('Extract the verified r7 portable package into the wrapper directory first');
    fs.copyFileSync(archive, baseline);
  }
  if (hash(baseline) !== expected) throw Error('r7 archive hash mismatch');
  const app = path.join(stage, 'app');
  // Unpacked entries remain alongside the original archive.
  if (!fs.existsSync(baseline + '.unpacked')) fs.cpSync(archive + '.unpacked', baseline + '.unpacked', { recursive: true });
  asar.extractAll(baseline, app);
  const engine = path.join(app, 'electron/smart-inbox.cjs');
  const source = fs.readFileSync(path.join(root, 'electron/smart-inbox.cjs'), 'utf8');
  let packaged = fs.readFileSync(engine, 'utf8');
  const [syncStart, syncEnd] = declaration(source, 'syncConversationRouting');
  packaged = editDeclaration(packaged, 'syncConversationRouting', () => source.slice(syncStart, syncEnd));
  packaged = editDeclaration(packaged, 'updateSource', value => replace(value,
    'managedRouting:Boolean(input.managedRouting??old?.managedRouting),',
    'managedRouting:Boolean(input.managedRouting??old?.managedRouting),...(trusted&&input.shareAutomationInitialized?{shareAutomationInitialized:true}:{}),'));
  packaged = editDeclaration(packaged, 'analyzeItem', value => {
    value = replace(value, '{localOnly=false,onAgentUsed}={}', '{localOnly=false,onAgentUsed,verifiedOnly=false}={}');
    return replace(value, 'let modelDecision=false;', 'if(verifiedOnly&&!decision)return{...item,textBytes};let modelDecision=false;');
  });
  const [reviewStart, reviewEnd] = declaration(source, 'resumeVerifiedSourceReviews');
  const [tickStart] = declaration(packaged, 'tick');
  packaged = packaged.slice(0, tickStart) + 'const verifiedReviewChecks=new Map();\n'
    + source.slice(reviewStart, reviewEnd) + '\n' + packaged.slice(tickStart);
  packaged = editDeclaration(packaged, 'tick', value =>
    replace(value, 'await cleanup.recheck();', 'await cleanup.recheck();await resumeVerifiedSourceReviews();'));
  fs.writeFileSync(engine, packaged);
  const checked = spawnSync(process.execPath, ['--check', engine], { stdio: 'inherit' });
  if (checked.status !== 0) throw Error('Packaged syntax check failed');
  if (process.argv.includes('--prepare-only')) return;
  const files = file => asar.listPackage(file).map(p => p.slice(1))
    .filter(p => !asar.statFile(file, p).files);
  const before = files(baseline);
  const unpackedFiles = before.filter(p => asar.statFile(baseline, p).unpacked);
  const unpackedNames = unpackedFiles.map(p => path.basename(p));
  const unpackedDir = archive + '.unpacked';
  // Keep any prior scratch build intact and generate the sidecar from the
  // verified archive's exact unpack list.
  if (fs.existsSync(unpackedDir)) fs.renameSync(unpackedDir, path.join(stage, `previous-unpacked-${Date.now()}`));
  await asar.createPackageWithOptions(app, archive, { unpack: `{${unpackedNames.join(',')}}` });
  const after = new Set(files(archive));
  if (before.length !== after.size) throw Error('Package member count changed');
  const changed = before.filter(p => {
    if (!after.has(p)) throw Error(`Missing package member: ${p}`);
    if (Boolean(asar.statFile(baseline, p).unpacked) !== Boolean(asar.statFile(archive, p).unpacked)) throw Error(`Unpacked status changed: ${p}`);
    return !asar.extractFile(baseline, p).equals(asar.extractFile(archive, p));
  }).map(p => p.replaceAll('\\', '/'));
  if (changed.length !== 1 || changed[0] !== 'electron/smart-inbox.cjs') throw Error(`Unexpected package differences: ${changed}`);

  fs.mkdirSync(output, { recursive: true });
  process.env.CSC_IDENTITY_AUTO_DISCOVERY = 'false';
  const manifest = JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8'));
  const { build, Platform, Arch } = require('electron-builder');
  await build({
    projectDir: app, prepackaged: unpacked, targets: Platform.WINDOWS.createTarget(['portable'], Arch.x64),
    config: { appId: 'com.robogala.education.manager', productName: 'AI Education Manager Console',
      electronVersion: require('electron/package.json').version, artifactName: name,
      directories: { output }, win: { signAndEditExecutable: false, icon: path.join(root, 'public/brand/robogala.ico') },
      extraMetadata: { version: manifest.version } },
  });
  const artifact = path.join(output, name);
  fs.writeFileSync(path.join(output, 'build-audit.json'), JSON.stringify({
    artifact, sha256: hash(artifact), asarSHA256: hash(archive), baselineSHA256: expected, changed,
  }, null, 2));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
