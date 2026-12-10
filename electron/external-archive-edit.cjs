'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const fail = code => Object.assign(new Error(code), { code });

const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
function resolveArchive(root, relativePath) {
  if (typeof root !== 'string' || !root || typeof relativePath !== 'string' || !relativePath || relativePath.length > 1024) throw fail('ARCHIVE_PATH_INVALID');
  const parts = relativePath.replace(/\\/g, '/').split('/');
  if (parts.length > 8 || parts.some(p => !p || p === '.' || p === '..' || p.includes(':'))) throw fail('ARCHIVE_PATH_INVALID');
  const basename = parts.at(-1).toLowerCase();
  if (!basename.endsWith('.md') || ['agent.md', 'log.md', 'soul.md', 'memory.md', 'config.md', 'settings.md'].includes(basename) || parts.some(p => ['.obsidian', '.trash'].includes(p.toLowerCase()))) throw fail('ARCHIVE_PATH_DENIED');
  let current = path.resolve(root);
  if (!fs.statSync(current).isDirectory() || fs.lstatSync(current).isSymbolicLink()) throw fail('ARCHIVE_ROOT_INVALID');
  for (const part of parts) {
    current = path.join(current, part);
    const stat = fs.lstatSync(current);
    if (stat.isSymbolicLink()) throw fail('ARCHIVE_LINK_DENIED');
  }
  if (!fs.statSync(current).isFile()) throw fail('ARCHIVE_FILE_INVALID');
  return current;
}
function readArchive(root, relativePath) {
  const file = resolveArchive(root, relativePath);
  const bytes = fs.readFileSync(file);
  if (bytes.length > 262144) throw fail('ARCHIVE_TOO_LARGE');
  return { content: bytes.toString('utf8'), sha256: sha256(bytes), bytes: bytes.length };
}
function replaceArchive({ root, relativePath, expectedSha256, content, revisionRoot, intentId }) {
  if (!/^[a-f0-9]{64}$/i.test(String(expectedSha256)) || typeof content !== 'string' || Buffer.byteLength(content, 'utf8') > 262144 || !/^agent-intent-[a-f0-9-]{36}$/.test(String(intentId))) throw fail('ARCHIVE_INPUT_INVALID');
  const target = resolveArchive(root, relativePath);
  const next = Buffer.from(content, 'utf8');
  const nextSha256 = sha256(next);
  const revisionDir = path.join(revisionRoot, intentId);
  const beforeFile = path.join(revisionDir, 'before.md');
  const metadataFile = path.join(revisionDir, 'revision.json');
  if (fs.existsSync(revisionRoot) && fs.lstatSync(revisionRoot).isSymbolicLink() || fs.existsSync(revisionDir) && fs.lstatSync(revisionDir).isSymbolicLink()) throw fail('ARCHIVE_REVISION_CONFLICT');
  for (const file of [beforeFile, metadataFile]) if (fs.existsSync(file) && fs.lstatSync(file).isSymbolicLink()) throw fail('ARCHIVE_REVISION_CONFLICT');
  const existing = fs.readFileSync(target);
  const currentSha256 = sha256(existing);
  if (fs.existsSync(metadataFile)) {
    const record = JSON.parse(fs.readFileSync(metadataFile, 'utf8'));
    if (record.path !== target || record.beforeSha256 !== expectedSha256.toLowerCase() || record.afterSha256 !== nextSha256 || !fs.existsSync(beforeFile) || sha256(fs.readFileSync(beforeFile)) !== record.beforeSha256) throw fail('ARCHIVE_REVISION_CONFLICT');
    if (currentSha256 === nextSha256) return { source: record.source, beforeSha256: record.beforeSha256, afterSha256: nextSha256, revisionId: intentId, duplicate: true };
  }
  if (currentSha256 !== expectedSha256.toLowerCase()) throw fail('ARCHIVE_VERSION_CONFLICT');
  fs.mkdirSync(revisionDir, { recursive: true });
  if (!fs.existsSync(beforeFile)) fs.writeFileSync(beforeFile, existing, { flag: 'wx' });
  else if (sha256(fs.readFileSync(beforeFile)) !== currentSha256) throw fail('ARCHIVE_REVISION_CONFLICT');
  const source = `edu://archive-revision/${encodeURIComponent(intentId)}`;
  const record = { path: target, beforeSha256: currentSha256, afterSha256: nextSha256, source, createdAt: new Date().toISOString() };
  if (!fs.existsSync(metadataFile)) fs.writeFileSync(metadataFile, JSON.stringify(record), { flag: 'wx' });
  const temp = path.join(path.dirname(target), `.${path.basename(target)}.${intentId}.tmp`);
  if (fs.existsSync(temp)) {
    if (fs.lstatSync(temp).isSymbolicLink()) throw fail('ARCHIVE_TEMP_CONFLICT');
    if (sha256(fs.readFileSync(temp)) !== nextSha256) throw fail('ARCHIVE_TEMP_CONFLICT');
  } else fs.writeFileSync(temp, next, { flag: 'wx' });
  try { fs.renameSync(temp, target); } finally { if (fs.existsSync(temp)) fs.unlinkSync(temp); }
  return { source, beforeSha256: currentSha256, afterSha256: nextSha256, revisionId: intentId, duplicate: false };
}
module.exports = { sha256, resolveArchive, readArchive, replaceArchive };
