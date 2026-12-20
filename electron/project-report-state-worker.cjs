'use strict';
const fs = require('node:fs');
const { parentPort, workerData } = require('node:worker_threads');
const { createProjectReportStore } = require('./project-report-state.cjs');

try {
  const { dbPath } = workerData;
  const store = createProjectReportStore({ dbPath });
  store.close();
  const stat = fs.statSync(dbPath);
  parentPort.postMessage({ ok: true, identity: { dev: String(stat.dev), ino: String(stat.ino) } });
} catch (error) {
  parentPort.postMessage({ ok: false, code: error.code || 'project_report_db_unavailable', message: error.message });
}
