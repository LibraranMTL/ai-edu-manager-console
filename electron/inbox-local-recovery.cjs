'use strict';
const crypto = require('node:crypto');
const identify = stat => [stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join(':');
function failureKind(error) {
  if (error.code === 'source_changed' || /来源文件已变化，请重新扫描|来源版本已变化，未投递旧建议/.test(error.message || '')) return 'source';
  if (['empty_source', 'ocr_failed', 'extraction_failed', 'extraction_timeout'].includes(error.code)
    || /未提取到正文，原文保留且不结算为已消化/.test(error.message || '')) return 'extraction';
  return '';
}
function createLocalRecovery(h) {
  const safe = item => item && !item.manualLocked && !item.receipt && !item.operationId
    && ['pending', 'retry', 'review'].includes(item.status) && (!item.execution || item.execution.stage === 'host_committed');
  async function park(item, error) {
    const kind = failureKind(error);
    if (!kind || !safe(item)) return null;
    return h.save({ ...item, status: 'review', nextRetryAt: '', reasonCode: kind === 'source' ? 'source_changed' : 'extraction_incomplete',
      localRecovery: { kind, code: error.code || (kind === 'source' ? 'source_changed' : 'empty_source'),
        identity: item.identity, extractor: h.extractorVersion, at: h.iso(), nextProbeAt: '', previousReasonCode: item.reasonCode || '' },
      message: error.message.replace(/^本地投递等待恢复：/, '') });
  }
  async function probe(item, source) {
    const wait = item.localRecovery;
    if (!wait || !safe(item) || wait.nextProbeAt && Date.parse(wait.nextProbeAt) > h.now()) return item;
    const resolved = await h.resolve(item, source);
    const currentIdentity = identify(resolved.stat);
    if (h.stableAgeMs > 0 && h.now() - resolved.stat.mtimeMs < h.stableAgeMs) return item;
    if (wait.kind === 'extraction' && currentIdentity === wait.identity && wait.extractor === h.extractorVersion) return item;
    const fingerprint = await h.hash(resolved.path);
    // Re-check the source and authority after hashing, before changing any state.
    if (identify((await h.resolve(item, source)).stat) !== currentIdentity || !h.allowed(item, source)) return item;
    if (fingerprint.sha256 === item.fingerprint?.sha256 && fingerprint.size === item.fingerprint.size) {
      if (item.snapshotPath && (await h.hash(item.snapshotPath)).sha256 !== fingerprint.sha256) throw Error('快照校验失败');
      if (wait.kind === 'extraction' && wait.extractor === h.extractorVersion) {
        // Metadata alone cannot fix an empty OCR result. Remember it once.
        return h.save({ ...item, identity: currentIdentity, localRecovery: { ...wait, identity: currentIdentity } });
      }
      return h.save({ ...item, identity: currentIdentity, localRecovery: null, nextRetryAt: '', status: 'pending',
        reasonCode: wait.previousReasonCode || '', originalMissing: false,
        localRecoveryHistory: [...item.localRecoveryHistory || [], { ...wait, at: h.iso(), action: 'same_content_verified' }].slice(-20) });
    }
    const id = crypto.createHash('sha256').update(JSON.stringify([source.id, item.locator, currentIdentity])).digest('hex');
    let successor = h.get(id);
    if (!successor) {
      const unassigned = !source.studentId && !source.target && !(source.automatic && source.autoAttributeShared);
      successor = { id, sourceId: source.id, sourceRevision: source.revision, sourceType: source.type,
        locator: item.locator, name: item.name, size: resolved.stat.size, identity: currentIdentity,
        modifiedAt: new Date(resolved.stat.mtimeMs).toISOString(), studentId: source.studentId || '', revision: 1,
        createdAt: h.iso(), status: unassigned ? 'review' : 'pending', supported: true,
        ownershipBasis: source.ownershipBasis || 'legacy_scope', automationEligible: true,
        manualLocked: false, attempts: 0, supersedes: item.id };
      if (resolved.stat.size > h.maxBytes || !h.allowed(item, source)) return item;
      await h.save(successor);
    }
    if (successor.sourceId !== source.id || successor.locator !== item.locator || successor.identity !== currentIdentity) throw Error('资料或来源版本已变化');
    // Old execution, budgets and suggestions are retained on the old record.
    // Never copy them onto changed contents or mark the new record delivered.
    return h.save({ ...item, status: 'ignored', nextRetryAt: '', localRecovery: null, supersededBy: id,
      automationDisposition: 'superseded', lastDecision: { action: 'source_version_superseded', at: h.iso(), successorId: id },
      message: '来源内容已变化，新版本单独处理；旧建议、执行证据和原件保留。' });
  }
  return { safe, park, probe };
}
module.exports = { failureKind, createLocalRecovery };
