'use strict';

// MCP lets the desktop client call the host. It does not establish a host-to-
// client task execution contract; these entries remain manual handoff targets.
const EXECUTORS = Object.freeze({
  doubao: Object.freeze({ label: '豆包工作', website: 'https://www.doubao.com/work' }),
  dumate: Object.freeze({ label: '百度搭子', website: 'https://dumate.baidu.com/app' }),
  qwenwork: Object.freeze({ label: '千问工作', website: 'https://qwenwork.cn/' }),
  kimiwork: Object.freeze({ label: 'Kimi Work', website: 'https://www.kimi.com/products/kimi-work' }),
});

function connectorState(snapshot, id) {
  if (!snapshot) return 'unavailable';
  const connections = (snapshot.connections || []).filter(item => item.hostType === id);
  const active = connections.some(item => item.status === 'active');
  if (snapshot.policy?.paused || snapshot.policy?.status !== 'active') return 'disabled';
  return active ? 'active' : connections.length ? connections[connections.length - 1].status : 'unconfigured';
}

module.exports = { EXECUTORS, connectorState };
