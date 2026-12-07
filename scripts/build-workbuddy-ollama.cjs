'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createRequire } = require('node:module');
const { execFileSync } = require('node:child_process');
const { build, Platform, Arch } = require('electron-builder');
const ts = require('typescript');
const moduleRequire = createRequire(require.resolve('electron-builder'));
const asar = createRequire(moduleRequire.resolve('app-builder-lib'))('@electron/asar');

const root = path.resolve(__dirname, '..');
const previous = JSON.parse(fs.readFileSync('D:/AI-Education-Manager/acceptance/workbuddy-cli-discovery-20261206/stage.json', 'utf8'));
const baseline = path.join(previous.stage, 'verified');
const baselineArchive = path.join(baseline, 'resources/app.asar');
const expected = 'f6dac36958989eeebd00779af22d6f10e832f0129a884af01dd31da709b9a784';
const output = 'D:/AI-Education-Manager/acceptance/workbuddy-ollama-20261206';
const artifactName = 'AI-edu-manager-console-Windows-0.24.6-r8-teacher-r11-workbuddy-ollama.exe';
const changes = new Map([
  ['electron/workbuddy-controlled.cjs', 'runFixedWorkBuddy'],
  ['electron/smart-inbox-agent.cjs', 'invoke'],
  ['electron/main.cjs', 'classificationAdapter'],
]);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function declaration(source, name) {
  const ast = ts.createSourceFile('runtime.cjs', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const matches = []; function visit(n) { if (ts.isFunctionDeclaration(n) && n.name?.text === name) matches.push(n); ts.forEachChild(n, visit); } visit(ast);
  if (matches.length !== 1) throw Error(`Cannot unambiguously locate ${name}`);
  return [matches[0].getStart(ast), matches[0].end];
}

async function main() {
  if (hash(baselineArchive) !== expected) throw Error('r10 baseline archive hash mismatch');
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-workbuddy-recovery-'));
  const unpacked = path.join(stage, 'wrapper'), app = path.join(stage, 'app');
  fs.cpSync(baseline, unpacked, { recursive: true,
    filter: source => !source.startsWith(baselineArchive + '.unpacked') && source !== baselineArchive });
  asar.extractAll(baselineArchive, app);
  for (const [name, fn] of changes) {
    const target = path.join(app, name);
    const before = fs.readFileSync(target, 'utf8'), after = fs.readFileSync(path.join(root, name), 'utf8');
    const [oldStart, oldEnd] = declaration(before, fn), [newStart, newEnd] = declaration(after, fn);
    fs.writeFileSync(target, before.slice(0, oldStart) + after.slice(newStart, newEnd) + before.slice(oldEnd));
    execFileSync(process.execPath, ['--check', target], { stdio: 'inherit' });
  }
  const files = file => asar.listPackage(file).map(p => p.slice(1)).filter(p => !asar.statFile(file, p).files);
  const members = files(baselineArchive), archive = path.join(unpacked, 'resources/app.asar');
  const names = members.filter(p => asar.statFile(baselineArchive, p).unpacked).map(p => path.basename(p));
  await asar.createPackageWithOptions(app, archive, { unpack: `{${names.join(',')}}` });
  const afterMembers = new Set(files(archive));
  if (afterMembers.size !== members.length) throw Error('Package members changed');
  const changed = [];
  for (const member of members) {
    if (!afterMembers.has(member) || Boolean(asar.statFile(archive, member).unpacked) !== Boolean(asar.statFile(baselineArchive, member).unpacked)) {
      throw Error(`Package member changed: ${member}`);
    }
    if (!asar.extractFile(archive, member).equals(asar.extractFile(baselineArchive, member))) {
      const name = member.replaceAll('\\', '/');
      if (!changes.has(name)) throw Error(`Unrelated package member changed: ${name}`);
      changed.push(name);
    }
  }
  if (changed.length !== changes.size) throw Error('Not all intended patches made it into the archive');
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(path.join(output, 'stage.json'), JSON.stringify({ stage, resources: path.dirname(archive), asarSHA256: hash(archive), changed }, null, 2));
  if (process.argv.includes('--prepare-only')) return;
  process.env.CSC_IDENTITY_AUTO_DISCOVERY = 'false';
  await build({
    projectDir: app, prepackaged: unpacked, targets: Platform.WINDOWS.createTarget(['portable'], Arch.x64),
    config: { appId: 'com.robogala.education.manager', productName: 'AI Education Manager Console',
      electronVersion: require('electron/package.json').version, artifactName,
      directories: { output }, win: { signAndEditExecutable: false, icon: path.join(root, 'public/brand/robogala.ico') } },
  });
  const artifact = path.join(output, artifactName);
  fs.writeFileSync(path.join(output, 'build-audit.json'), JSON.stringify({
    artifact, sha256: hash(artifact), asarSHA256: hash(archive), baselineAsarSHA256: expected, changed,
  }, null, 2));
}

main().catch(error => { console.error(error); process.exitCode = 1; });
