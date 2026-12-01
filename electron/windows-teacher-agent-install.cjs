'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const { randomUUID } = require('node:crypto');
const { parse } = require('smol-toml');

const NAME = 'ai-education-teacher';
const BEGIN = '# AI-EDUCATION-TEACHER:BEGIN';
const END = '# AI-EDUCATION-TEACHER:END';
const BLOCK = /^# AI-EDUCATION-TEACHER:BEGIN\r?\n[\s\S]*?^# AI-EDUCATION-TEACHER:END[ \t]*\r?\n?/gm;

function targets(home, provider, codexHome) {
  if (provider === 'codex') return [path.join(codexHome || path.join(home, '.codex'), 'config.toml')];
  if (provider !== 'workbuddy') throw Error('不支持的 Agent。');
  const candidates = [path.join(home, '.workbuddy', 'mcp.json'), path.join(home, '.codebuddy', '.mcp.json')];
  return candidates.filter(file => fs.existsSync(file)).concat(candidates.some(file => fs.existsSync(file)) ? [] : [candidates[0]]);
}

function transform(before, provider, settings, root, remove = false) {
  const source = before.replace(/^\uFEFF/, '');
  const owns = entry => Array.isArray(entry?.args) && entry.args.length === 2 &&
    entry.args[0] === path.join(root, 'windows-teacher-mcp.cjs') && entry.args[1] === path.join(root, provider + '.json');
  const conflict = () => Error('已有同名或不完整的教师连接器配置，请先在 Agent 中核对。');
  if (provider === 'codex') {
    const parsed = parse(source);
    const blocks = [...source.matchAll(BLOCK)];
    const old = parsed.mcp_servers?.[NAME];
    const countMarkers = source.split(/\r?\n/).filter(line => line === BEGIN || line === END).length;
    if (countMarkers !== blocks.length * 2 || blocks.length > 1 || Boolean(old) !== Boolean(blocks.length) || old && !owns(old)) throw conflict();
    const outside = source.replace(BLOCK, '');
    const expected = parse(source);
    const normalize = obj => { if (obj.mcp_servers && !Object.keys(obj.mcp_servers).length) delete obj.mcp_servers; return obj; };
    if (old) delete expected.mcp_servers[NAME];
    if (!isDeepStrictEqual(normalize(expected), normalize(parse(outside)))) throw conflict();
    if (remove) return old ? outside : before;
    const block = [
      BEGIN, '[mcp_servers.ai-education-teacher]', 'command = ' + JSON.stringify(settings.command),
      'args = ' + JSON.stringify(settings.args), 'env = { ELECTRON_RUN_AS_NODE = "1" }',
      'tool_timeout_sec = 100', END, '',
    ].join('\n');
    const after = blocks.length ? source.replace(BLOCK, () => block) : outside + (outside && !outside.endsWith('\n') ? '\n' : '') + block;
    if (!owns(parse(after).mcp_servers?.[NAME])) throw conflict();
    return after;
  }
  const config = source.trim() ? JSON.parse(source) : {};
  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  if (!object(config) || config.mcpServers !== undefined && !object(config.mcpServers)) throw Error('WorkBuddy MCP 配置格式无效。');
  const servers = config.mcpServers || {};
  if (Object.hasOwn(servers, NAME) && !owns(servers[NAME])) throw conflict();
  if (remove && !Object.hasOwn(servers, NAME)) return before;
  if (remove) delete servers[NAME];
  else servers[NAME] = { ...settings, type: 'stdio' };
  return JSON.stringify({ ...config, mcpServers: servers }, null, 2) + '\n';
}

function manage(options, action) {
  const { home, provider, root, command, codexHome } = options;
  const settings = { command, args: [path.join(root, 'windows-teacher-mcp.cjs'), path.join(root, provider + '.json')],
    env: { ELECTRON_RUN_AS_NODE: '1' } };
  const read = file => {
    if (!fs.existsSync(file)) return null;
    if (!fs.lstatSync(file).isFile() || fs.lstatSync(file).isSymbolicLink()) throw Error('MCP 配置文件类型不受支持。');
    return fs.readFileSync(file, 'utf8');
  };
  const plans = targets(home, provider, codexHome).map(file => {
    const before = read(file);
    const after = transform(before ?? '', provider, settings, root, action === 'remove');
    return { file, before, after };
  });
  if (action === 'inspect') return { configured: plans.every(p => p.before === p.after), detected: plans.some(p => fs.existsSync(path.dirname(p.file))) };
  const committed = [];
  try {
    for (const plan of plans) {
      if ((plan.before ?? '') === plan.after) continue;
      if (read(plan.file) !== plan.before) throw Error('Agent 配置刚有变化，请重试。');
      fs.mkdirSync(path.dirname(plan.file), { recursive: true });
      const id = randomUUID();
      if (plan.before !== null) fs.copyFileSync(plan.file, plan.file + '.teacher-' + id + '.bak', fs.constants.COPYFILE_EXCL);
      const temp = plan.file + '.' + id + '.tmp';
      try {
        fs.writeFileSync(temp, plan.after, { flag: 'wx', mode: 0o600 });
        if (read(plan.file) !== plan.before) throw Error('Agent 配置刚有变化，请重试。');
        fs.renameSync(temp, plan.file);
        committed.push(plan);
      } finally { if (fs.existsSync(temp)) fs.unlinkSync(temp); }
    }
  } catch (error) {
    for (const plan of committed.reverse()) {
      if (read(plan.file) !== plan.after) continue;
      if (plan.before === null) fs.unlinkSync(plan.file);
      else {
        const rollback = plan.file + '.' + randomUUID() + '.rollback';
        fs.writeFileSync(rollback, plan.before, { flag: 'wx', mode: 0o600 });
        fs.renameSync(rollback, plan.file);
      }
    }
    throw error;
  }
  return { configured: action !== 'remove', restartRequired: committed.length > 0 };
}

module.exports = { manage };
