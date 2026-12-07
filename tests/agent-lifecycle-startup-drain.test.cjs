'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const test = require('node:test');
const { setImmediate: yieldTurn } = require('node:timers/promises');
const { createAgentMemoryStore } = require('../electron/agent-memory-v1.cjs');

function temporaryDirectory(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-lifecycle-startup-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

test('asynchronous index finds a legacy continuation and keeps subsequent writes current', async t => {
  const root = temporaryDirectory(t);
  const seed = createAgentMemoryStore({ rootDir: root });
  const prefix = 'lifecycle:codex:native:epoch:continuation:';
  const capture = { studentId: 's1', agentId: 'codex', origin: 'authorized_agent' };
  seed.startSession({ ...capture, idempotencyKey: prefix + 'a', sessionId: 'legacy' });
  for (let i = 0; i < 125; i++) {
    const sessionId = `old-${i}`;
    seed.startCapturedSession({ ...capture, sessionId, idempotencyKey: `lifecycle:codex:${sessionId}:epoch` });
    seed.finalizeSession({ ...capture, sessionId, status: 'completed' });
  }
  const store = createAgentMemoryStore({ rootDir: root });
  assert.equal(store.findActiveLifecycleContinuation('s1', 'codex', prefix), undefined);
  const initializing = store.prepareLifecycleIndex('s1');
  assert.equal(store.prepareLifecycleIndex('s1'), initializing);
  store.startCapturedSession({ ...capture, sessionId: 'during-scan', idempotencyKey: prefix + 'b' });
  await initializing;
  assert.deepEqual(store.activeLifecycleMetadata('s1').map(x => x.sessionId).sort(), ['during-scan', 'legacy']);
  store.finalizeSession({ ...capture, sessionId: 'during-scan', status: 'completed' });
  assert.equal(store.findActiveLifecycleContinuation('s1', 'codex', prefix).sessionId, 'legacy');
  store.finalizeSession({ ...capture, sessionId: 'legacy', status: 'cancelled' });
  assert.equal(store.deleteEmptySessions({ studentId: 's1', sessionId: 'legacy' }).deleted, 1);
  assert.equal(store.findActiveLifecycleContinuation('s1', 'codex', prefix), null);
});

test('startup scans in bounded slices while a task receipt can settle between events', async t => {
  const root = temporaryDirectory(t);
  const main = fs.readFileSync(path.join(__dirname, '../electron/main.cjs'), 'utf8');
  const declaration = name => {
    const start = main.indexOf(`async function ${name}(`);
    assert.ok(start >= 0);
    return main.slice(start, main.indexOf('\n}', start) + 2);
  };
  for (let i = 0; i < 25; i++) fs.writeFileSync(path.join(root, `${String(i).padStart(2, '0')}.json`), JSON.stringify({ i }));
  const commits = [];
  let stale = 0;
  let receiptLandedAt = -1;
  const controller = new AbortController();
  const vm = require('node:vm');
  const scope = vm.createContext({ fs, path, setImmediate,
    projectArchiveRuntime: { status: () => ({ ready: true }) }, agentLifecycleQueueDir: () => root,
    safeReadJson: () => ({}), activeAgentKnowledgeDescriptorPath: () => '',
    notifyAgentLifecycleChanges() {}, finalizeStaleLifecycleSessions: () => { stale++; },
    commitAgentLifecycleQueueEvent: (file, envelope, result) => {
      commits.push(envelope.i);
      if (commits.length === 1) void yieldTurn().then(() => { receiptLandedAt = commits.length; });
      if (envelope.i === 2) { result.deferred++; return; }
      fs.unlinkSync(file);
      result.processed++;
    },
  });
  vm.runInContext(declaration('drainAgentLifecycleQueueInBackground'), scope);
  const first = await scope.drainAgentLifecycleQueueInBackground('', controller.signal);
  assert.equal(receiptLandedAt, 1);
  assert.equal(first.processed, 11);
  assert.equal(first.deferred, 1);
  assert.equal(first.cursor, '11.json');
  assert.equal(stale, 0);
  const next = await scope.drainAgentLifecycleQueueInBackground(first.cursor, controller.signal);
  assert.equal(next.cursor, '23.json');
  assert.equal(next.processed, 12);
  assert.ok(fs.existsSync(path.join(root, '02.json')));
  controller.abort();
  assert.equal((await scope.drainAgentLifecycleQueueInBackground(next.cursor, controller.signal)).processed, 0);
  assert.ok(fs.existsSync(path.join(root, '24.json')));
});
