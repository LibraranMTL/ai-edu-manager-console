'use strict';
// Only source-marked UI nodes are translated. User content has no such marker.
(() => {
  const api = window.hostUiLocalization;
  if (!api) return;
  const key = value => { try { return decodeURIComponent(value); } catch { return value; } };
  function refresh(root = document) {
    for (const node of root.querySelectorAll('[data-host-ui-key]')) node.textContent = api.text(key(node.dataset.hostUiKey));
    for (const attribute of ['title', 'placeholder', 'aria-label', 'alt']) {
      const marker = `data-host-ui-${attribute}`;
      for (const node of root.querySelectorAll(`[${marker}]`)) node.setAttribute(attribute, api.text(key(node.getAttribute(marker))));
    }
    for (const node of root.querySelectorAll('*')) if (node.shadowRoot) refresh(node.shadowRoot);
    document.documentElement.lang = api.getLocale();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => refresh(), { once: true });
  else refresh();
  api.onLocale(() => refresh());
  window.refreshHostUiMarkup = refresh;
})();
