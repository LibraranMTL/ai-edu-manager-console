'use strict';
function exposeHostUiLocale({ contextBridge, ipcRenderer }, createLocalizer) {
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
}
module.exports = { exposeHostUiLocale };
