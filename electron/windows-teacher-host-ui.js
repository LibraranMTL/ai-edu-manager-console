// HOST UI PRESENTATION
(async () => {
await window.hostUiLocalization?.ready();
const hut = value => window.hostUiLocalization?.text(value) ?? value;
const huf = (key, values) => window.hostUiLocalization?.format(key, values) ?? key.replace(/\{(\d+)\}/g, (_, i) => String(values[i] ?? ""));
'use strict';

function mountWindowsTeacherAdmin(root, bridge) {
  const el = id => root.querySelector('#' + id);
  const message = el('message');
  const make = (tag, value) => Object.assign(document.createElement(tag), value || {});
  let busy = false;
  let currentCode = null;
  let currentModel = null;

  async function action(input) {
    if (busy) return;
    busy = true;
    try {
      const result = await bridge.action(input);
      render(result);
      message.textContent = input.action === 'issue-code' ? hut("请在教师电脑输入上面的配对码，有效期 5 分钟。") : '';
    } catch (error) { message.textContent = hut(error.message); }
    finally { busy = false; }
  }

  function showCode() {
    const remaining = currentCode ? Math.ceil((currentCode.expiresAt - Date.now()) / 1000) : 0;
    el('pair-result').hidden = remaining <= 0;
    el('cancel').hidden = remaining <= 0;
    if (remaining <= 0) return;
    el('pair-code').textContent = currentCode.code;
    const range = currentCode.scope === 'all' ? hut("全部学生") : huf("已选 {0} 名学生", [currentCode.studentCount]);
    el('pair-time').textContent = range + ' · ' + Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0');
  }

  function studentChecks(container, students, selected) {
    const checks = students.map(student => {
      const label = make('label');
      const input = make('input', { type: 'checkbox', value: student.studentId, checked: selected.has(student.studentId) });
      label.append(input, document.createTextNode(' ' + student.name + (student.grade ? ' · ' + student.grade : '')));
      return label;
    });
    container.replaceChildren(...checks);
  }

  function selectedIds(container) {
    return [...container.querySelectorAll('input:checked')].map(input => input.value);
  }

  function render(model) {
    currentModel = model;
    currentCode = model.pairCode;
    showCode();
    const roster = el('pair-students');
    studentChecks(roster, model.students, new Set(selectedIds(roster)));
    roster.hidden = el('pair-scope').value === 'all';
    el('state').textContent = model.state === 'online' ? hut("教师服务在线") : hut("教师服务已停止");
    el('toggle').textContent = model.state === 'online' ? hut("停止服务") : hut("启动服务");
    el('toggle').onclick = () => action({ action: model.state === 'online' ? 'stop' : 'start' });
    const address = el('address');
    const prior = address.value;
    address.replaceChildren(...model.addresses.map(value => make('option', { value, textContent: value })));
    if (model.addresses.includes(prior)) address.value = prior;
    el('devices').replaceChildren(...model.devices.map(device => {
      const card = make('article');
      const heading = make('h2', { textContent: device.name + ' · ' + hut(({ pending: '待审批', active: '已授权', revoked: '已撤销' })[device.status]) });
      card.append(heading, make('small', { textContent: device.id }));
      if (device.status === 'revoked') return card;
      const modes = make('select');
      for (const [value, textContent] of [['selected', '指定学生名单'], ['all', '全部学生']]) modes.add(make('option', { value, textContent: hut(textContent) }));
      modes.value = device.scope;
      const roster = make('div', { className: 'roster', hidden: modes.value === 'all' });
      studentChecks(roster, model.students, new Set(device.studentIds));
      modes.onchange = () => { roster.hidden = modes.value === 'all'; };
      const toggle = make('input', { type: 'checkbox', checked: device.agent });
      const toggleLabel = make('label');
      toggleLabel.append(toggle, document.createTextNode(' ' + hut("允许外部 Agent 只读查询")));
      const save = make('button', { textContent: device.status === 'pending' ? hut("批准设备") : hut("保存授权") });
      save.onclick = () => action({ action: 'update', id: device.id, scope: modes.value, agent: toggle.checked,
        studentIds: selectedIds(roster) });
      const remove = make('button', { textContent: device.status === 'pending' ? hut("拒绝") : hut("撤销设备") });
      remove.onclick = () => { if (confirm(hut("确认撤销此设备的访问？"))) void action({ action: 'update', id: device.id, revoke: true }); };
      card.append(make('div', { className: 'line' }));
      card.lastChild.append(modes, toggleLabel);
      card.append(roster, save, remove);
      return card;
    }));
    if (!model.devices.length) el('devices').textContent = hut("暂无教师设备或待审批申请。");
  }

  el('pair-scope').onchange = () => { el('pair-students').hidden = el('pair-scope').value === 'all'; };
  el('issue').onclick = () => action({ action: 'issue-code', scope: el('pair-scope').value, agent: el('pair-agent').checked,
    studentIds: selectedIds(el('pair-students')) });
  el('cancel').onclick = () => action({ action: 'cancel-code' });
  const timer = window.setInterval(() => {
    showCode();
    if (!busy && currentCode) {
      void bridge.action({ action: 'get' }).then(model => {
        if (busy) return;
        if (!model.pairCode) render(model);
      }).catch(() => {});
    }
  }, 3000);
  el('refresh').onclick = () => action({ action: 'get' });
  const unsubscribeLocale = window.hostUiLocalization?.onLocale(() => { if (currentModel) render(currentModel); });
  void action({ action: 'get' });
  return () => { window.clearInterval(timer); unsubscribeLocale?.(); };
}

window.mountWindowsTeacherAdmin = mountWindowsTeacherAdmin;
if (window.teacherAdmin && document.getElementById('issue')) mountWindowsTeacherAdmin(document, window.teacherAdmin);

})();
