'use strict';

(() => {
  let mounted;
  const template = /* teacher-admin-template */ '';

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
