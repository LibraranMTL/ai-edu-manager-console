// HOST UI PRESENTATION
(async () => {
await window.hostUiLocalization?.ready();
const hut = value => window.hostUiLocalization?.text(value) ?? value;
const huf = (key, values) => window.hostUiLocalization?.format(key, values) ?? key.replace(/\{(\d+)\}/g, (_, i) => String(values[i] ?? ""));
'use strict';

const by = id => document.getElementById(id);
const bridge = window.learningMode;
let revision = -1;
let preset = '';
let preview = '';
let recoveryCode = '';
let busy = false;
let browserSetup;

async function command(action, input) {
  if (busy) return;
  busy = true;
  try {
    const result = await bridge.command(action, input);
    if (!result) return;
    by('message').textContent = hut(result.message) || '';
    if (result.browserSetup) {
      browserSetup = result.browserSetup;
      by('browser-page').value = browserSetup.page;
      by('browser-page-guide').hidden = false;
    }
    if (result.browserMessage) by('browser-message').textContent = hut(result.browserMessage);
    if (result.state) render(result.state);
    if (result.recovery) {
      recoveryCode = result.recovery;
      by('recovery').hidden = false;
      by('recovery').textContent = hut("请单独保存恢复码。此处只显示一次。 ") + recoveryCode;
    }
    if (result.answer) by('answer').textContent = result.answer;
    if (result.preview) preview = result.preview;
    by('agent-apply').hidden = !preview;
  } catch (error) {
    by('message').textContent = hut(error.message.replace(/^.*Error: /, ''));
  } finally { busy = false; }
}
function render(state) {
  by('state').textContent = state.paused ? hut("已暂停 · 剩余 ") + Math.ceil(state.remainingMs / 1000) + hut(" 秒") : state.enabled ? hut("已开启") : hut("已关闭");
  const coverage = state.coverage.map(name => name === 'edge' ? 'Edge' : 'Chrome');
  by('coverage').textContent = hut("应用管控：") + (state.worker ? hut("运行中") : state.enabled && !state.paused ? hut("等待组件或扫描") : hut("待命")) + hut("。网页管控：") + (coverage.length ? hut("已连接 ") + coverage.join('、') : hut("暂无在线连接")) + '。' + (state.lastError ? hut("应用扫描异常，可使用 Agent 排查。") : '') + (state.captureInterruptedAt ? hut("上一次采集已中断，已保存的截图会继续整理。") : '');
  const extensionPath = state.browserExtensionPath || '';
  const browserStatus = (browser, name) => name + ' ' + (state.coverage.includes(browser) ? hut('已连接') : hut('暂无在线连接'));
  const connections = browserStatus('edge', 'Edge') + ' · ' + browserStatus('chrome', 'Chrome');
  if (by('browser-status').textContent !== connections) by('browser-status').textContent = connections;
  by('browser-folder').hidden = !extensionPath;
  if (by('browser-path').value !== extensionPath) by('browser-path').value = extensionPath;
  by('enable').hidden = state.enabled;
  by('pause').hidden = !state.enabled || state.paused;
  by('resume').hidden = !state.paused;
  by('disable').hidden = !state.enabled;
  by('reset').hidden = !state.hasPassword;
  by('undo').hidden = !state.canUndo;
  for (const [provider, label] of [['codex', 'Codex'], ['workbuddy', 'WorkBuddy']]) {
    const allowed = Boolean(state.focusAccess?.[provider]);
    const button = by('focus-' + provider);
    button.textContent = allowed ? hut("撤销 ") + hut(label) + hut(" 授权") : hut("允许 ") + hut(label) + hut(" 请求开启");
    button.onclick = () => command('focus-access', { provider, enabled: !allowed });
    by('copy-focus-' + provider).hidden = !state.focusCopy || !allowed;
    by('copy-focus-' + provider).onclick = () => command('focus-copy', { provider });
  }
  if (revision !== state.revision) {
    revision = state.revision;
    by('games').checked = state.rules.games;
    by('sites').value = state.rules.websites.join('\n');
    by('allow').value = state.rules.allowedUrls.join('\n');
  }
  const events = by('events');
  const signature = JSON.stringify(state.events);
  if (signature === preset) return;
  preset = signature;
  events.replaceChildren();
  if (!state.events.length) events.textContent = hut("暂无应用识别记录。");
  for (const record of state.events) {
    const entry = document.createElement('p');
    entry.className = 'event';
    entry.textContent = (record.product || record.file) + ' · ' + hut({ block: '已关闭', review: '疑似娱乐应用', close_failed: '关闭失败' }[record.kind] || record.kind) + ' ';
    for (const [type, caption] of [['allow', '始终允许'], ['block', '以后限制']]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = hut(caption);
      button.onclick = () => command('app-rule', { type, hash: record.hash });
      entry.append(button);
    }
    events.append(entry);
  }
}

bridge.info().then(info => {
  if (info.kind !== 'settings') {
    by('title').textContent = hut(info.title);
    by('auth').hidden = false;
    by('secret-label').textContent = info.kind === 'recovery' ? hut("恢复码") : hut("管理密码");
    by('confirm-fields').hidden = info.kind !== 'create';
    by('auth-form').onsubmit = async event => {
      event.preventDefault();
      const pending = { secret: by('secret').value, confirmation: by('confirm-secret').value };
      by('secret').value = '';
      by('confirm-secret').value = '';
      await command('submit', pending);
      by('secret').focus();
    };
    by('cancel').onclick = () => command('cancel');
    by('secret').focus();
    return;
  }
  by('settings').hidden = false;
  render(info.state);
  for (const [id, action] of [['enable','enable'], ['pause','pause'], ['resume','resume'], ['disable','disable'], ['reset','reset'], ['undo','undo']]) {
    by(id).onclick = () => command(action);
  }
  for (const browser of ['edge', 'chrome']) {
    by('setup-' + browser).onclick = () => command('browser', { browser });
  }
  by('copy-browser-folder').onclick = () => command('copy-browser-folder');
  by('copy-browser-page').onclick = () => command('copy-browser-page', { browser: browserSetup?.browser });
  const lines = id => by(id).value.split('\n').map(line => line.trim()).filter(Boolean);
  by('save').onclick = () => command('rules', { games: by('games').checked, websites: lines('sites'), allowedUrls: lines('allow'), revision });
  by('agent').onclick = () => { preview = ''; command('agent', { question: by('question').value.trim() }); };
  by('agent-apply').onclick = async () => { const pending = preview; preview = ''; await command('apply', { preview: pending }); };
  setInterval(() => { if (!busy) bridge.info().then(value => render(value.state)).catch(() => {}); }, 1800);
}).catch(error => { by('message').textContent = hut(error.message); });

})();
