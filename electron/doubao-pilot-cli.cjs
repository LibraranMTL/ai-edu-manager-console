'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const commands = { query: 'knowledge.query', archive: 'archive.list', read: 'archive.read', tasks: 'task.status', replace: 'archive.replace' };
const messages = {
  HOST_OFFLINE: '教育管家主机服务未响应。请启动教育管家并检查豆包连接。',
  HOST_TIMEOUT: '教育管家查询超时，请稍后重试。',
  NOT_CONFIGURED: '请在教育管家的 AI 设置管理中建立豆包只读连接。',
  AGENT_GRANT_REVOKED: '豆包连接未启用、已撤销或已失效，请在教育管家中检查。',
  CONNECTION_INACTIVE: '豆包连接未启用或已撤销。',
  CONTEXT_CHANGED: '授权或会话范围已变化，请重新打开会话。',
  SESSION_SELECTION_REQUIRED: '当前会话尚未绑定学生。请在教育管家外部连接设置中选择，再重新打开会话。',
  TARGET_STUDENT_REQUIRED: '请从授权学生目录选择唯一学生，不要按姓名猜测。',
  STUDENT_SCOPE_DENIED: '此连接无权查看该学生。',
  PROJECT_SCOPE_DENIED: '此连接无权查看该项目。',
  CAPABILITY_DENIED: '此连接未开放该能力。',
  INVALID_INPUT: '调用参数无效。',
  ARCHIVE_VERSION_CONFLICT: '档案已被修改，请重新读取后再提交。',
  ARCHIVE_TOO_LARGE_FOR_DOUBAO: '该档案超过豆包本机插件的安全改写大小限制，请在主机内处理。',
};

function decode(value) {
  if (!/^[A-Za-z0-9_-]{1,12000}$/.test(value || '')) throw Error();
  const input = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error();
  return input;
}

async function run(configPath, command, encoded) {
  if (command === 'version') return { ok: true, version: '1.0.0' };
  let body;
  try {
    if (command === 'health' || command === 'status') body = { action: 'health', nonce: randomUUID() };
    else if (command === 'open') body = { action: 'open', sessionId: decode(encoded).sessionId };
    else if (command === 'students') {
      const { sessionId, contextRevision } = decode(encoded);
      body = { action: 'students', sessionId, contextRevision };
    }
    else if (command === 'writeStatus') {
      const { sessionId, contextRevision, intentId } = decode(encoded);
      body = { action: 'status', sessionId, contextRevision, intentId };
    }
    else if (Object.hasOwn(commands, command)) {
      const { sessionId, contextRevision, targetStudentId, idempotencyKey, ...input } = decode(encoded);
      body = { action: command === 'replace' ? 'submit' : 'invoke', name: commands[command], sessionId, contextRevision, targetStudentId, input, ...command === 'replace' ? { idempotencyKey } : {} };
    } else throw Error();
  } catch { return { ok: false, code: 'INVALID_INPUT' }; }

  let endpoint, token;
  try {
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    endpoint = config.endpoint;
    if (!/^http:\/\/127\.0\.0\.1:\d{1,5}\/api\/agent\/connector$/.test(endpoint)) throw Error();
    token = fs.readFileSync(config.credentialFile, 'utf8').trim();
    if (!/^eak_r21_[a-f0-9]{64}$/.test(token)) throw Error();
  } catch { return { ok: false, code: 'NOT_CONFIGURED' }; }

  try {
    const response = await fetch(endpoint, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000),
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok || result.ok !== true) return { ok: false, code: /^[A-Za-z0-9_]{1,80}$/.test(result.code || '') ? result.code : 'QUERY_UNAVAILABLE' };
    if (body.action === 'health') {
      return result.nonce === body.nonce ? { ok: true, status: 'authorized', nonce: result.nonce } : { ok: false, code: 'HOST_OFFLINE' };
    }
    return result;
  } catch (error) { return { ok: false, code: error.name === 'TimeoutError' ? 'HOST_TIMEOUT' : 'HOST_OFFLINE' }; }
}

if (require.main === module) {
  const [command, encoded] = process.argv.slice(2);
  run(path.join(__dirname, 'connection.json'), command, encoded).then(result => {
    if (!result.ok) result.message = messages[result.code] || '教育管家暂时无法完成该请求。';
    process.stdout.write(JSON.stringify(result) + '\n');
    process.exitCode = result.ok ? 0 : 1;
  });
}

module.exports = { run };
