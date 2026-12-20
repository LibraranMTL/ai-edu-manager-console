'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EXECUTORS, connectorState } = require('../electron/desktop-connector-executors.cjs');
const registry = require('../electron/ai-executor-registry.cjs');
const { normalizeGlobal, globalDefaults } = require('../electron/agent-control-plane.cjs');
const channel = require('../electron/agent-task-channel.cjs');

test('desktop connectors have unique manual task channels and cannot enter automatic routes through MCP', () => {
  const list = registry.executorRegistry();
  const old = { ...globalDefaults('llm-api'), enabled: true, providerModes: { codex: 'disabled' } };
  const global = normalizeGlobal(old, list);
  for (const [id, spec] of Object.entries(EXECUTORS)) {
    assert.equal(list.filter(p => p.id === id).length, 1);
    const item = list.find(p => p.id === id);
    assert.equal(item.label, spec.label);
    assert.equal(item.handoff, true);
    assert.deepEqual(item.automaticProfiles, []);
    assert.equal(global.providerModes[id], 'manual_only');
    assert.equal(channel.agentTaskChannel('D:/synthetic', id).agentId, id);
    assert.equal(channel.handoffAgentCapabilities()[id].automatic, false);
    for (const profile of Object.keys(registry.PROFILES)) {
      assert.ok(!registry.routeProviders({ ...global, providerModes: { ...global.providerModes, [id]: 'automatic_preferred' }, providerProfiles: { ...global.providerProfiles, [id]: [profile] } }, profile, list).includes(id));
    }
  }
  assert.equal(global.providerModes.codex, 'disabled');
  assert.deepEqual(global.order, old.order);
});

test('MCP status reflects host policy and revocation without executing a task', () => {
  for (const id of Object.keys(EXECUTORS)) {
    const snapshot = { policy: { status: 'active', paused: false }, connections: [{ hostType: id, status: 'revoked' }, { hostType: id, status: 'active' }] };
    assert.equal(connectorState(snapshot, id), 'active');
    snapshot.connections[1].status = 'revoked';
    assert.equal(connectorState(snapshot, id), 'revoked');
    snapshot.policy.paused = true;
    assert.equal(connectorState(snapshot, id), 'disabled');
  }
  assert.equal(connectorState(null, 'doubao'), 'unavailable');
  assert.equal(connectorState({ policy: { status: 'active' }, connections: [] }, 'doubao'), 'unconfigured');
});
