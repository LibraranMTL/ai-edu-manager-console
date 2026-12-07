'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { validateReleaseEvidence } = require('./agent-0228-evidence.cjs');

function gateError(code, detail) {
  const error = new Error(`${code}${detail ? `:${detail}` : ''}`);
  error.code = code;
  return error;
}

function assertFormalRuntimeAccepted({ runtimeAsarSha256, acceptanceIndexPath }) {
  const runtimeHash = String(runtimeAsarSha256 || '').toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(runtimeHash)) throw gateError('WINDOWS_FORMAL_RUNTIME_HASH_INVALID');
  const indexPath = path.resolve(String(acceptanceIndexPath || ''));
  if (!acceptanceIndexPath || !fs.existsSync(indexPath)) throw gateError('WINDOWS_FORMAL_ACCEPTANCE_INDEX_MISSING');
  let report;
  try {
    report = JSON.parse(fs.readFileSync(indexPath, 'utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    throw gateError('WINDOWS_FORMAL_ACCEPTANCE_INDEX_INVALID', error.message);
  }
  if (report.schema === 'edu.windows.0246.release-acceptance.v1') {
    return assertWindows0246Accepted(report, indexPath, runtimeHash);
  }
  const evidenceRoot = path.dirname(indexPath);
  const validation = validateReleaseEvidence(report, evidenceRoot, { stage: 'release' });
  if (!validation.passed) throw gateError('WINDOWS_FORMAL_ACCEPTANCE_FAILED', validation.failures.join(','));
  const acceptedHash = String(report?.sourceProvenance?.runtimeAsarHash || '').toLowerCase();
  if (runtimeHash !== acceptedHash) {
    throw gateError('WINDOWS_FORMAL_RUNTIME_NOT_ACCEPTED', `formal=${runtimeHash},accepted=${acceptedHash}`);
  }
  return { acceptedRuntimeAsarSha256: acceptedHash, acceptanceIndexPath: indexPath };
}

function assertWindows0246Accepted(report, indexPath, runtimeHash) {
  const root = path.dirname(indexPath);
  const readEvidence = (kind) => {
    const artifact = report.evidence?.[kind];
    if (!artifact?.path || !/^[a-f0-9]{64}$/i.test(artifact.sha256 || '')) throw gateError('WINDOWS_0246_EVIDENCE_MISSING', kind);
    const file = path.resolve(root, artifact.path);
    const relative = path.relative(root, file);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw gateError('WINDOWS_0246_EVIDENCE_OUT_OF_SCOPE', kind);
    if (fs.lstatSync(file).isSymbolicLink()) throw gateError('WINDOWS_0246_EVIDENCE_SYMLINK', kind);
    const realRelative = path.relative(fs.realpathSync(root), fs.realpathSync(file));
    if (realRelative.startsWith('..') || path.isAbsolute(realRelative)) throw gateError('WINDOWS_0246_EVIDENCE_OUT_OF_SCOPE', kind);
    const bytes = fs.readFileSync(file);
    if (crypto.createHash('sha256').update(bytes).digest('hex') !== artifact.sha256.toLowerCase()) throw gateError('WINDOWS_0246_EVIDENCE_HASH_MISMATCH', kind);
    return JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
  };
  if (report.version !== '0.24.6' || report.runtimeAsarSha256 !== runtimeHash) throw gateError('WINDOWS_FORMAL_RUNTIME_NOT_ACCEPTED');
  const build = readEvidence('build'), ui = readEvidence('ui'), upgrade = readEvidence('upgrade'), inbox = readEvidence('inbox'), pkg = readEvidence('package'), install = readEvidence('installerTest');
  if (!build.fullHostEnglish || build.sourceDirty || build.archiveSha256 !== runtimeHash || build.localizationAudit?.errors?.length) throw gateError('WINDOWS_0246_BUILD_NOT_ACCEPTED');
  if (!ui.accepted || ui.archiveSha256 !== runtimeHash || ui.errors?.length || ui.uiLabelFailures?.length || ui.steps?.length < 80) throw gateError('WINDOWS_0246_UI_NOT_ACCEPTED');
  if (!upgrade.ok || upgrade.steps?.[0]?.version !== '0.24.5' || upgrade.steps?.[1]?.version !== '0.24.6' || !upgrade.steps?.[1]?.registrationIdPreserved || upgrade.steps?.[1]?.replaySkipped !== 1) throw gateError('WINDOWS_0246_UPGRADE_NOT_ACCEPTED');
  if (inbox.mode !== 'samples' || !Array.isArray(inbox.steps) || inbox.steps.length < 2 || inbox.steps.some(step => step.preview?.some(item => item.actions?.length || item.before !== 'execution_unknown'))) throw gateError('WINDOWS_0246_INBOX_NOT_ACCEPTED');
  if (pkg.schema !== 'edu.windows.0246.package.v1' || pkg.version !== '0.24.6' || pkg.runtimeAsarSha256 !== runtimeHash || !pkg.installerPayload?.exactRuntimePayloadMatch || !pkg.portablePayload?.exactRuntimePayloadMatch) throw gateError('WINDOWS_0246_PACKAGE_NOT_ACCEPTED');
  if (path.resolve(ui.candidate) !== path.resolve(pkg.runtime) || pkg.sourceCommit !== build.sourceCommit) throw gateError('WINDOWS_0246_SOURCE_MISMATCH');
  for (const kind of ['installer', 'portable', 'zip']) {
    const artifact = pkg.artifacts?.[kind];
    if (!artifact?.path || !fs.existsSync(artifact.path) || fs.statSync(artifact.path).size !== artifact.bytes || crypto.createHash('sha256').update(fs.readFileSync(artifact.path)).digest('hex') !== artifact.sha256) throw gateError('WINDOWS_0246_PACKAGE_HASH_MISMATCH', kind);
  }
  if (install.schema !== 'edu.windows.0246.installer-test.v1' || install.installerSha256 !== pkg.artifacts.installer.sha256 || install.installed !== true || install.upgraded !== true || install.oldVersion !== '0.24.5' || install.newVersion !== '0.24.6' || install.runtimeAsarSha256 !== runtimeHash || install.uninstallExitCode !== 0 || install.cleanup !== 'registry-and-shortcuts-restored' || install.existingInstallationPreserved !== true) throw gateError('WINDOWS_0246_INSTALLER_NOT_ACCEPTED');
  return { acceptedRuntimeAsarSha256: runtimeHash, acceptanceIndexPath: indexPath };
}

module.exports = { assertFormalRuntimeAccepted };
