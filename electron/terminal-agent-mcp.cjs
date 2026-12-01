'use strict';

const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const { createFocusClient, ENABLE, STATUS, toolResult } = require('./learning-mode-mcp.cjs');

const tools = [
  { name: 'query_current_student_education', description: '查询当前 Windows 学生终端所绑定学生的教育档案和关联项目知识。只返回主机授权范围内带来源的结果。', inputSchema: { type: 'object', properties: { question: { type: 'string', maxLength: 2000 } }, required: ['question'], additionalProperties: false } },
  { name: 'get_current_student_learning_trajectory', description: '读取当前学生知识点证据、复习优先级和建议复习时间，不把状态表述为已经掌握或遗忘。', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
];

function read(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function pinKnowledge(config) {
  try {
    const value = config.knowledgeConfigPath ? read(config.knowledgeConfigPath) : config;
    if (!/^http:\/\/127\.0\.0\.1:\d+\/invoke$/.test(String(value.endpoint || ''))) return null;
    const token = fs.readFileSync(value.credentialFile, 'utf8').trim();
    return token ? { endpoint: value.endpoint, token } : null;
  } catch { return null; }
}

async function invoke(grant, body) {
  const expired = { ok: false, code: 'SESSION_EXPIRED', message: '学生查询授权已结束或尚未加载。请在学生端授权，再重启当前 Agent。' };
  if (!grant) return expired;
  try {
    const response = await fetch(grant.endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60_000),
      headers: { Authorization: 'Bearer ' + grant.token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (response.status === 401 || response.status === 403) return expired;
    return await response.json();
  } catch { return expired; }
}

async function run(configPath) {
  const config = read(configPath);
  // A running MCP instance keeps its original grant even when the file is replaced by a new login.
  const grant = pinKnowledge(config);
  let focusConfig = config.focus;
  if (config.focusProfile === 'codex' || config.focusProfile === 'workbuddy') {
    try { focusConfig = read(path.join(path.dirname(configPath), 'focus-' + config.focusProfile + '.json')).focus; }
    catch {}
  }
  const focus = createFocusClient(focusConfig);
  const lines = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of lines) {
    let message;
    try {
      message = JSON.parse(line);
      if (message.id === undefined) continue;
      let result;
      if (message.method === 'initialize') result = { protocolVersion: '2024-11-05', capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'ai-education-student', version: '1.1.0' }, instructions: '资料查询限授权时登录的学生，退出后失效。保留 edu:// 来源；依据不足时明确说明。专注模式开启需在教育管家中验证密码。' };
      else if (message.method === 'ping') result = {};
      else if (message.method === 'tools/list') result = { tools: [...(config.focus && !grant ? [] : tools), ...focus.tools()] };
      else if (message.method === 'tools/call' && [ENABLE, STATUS].includes(message.params?.name)) {
        result = toolResult(await focus.call(message.params.name, message.params.arguments));
      }
      else if (message.method === 'tools/call') {
        const name = message.params?.name, args = message.params?.arguments || {};
        if (!tools.some(tool => tool.name === name)) throw Error('UNKNOWN_TOOL');
        const value = await invoke(grant, name === 'query_current_student_education' ? { action: 'query', question: args.question } : { action: 'trajectory' });
        result = { content: [{ type: 'text', text: JSON.stringify(value) }], isError: value.ok === false };
      } else throw Error('METHOD_NOT_FOUND');
      process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: message.id, result })}\n`);
    } catch (error) {
      process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: message?.id ?? null, error: { code: -32603, message: String(error.code || error.message || 'REQUEST_FAILED') } })}\n`);
    }
  }
}

if (require.main === module) {
  const configPath = process.argv[2];
  const execute = async () => {
    if (process.argv[3] !== '--verify-connection') return run(configPath);
    const proof = await invoke(pinKnowledge(read(configPath)), { action: 'verify' });
    process.stdout.write(JSON.stringify(proof));
  };
  execute().catch(() => { process.stderr.write('学生端教育资料连接不可用。\n'); process.exitCode = 1; });
}
module.exports = { tools, run };
