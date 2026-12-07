import { ht, hf, hs, useHostUiLocale } from './host-ui-locale';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import './host-learning-workflow.css';
import { readWorkflowBootstrap } from './host-workflow-bootstrap';
const Reader = React.lazy(() => import('./MarkdownView').then(m => ({ default: m.MarkdownView })));
type Student = { id: string; name: string; grade: string; reportLocale?: string };
type Report = { id: string; title: string; exists: boolean; status: string; substantive?: boolean; updatedAt?: string };
type Result = { code?: string; ok?: boolean; licenseActive?: boolean; message?: string; messageCode?: string; diagnostic?: string; students?: Student[]; student?: Student; reports?: Report[]; content?: string; imported?: number; skipped?: number; failed?: number; cancelled?: boolean; pendingCount?: number; processedCount?: number; userStatus?: string; workflow?: Result; path?: string; started?: unknown[]; skippedTasks?: unknown[] };
type Api = { action: (input: Record<string, unknown>) => Promise<Result> };
const statuses: Record<string, [string, string]> = { pending: ['Pending', '待处理'], processing: ['Processing', '处理中'], waiting_result: ['Awaiting results', '等待结果'], completed: ['Completed', '已完成'], partial: ['Partially completed', '部分完成'], needs_help: ['Needs attention', '需要处理'], idle: ['Ready', '已就绪'] };

export function HostLearningWorkflow({ locale, onLanguage, onClose }: { locale: 'en' | 'zh-CN'; onLanguage: (locale: 'en' | 'zh-CN') => void; onClose: () => void }) {
  useHostUiLocale();
  const english = locale === 'en';
  const text = (en: string, zh: string) => english ? en : zh;
  const [students, setStudents] = useState<Student[]>([]), [studentId, setStudentId] = useState('');
  const [name, setName] = useState(''), [grade, setGrade] = useState('');
  const [learningLanguage, setLearningLanguage] = useState('en'), [reportLanguage, setReportLanguage] = useState('en');
  const [reportId, setReportId] = useState('profile'), [reports, setReports] = useState<Report[]>([]), [content, setContent] = useState('');
  const [licenseActive, setLicenseActive] = useState<boolean | null>(null), [activationCode, setActivationCode] = useState('');
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState(''), [diagnostic, setDiagnostic] = useState('');
  const [status, setStatus] = useState<Result | null>(null), [exportPath, setExportPath] = useState('');
  const [imported, setImported] = useState<number | null>(null);
  const identity = useRef(0), lock = useRef(false), requestId = useRef(crypto.randomUUID());
  const invoke = useCallback(async (action: string, extra: Record<string, unknown> = {}) => {
    const api = (window as Window & { hostLearningWorkflow?: Api }).hostLearningWorkflow;
    if (!api) throw Error(locale === 'en' ? 'Open this workflow in the Windows desktop app.' : '请在 Windows 桌面应用中打开。');
    const response = await api.action({ action, uiLocale: locale, studentId, ...extra });
    const result: Result = typeof response === 'string' ? JSON.parse(response) : response;
    if (result.ok === false && !result.messageCode) return { ...result, diagnostic: result.message, message: locale === 'en' ? 'The operation could not be completed. Open details for the original diagnostic.' : '操作未完成，请查看详情。' };
    return result;
  }, [locale, studentId]);
  useEffect(() => {
    let active = true;
    void readWorkflowBootstrap(invoke, () => active).then(result => {
      if (!active || !result) return;
      if (result.license.ok && typeof result.license.licenseActive === 'boolean') setLicenseActive(result.license.licenseActive);
      if (result.students.ok) setStudents(result.students.students || []);
      else { setNotice(result.students.message || ''); setDiagnostic(result.students.diagnostic || ''); }
    }).catch(error => { if (active) setNotice(String(error.message)); });
    return () => { active = false; };
  }, [invoke]);
  const run = async (action: string, extra: Record<string, unknown> = {}) => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setDiagnostic('');
    if (action === 'export') setExportPath('');
    const current = identity.current;
    try {
      const result = await invoke(action, extra);
      if (current !== identity.current) return;
      setNotice(result.message || ''); setDiagnostic(result.diagnostic || '');
      if (typeof result.licenseActive === 'boolean') setLicenseActive(result.licenseActive);
      if (!result.ok) return;
      if (action === 'activate') setActivationCode('');
      if (result.students) setStudents(result.students);
      if (result.student) { setStudents(previous => [result.student!, ...previous.filter(s => s.id !== result.student!.id)]); selectStudent(result.student); requestId.current = crypto.randomUUID(); }
      if (action === 'language') setStudents(previous => previous.map(s => s.id === studentId ? { ...s, reportLocale: reportLanguage } : s));
      if (result.reports) setReports(result.reports.filter(r => r.id !== 'daily'));
      if (action === 'import' && !result.cancelled) setImported((result.imported || 0) + (result.skipped || 0));
      if (action === 'status') setStatus(result);
      if (action === 'digest') { const next = await invoke('status'); if (current === identity.current && next.ok) setStatus(next); }
      if (result.content !== undefined) setContent(result.content);
      if (action === 'export' && result.path) setExportPath(result.path);
      if (action === 'generate' || action === 'read') { const next = await invoke('reports'); if (current === identity.current && next.reports) setReports(next.reports.filter(r => r.id !== 'daily')); }
    } catch (error) { if (current === identity.current) setNotice(error instanceof Error ? error.message : String(error)); }
    finally { lock.current = false; setBusy(false); }
  };
  function selectStudent(student?: Student) {
    identity.current++; setStudentId(student?.id || ''); setReportLanguage(student?.reportLocale || 'en');
    setReports([]); setContent(''); setStatus(null); setExportPath(''); setImported(null); setNotice(''); setDiagnostic('');
  }
  const selected = students.find(s => s.id === studentId);
  const savedLanguage = selected?.reportLocale || 'zh-CN';
  const languageSaved = reportLanguage === savedLanguage;
  const reportTitles: Record<string, string> = { profile: text('Learning profile', '整体画像'), changes: text('Learning changes', '历史变化'), stage: text('Stage summary', '阶段总结') };
  return <main className="learning-workflow" lang={locale}>
    <header className="workflow-header"><div><small>AI EDUCATION MANAGER</small><h1>{text('Your learning workspace', '学生学习工作台')}</h1><p>{text('From original materials to evidence-based learning reports.', '从原始资料到有依据的学情报告。')}</p></div>
      <div className="workflow-header-actions"><label>{text('Interface language', '界面语言')}<select aria-label={text('Interface language', '界面语言')} value={locale} onChange={event => onLanguage(event.target.value as 'en' | 'zh-CN')}><option value="en">English</option><option value="zh-CN">{hs("简体中文", false, false)}</option></select></label><button className="secondary" onClick={onClose} disabled={busy}>{text('Full workspace', '完整工作区')}</button></div></header>
    <ol className="workflow-steps">{[text('Student record', '建立档案'), text('Import materials', '导入资料'), text('Organize & analyze', '整理分析'), text('Learning report', '生成报告'), text('Export', '导出')].map((label, i) => <li key={i}><a href={`#workflow-step-${i + 1}`}><b>{i + 1}</b>{label}</a></li>)}</ol>
    <div className="workflow-notice" role="status" aria-live="polite">{busy ? text('Working…', '正在处理…') : ht(notice) || text('Choose a student or create a new record to begin.', '选择学生或新建档案，开始处理资料。')}{diagnostic && <details><summary>{text('Original diagnostic', '原始诊断')}</summary><pre>{diagnostic}</pre></details>}</div>
    {licenseActive === false && <section className="workflow-card"><h2>{text('Activate your license', '激活许可证')}</h2><p>{text('Enter your purchased activation code. Initial self-service activation requires an internet connection; existing AIE3 codes remain supported.', '输入已购买的激活码。自助激活首次需要联网，继续支持已有 AIE3 授权码。')}</p><form onSubmit={event => { event.preventDefault(); void run('activate', { code: activationCode }); }}><label>{text('Activation code', '激活码')}<input type="password" autoComplete="off" value={activationCode} onChange={event => setActivationCode(event.target.value)} disabled={busy} required /></label><button className="primary" disabled={busy || !activationCode.trim()}>{text('Activate', '激活')}</button></form></section>}
    <section className="workflow-card" id="workflow-step-1"><h2>1. {text('Student record', '学生档案')}</h2><label>{text('Existing student', '已有学生')}<select aria-label={text('Existing student', '已有学生')} value={studentId} disabled={busy} onChange={event => selectStudent(students.find(s => s.id === event.target.value))}><option value="">{text('Select a student', '请选择学生')}</option>{students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label><button className="secondary" disabled={busy} onClick={() => void run('students')}>{text('Refresh student list', '刷新学生列表')}</button>
      <details><summary>{text('Create a student record', '新建学生档案')}</summary><form onSubmit={event => { event.preventDefault(); void run('create', { name, grade, learningLanguage, reportLocale: reportLanguage, requestId: requestId.current }); }}>
        <div className="workflow-fields"><label>{text('Student name', '学生姓名')}<input value={name} maxLength={24} required disabled={busy} onChange={event => { setName(event.target.value); requestId.current = crypto.randomUUID(); }} /></label><label>{text('Grade / stage', '年级／阶段')}<input value={grade} maxLength={80} disabled={busy} onChange={event => setGrade(event.target.value)} /></label>
        <label>{text('Learning language', '主要学习语言')}<select aria-label={text('Learning language', '主要学习语言')} value={learningLanguage} disabled={busy} onChange={event => setLearningLanguage(event.target.value)}><option value="en">English</option><option value="zh-CN">{hs("简体中文", false, false)}</option></select></label></div><button className="primary" disabled={busy || !name.trim()}>{text('Create record', '创建档案')}</button></form></details>
      <div className="workflow-inline"><label>{text('Report language', '报告语言')}<select aria-label={text('Report language', '报告语言')} value={reportLanguage} disabled={busy} onChange={event => { setReportLanguage(event.target.value); setContent(''); setExportPath(''); }}><option value="en">English</option><option value="zh-CN">{hs("简体中文", false, false)}</option></select></label><button className="secondary" disabled={busy || !studentId || languageSaved} onClick={() => void run('language', { reportLocale: reportLanguage })}>{text('Save report language', '保存报告语言')}</button></div>
      <p className="workflow-hint">{text('Report language is separate from interface and learning language. Existing reports and original files are preserved.', '报告语言独立于界面和学习语言。保留已有报告与原始资料。')}</p></section>
    <section className="workflow-card" id="workflow-step-2"><h2>2. {text('Import learning materials', '导入学习资料')}</h2><p>{text('Select original documents, PDFs, text files or images. Duplicate content is detected by the existing import service.', '选择文档、PDF、文本或图片。现有导入服务会检查重复内容。')}</p><button className="primary" disabled={busy || !studentId} onClick={() => void run('import')}>{text('Choose files', '选择文件')}</button>{imported !== null && <p>{text('Imported or already present', '已导入或已存在')}: {imported}</p>}</section>
    <section className="workflow-card" id="workflow-step-3"><h2>3. {text('Organize and analyze', '整理与分析')}</h2><p>{text('Process materials with your configured, authorized AI executor. Source ownership and evidence checks still apply.', '使用已配置和授权的 AI 执行器处理资料，保留资料归属与证据校验。')}</p><div className="workflow-inline"><button className="primary" disabled={busy || !studentId} onClick={() => void run('digest')}>{text('Start processing', '开始处理')}</button><button className="secondary" disabled={busy || !studentId} onClick={() => void run('status')}>{text('Refresh progress', '刷新进度')}</button></div>{status && <dl><dt>{text('Status', '状态')}</dt><dd>{statuses[status.userStatus || 'idle']?.[english ? 0 : 1] || text('Needs attention', '需要处理')}</dd><dt>{text('Pending / processed', '待处理／已处理')}</dt><dd>{status.pendingCount ?? '—'} / {status.processedCount ?? '—'}</dd></dl>}</section>
    <section className="workflow-card" id="workflow-step-4"><h2>4. {text('Generate a learning report', '生成学情报告')}</h2><p>{text('Reports use eligible growth evidence. Missing evidence is stated explicitly; generating a report does not confirm new growth conclusions.', '报告使用符合条件的成长证据，依据不足时明确说明；生成报告不会自动确认新的成长结论。')}</p><div className="workflow-inline"><label>{text('Report type', '报告类型')}<select aria-label={text('Report type', '报告类型')} value={reportId} disabled={busy} onChange={event => { setReportId(event.target.value); setContent(''); setExportPath(''); }}>{Object.entries(reportTitles).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label><button className="primary" disabled={busy || !studentId || !languageSaved} onClick={() => void run('generate', { reportId })}>{text('Generate / update', '生成／更新')}</button><button className="secondary" disabled={busy || !studentId} onClick={() => void run('reports')}>{text('Refresh reports', '刷新报告')}</button><button className="secondary" disabled={busy || !studentId || !languageSaved} onClick={() => void run('read', { reportId })}>{text('Read report', '阅读报告')}</button></div>
      {studentId && !languageSaved && <p>{text('Save the report language before generating or reading a report.', '生成或阅读报告前，请保存报告语言。')}</p>}
      {reports.length > 0 && <ul>{reports.map(report => <li key={report.id}>{reportTitles[report.id] || report.title}: {report.exists && report.substantive !== false && report.status === 'published' ? text('Published', '已发布') : text('Awaiting a validated report', '等待校验通过的报告')}</li>)}</ul>}
      {content && <article className="workflow-report"><React.Suspense fallback={<p>{text('Loading report…', '正在读取报告…')}</p>}><Reader content={content.replace(/^---\r?\n[\s\S]*?\r?\n---\s*/u, '')} /></React.Suspense></article>}</section>
    <section className="workflow-card" id="workflow-step-5"><h2>5. {text('Export and share', '导出与分享')}</h2><p>{text('Export the report you have reviewed. Original materials and earlier language versions remain unchanged.', '导出已查看的报告，保留原始资料及其他语言版本。')}</p><div className="workflow-inline">{(['markdown', 'pdf'] as const).map(format => <button className="secondary" key={format} disabled={busy || !studentId || !content || !languageSaved} onClick={() => void run('export', { reportId, format })}>{format === 'pdf' ? 'PDF' : 'Markdown'}</button>)}</div>{exportPath && <p className="workflow-path">{text('Saved to', '保存位置')}: {exportPath}</p>}</section>
  </main>;
}
