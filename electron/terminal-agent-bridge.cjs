'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const descriptorName = 'session-connection.json';

function writePrivate(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = file + '.' + crypto.randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temporary, value, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    fs.renameSync(temporary, file);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

function sameScope(a, b) {
  return ['studentId', 'deviceId', 'hostId', 'dataGeneration', 'hostUrl', 'terminalMode', 'sessionToken']
    .every(key => a?.[key] === b?.[key]);
}

function sharedStudentKnowledge(result, studentId) {
  const uriPrefix = 'edu://student/' + encodeURIComponent(studentId) + '/';
  const resources = (Array.isArray(result.resources) ? result.resources : []).filter(item =>
    item?.scopeType === 'student' && item.scopeId === studentId && String(item.uri || '').startsWith(uriPrefix) &&
    (!item.studentId || item.studentId === studentId) &&
    (item.studentIds === undefined || Array.isArray(item.studentIds) && item.studentIds.every(id => id === studentId))
  ).map(({ uri, title, excerpt, modifiedAt }) => ({ uri, title, excerpt, modifiedAt }));
  return { ok: true, scope: { type: 'student', id: studentId }, count: resources.length, resources,
    ...(!resources.length && { message: '当前学生档案中没有找到可引用的资料。' }) };
}

function createTerminalAgentBridge({ root, currentScope, invoke }) {
  root = path.resolve(root);
  const credentialFile = path.join(root, 'session-credential.txt');
  const descriptorFile = path.join(root, descriptorName);
  let active;
  for (const name of [descriptorName, 'session-credential.txt', 'connection.json', 'credential.txt']) {
    try { fs.rmSync(path.join(root, name), { force: true }); } catch {}
  }

  function snapshot() {
    return { enabled: Boolean(active?.port), port: active?.port || 0, descriptorFile,
      credentialFile: active?.port ? credentialFile : '', studentId: active?.scope.studentId || '',
      queryCount: active?.queryCount || 0, lastQueryAt: active?.lastQueryAt || '', lastError: active?.lastError || '' };
  }

  function stop() {
    const grant = active;
    active = undefined;
    grant?.controller.abort();
    if (grant?.server.listening) grant.server.close();
    grant?.server.closeAllConnections();
    for (const file of [descriptorFile, credentialFile]) {
      try { fs.rmSync(file, { force: true }); } catch {}
    }
    return snapshot();
  }

  async function start(scope) {
    if (active?.port && sameScope(active.scope, scope)) return snapshot();
    stop();
    const grant = { scope: { ...scope }, token: crypto.randomBytes(32).toString('hex'),
      controller: new AbortController(), port: 0, queryCount: 0 };
    const stillAllowed = () => active === grant && sameScope(grant.scope, currentScope());
    const expired = { ok: false, code: 'SESSION_EXPIRED', message: '学生查询授权已结束，请在学生端重新授权并重启 Agent。' };
    const server = http.createServer((request, response) => {
      const reply = (status, value) => {
        if (response.destroyed) return;
        response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        response.end(JSON.stringify(value));
      };
      if (request.method !== 'POST' || request.url !== '/invoke') return reply(404, { ok: false, code: 'NOT_FOUND' });
      if (request.headers.authorization !== 'Bearer ' + grant.token) return reply(401, { ok: false, code: 'AUTH_REQUIRED' });
      if (!stillAllowed()) return reply(403, expired);
      const chunks = [];
      let bytes = 0;
      request.on('data', chunk => {
        bytes += chunk.length;
        if (bytes > 16384) request.destroy();
        else chunks.push(chunk);
      });
      request.on('error', () => {});
      request.on('end', async () => {
        if (!stillAllowed()) return reply(403, expired);
        try {
          const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          const result = await invoke(input, grant.scope, grant.controller.signal);
          if (!stillAllowed()) return reply(403, expired);
          if (input.action !== 'verify') {
            grant.queryCount += 1;
            grant.lastQueryAt = new Date().toISOString();
            grant.lastError = '';
          }
          reply(200, result);
        } catch (error) {
          if (!stillAllowed()) return reply(403, expired);
          grant.lastError = String(error.message || error).slice(0, 240);
          reply(400, { ok: false, code: error.code || 'QUERY_FAILED', message: grant.lastError });
        }
      });
    });
    grant.server = server;
    active = grant;
    try {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
      });
      if (!stillAllowed()) throw Error(expired.message);
      const port = server.address().port;
      writePrivate(credentialFile, grant.token);
      writePrivate(descriptorFile, JSON.stringify({
        schema: 'edu-manager.windows-student-agent-bridge.v2', endpoint: 'http://127.0.0.1:' + port + '/invoke',
        credentialFile, studentId: scope.studentId,
      }));
      grant.port = port;
      return snapshot();
    } catch (error) {
      if (active === grant) stop();
      else if (server.listening) server.close();
      throw error;
    }
  }

  return { start, stop, snapshot };
}

module.exports = { createTerminalAgentBridge, sameScope, sharedStudentKnowledge, writePrivate };
