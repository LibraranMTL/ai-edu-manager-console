'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { realDirectory } = require('./download-inbox.cjs');

async function readRecords(file, field, assertFile) {
  assertFile(file);
  try {
    const value = JSON.parse(await fs.readFile(file, 'utf8'));
    return Array.isArray(value?.[field]) ? value[field] : [];
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function conversationDiscovery({ studentId, indexFile, deliveryFile, assetsDir, assertFile }) {
  const [imports, deliveries] = await Promise.all([
    readRecords(indexFile, 'imports', assertFile),
    readRecords(deliveryFile, 'deliveries', assertFile),
  ]);
  const deliveredAssets = new Set(deliveries.filter(row => row.sourceScopeId === studentId).map(row => row.assetId));
  const deliveredHashes = new Set(deliveries.map(row => row.contentHash).filter(Boolean));
  return imports.map(entry => ({
    ...entry,
    sourceScopeType: 'student',
    sourceScopeId: studentId,
    alreadyDelivered: deliveredAssets.has(entry.assetId) || Boolean(entry.hash && deliveredHashes.has(entry.hash)),
    async resolveForDiscovery() {
      if (typeof entry.assetId !== 'string' || !/^[a-z0-9_-]+$/i.test(entry.assetId) || entry.lifecycleStatus === 'trashed') return null;
      const metadata = path.join(assetsDir, entry.assetId + '.json');
      assertFile(metadata);
      try {
        const asset = JSON.parse(await fs.readFile(metadata, 'utf8'));
        if (!asset?.storedPath) return null;
        const file = asset.storedPath;
        const stat = await fs.lstat(file);
        if (!stat.isFile() || stat.isSymbolicLink()) throw Error('会话资料不是普通文件');
        await realDirectory(path.dirname(file));
        return { path: file, stat };
      } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
      }
    },
  }));
}

module.exports = { conversationDiscovery };
