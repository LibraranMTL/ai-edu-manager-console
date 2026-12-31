'use strict';

// MCP lets the desktop client call the host. It does not establish a host-to-
// client task execution contract; these entries remain manual handoff targets.
const EXECUTORS = Object.freeze(Object.fromEntries(
  Object.entries(require('../shared/desktop-connector-tools.json')).map(([id, spec]) => [id, Object.freeze(spec)])
));

function connectorState(snapshot, id) {
  if (!snapshot) return 'unavailable';
  const connections = (snapshot.connections || []).filter(item => item.hostType === id);
  const active = connections.some(item => item.status === 'active');
  if (snapshot.policy?.paused || snapshot.policy?.status !== 'active') return 'disabled';
  return active ? 'active' : connections.length ? connections[connections.length - 1].status : 'unconfigured';
}

module.exports = { EXECUTORS, connectorState };
