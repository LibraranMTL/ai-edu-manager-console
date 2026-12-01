'use strict';

const fs = require('node:fs');
const readline = require('node:readline');

const str = { type: 'string' };
const revision = { type: 'integer' };
const context = { sessionId: str, contextRevision: revision };
const resultOptions = { cursor: revision, limit: revision };
const reads = [
  ['education_student_overview', 'student.overview', '查看一名学生的基本信息', {}],
  ['query_education_knowledge', 'knowledge.query', '查询单名学生的档案和关联知识，保留 edu:// 来源', { question: str, projectId: str }, ['question']],
  ['education_archive_list', 'archive.list', '列出一名学生的公开档案目录', { ...resultOptions, projectId: str }],
  ['education_report_list', 'report.list', '列出一名学生的学情报告', {}],
  ['education_report_read', 'report.read', '读取报告。后续页携带 contentHash 与 nextOffset', { reportId: str, offset: revision, limit: revision, contentHash: str }, ['reportId']],
];
const annotation = { readOnlyHint: true, destructiveHint: false };
const tool = (name, description, properties = {}, required = []) => ({
  name, description, inputSchema: { type: 'object', properties, required, additionalProperties: false }, annotations: annotation,
});
const tools = [
  tool('education_connector_health', '检查教师端本机连接和主机授权。'),
  tool('education_open_session', '打开本次对话的教师查询会话。'),
  tool('list_authorized_students', '返回当前教师设备可查询的学生名单。', context, Object.keys(context)),
  tool('education_query_students', '跨学生只读查询，最多 50 人，按学生分组。知识查询需要 input.question。', {
    ...context,
    studentIds: { anyOf: [{ type: 'array', items: str, minItems: 1, maxItems: 50 }, { const: 'all' }] },
    name: { enum: ['student.overview', 'knowledge.query', 'archive.list', 'report.list'] },
    input: { type: 'object', properties: { question: str, ...resultOptions }, additionalProperties: false },
  }, [...Object.keys(context), 'studentIds', 'name']),
  ...reads.map(([name, , description, properties, required = []]) => tool(name, description,
    { ...context, studentId: str, ...properties }, [...Object.keys(context), 'studentId', ...required])),
];

async function call(configPath, name, args = {}) {
  const route = {
    education_connector_health: 'health', education_open_session: 'open',
    list_authorized_students: 'students', education_query_students: 'queryMany',
  };
  let body;
  if (Object.hasOwn(route, name)) body = { ...args, action: route[name] };
  else {
    const read = reads.find(tool => tool[0] === name);
    if (!read) throw Error('UNKNOWN_TOOL');
    const { sessionId, contextRevision, studentId, ...input } = args;
    body = { action: 'query', name: read[1], sessionId, contextRevision, studentId, input };
  }
  let config;
  try { config = JSON.parse(fs.readFileSync(configPath, 'utf8')); }
  catch { throw Error('请打开 Windows 教师端并开启 Agent 查询。'); }
  if (!/^http:\/\/127\.0\.0\.1:\d+\/invoke$/.test(config.endpoint) || !/^[a-f0-9]{64}$/.test(config.token)) throw Error('INVALID_LOCAL_CONFIG');
  const res = await fetch(config.endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(85000),
    headers: { Authorization: 'Bearer ' + config.token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const value = await res.json();
  return { content: [{ type: 'text', text: JSON.stringify(value) }], isError: !res.ok || value.ok === false };
}

async function run(configPath) {
  const lines = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of lines) {
    let message;
    try {
      message = JSON.parse(line);
      if (message.id === undefined) continue;
      let result;
      if (message.method === 'initialize') result = {
        protocolVersion: '2024-11-05', capabilities: { tools: {} },
        serverInfo: { name: 'ai-education-teacher', version: '0.1.0' },
        instructions: '先调用 education_open_session，再列出授权学生。使用 sessionId 和 contextRevision 查询。仅返回授权资料，保留来源。',
      };
      else if (message.method === 'ping') result = {};
      else if (message.method === 'tools/list') result = { tools };
      else if (message.method === 'tools/call') {
        try { result = await call(configPath, message.params?.name, message.params?.arguments); }
        catch (error) { result = { content: [{ type: 'text', text: error.message }], isError: true }; }
      } else throw Error('METHOD_NOT_FOUND');
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: message.id, result }) + '\n');
    } catch (error) {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: message?.id ?? null, error: { code: -32603, message: error.message } }) + '\n');
    }
  }
}

if (require.main === module) void run(process.argv[2]);
module.exports = { tools, run };
