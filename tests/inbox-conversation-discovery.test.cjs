'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { conversationDiscovery } = require('../electron/inbox-conversation-discovery.cjs');

test('discovery handles delivered, replaced, removed and trashed conversation assets', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'edu-discovery-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const indexFile = path.join(dir, 'index.json');
  const deliveryFile = path.join(dir, 'deliveries.json');
  const file = path.join(dir, 'a.md');
  const write = (filePath, value) => fs.writeFile(filePath, JSON.stringify(value));
  await write(deliveryFile, { deliveries: [
    { assetId: 'b', sourceScopeId: 'other' },
    { assetId: 'c', sourceScopeId: 'student-a' },
    { assetId: 'd', contentHash: 'old-content' },
  ] });
  await write(indexFile, { imports: [
    { assetId: 'a', hash: 'current' }, { assetId: 'b' }, { assetId: 'c' },
    { assetId: 'e', hash: 'old-content' }, { assetId: 'f', lifecycleStatus: 'trashed' },
    { assetId: '../unsafe' },
  ] });
  await write(path.join(dir, 'a.json'), { storedPath: file });
  await fs.writeFile(file, 'new material');
  const scan = () => conversationDiscovery({ studentId: 'student-a', assetsDir: dir, indexFile, deliveryFile, assertFile: () => {} });
  const rows = await scan();
  assert.deepEqual(rows.map(row => row.alreadyDelivered), [false, false, true, true, false, false]);
  assert.equal(rows[0].sourceScopeId, 'student-a');
  assert.equal((await rows[0].resolveForDiscovery()).stat.size, 12);
  for (const row of [rows[1], rows[4], rows[5]]) assert.equal(await row.resolveForDiscovery(), null);
  await fs.unlink(file);
  assert.equal(await rows[0].resolveForDiscovery(), null);
  await write(indexFile, { imports: [{ assetId: 'a', lifecycleStatus: 'trashed' }] });
  assert.equal(await (await scan())[0].resolveForDiscovery(), null);
});
