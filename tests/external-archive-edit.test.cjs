'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readArchive, replaceArchive, sha256 } = require('../electron/external-archive-edit.cjs');

test('versioned archive rewrite preserves prior content and is idempotent', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-archive-edit-'));
  try {
    const root = path.join(home, 'student');
    fs.mkdirSync(root);
    fs.writeFileSync(path.join(root, 'record.md'), 'original');
    const before = readArchive(root, 'record.md');
    const args = { root, relativePath: 'record.md', expectedSha256: before.sha256, content: 'updated', revisionRoot: path.join(home, 'revisions'), intentId: 'agent-intent-11111111-1111-4111-8111-111111111111' };
    const first = replaceArchive(args);
    assert.equal(first.duplicate, false);
    assert.equal(readArchive(root, 'record.md').content, 'updated');
    assert.equal(fs.readFileSync(path.join(args.revisionRoot, args.intentId, 'before.md'), 'utf8'), 'original');
    assert.equal(replaceArchive(args).duplicate, true);
    assert.throws(() => replaceArchive({ ...args, intentId: 'agent-intent-22222222-2222-4222-8222-222222222222', content: 'stale' }), /ARCHIVE_VERSION_CONFLICT/);
    assert.equal(readArchive(root, 'record.md').sha256, sha256(Buffer.from('updated')));
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test('archive path cannot escape, follow a link, or rewrite internal files', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-archive-guard-'));
  try {
    const root = path.join(home, 'student');
    fs.mkdirSync(root);
    fs.writeFileSync(path.join(root, 'AGENT.md'), 'rules');
    fs.writeFileSync(path.join(home, 'other.md'), 'other');
    assert.throws(() => readArchive(root, '../other.md'), /ARCHIVE_PATH_INVALID/);
    assert.throws(() => readArchive(root, 'AGENT.md'), /ARCHIVE_PATH_DENIED/);
    try {
      fs.symlinkSync(path.join(home, 'other.md'), path.join(root, 'linked.md'));
      assert.throws(() => readArchive(root, 'linked.md'), /ARCHIVE_LINK_DENIED/);
    } catch (e) { if (e.code !== 'EPERM') throw e; }
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});
