'use strict';
const crypto = require('node:crypto');
const { fail } = require('./external-agent-connector.cjs');
const { validateWriteInput } = require('./agent-write-intents.cjs');
const { CAPABILITIES, validateCapabilityInput } = require('./agent-capability-contract.cjs');
const DOUBAO_READS = ['knowledge.query', 'archive.list', 'archive.read', 'task.status'];

function doubaoResult(name, result) {
  if (!result.ok) return { ok: false, code: result.code || 'QUERY_UNAVAILABLE' };
  const value = result.result || {};
  if (name === 'archive.read') {
    if (Buffer.byteLength(value.content || '', 'utf8') > 8192) return { ok: false, code: 'ARCHIVE_TOO_LARGE_FOR_DOUBAO' };
    return { ok: true, source: value.uri, content: value.content, sha256: value.sha256, bytes: value.bytes, freshness: result.freshness };
  }
  const rows = name === 'knowledge.query' ? value.resources : value.items;
  const items = (rows || []).slice(0, 5).flatMap(row => {
    const source = [row.citation, row.source, row.uri].find(uri => typeof uri === 'string' && uri.startsWith('edu://'));
    if (!source) return [];
    if (name === 'knowledge.query') return [{ source, excerpt: String(row.excerpt || '').slice(0, 480) }];
    if (name === 'archive.list') return [{ source, name: String(row.name || '').slice(0, 160), modifiedAt: row.modifiedAt }];
    return [{ source, title: String(row.title || '').slice(0, 160), status: row.status, updatedAt: row.updatedAt }];
  });
  return {
    ok: true, items, evidence: items.map(item => item.source), freshness: result.freshness,
    outcome: items.length ? 'found' : 'no_evidence',
    ...(items.length ? {} : { message: '授权范围内未找到可引用的依据。' }),
    ...(Number.isInteger(value.nextCursor) ? { nextCursor: value.nextCursor } : {}),
  };
}
function readInput(name, input) {
  const spec = CAPABILITIES[name];
  if (!spec || spec.risk !== 'read') throw fail('READ_CAPABILITY_REQUIRED');
  // Only omitted optional read inputs normalize to {}; null/scalars/arrays and
  // unknown fields remain errors. Never coerce or drop a misspelled query.
  const value = input === undefined ? {} : input;
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      !validateCapabilityInput(name, { ...value, studentId: 'scope-validation' }).ok) {
    throw fail('INVALID_INPUT', `${name} 参数无效；仅接受：${Object.keys(spec.schema.properties).filter(k => k !== 'studentId').join(', ') || '空 input 或省略 input'}。`);
  }
  return value;
}
function createExternalGateway({ connectors, writer, invoke, memory, projects, audit = () => {} }) {
  return async function request(token, body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw fail('INVALID_INPUT');
    const connection = connectors.auth(token);
    const isDoubao = connection?.hostType === 'doubao';
    if (isDoubao && (!['health', 'open', 'students', 'invoke', 'submit', 'status'].includes(body.action)
      || body.action === 'invoke' && !DOUBAO_READS.includes(body.name)
      || body.action === 'submit' && body.name !== 'archive.replace')) throw fail('CAPABILITY_DENIED');
    if (body.action === 'health') {
      const auth = connection;
      if (!auth) throw fail('CONNECTION_INACTIVE');
      if (typeof body.nonce !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(body.nonce)) throw fail('INVALID_INPUT');
      if (isDoubao) audit({ operation: 'health', connectionId: auth.connectionId, count: 0 });
      return { ok: true, nonce: body.nonce, connectionId: auth.connectionId, accessMode: isDoubao ? 'session_bound' : connectors.read().policy.accessMode, capabilities: auth.capabilities };
    }
    if (body.studentIds !== undefined && body.action !== 'queryMany') throw fail('AMBIGUOUS_STUDENT_SCOPE', '当前不支持批量写入；每项操作须明确唯一目标学生');
    if (body.action === 'describe') {
      const auth = connectors.auth(token); if (!auth) throw fail('CONNECTION_INACTIVE');
      return { ok: true, capabilities: auth.capabilities };
    }
    if (body.action === 'open') return connectors.open(token, body.sessionId);
    if (body.action === 'students') return { ok: true, students: connectors.directory(token, body.sessionId, body.contextRevision) };
    if (['status', 'execute', 'retryProcessing', 'verifyIndex'].includes(body.action)) return writer[body.action](token, body);
    if (body.action === 'queryMany') {
      const session = connectors.sessionAuth(token, body.sessionId, body.contextRevision);
      if (session.accessMode !== 'all_authorized_students') throw fail('STUDENT_SCOPE_DENIED');
      if (CAPABILITIES[body.name]?.risk !== 'read' || !['knowledge.query', 'student.overview', 'archive.list', 'task.status', 'report.list'].includes(body.name)) throw fail('READ_CAPABILITY_REQUIRED');
      if (body.targetStudentId !== undefined || body.input && (Object.hasOwn(body.input, 'studentId') || Object.hasOwn(body.input, 'projectId'))) throw fail('AMBIGUOUS_STUDENT_SCOPE');
      const query = readInput(body.name, body.input);
      const available = connectors.directory(token, body.sessionId, body.contextRevision);
      const ids = body.studentIds === 'all' ? available.map(s => s.studentId) : body.studentIds;
      if (!Array.isArray(ids) || !ids.length || ids.length > 50 || new Set(ids).size !== ids.length) throw fail('INVALID_STUDENT_SELECTION', '每次查询选择 1–50 名学生；更多学生请分批');
      // Preflight every ID before invoking any query, then recheck immediately per student.
      for (const studentId of ids) connectors.resolve(token, body.sessionId, body.contextRevision, studentId);
      const results = [];
      for (const studentId of ids) {
        const auth = connectors.resolve(token, body.sessionId, body.contextRevision, studentId);
        const result = await invoke({ authContext: auth }, body.name, { ...query, studentId });
        connectors.resolve(token, body.sessionId, body.contextRevision, studentId);
        results.push({ studentId, name: available.find(s => s.studentId === studentId)?.name, result });
      }
      return { ok: true, results };
    }
    const auth = connectors.resolve(token, body.sessionId, body.contextRevision, body.targetStudentId);
    if (body.action === 'submit') {
      if (isDoubao && (!auth.capabilities.includes('archive:write') || Buffer.byteLength(body.input?.content || '', 'utf8') > 8192)) throw fail('CAPABILITY_DENIED');
      return writer.submit(token, body);
    }
    const input = { ...(body.action === 'invoke' ? readInput(body.name, body.input) : body.input || {}), studentId: auth.studentId };
    if (body.input?.studentId && body.input.studentId !== auth.studentId) throw fail('STUDENT_SCOPE_DENIED');
    if (isDoubao) {
      if (body.name === 'archive.read' && !auth.doubaoArchiveContent) throw fail('CAPABILITY_DENIED');
      if (!auth.capabilities.includes(CAPABILITIES[body.name].permission)) throw fail('CAPABILITY_DENIED');
      if (input.projectId && !auth.allowedProjectIds.includes(input.projectId)) throw fail('PROJECT_SCOPE_DENIED');
      if (!['knowledge.query', 'archive.read'].includes(body.name)) input.limit = Math.min(input.limit || 5, 5);
      const result = doubaoResult(body.name, await invoke({ authContext: auth }, body.name, input));
      const current = connectors.resolve(token, body.sessionId, body.contextRevision, body.targetStudentId);
      if (current.policyRevision !== auth.policyRevision
        || !current.capabilities.includes(CAPABILITIES[body.name].permission)
        || current.allowedProjectIds.join('\0') !== auth.allowedProjectIds.join('\0')) throw fail('CONTEXT_CHANGED');
      audit({ operation: body.name, connectionId: auth.connectionId, studentId: auth.studentId, projectId: input.projectId, count: result.items?.length || 0, outcome: result.outcome || result.code });
      return result;
    }
    if (body.action === 'invoke') return invoke({ authContext: auth }, body.name, input);
    if (body.action !== 'memory') throw fail('UNKNOWN_ACTION');
    if (auth.accessMode === 'all_authorized_students') throw fail('MULTI_STUDENT_MEMORY_DISABLED', '多学生会话不自动写入单个学生的记忆；请保存明确归属的学生专属资料');
    const permission = body.operation === 'recent' ? 'memory:read' : ['accept', 'cancel', 'finalize'].includes(body.operation) ? 'handoff:manage' : 'memory:write';
    if (!auth.capabilities.includes(permission)) throw fail('CAPABILITY_DENIED');
    const projectId = input.projectId || auth.defaultProjectId;
    if (projectId && !auth.allowedProjectIds.includes(projectId)) throw fail('PROJECT_SCOPE_DENIED');
    if (body.operation !== 'recent' && projectId && projects().find(p => String(p.id) === projectId)?.status === 'sealed') throw fail('PROJECT_SEALED');
    // Memory identifiers and identity come from authenticated connection/session,
    // never from sourceAgent, sourceNodeId or content supplied by an Agent.
    const scope = { studentId: auth.studentId, projectId: projectId || '', agentId: auth.hostType,
      sessionId: crypto.createHash('sha256').update(JSON.stringify([auth.connectionId, auth.sessionId, auth.contextRevision, projectId || ''])).digest('hex'),
      sourceNodeId: auth.connectionId, origin: 'authorized_agent' };
    if (body.operation === 'recent') {
      const results = memory().recentContext({ ...scope, limit: 50 });
      results.sessions = (results.sessions || []).filter(s => !s.projectId || auth.allowedProjectIds.includes(s.projectId));
      return { ok: true, result: results };
    }
    if (auth.requireWriteConfirmation) throw fail('MEMORY_CONFIRMATION_REQUIRED', '高级逐次确认已开启，请通过对话归档提交，批准后保存');
    if (body.provenance?.sourceType?.startsWith('internal_')) throw fail('INTERNAL_FEEDBACK_DENIED');
    const store = memory();
    if (body.operation === 'start') return { ok: true, result: store.startSession({ ...scope, title: String(input.title || '外部授权会话').slice(0, 240) }) };
    if (body.operation === 'append') {
      if (validateWriteInput('conversation.submit', { studentId: auth.studentId, messages: input.messages })) throw fail('INVALID_INPUT');
      if (input.messages.some(m => typeof m.messageId !== 'string' || !m.messageId.trim() || m.messageId.length > 240)) throw fail('MESSAGE_ID_REQUIRED', '每条消息需要稳定 messageId，避免把不同轮次相同文本错误合并');
      const messages = input.messages.map(m => ({ role: m.role, content: m.content, eventId: crypto.createHash('sha256').update(JSON.stringify([scope.sessionId, m.messageId || '', m.role, m.content])).digest('hex') }));
      return { ok: true, result: store.appendMessages({ ...scope, messages }) };
    }
    if (body.operation === 'finalize') return { ok: true, result: store.finalizeSession({ ...scope, summary: input.summary, handoff: input.handoff, idempotencyKey: scope.sessionId, status: 'completed' }), note: '仅结束会话记忆；归档需要 conversation:submit，不在 read_memory 档位隐式写入资料库。' };
    if (body.operation === 'accept') return { ok: true, result: store.acceptHandoff({ ...scope, handoffId: input.handoffId }) };
    if (body.operation === 'cancel') return { ok: true, result: store.cancelHandoff({ ...scope, handoffId: input.handoffId }) };
    throw fail('UNKNOWN_MEMORY_OPERATION');
  };
}
module.exports = { createExternalGateway };
