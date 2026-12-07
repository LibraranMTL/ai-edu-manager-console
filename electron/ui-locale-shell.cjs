'use strict';
const { createHostUiLocalizer } = require('../shared/host-ui-localization.cjs');
const LANGUAGES = new Set(['zh-CN', 'en']);
function installHostUiShell({ dialog, Menu, ipcMain, readLanguage, writeLanguage, broadcast = () => {}, catalogue, allowedSender }) {
  // Student packages supply a bounded catalogue and do not ship the host one.
  if (!catalogue) throw Error('UI catalogue is required');
  const localizer = createHostUiLocalizer(catalogue, { locale: readLanguage() || 'zh-CN' });
  function options(value, kind) {
    if (!localizer.english() || !value || typeof value !== 'object') return value;
    const result = { ...value };
    for (const key of ['title', 'message', 'detail', 'buttonLabel', 'checkboxLabel']) if (typeof value[key] === 'string') result[key] = localizer.text(value[key]);
    if (Array.isArray(value.buttons)) result.buttons = value.buttons.map(label => localizer.text(label));
    if (Array.isArray(value.filters)) result.filters = value.filters.map(filter => ({ ...filter, name: localizer.text(filter.name) }));
    if (!result.buttonLabel && kind === 'open') result.buttonLabel = 'Open';
    if (!result.buttonLabel && kind === 'save') result.buttonLabel = 'Save';
    // defaultPath, IDs, indices and extensions are data, never translations.
    return result;
  }
  for (const [name, kind] of [['showOpenDialog', 'open'], ['showOpenDialogSync', 'open'], ['showSaveDialog', 'save'], ['showSaveDialogSync', 'save'], ['showMessageBox', 'message'], ['showMessageBoxSync', 'message']]) {
    if (typeof dialog[name] !== 'function') continue;
    const original = dialog[name].bind(dialog);
    dialog[name] = (...args) => { const last = args.length - 1; args[last] = options(args[last], kind); return original(...args); };
  }
  if (Menu?.buildFromTemplate) {
    const build = Menu.buildFromTemplate.bind(Menu);
    const project = rows => rows.map(row => ({ ...row, ...(typeof row.label === 'string' ? { label: localizer.text(row.label) } : {}), ...(Array.isArray(row.submenu) ? { submenu: project(row.submenu) } : {}) }));
    Menu.buildFromTemplate = rows => build(localizer.english() ? project(rows) : rows);
  }
  const allowed = allowedSender || (event => /^(file:|data:text\/html)/.test(String(event.senderFrame?.url || '')));
  ipcMain.handle('host-ui:bootstrap', event => allowed(event) ? { ok: true, locale: localizer.getLocale(), catalogue } : { ok: false, code: 'UI_LOCALE_FORBIDDEN' });
  ipcMain.handle('host-ui:set-locale', (event, locale) => {
    if (!allowed(event) || !LANGUAGES.has(locale)) return { ok: false, code: 'UI_LOCALE_INVALID' };
    if (locale !== localizer.getLocale()) { writeLanguage(locale); localizer.setLocale(locale); broadcast(locale); }
    return { ok: true, locale };
  });
  return { localizer, options };
}
module.exports = { installHostUiShell };

