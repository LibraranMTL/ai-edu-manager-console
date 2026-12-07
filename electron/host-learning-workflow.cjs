'use strict';
const crypto = require('node:crypto');
const { reportLocale, message } = require('../shared/host-language.cjs');
const kinds = Object.freeze({ profile: 'learning_profile', changes: 'learning_changes', stage: 'learning_stage' });
const writes = new Set(['create', 'import', 'digest', 'language', 'generate', 'export']);
const decode = value => typeof value === 'string' ? JSON.parse(value) : value;
function createHostLearningWorkflow(deps) {
  let creation = Promise.resolve();
  async function action(input = {}) {
    const locale = reportLocale(input.uiLocale);
    const reply = (code, data = {}) => ({ ok: true, ...data, ...message(code, locale) });
    if (!['license', 'activate', 'students', 'create', 'import', 'digest', 'status', 'language', 'generate', 'reports', 'read', 'export'].includes(input.action)) throw Error('Unknown learning workflow action');
    if (input.action === 'license') return reply('WORKFLOW_READY', { licenseActive: deps.licenseActive() });
    if (input.action === 'activate') {
      const code = String(input.code || '').trim();
      if (!code || code.length > 16384) throw Error('Enter an activation code');
      const result = decode(await deps.activate(code));
      return { ok: result?.ok === true, licenseActive: deps.licenseActive(), ...message(result?.ok ? 'WORKFLOW_READY' : 'WORKFLOW_FAILED', locale), diagnostic: result?.ok ? undefined : result?.message };
    }
    if (writes.has(input.action) && !deps.licenseActive()) return { ok: false, licenseActive: false, ...message('LICENSE_REQUIRED', locale) };
    if (input.action === 'students') return reply('WORKFLOW_READY', { students: deps.students().map(({ id, name, grade, school, reportLocale: language }) => ({ id, name, grade, school, reportLocale: reportLocale(language) })) });
    if (input.action === 'create') {
      const create = async () => {
        const name = String(input.name || '').trim();
        if (!name || name.length > 24 || /[\\/:*?"<>|\r\n]/.test(name)) throw Error('Use a name of 1–24 characters without filename delimiters');
        const students = deps.students();
        const requestId = String(input.requestId || '');
        if (!/^[\w-]{8,100}$/.test(requestId)) throw Error('A creation request ID is required');
        const existing = students.find(s => s.creationRequestId === requestId);
        if (existing) return reply('STUDENT_CREATED', { student: existing, replayed: true });
        if (students.some(s => s.name === name) || deps.workspaceExists(name)) throw Error('A record or workspace with this name already exists. Select the existing record.');
        const language = reportLocale(input.reportLocale);
        const learningLanguage = reportLocale(input.learningLanguage);
        const initialized = decode(await deps.initialize(name, learningLanguage));
        if (!initialized?.ok) return { ...initialized, ok: false, ...message('WORKFLOW_FAILED', locale), diagnostic: initialized?.message };
        const student = deps.normalize({ id: crypto.randomUUID(), name, grade: String(input.grade || '').slice(0,80), school: String(input.school || '').slice(0,160),
          creationRequestId: requestId, reportLocale: language, languageProfile: { primaryLanguage: learningLanguage, supportLanguage: '' },
          ...Object.fromEntries(['rootPath', 'rawPath', 'summaryPath', 'agentPath', 'outputPath'].map(k => [k, initialized[k]])),
          createdAt: new Date().toISOString(), status: 'ready', knowledgeBaseMode: 'standard', agentTool: 'workbuddy' });
        await deps.saveStudents([student, ...deps.students()]);
        return reply('STUDENT_CREATED', { student });
      };
      const result = creation.then(create);
      creation = result.catch(() => {});
      return result;
    }
    const student = deps.students().find(s => String(s.id) === String(input.studentId || ''));
    if (!student) throw Error('Student record not found');
    const reportId = String(input.reportId || 'profile');
    if (['generate', 'read', 'export'].includes(input.action) && !Object.hasOwn(kinds, reportId)) throw Error('Unknown report type');
    if (input.action === 'language') {
      const language = reportLocale(input.reportLocale);
      await deps.saveStudents(deps.students().map(s => s.id === student.id ? { ...s, reportLocale: language } : s));
      return reply('REPORT_LANGUAGE_SAVED', { reportLocale: language });
    }
    if (input.action === 'import') {
      const picked = await deps.pickFiles(locale);
      if (picked.canceled || !picked.filePaths?.length) return reply('IMPORT_CANCELLED', { cancelled: true, imported: 0 });
      if (!deps.students().some(s => s.id === student.id)) throw Error('Student record changed while selecting files');
      const imported = decode(await deps.importFiles(student.id, picked.filePaths));
      const ok = imported.ok === true || (imported.imported === 0 && imported.failed === 0 && Number.isInteger(imported.skipped) && imported.skipped > 0);
      return { ...imported, ok, ...message(ok ? imported.failed > 0 ? 'IMPORT_PARTIAL' : 'IMPORT_COMPLETE' : 'WORKFLOW_FAILED', locale), diagnostic: !ok || imported.failed > 0 ? imported.message : undefined };
    }
    let result, code = 'WORKFLOW_READY';
    if (input.action === 'digest') { result = decode(await deps.digest(student.id)); code = 'DIGEST_STARTED'; }
    else if (input.action === 'status') result = decode(await deps.status(student.id));
    else if (input.action === 'reports') result = decode(await deps.reports(student.id));
    else if (input.action === 'generate') { result = decode(await deps.generate(student.id, [kinds[reportId]])); code = 'REPORTS_REQUESTED';
      if (result?.ok && !result.started?.length && result.skipped?.length) return { ...result, ok: false, ...message(result.skipped.every(item => item.deferred) ? 'REPORTS_WAITING' : 'WORKFLOW_FAILED', locale), diagnostic: result.skipped.map(item => item.message).filter(Boolean).join('\n') };
    }
    else if (input.action === 'read') result = decode(await deps.read(student.id, reportId));
    else if (input.action === 'export') {
      if (!['markdown', 'pdf'].includes(input.format)) throw Error('Unsupported export format');
      result = decode(await deps.export(student.id, reportId, input.format));
    }
    return { ...result, ...message(result?.ok === false ? 'WORKFLOW_FAILED' : code, locale), diagnostic: result?.ok === false ? result.message : undefined };
  }
  return { action: async input => {
    try { return await action(input); }
    catch (error) { return { ok: false, ...message('WORKFLOW_FAILED', ['en','en-US','en-GB'].includes(input?.uiLocale) ? 'en' : 'zh-CN'), diagnostic: String(error.message || error), code: error.code }; }
  } };
}
module.exports = { createHostLearningWorkflow };
