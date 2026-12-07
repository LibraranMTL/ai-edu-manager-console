'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { writeJsonAtomic } = require('../electron/project-materials.cjs');

test('atomic registry replacement survives transient denial and preserves original on persistent denial', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'edu-registry-lock-'));
  const file = path.join(dir, 'registry.json');
  const originalRename = fs.rename;
  t.after(async () => { fs.rename = originalRename; await fs.rm(dir, { recursive: true, force: true }); });
  await fs.writeFile(file, JSON.stringify({ revision: 1 }));
  let calls = 0;
  fs.rename = async (...args) => {
    if (++calls <= 4) throw Object.assign(Error('busy'), { code: 'EPERM' });
    return originalRename(...args);
  };
  await writeJsonAtomic(file, { revision: 2 });
  assert.equal(calls, 5);
  assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')), { revision: 2 });
  fs.rename = async () => { throw Object.assign(Error('still busy'), { code: 'EBUSY' }); };
  await assert.rejects(writeJsonAtomic(file, { revision: 3 }), { code: 'EBUSY' });
  assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')), { revision: 2 });
  assert.deepEqual(await fs.readdir(dir), ['registry.json']);
});
