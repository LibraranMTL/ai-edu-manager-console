'use strict';

const bridge = window.studentCompanion;
const student = document.getElementById('student');
const status = document.getElementById('status');

let lastState = {};
const ht=value=>window.hostUiLocalization?.text(value)??value;
function render(state = {}) {
  lastState=state;
  const locale=window.hostUiLocalization?.getLocale()||'zh-CN';
  const wordmark=document.getElementById('wordmark');
  if(wordmark)wordmark.src=/^zh(?:[-_]|$)/i.test(locale)?'../dist-terminal/brand/robogala-wordmark.png':'../dist-terminal/brand/robogala-wordmark-en.png';
  student.textContent = state.studentName || ht('尚未进入');
  status.textContent = ht(state.connected ? (state.terminalMode === 'personal' ? '个人终端' : '共享终端') : '主机未连接');
  status.classList.toggle('offline', !state.connected);
  for (const button of document.querySelectorAll('.requires-session')) button.disabled = !state.connected;
  document.getElementById('learning')?.setAttribute('aria-expanded', String(state.popoverMode === 'learning'));
  document.getElementById('project-tutor')?.setAttribute('aria-expanded', String(state.popoverMode === 'project-tutor'));
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button || button.disabled) return;
  void bridge?.action(button.dataset.action).catch(() => {});
});

bridge?.onState(render);

window.hostUiLocalization?.ready().then(()=>{window.refreshHostUiMarkup?.();render(lastState);});
window.hostUiLocalization?.onLocale(()=>{window.refreshHostUiMarkup?.();render(lastState);});
