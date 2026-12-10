'use strict';
// Stateless loopback MCP transport for clients which cannot launch a stdio server.
// Every request starts the existing authenticated stdio bridge, preserving its
// tool contract, student scope, audit trail and revocation semantics.
const { spawn } = require('node:child_process');

let active = 0;
function forwardMcpMessage(message, options) {
  if (!message || typeof message !== 'object' || Array.isArray(message)) throw Error('INVALID_MCP_MESSAGE');
  if (active >= 4) throw Error('MCP_BUSY');
  active++;
  return new Promise((resolve, reject) => {
    const child = spawn(options.executable, [options.script, options.config], {
      env: { ...process.env, ...(options.useElectronNode ? { ELECTRON_RUN_AS_NODE: '1' } : {}) },
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '', settled = false;
    const timer = setTimeout(() => finish(Error('MCP_TIMEOUT')), 125000);
    child.stderr.resume();
    function finish(error, value) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      active--;
      if (!child.killed) child.kill();
      if (error) reject(error); else resolve(value);
    }
    child.on('error', finish);
    child.stdout.on('data', bytes => {
      stdout += bytes.toString('utf8');
      if (stdout.length > 5 * 1024 * 1024) { finish(Error('MCP_RESPONSE_TOO_LARGE')); return; }
      const newline = stdout.indexOf('\n');
      if (newline < 0) return;
      try { finish(null, JSON.parse(stdout.slice(0, newline))); }
      catch { finish(Error('MCP_RESPONSE_INVALID')); }
    });
    child.on('exit', () => { if (!settled) finish(message.id === undefined ? null : Error('MCP_BRIDGE_EXITED'), null); });
    child.stdin.end(JSON.stringify(message) + '\n');
  });
}

module.exports = { forwardMcpMessage };
