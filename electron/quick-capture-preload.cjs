'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const result = value => typeof value === 'string' ? JSON.parse(value) : value;

contextBridge.exposeInMainWorld('QuickCapture', {
  invoke(action, input) { return ipcRenderer.invoke('quick-capture:action', String(action || ''), input).then(result); },
  onState(callback) {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('quick-capture:state', listener);
    return () => ipcRenderer.removeListener('quick-capture:state', listener);
  },
});






// BEGIN HOST UI LOCALE
(function exposeHostUiLocale({ contextBridge, ipcRenderer }, createLocalizer) {
  if (typeof ipcRenderer.on !== 'function' || typeof ipcRenderer.invoke !== 'function') return;
  let localizer = createLocalizer({}), languageEvent = false;
  const callbacks = new Set();
  const notify = () => { for (const callback of callbacks) callback(localizer.getLocale()); };
  ipcRenderer.on('host-ui:locale', (_event, value) => { languageEvent = true; localizer.setLocale(value); notify(); });
  const ready = ipcRenderer.invoke('host-ui:bootstrap').then(value => {
    if (!value?.ok) throw Error('Host UI language resources unavailable');
    localizer = createLocalizer(value.catalogue, { locale: languageEvent ? localizer.getLocale() : value.locale });
    notify();
  }).catch(() => {
    // Shared native windows also run in older student/teacher clients. Their
    // original Chinese UI remains usable without a Windows-host locale service.
    localizer = createLocalizer({});
    notify();
  });
  contextBridge.exposeInMainWorld('hostUiLocalization', {
    ready: () => ready,
    getLocale: () => localizer.getLocale(),
    text: value => localizer.text(value),
    format: (key, values) => localizer.format(key, values),
    setLocale: value => ipcRenderer.invoke('host-ui:set-locale', value),
    onLocale: callback => { callbacks.add(callback); return () => callbacks.delete(callback); },
  });
})(require('electron'), (function createHostUiLocalizer(catalog, { locale = 'zh-CN', onMissing = () => {} } = {}) {
  const han = /[\u3400-\u9fff]/u;
  const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\
// BEGIN HOST UI LOCALE
(function exposeHostUiLocale({ contextBridge, ipcRenderer }, createLocalizer) {
  if (typeof ipcRenderer.on !== 'function' || typeof ipcRenderer.invoke !== 'function') return;
  let localizer = createLocalizer({}), languageEvent = false;
  const callbacks = new Set();
  const notify = () => { for (const callback of callbacks) callback(localizer.getLocale()); };
  ipcRenderer.on('host-ui:locale', (_event, value) => { languageEvent = true; localizer.setLocale(value); notify(); });
  const ready = ipcRenderer.invoke('host-ui:bootstrap').then(value => {
    if (!value?.ok) throw Error('Host UI language resources unavailable');
    localizer = createLocalizer(value.catalogue, { locale: languageEvent ? localizer.getLocale() : value.locale });
    notify();
  }).catch(() => {
    // Shared native windows also run in older student/teacher clients. Their
    // original Chinese UI remains usable without a Windows-host locale service.
    localizer = createLocalizer({});
    notify();
  });
  contextBridge.exposeInMainWorld('hostUiLocalization', {
    ready: () => ready,
    getLocale: () => localizer.getLocale(),
    text: value => localizer.text(value),
    format: (key, values) => localizer.format(key, values),
    setLocale: value => ipcRenderer.invoke('host-ui:set-locale', value),
    onLocale: callback => { callbacks.add(callback); return () => callbacks.delete(callback); },
  });
})(require('electron'), (function createHostUiLocalizer(catalog, { locale = 'zh-CN', onMissing = () => {} } = {}) {
  const han = /[\u3400-\u9fff]/u;
  const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let language = locale;
  const templates = [];
  for (const [source, target] of Object.entries(catalog)) {
    if (!/\{\d+\}/.test(source)) continue;
    const parts = source.split(/(\{\d+\})/g), ids = [];
    if (parts.some((part, i) => i > 0 && i < parts.length - 1 && !part)) continue;
    const pattern = parts.map(part => /^\{\d+\}$/.test(part) ? (ids.push(Number(part.slice(1, -1))), '([\\s\\S]*?)') : escape(part)).join('');
    templates.push({ source, target, ids, regex: new RegExp('^' + pattern + '$', 'u'), prefix: parts[0], suffix: parts.at(-1) });
  }
  templates.sort((a, b) => b.source.length - a.source.length);
  const english = () => /^en(?:-|$)/i.test(language);
  function format(key, values = []) {
    const template = english() ? catalog[key] : key;
    if (template == null && han.test(key)) onMissing(key);
    return String(template ?? key).replace(/\{(\d+)\}/g, (token, id) => id < values.length ? String(values[id] ?? '') : token);
  }
  function text(value) {
    if (!english() || typeof value !== 'string' || !han.test(value)) return value;
    if (Object.hasOwn(catalog, value)) return catalog[value];
    const trimmed = value.trim();
    if (Object.hasOwn(catalog, trimmed)) return value.replace(trimmed, catalog[trimmed]);
    for (const row of templates) {
      if (row.prefix && !value.startsWith(row.prefix) || row.suffix && !value.endsWith(row.suffix)) continue;
      const match = row.regex.exec(value); if (!match) continue;
      const values = [];
      row.ids.forEach((id, i) => { values[id] = match[i + 1]; });
      return row.target.replace(/\{(\d+)\}/g, (token, id) => values[id] ?? token);
    }
    onMissing(value);
    return value;
  }
  return { text, format, getLocale: () => language, setLocale: value => { language = String(value || 'zh-CN'); }, english };
}));
// END HOST UI LOCALE
');
  let language = locale;
  const templates = [];
  for (const [source, target] of Object.entries(catalog)) {
    if (!/\{\d+\}/.test(source)) continue;
    const parts = source.split(/(\{\d+\})/g), ids = [];
    if (parts.some((part, i) => i > 0 && i < parts.length - 1 && !part)) continue;
    const pattern = parts.map(part => /^\{\d+\}$/.test(part) ? (ids.push(Number(part.slice(1, -1))), '([\\s\\S]*?)') : escape(part)).join('');
    templates.push({ source, target, ids, regex: new RegExp('^' + pattern + ', 'u'), prefix: parts[0], suffix: parts.at(-1) });
  }
  templates.sort((a, b) => b.source.length - a.source.length);
  const english = () => /^en(?:-|$)/i.test(language);
  function format(key, values = []) {
    const template = english() ? catalog[key] : key;
    if (template == null && han.test(key)) onMissing(key);
    return String(template ?? key).replace(/\{(\d+)\}/g, (token, id) => id < values.length ? String(values[id] ?? '') : token);
  }
  function text(value) {
    if (!english() || typeof value !== 'string' || !han.test(value)) return value;
    if (Object.hasOwn(catalog, value)) return catalog[value];
    const trimmed = value.trim();
    if (Object.hasOwn(catalog, trimmed)) return value.replace(trimmed, catalog[trimmed]);
    for (const row of templates) {
      if (row.prefix && !value.startsWith(row.prefix) || row.suffix && !value.endsWith(row.suffix)) continue;
      const match = row.regex.exec(value); if (!match) continue;
      const values = [];
      row.ids.forEach((id, i) => { values[id] = match[i + 1]; });
      return row.target.replace(/\{(\d+)\}/g, (token, id) => values[id] ?? token);
    }
    onMissing(value);
    return value;
  }
  return { text, format, getLocale: () => language, setLocale: value => { language = String(value || 'zh-CN'); }, english };
}));
// END HOST UI LOCALE
