const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('terminalBridge', {
  getConfig: () => ipcRenderer.invoke('terminal:get-config'),
  getTailscaleStatus: () => ipcRenderer.invoke('terminal:get-tailscale-status'),
  openTailscale: () => ipcRenderer.invoke('terminal:open-tailscale'),
  downloadTailscale: () => ipcRenderer.invoke('terminal:download-tailscale'),
  getPairingState: (query = '') => ipcRenderer.invoke('terminal:get-pairing-state', query),
  findLanHosts: (query = '') => ipcRenderer.invoke('terminal:find-lan-hosts', query),
  requestHostPair: (hostDeviceId) => ipcRenderer.invoke('terminal:request-host-pair', hostDeviceId),
  cancelPairRequest: () => ipcRenderer.invoke('terminal:cancel-pair-request'),
  acceptPairInvite: () => ipcRenderer.invoke('terminal:accept-pair-invite'),
  rejectPairInvite: () => ipcRenderer.invoke('terminal:reject-pair-invite'),
  copyMachineCode: () => ipcRenderer.invoke('terminal:copy-machine-code'),
  pair: (input) => ipcRenderer.invoke('terminal:pair', input),
  disconnect: () => ipcRenderer.invoke('terminal:disconnect'),
  loadState: () => ipcRenderer.invoke('terminal:load-state'),
  setMode: (terminalMode) => ipcRenderer.invoke('terminal:set-mode', terminalMode),
  loginStudent: (loginId) => ipcRenderer.invoke('terminal:login-student', loginId),
  logoutStudent: () => ipcRenderer.invoke('terminal:logout-student'),
  getAgentCapture: () => ipcRenderer.invoke('terminal:get-agent-capture'),
  setAgentCapture: (enabled) => ipcRenderer.invoke('terminal:set-agent-capture', enabled),
  runAgentCapture: () => ipcRenderer.invoke('terminal:run-agent-capture'),
  getAgentBridge: () => ipcRenderer.invoke('terminal:get-agent-bridge'),
  revokeAgentBridge: () => ipcRenderer.invoke('terminal:revoke-agent-bridge'),
  manageAgentBridge: (provider, action) => ipcRenderer.invoke('terminal:manage-agent-bridge', provider, action),
  showCompanion: () => ipcRenderer.invoke('terminal:show-companion'),
  showCompanionPanel: (mode) => ipcRenderer.invoke('terminal:show-companion-panel', mode),
  getUploadQueue: () => ipcRenderer.invoke('terminal:get-upload-queue'),
  retryUploadQueue: () => ipcRenderer.invoke('terminal:retry-upload-queue'),
  acknowledgeUploadGeneration: () => ipcRenderer.invoke('terminal:acknowledge-upload-generation'),
  chooseAndUploadFiles: (target) => ipcRenderer.invoke('terminal:choose-files', target),
  chooseAutoFolder: () => ipcRenderer.invoke('terminal:choose-auto-folder'),
  configureAutoDelivery: (input) => ipcRenderer.invoke('terminal:configure-auto-delivery', input),
  runAutoDelivery: () => ipcRenderer.invoke('terminal:run-auto-delivery'),
  getLearningCapabilities: () => ipcRenderer.invoke('terminal:learning-capabilities'),
  getPracticeDashboard: () => ipcRenderer.invoke('terminal:practice-dashboard'),
  publicationAction: (action,input) => ipcRenderer.invoke('terminal:publication-action',action,input),
  startPracticeCard: (cardId) => ipcRenderer.invoke('terminal:practice-start', cardId),
  submitPracticeCard: (cardId, input) => ipcRenderer.invoke('terminal:practice-submit', cardId, input),
  readAcademicsGrowth: input => ipcRenderer.invoke('terminal:academics-growth-read',input),
  getPlanningView: (kind) => ipcRenderer.invoke('terminal:planning-view', kind),
  getPlanningFavorites: (kind) => ipcRenderer.invoke('terminal:planning-favorites', kind),
  setPlanningFavorite: (kind, versionId, candidateId, saved) => ipcRenderer.invoke('terminal:set-planning-favorite', kind, versionId, candidateId, saved),
  getLearningInbox: () => ipcRenderer.invoke('terminal:learning-inbox'),
  submitLearningInbox: (input) => ipcRenderer.invoke('terminal:submit-learning-inbox', input),
  listLearningReports: () => ipcRenderer.invoke('terminal:list-learning-reports'),
  getLearningStatus: () => ipcRenderer.invoke('terminal:get-learning-status'),
  submitLearningStatus: (input) => ipcRenderer.invoke('terminal:submit-learning-status', input),
  getProjectComprehensiveReport: (projectId) => ipcRenderer.invoke('terminal:get-project-comprehensive-report', projectId),
  listKnowledgeGrowthWeeks: () => ipcRenderer.invoke('terminal:list-knowledge-growth-weeks'),
  getKnowledgeGrowthImage: (week) => ipcRenderer.invoke('terminal:get-knowledge-growth-image', week),
  getLearningTrajectory: () => ipcRenderer.invoke('terminal:get-learning-trajectory'),
  uploadCapturedMedia: (input, target) => ipcRenderer.invoke('terminal:upload-captured-media', input, target),
  quickScreenshot: (sourceId, target) => ipcRenderer.invoke('terminal:quick-screenshot', sourceId, target),
  exportKnowledgeGrowthImage: (input, action) => ipcRenderer.invoke('terminal:export-knowledge-growth-image', input, action),
  exportStudentMaterialStatsImage: (input, action) => ipcRenderer.invoke('terminal:export-student-material-stats-image', input, action),
  chooseConversationFile: () => ipcRenderer.invoke('terminal:choose-conversation-file'),
  previewConversationLink: (url) => ipcRenderer.invoke('terminal:preview-conversation-link', url),
  submitConversation: (input) => ipcRenderer.invoke('terminal:submit-conversation', input),
  takeConversationImport: () => ipcRenderer.invoke('terminal:take-conversation-import'),
  checkUpdate: () => ipcRenderer.invoke('terminal:check-update'),
  downloadUpdate: (update) => ipcRenderer.invoke('terminal:download-update', update),
  getGrowthSummary: () => ipcRenderer.invoke('terminal:get-growth-summary'),
  readLearningReport: (reportId) => ipcRenderer.invoke('terminal:read-learning-report', reportId),
  listArchiveFiles: () => ipcRenderer.invoke('terminal:list-archive-files'),
  readArchiveFile: (relativePath) => ipcRenderer.invoke('terminal:read-archive-file', relativePath),
  listProjectKnowledgeFiles: (projectId) => ipcRenderer.invoke('terminal:list-project-knowledge-files', projectId),
  readProjectKnowledgeFile: (projectId, relativePath) => ipcRenderer.invoke('terminal:read-project-knowledge-file', projectId, relativePath),
  getProjectMaterialView: (projectId, query) => ipcRenderer.invoke('terminal:get-project-material-view', projectId, query),
  readProjectKnowledgeDocument: (projectId, documentId) => ipcRenderer.invoke('terminal:read-project-knowledge-document', projectId, documentId),
  getProjectClassificationSuggestions: (projectId, query) => ipcRenderer.invoke('terminal:get-project-classification-suggestions', projectId, query),
  submitProjectClassificationSuggestions: (projectId, input) => ipcRenderer.invoke('terminal:submit-project-classification-suggestions', projectId, input),
  applyProjectClassifications: (projectId, input) => ipcRenderer.invoke('terminal:apply-project-classifications', projectId, input),
  getProjectMaterialOrganization: (projectId) => ipcRenderer.invoke('terminal:get-project-material-organization', projectId),
  runProjectMaterialOrganization: (projectId, input) => ipcRenderer.invoke('terminal:run-project-material-organization', projectId, input),
  retryProjectMaterialOrganization: (projectId, operationId, input) => ipcRenderer.invoke('terminal:retry-project-material-organization', projectId, operationId, input),
  downloadProjectMaterialVersion: (projectId, materialId, version, title) => ipcRenderer.invoke('terminal:download-project-material-version', projectId, materialId, version, title),
  listCourses: () => ipcRenderer.invoke('terminal:list-courses'),
  openCourse: (courseId) => ipcRenderer.invoke('terminal:open-course', courseId),
  closeCourse: () => ipcRenderer.invoke('terminal:close-course'),
  setCourseViewTop: (top) => ipcRenderer.invoke('terminal:set-course-view-top', top),
  setCourseLearningFullscreen: (enabled) => ipcRenderer.invoke('terminal:set-course-learning-fullscreen', Boolean(enabled)),
  listCaptureSources: () => ipcRenderer.invoke('terminal:list-capture-sources'),
  startCapture: (input) => ipcRenderer.invoke('terminal:start-capture', input),
  openLearningMode: () => ipcRenderer.invoke('terminal:open-learning-mode'),
  stopCapture: () => ipcRenderer.invoke('terminal:stop-capture'),
  captureControl: (action) => ipcRenderer.invoke('terminal:capture-control', action),
  uploadCapture: (input) => ipcRenderer.invoke('terminal:upload-capture', input),
  onUploadProgress: (handler) => ipcRenderer.on('terminal:upload-progress', (_event, payload) => handler(payload)),
  onUploadQueueChanged: (handler) => {
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('terminal:upload-queue-changed', listener);
    return () => ipcRenderer.removeListener('terminal:upload-queue-changed', listener);
  },
  onAutoDelivery: (handler) => ipcRenderer.on('terminal:auto-delivery', (_event, payload) => handler(payload)),
  onCaptureChanged: (handler) => ipcRenderer.on('terminal:capture-changed', (_event, payload) => handler(payload)),
  onCourseBrowserChanged: (handler) => ipcRenderer.on('terminal:course-browser-changed', (_event, payload) => handler(payload)),
  onCourseLearningFullscreen: (handler) => {
    const listener = (_event, payload) => handler(payload || { enabled: false });
    ipcRenderer.on('terminal:course-learning-fullscreen', listener);
    return () => ipcRenderer.removeListener('terminal:course-learning-fullscreen', listener);
  },
  onAgentCaptureChanged: (handler) => {
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('terminal:agent-capture-changed', listener);
    return () => ipcRenderer.removeListener('terminal:agent-capture-changed', listener);
  },
  onPairingChanged: (handler) => {
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('terminal:pairing-changed', listener);
    return () => ipcRenderer.removeListener('terminal:pairing-changed', listener);
  },
  onCompanionNavigate: (handler) => {
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('terminal:companion-navigate', listener);
    return () => ipcRenderer.removeListener('terminal:companion-navigate', listener);
  },
  onConversationImport: (handler) => {
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('terminal:conversation-import', listener);
    return () => ipcRenderer.removeListener('terminal:conversation-import', listener);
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
