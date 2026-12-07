// HOST UI PRESENTATION
(async () => {
await window.hostUiLocalization?.ready();
const hut = value => window.hostUiLocalization?.text(value) ?? value;
const huf = (key, values) => window.hostUiLocalization?.format(key, values) ?? key.replace(/\{(\d+)\}/g, (_, i) => String(values[i] ?? ""));
'use strict';

(() => {
  let mounted;
  const template = "<style>\nbody{margin:0;padding:32px;font:15px/1.6 \"Microsoft YaHei UI\",sans-serif;background:#f8f4f7;color:#2c1634}\nh1{line-height:1.15;margin:0 0 16px}h2{font-size:18px}article{padding:16px;border:1px solid #dfcfdf;border-radius:12px;background:white;margin:16px 0}\nbutton,select{padding:8px 12px;border:1px solid #bd99bc;border-radius:8px;background:white;color:inherit;font:inherit;margin:3px}\nbutton{cursor:pointer}button:disabled{opacity:.45;cursor:default}label{display:inline-block;margin:3px 12px 3px 0}.roster{max-height:160px;overflow:auto}.line{display:flex;flex-wrap:wrap;align-items:center}#message{min-height:1.6em}\n.teacher-embedded{color:#2c1634;font:inherit}.teacher-embedded>h1{display:none}</style><div class=\"teacher-embedded\">\n<h1><span data-host-ui-key=\"Windows%20%E6%95%99%E5%B8%88%E8%AE%BE%E5%A4%87%E7%AE%A1%E7%90%86\">Windows 教师设备管理</span></h1>\n<div class=\"line\"><strong id=\"state\"></strong><button id=\"toggle\"></button><button id=\"refresh\"><span data-host-ui-key=\"%E5%88%B7%E6%96%B0%E8%AE%BE%E5%A4%87\">刷新设备</span></button></div>\n<article>\n  <h2><span data-host-ui-key=\"%E8%BF%9E%E6%8E%A5%E4%B8%80%E5%8F%B0%E6%95%99%E5%B8%88%E7%94%B5%E8%84%91\">连接一台教师电脑</span></h2>\n  <p><span data-host-ui-key=\"%E9%80%89%E5%A5%BD%E8%BF%99%E5%8F%B0%E8%AE%BE%E5%A4%87%E5%8F%AF%E8%AE%BF%E9%97%AE%E7%9A%84%E5%AD%A6%E7%94%9F%EF%BC%8C%E7%94%9F%E6%88%90%E5%85%AD%E4%BD%8D%E9%85%8D%E5%AF%B9%E7%A0%81%E3%80%82%E6%95%99%E5%B8%88%E7%AB%AF%E8%BE%93%E5%85%A5%E9%85%8D%E5%AF%B9%E7%A0%81%E5%90%8E%E5%8D%B3%E5%8F%AF%E8%BF%9E%E6%8E%A5%E3%80%82\">选好这台设备可访问的学生，生成六位配对码。教师端输入配对码后即可连接。</span></p>\n  <div class=\"line\">\n    <select id=\"pair-scope\" aria-label=\"新设备学生范围\" data-host-ui-aria-label=\"%E6%96%B0%E8%AE%BE%E5%A4%87%E5%AD%A6%E7%94%9F%E8%8C%83%E5%9B%B4\"><option value=\"all\" data-host-ui-key=\"%E5%85%A8%E9%83%A8%E5%AD%A6%E7%94%9F\">全部学生</option><option value=\"selected\" data-host-ui-key=\"%E6%8C%87%E5%AE%9A%E5%AD%A6%E7%94%9F%E5%90%8D%E5%8D%95\">指定学生名单</option></select>\n    <label><input type=\"checkbox\" id=\"pair-agent\"><span data-host-ui-key=\"%20%E5%85%81%E8%AE%B8%E5%A4%96%E9%83%A8%20Agent%20%E5%8F%AA%E8%AF%BB%E6%9F%A5%E8%AF%A2\"> 允许外部 Agent 只读查询</span></label>\n  </div>\n  <div id=\"pair-students\" class=\"roster\" hidden></div>\n  <div class=\"line\"><button id=\"issue\"><span data-host-ui-key=\"%E7%94%9F%E6%88%90%E9%85%8D%E5%AF%B9%E7%A0%81\">生成配对码</span></button><button id=\"cancel\" hidden><span data-host-ui-key=\"%E4%BD%9C%E5%BA%9F%E9%85%8D%E5%AF%B9%E7%A0%81\">作废配对码</span></button></div>\n  <p id=\"pair-result\" role=\"status\" hidden><strong id=\"pair-code\" style=\"font-size: 28px; letter-spacing: .16em\"></strong> <span id=\"pair-time\"></span></p>\n  <label><span data-host-ui-key=\"%E4%B8%BB%E6%9C%BA%E5%9C%B0%E5%9D%80%EF%BC%88%E8%B7%A8%E7%BD%91%E6%88%96%E6%9C%AA%E5%8F%91%E7%8E%B0%E4%B8%BB%E6%9C%BA%E6%97%B6%E4%BD%BF%E7%94%A8%EF%BC%89\">主机地址（跨网或未发现主机时使用）</span><select id=\"address\" aria-label=\"主机地址\" data-host-ui-aria-label=\"%E4%B8%BB%E6%9C%BA%E5%9C%B0%E5%9D%80\"></select></label>\n</article>\n<div id=\"message\" role=\"status\"></div>\n<div id=\"devices\"></div>\n</div>";

  function mount(layout) {
    const section = layout.parentElement;
    const panelHeading = section.querySelector(':scope > .panel-heading');
    const topbar = layout.closest('.workspace')?.querySelector(':scope > .topbar');
    const heading = topbar?.querySelector('h1');
    const description = topbar?.querySelector('p');
    panelHeading?.classList.add('windows-teacher-connect-heading-hidden');
    const originalTitle = heading?.textContent;
    const originalDescription = description?.textContent;
    if (heading) heading.textContent = hut("主机连接");
    if (description) description.textContent = hut("管理学生端与教师端设备的连接。");

    const tabs = document.createElement('div');
    tabs.className = 'windows-teacher-connect-tabs';
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', hut("主机连接类型"));

    const teacherPanel = document.createElement('div');
    teacherPanel.className = 'windows-teacher-connect-panel';
    teacherPanel.id = 'windows-teacher-connect-panel';
    teacherPanel.setAttribute('role', 'tabpanel');
    teacherPanel.setAttribute('aria-labelledby', 'windows-teacher-connect-teacher');
    const studentPanelId = 'windows-teacher-connect-student-panel';
    const originalId = layout.id;
    const originalRole = layout.getAttribute('role');
    const originalLabel = layout.getAttribute('aria-labelledby');
    layout.id = studentPanelId;
    layout.setAttribute('role', 'tabpanel');
    layout.setAttribute('aria-labelledby', 'windows-teacher-connect-student');
    const modes = [['student', '学生端连接', studentPanelId], ['teacher', '教师端连接', teacherPanel.id]];
    let disposeAdmin;
    let active = 'student';

    function activate(mode) {
      active = mode;
      for (const button of tabs.querySelectorAll('button')) {
        const selected = mode === button.dataset.mode;
        button.setAttribute('aria-selected', String(selected));
        button.tabIndex = selected ? 0 : -1;
      }
      layout.classList.toggle('windows-teacher-student-panel-hidden', mode === 'teacher');
      teacherPanel.hidden = mode !== 'teacher';
      if (mode === 'teacher' && !disposeAdmin) {
        const shadow = teacherPanel.attachShadow({ mode: 'open' });
        const staticMarkup = document.createElement('template');
        staticMarkup.innerHTML = template;
        shadow.append(staticMarkup.content.cloneNode(true));
        window.refreshHostUiMarkup?.(shadow);
        disposeAdmin = window.mountWindowsTeacherAdmin(shadow, window.windowsTeacherConnection);
      }
    }

    for (const [mode, label, target] of modes) {
      const button = document.createElement('button');
      button.type = 'button';
      button.id = 'windows-teacher-connect-' + mode;
      button.dataset.mode = mode;
      button.textContent = hut(label);
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-controls', target);
      button.addEventListener('click', () => activate(mode));
      button.addEventListener('keydown', event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const next = event.key === 'Home' ? 'student' : event.key === 'End' ? 'teacher' : active === 'student' ? 'teacher' : 'student';
        activate(next);
        tabs.querySelector('[data-mode="' + next + '"]').focus();
      });
      tabs.append(button);
    }
    layout.before(tabs);
    layout.after(teacherPanel);
    activate('student');

    return {
      layout,
      destroy() {
        disposeAdmin?.();
        tabs.remove();
        teacherPanel.remove();
        if (layout.id === studentPanelId) layout.id = originalId;
        if (originalRole === null) layout.removeAttribute('role'); else layout.setAttribute('role', originalRole);
        if (originalLabel === null) layout.removeAttribute('aria-labelledby'); else layout.setAttribute('aria-labelledby', originalLabel);
        layout.classList.remove('windows-teacher-student-panel-hidden');
        panelHeading?.classList.remove('windows-teacher-connect-heading-hidden');
        if (heading?.textContent === hut('主机连接')) heading.textContent = originalTitle;
        if (description?.textContent === hut('管理学生端与教师端设备的连接。')) description.textContent = originalDescription;
      },
    };
  }

  const root = document.getElementById('root');
  if (!root || !window.windowsTeacherConnection || !window.mountWindowsTeacherAdmin) return;
  let queued = false;
  const sync = () => {
    queued = false;
    const layout = root.querySelector('.settings-page-layout .connection-status-grid')?.closest('.settings-page-layout');
    if (layout === mounted?.layout) return;
    mounted?.destroy();
    mounted = layout ? mount(layout) : undefined;
  };
  const observer = new MutationObserver(() => {
    if (!queued) { queued = true; queueMicrotask(sync); }
  });
  observer.observe(root, { childList: true, subtree: true });
  sync();
})();

})();
