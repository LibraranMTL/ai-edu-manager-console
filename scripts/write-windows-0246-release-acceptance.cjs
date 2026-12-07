'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { assertFormalRuntimeAccepted } = require('./lib/windows-formal-release-gate.cjs');
const root = path.resolve(process.argv[2] || '');
if (!process.argv[2]) throw new Error('Pass acceptance root');
const files = {
  build: 'runtime-build.json', ui: 'ui-acceptance.json', upgrade: 'upgrade-evidence.json',
  inbox: 'samples-evidence.json', package: 'formal-package/package-audit.json', installerTest: 'installer-test.json',
};
const evidence = {};
for (const [kind, relative] of Object.entries(files)) {
  const file = path.join(root, relative);
  evidence[kind] = { path: relative, sha256: crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') };
}
const build = JSON.parse(fs.readFileSync(path.join(root, files.build), 'utf8'));
const report = {
  schema: 'edu.windows.0246.release-acceptance.v1', version: '0.24.6',
  runtimeAsarSha256: build.archiveSha256, acceptedAt: new Date().toISOString(),
  evidence,
};
const output = path.join(root, 'release-acceptance.json');
fs.writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`);
assertFormalRuntimeAccepted({ runtimeAsarSha256: build.archiveSha256, acceptanceIndexPath: output });
process.stdout.write(`Windows 0.24.6 formal release evidence accepted: ${output}\n`);
