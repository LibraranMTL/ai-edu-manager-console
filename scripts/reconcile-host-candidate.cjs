'use strict';
// Recover whitespace-only compacted CommonJS without renaming identifiers or
// adopting a stale repository module over a verified running candidate.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const esbuild = require('node:module').createRequire(require.resolve('vite/package.json'))('esbuild');
const { compactRuntimeSource } = require('./compact-windows-runtime.cjs');
const root = path.resolve(__dirname, '..');
const baseline = process.argv[2];
const expected = process.argv[3];
if (!baseline || !/^[a-f0-9]{64}$/.test(expected || '')) throw Error('Usage: node scripts/reconcile-host-candidate.cjs <runtime-root> <asar-sha256>');
const sha = content => crypto.createHash('sha256').update(content).digest('hex');
const archive = path.join(baseline, 'resources/app.asar');
if (sha(fs.readFileSync(archive)) !== expected) throw Error('Candidate archive changed');
const { createRequire } = require('node:module');
const builder = createRequire(require.resolve('electron-builder'));
const asar = createRequire(builder.resolve('app-builder-lib'))('@electron/asar');
const audit = { archiveSha256: expected, recovered: [], equivalent: [], resources: [] };
for (const raw of asar.listPackage(archive).map(n => n.slice(1))) {
  const entry = raw.replaceAll('\\', '/');
  if (asar.statFile(archive, raw).files || !/^(electron|shared|cloud-report-service)\//.test(entry)) continue;
  // Generated executable and KaTeX resources remain build outputs.
  if (entry.endsWith('.exe') || entry.startsWith('electron/practice-katex/')) { audit.resources.push(entry); continue; }
  const bytes = asar.extractFile(archive, raw);
  const target = path.join(root, entry);
  const previous = fs.existsSync(target) ? fs.readFileSync(target) : null;
  if (previous?.equals(bytes)) { audit.equivalent.push(entry); continue; }
  if (entry.endsWith('.cjs')) {
    const canonical = s => compactRuntimeSource(s, esbuild);
    if (previous && canonical(previous.toString()) === canonical(bytes.toString())) { audit.equivalent.push(entry); continue; }
    // Candidate compaction preserves all identifiers and syntax. Formatting is
    // reversible; canonical equality is checked before writing recovered code.
    const readable = esbuild.transformSync(bytes.toString(), { loader: 'js', minify: false, charset: 'utf8', legalComments: 'inline' }).code;
    if (canonical(readable) !== canonical(bytes.toString())) throw Error(`Non-reversible source recovery: ${entry}`);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, readable);
  } else {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, bytes);
  }
  audit.recovered.push({ file: entry, candidateSha256: sha(bytes), previousSha256: previous ? sha(previous) : null });
}
const dest = path.join(root, 'docs/delivery/windows-host-r22-source-reconciliation.json');
fs.writeFileSync(dest, JSON.stringify(audit, null, 2) + '\n');
console.log(JSON.stringify({ recovered: audit.recovered.map(x => x.file), equivalent: audit.equivalent.length, resources: audit.resources.length }));

