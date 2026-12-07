'use strict';

(() => {
  let mounted;
  const template = "<style>\nbody{margin:0;padding:32px;font:15px/1.6 \"Microsoft YaHei UI\",sans-serif;background:#f8f4f7;color:#2c1634}\nh1{line-height:1.15;margin:0 0 16px}h2{font-size:18px}article{padding:16px;border:1px solid #dfcfdf;border-radius:12px;background:white;margin:16px 0}\nbutton,select{padding:8px 12px;border:1px solid #bd99bc;border-radius:8px;background:white;color:inherit;font:inherit;margin:3px}\nbutton{cursor:pointer}button:disabled{opacity:.45;cursor:default}label{display:inline-block;margin:3px 12px 3px 0}.roster{max-height:160px;overflow:auto}.line{display:flex;flex-wrap:wrap;align-items:center}#message{min-height:1.6em}\n.teacher-embedded{color:#2c1634;font:inherit}.teacher-embedded>h1{display:none}</style><div class=\"teacher-embedded\">\n<h1>Windows 教师设备管理</h1>\n<div class=\"line\"><strong id=\"state\"></strong><button id=\"toggle\"></button><button id=\"refresh\">刷新设备</button></div>\n<article>\n  <h2>连接一台教师电脑</h2>\n  <p>选好这台设备可访问的学生，生成六位配对码。教师端输入配对码后即可连接。</p>\n  <div class=\"line\">\n    <select id=\"pair-scope\" aria-label=\"新设备学生范围\"><option value=\"all\">全部学生</option><option value=\"selected\">指定学生名单</option></select>\n    <label><input type=\"checkbox\" id=\"pair-agent\"> 允许外部 Agent 只读查询</label>\n  </div>\n  <div id=\"pair-students\" class=\"roster\" hidden></div>\n  <div class=\"line\"><button id=\"issue\">生成配对码</button><button id=\"cancel\" hidden>作废配对码</button></div>\n  <p id=\"pair-result\" role=\"status\" hidden><strong id=\"pair-code\" style=\"font-size: 28px; letter-spacing: .16em\"></strong> <span id=\"pair-time\"></span></p>\n  <label>主机地址（跨网或未发现主机时使用）<select id=\"address\" aria-label=\"主机地址\"></select></label>\n</article>\n<div id=\"message\" role=\"status\"></div>\n<div id=\"devices\"></div>\n</div>";

  function mount(layout) {
    const section = layout.parentElement;
    const panelHeading = section.querySelector(':scope > .panel-heading');
    const topbar = layout.closest('.workspace')?.querySelector(':scope > .topbar');
    const heading = topbar?.querySelector('h1');
    const description = topbar?.querySelector('p');
    panelHeading?.classList.add('windows-teacher-connect-heading-hidden');
    const originalTitle = heading?.textContent;
    const originalDescription = description?.textContent;
    if (heading) heading.textContent = '主机连接';
    if (description) description.textContent = '管理学生端与教师端设备的连接。';

    const tabs = document.createElement('div');
    tabs.className = 'windows-teacher-connect-tabs';
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', '主机连接类型');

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
        disposeAdmin = window.mountWindowsTeacherAdmin(shadow, window.windowsTeacherConnection);
      }
    }

    for (const [mode, label, target] of modes) {
      const button = document.createElement('button');
      button.type = 'button';
      button.id = 'windows-teacher-connect-' + mode;
      button.dataset.mode = mode;
      button.textContent = label;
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
        if (heading?.textContent === '主机连接') heading.textContent = originalTitle;
        if (description?.textContent === '管理学生端与教师端设备的连接。') description.textContent = originalDescription;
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
