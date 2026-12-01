'use strict';

const el = id => document.getElementById(id);
const message = el('message');
const make = (tag, value) => Object.assign(document.createElement(tag), value || {});
let busy = false;

async function action(input) {
  if (busy) return;
  busy = true;
  try {
    const result = await window.teacherAdmin.action(input);
    if (input.action !== 'invite') render(result);
    message.textContent = result.copied ? '邀请已复制，有效期 5 分钟。请交给要配对的教师电脑。' : '';
  } catch (error) { message.textContent = error.message; }
  finally { busy = false; }
}

function render(model) {
  el('state').textContent = model.state === 'online' ? '教师服务在线' : '教师服务已停止';
  el('toggle').textContent = model.state === 'online' ? '停止服务' : '启动服务';
  el('toggle').onclick = () => action({ action: model.state === 'online' ? 'stop' : 'start' });
  const address = el('address');
  const prior = address.value;
  address.replaceChildren(...model.addresses.map(value => make('option', { value, textContent: value })));
  if (model.addresses.includes(prior)) address.value = prior;
  el('invite').disabled = model.state !== 'online' || !address.value;
  el('devices').replaceChildren(...model.devices.map(device => {
    const card = make('article');
    const heading = make('h2', { textContent: device.name + ' · ' + ({ pending: '待审批', active: '已授权', revoked: '已撤销' })[device.status] });
    card.append(heading, make('small', { textContent: device.id }));
    if (device.status === 'revoked') return card;
    const modes = make('select');
    for (const [value, textContent] of [['selected', '指定学生名单'], ['all', '全部学生']]) modes.add(make('option', { value, textContent }));
    modes.value = device.scope;
    const roster = make('div', { className: 'roster', hidden: modes.value === 'all' });
    const selections = model.students.map(student => {
      const label = make('label');
      const input = make('input', { type: 'checkbox', value: student.studentId, checked: device.studentIds.includes(student.studentId) });
      label.append(input, document.createTextNode(' ' + student.name + (student.grade ? ' · ' + student.grade : '')));
      roster.append(label);
      return input;
    });
    modes.onchange = () => { roster.hidden = modes.value === 'all'; };
    const toggle = make('input', { type: 'checkbox', checked: device.agent });
    const toggleLabel = make('label');
    toggleLabel.append(toggle, document.createTextNode(' 允许外部 Agent 只读查询'));
    const save = make('button', { textContent: device.status === 'pending' ? '批准设备' : '保存授权' });
    save.onclick = () => action({ action: 'update', id: device.id, scope: modes.value, agent: toggle.checked,
      studentIds: selections.filter(input => input.checked).map(input => input.value) });
    const remove = make('button', { textContent: device.status === 'pending' ? '拒绝' : '撤销设备' });
    remove.onclick = () => { if (confirm('确认撤销此设备的访问？')) void action({ action: 'update', id: device.id, revoke: true }); };
    card.append(make('div', { className: 'line' }));
    card.lastChild.append(modes, toggleLabel);
    card.append(roster, save, remove);
    return card;
  }));
  if (!model.devices.length) el('devices').textContent = '暂无教师设备或待审批申请。';
}

el('invite').onclick = () => action({ action: 'invite', address: el('address').value });
el('refresh').onclick = () => action({ action: 'get' });
void action({ action: 'get' });
