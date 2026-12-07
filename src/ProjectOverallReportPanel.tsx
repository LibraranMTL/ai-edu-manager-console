import { ht, hf, hs, useHostUiLocale } from './host-ui-locale';
import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ChevronRight, Download, FileSearch, FolderInput, History, Plus, RefreshCw, ShieldCheck, Trash2, X } from 'lucide-react';
import './project-overall-report.css';

type RepresentativeResult = { title: string; displayTitle?: string; statement: string; displayStatement?: string; evidenceId: string; citationId: string };
type ReportClaim = { claimKey: string; section: string; kind: 'fact' | 'judgement' | 'suggestion'; status: string; displayStatus?: string; statement: string; displayStatement?: string; evidenceIds: string[] };
type ReportChange = ReportClaim & { previousStatement?: string; reason?: string; displayReason?: string };
type ReportDifference = { added: ReportChange[]; revised: ReportChange[]; withdrawn: ReportChange[]; unchanged: ReportChange[] };
type VersionSummary = { versionId: string; reportType: string; policyVersion: string; generation: number; createdAt: string };
type SuccessCriterion = { criterionId: string; title: string; kind: 'numeric' | 'descriptive'; operator?: 'lte' | 'gte' | 'between' | 'eq'; targetValue?: number; targetMin?: number; targetMax?: number; unit?: string; conditions: string[]; validationMethod: string; active: boolean };
type GoalEvaluation = { criterionId: string; criterion: SuccessCriterion; basis: 'numeric_validation' | 'ai_inference'; status: string; confidence?: 'low' | 'medium' | 'high'; reasoning?: string; supportingEvidenceIds?: string[]; counterEvidenceIds?: string[]; missingValidation?: string[]; applicableConditions?: string[]; evidenceIds?: string[] };
type IterationEvent = { eventId: string; type: string; title: string; description: string; occurredAt: string; reason: string; reasonStatus: 'recorded' | 'missing'; evidenceIds: string[] };
type NextActionDraft = { actionKey: string; title: string; reason: string; suggestedOwner: string; suggestedTiming: string; completionEvidence: string; source: 'ai_inference' | 'host_rule' };
type ProjectReport = {
  projectId: string; snapshotId: string; versionId: string; previousVersionId?: string;
  status: 'empty' | 'ready' | 'authorization_changed'; authorizationNotice?: string;
  reportType: 'stage_summary' | 'overall' | 'completion'; asOf: string; policyVersion: string; dataGeneration: number; authorizationVersion: string;
  reportTypeLabel?: string; updatedAt?: string;
  project: { name: string; type: string; status: string; objective: string; description: string; successCriteria?: SuccessCriterion[] };
  summary: { currentStage: string; changes: string; displayChanges?: string; representativeResults: RepresentativeResult[]; nextAction: string; displayNextAction?: string };
  sections?: Array<{ key: string; title: string; items: ReportClaim[] }>;
  changes?: ReportDifference; versions?: VersionSummary[];
  claims: ReportClaim[]; gaps: string[]; displayGaps?: string[]; disclaimer: string; displayDisclaimer?: string;
  personalContributions: Array<{ studentId: string; ability: string; observation: string; status: string; evidenceIds: string[] }>;
  coverage: { materials: { total: number; analyzed: number; unavailable: number; pending: number };
    knowledge: { total: number; analyzed: number; pending: number }; contributions: { confirmed: number; unconfirmed: number } };
  completion?: { completedAt: string; frozenInputFingerprint: string };
  goalEvaluations?: GoalEvaluation[]; iterationEvents?: IterationEvent[]; participation?: Record<string, unknown[]>; nextActionDraft?: NextActionDraft;
  inferenceRun?: { status: 'complete' | 'incomplete'; preservedPrevious: string[]; message: string };
};
type Citation = { citationId: string; sourceType: string; displaySourceType?: string; sourceId: string; revision: string; contentHash: string;
  availability: string; displayAvailability?: string; title: string; displayTitle?: string; locator: { kind: string; logicalPath?: string; page?: number; row?: number; sheet?: string; timecode?: string } };
type ProjectReportApi = {
  getProjectOverallReport?: (projectId: string) => Promise<string>;
  refreshProjectOverallReport?: (projectId: string) => Promise<string>;
  getProjectOverallReportVersion?: (projectId: string, versionId: string) => Promise<string>;
  compareProjectOverallReportVersions?: (projectId: string, fromVersionId: string, toVersionId: string) => Promise<string>;
  getProjectReportCitation?: (projectId: string, versionId: string, citationId: string) => Promise<string>;
  exportProjectOverallReport?: (projectId: string, versionId: string, format: 'markdown' | 'html') => Promise<string>;
  saveProjectSuccessCriteria?: (projectId: string, expectedRevision: number, criteria: SuccessCriterion[]) => Promise<string>;
  previewProjectReportActionTask?: (projectId: string, versionId: string, actionKey: string) => Promise<string>;
  commitProjectReportActionTask?: (projectId: string, versionId: string, actionKey: string, idempotencyKey: string) => Promise<string>;
};

function api() { return (window as unknown as { AndroidBridge?: ProjectReportApi }).AndroidBridge; }
function parse<T>(raw: string, key: string): T {
  const value = JSON.parse(raw || '{}') as { ok?: boolean; message?: string } & Record<string, unknown>;
  if (!value.ok) throw new Error(value.message || '项目总体报告读取失败。');
  return value[key] as T;
}
function formatAsOf(value: string) {
  const date = new Date(value); return Number.isFinite(date.getTime()) ? date.toLocaleString('zh-CN') : '尚未固定';
}
function statusText(value: string) {
  return ({ fact: '已记录', observed: '已看到', pending: '待确认', achieved: '已完成', partially_achieved: '部分完成',
    not_achieved: '未完成', recommended: '建议下一步', withdrawn: '已移除' } as Record<string, string>)[value] || value;
}
const CHANGE_GROUPS: Array<[keyof ReportDifference, string]> = [
  ['added', '新增内容'], ['revised', '内容调整'], ['withdrawn', '移除内容'],
];

function reportLabel(report: ProjectReport | null) {
  return report?.reportTypeLabel || ({ stage_summary: '阶段进展', overall: '项目进展与成果', completion: '结项成果报告' } as const)[report?.reportType || 'overall'];
}
function originalFileName(value: string) {
  return String(value || '').replaceAll('\\', '/').split('/').filter(Boolean).at(-1) || '未命名资料';
}
function citationLocation(value: Citation) {
  if (value.locator.page) return `第 ${value.locator.page} 页`;
  if (value.locator.sheet && value.locator.row) return `${value.locator.sheet} · 第 ${value.locator.row} 行`;
  if (value.locator.row) return `第 ${value.locator.row} 行`;
  if (value.locator.timecode) return value.locator.timecode;
  return value.locator.logicalPath ? originalFileName(value.locator.logicalPath) : '项目资料';
}

export function ProjectOverallReportPanel({ project, onAddMaterials }: { project: { id: string; name: string; revision?: number; successCriteria?: SuccessCriterion[] }; onAddMaterials: () => void }) {
  useHostUiLocale();
  const [report, setReport] = useState<ProjectReport | null>(null);
  const [citation, setCitation] = useState<Citation | null>(null);
  const [difference, setDifference] = useState<ReportDifference | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState<'' | 'markdown' | 'html'>('');
  const [switching, setSwitching] = useState(false);
  const [message, setMessage] = useState('');
  const [criteria, setCriteria] = useState<SuccessCriterion[]>(project.successCriteria || []);
  const [projectRevision, setProjectRevision] = useState(Number(project.revision || 0));
  const [savingCriteria, setSavingCriteria] = useState(false);
  const [creatingTask, setCreatingTask] = useState(false);

  const load = useCallback(async () => {
    const bridge = api();
    if (!bridge?.getProjectOverallReport) { setMessage('当前版本尚未提供项目总体报告接口。'); setLoading(false); return; }
    setLoading(true); setMessage(''); setCitation(null); setDifference(null);
    try { const next = parse<ProjectReport>(await bridge.getProjectOverallReport(project.id), 'report'); setReport(next); setCriteria(next.project.successCriteria || project.successCriteria || []); }
    catch (error) { setMessage(error instanceof Error ? error.message : '项目总体报告读取失败。'); }
    finally { setLoading(false); }
  }, [project.id]);

  useEffect(() => { void load(); }, [load]);

  const refresh = async () => {
    const bridge = api(); if (!bridge?.refreshProjectOverallReport) return;
    setRefreshing(true); setMessage(''); setCitation(null); setDifference(null);
    try {
      setReport(parse<ProjectReport>(await bridge.refreshProjectOverallReport(project.id), 'report'));
      setMessage('报告已根据当前项目资料更新。');
    } catch (error) { setMessage(error instanceof Error ? error.message : '项目总体报告更新失败。'); }
    finally { setRefreshing(false); }
  };

  const switchVersion = async (versionId: string) => {
    const bridge = api(); if (!bridge?.getProjectOverallReportVersion || !versionId || versionId === report?.versionId) return;
    setSwitching(true); setMessage(''); setCitation(null); setDifference(null);
    try { setReport(parse<ProjectReport>(await bridge.getProjectOverallReportVersion(project.id, versionId), 'report')); }
    catch (error) { setMessage(error instanceof Error ? error.message : '历史版本读取失败。'); }
    finally { setSwitching(false); }
  };

  const compareWithPrevious = async () => {
    const bridge = api();
    if (!bridge?.compareProjectOverallReportVersions || !report?.versionId || !report.previousVersionId) return;
    setMessage('');
    try {
      setDifference(parse<ReportDifference>(await bridge.compareProjectOverallReportVersions(
        project.id, report.previousVersionId, report.versionId), 'difference'));
    } catch (error) { setMessage(error instanceof Error ? error.message : '版本差异读取失败。'); }
  };

  const openCitation = async (citationId: string) => {
    const bridge = api(); if (!bridge?.getProjectReportCitation || !report?.versionId) return;
    setMessage('');
    try { setCitation(parse<Citation>(await bridge.getProjectReportCitation(project.id, report.versionId, citationId), 'citation')); }
    catch (error) { setMessage(error instanceof Error ? error.message : '来源已变化或当前不可查看。'); }
  };

  const exportReport = async (format: 'markdown' | 'html') => {
    const bridge = api(); if (!bridge?.exportProjectOverallReport || !report?.versionId) return;
    setExporting(format); setMessage('');
    try {
      const result = JSON.parse(await bridge.exportProjectOverallReport(project.id, report.versionId, format)) as { ok?: boolean; message?: string };
      if (!result.ok) throw new Error(result.message || '项目总体报告导出失败。');
      setMessage(result.message || `已下载${format === 'markdown' ? '文字版' : '网页版'}报告。`);
    } catch (error) { setMessage(error instanceof Error ? error.message : '项目总体报告导出失败。'); }
    finally { setExporting(''); }
  };
  const addCriterion = () => setCriteria(current => current.length >= 20 ? current : [...current, {
    criterionId: `criterion-${Date.now().toString(36)}`, title: '', kind: 'descriptive', conditions: [], validationMethod: '', active: true,
  }]);
  const saveCriteria = async () => {
    const bridge = api(); if (!bridge?.saveProjectSuccessCriteria) return;
    setSavingCriteria(true); setMessage('');
    try {
      const value = JSON.parse(await bridge.saveProjectSuccessCriteria(project.id, projectRevision, criteria));
      if (!value.ok) throw new Error(value.message || '成功标准保存失败。');
      setProjectRevision(Number(value.revision || projectRevision + 1)); setCriteria(value.successCriteria || criteria);
      setMessage('成功标准已保存；现有报告已标记为待更新。');
    } catch (error) { setMessage(error instanceof Error ? error.message : '成功标准保存失败。'); }
    finally { setSavingCriteria(false); }
  };
  const createActionTask = async () => {
    const bridge = api(), action = report?.nextActionDraft;
    if (!bridge?.previewProjectReportActionTask || !bridge.commitProjectReportActionTask || !report?.versionId || !action) return;
    setCreatingTask(true); setMessage('');
    try {
      const preview = parse<Record<string, string | boolean>>(await bridge.previewProjectReportActionTask(project.id, report.versionId, action.actionKey), 'preview');
      if (!window.confirm(hf("{0}\n\n原因：{1}\n完成证据：{2}\n\n确认创建人工执行任务？", [preview.title, preview.reason, preview.completionEvidence]))) return;
      const raw = await bridge.commitProjectReportActionTask(project.id, report.versionId, action.actionKey, crypto.randomUUID());
      const value = JSON.parse(raw); if (!value.ok) throw new Error(value.message || '任务创建失败。');
      setMessage(value.duplicate ? '该下一行动已存在，已返回原任务。' : '已创建人工执行的项目行动任务。');
    } catch (error) { setMessage(error instanceof Error ? error.message : '任务创建失败。'); }
    finally { setCreatingTask(false); }
  };

  const results = report?.summary.representativeResults || [];
  const versions = report?.versions || [];
  const shownDifference = difference || report?.changes || null;
  return <section className="project-report-shell" aria-labelledby="project-overall-report-heading">
    <header className="project-report-heading">
      <div>
        <span className="project-report-eyebrow"><ShieldCheck size={15} />{hs("项目报告", false, false)}</span>
        <h3 id="project-overall-report-heading">{ht(reportLabel(report))}</h3>
        <p>{hs("汇总项目目标、进展、成果和下一步行动，内容均来自当前项目资料。", false, false)}</p>
      </div>
      <div className="project-report-actions">
        {versions.length > 0 && <label className="project-report-version"><History size={15} /><span>{hs("历史报告", false, false)}</span>
          <select value={report?.versionId || ''} disabled={switching} onChange={(event) => void switchVersion(event.target.value)}>
            {versions.map((version, index) => <option key={version.versionId} value={version.versionId}>
              {version.reportType === 'completion' ? ht("结项报告 · ") : index === 0 ? ht("最近更新 · ") : ''}{ht(formatAsOf(version.createdAt))}
            </option>)}
          </select>
        </label>}
        {report?.versionId && <>
          <button className="secondary compact" type="button" onClick={() => void exportReport('markdown')} disabled={Boolean(exporting)}>
            <Download size={16} />{exporting === 'markdown' ? ht("下载中…") : ht("下载文字版")}
          </button>
          <button className="secondary compact" type="button" onClick={() => void exportReport('html')} disabled={Boolean(exporting)}>
            <Download size={16} />{exporting === 'html' ? ht("下载中…") : ht("下载网页版")}
          </button>
        </>}
        {report?.reportType !== 'completion' && <>
          <button className="secondary compact" type="button" onClick={onAddMaterials}><FolderInput size={16} />{hs("添加项目资料", false, false)}</button>
          <button className="primary compact" type="button" onClick={() => void refresh()} disabled={refreshing || loading || switching}>
            <RefreshCw size={16} />{refreshing ? ht("正在更新…") : report?.status === 'empty' ? ht("生成报告") : ht("更新报告")}
          </button>
        </>}
      </div>
    </header>

    {loading ? <div className="project-report-empty">{hs("正在读取已保存的报告版本…", false, false)}</div> : report && <>
      {report.authorizationNotice && <div className="project-report-access-note"><ShieldCheck size={16} />{report.authorizationNotice}</div>}
      {report.reportType === 'completion' && <div className="project-report-completion-note">
        <ShieldCheck size={18} /><span><strong>{hs("结项成果报告", false, false)}</strong>{hs("保留了截至", false, true)}{ht(formatAsOf(report.completion?.completedAt || report.asOf))} {hs("的项目内容；后续订正会作为补充说明，不会改写本报告。", true, false)}</span>
      </div>}
      {report.inferenceRun?.status === 'incomplete' && <div className="project-report-access-note"><AlertTriangle size={16} />{ht(report.inferenceRun.message)}</div>}
      <div className="project-report-four">
        <article><span>{hs("项目状态", false, false)}</span><strong>{report.summary.currentStage}</strong><small>{report.project.objective || ht("项目目标还没有填写")}</small></article>
        <article><span>{hs("最近更新", false, false)}</span><strong>{report.versionId ? ht(formatAsOf(report.updatedAt || report.asOf)) : ht("尚未生成报告")}</strong><small>{report.summary.displayChanges || report.summary.changes}</small></article>
        <article><span>{hs("主要成果", false, false)}</span><strong>{results.length} {hs("项", true, false)}</strong><small>{results.length ? results.map((item) => item.displayTitle || item.title).join('、') : ht("还没有可查看的主要成果")}</small></article>
        <article className="next"><span>{hs("建议下一步", false, false)}</span><strong>{report.nextActionDraft?.title || report.summary.displayNextAction || report.summary.nextAction}</strong><small>{report.nextActionDraft?.reason || ht("完成后可以继续检查项目进展。")}</small></article>
      </div>

      {report.nextActionDraft && <section className="project-report-action-card"><div><span className="project-report-eyebrow">{hs("结构化下一行动", false, true)}{report.nextActionDraft.source === 'ai_inference' ? ht(" · 来源为AI推定") : ''}</span><h4>{report.nextActionDraft.title}</h4><p>{report.nextActionDraft.reason}</p><dl><div><dt>{hs("建议负责人", false, false)}</dt><dd>{report.nextActionDraft.suggestedOwner}</dd></div><div><dt>{hs("建议时间", false, false)}</dt><dd>{report.nextActionDraft.suggestedTiming}</dd></div><div><dt>{hs("完成证据", false, false)}</dt><dd>{report.nextActionDraft.completionEvidence}</dd></div></dl></div><button className="primary" disabled={creatingTask} onClick={() => void createActionTask()}>{creatingTask ? ht("正在核对…") : ht("预览并转为任务")}</button></section>}

      {report.reportType !== 'completion' && report.policyVersion === 'project-report-m2-v2' && <details className="project-criteria-editor"><summary>{hs("编辑项目成功标准", false, false)}<span>{criteria.length}/20</span></summary><div className="criteria-editor-body">
        {criteria.map((item, index) => <article key={item.criterionId}><input aria-label={hf("成功标准 {0} 标题", [index + 1])} maxLength={120} placeholder={ht("成功标准标题")} value={item.title} onChange={event => setCriteria(current => current.map((value, at) => at === index ? { ...value, title: event.target.value } : value))} />
          <select aria-label={hf("成功标准 {0} 类型", [index + 1])} value={item.kind} onChange={event => setCriteria(current => current.map((value, at) => at === index ? { ...value, kind: event.target.value as SuccessCriterion['kind'] } : value))}><option value="descriptive">{hs("描述性（AI推定）", false, false)}</option><option value="numeric">{hs("数值验证", false, false)}</option></select>
          {item.kind === 'numeric' && <><select value={item.operator || 'gte'} onChange={event => setCriteria(current => current.map((value, at) => at === index ? { ...value, operator: event.target.value as SuccessCriterion['operator'] } : value))}><option value="gte">{hs("大于等于", false, false)}</option><option value="lte">{hs("小于等于", false, false)}</option><option value="eq">{hs("等于", false, false)}</option><option value="between">{hs("覆盖范围", false, false)}</option></select>{item.operator === 'between' ? <><input type="number" placeholder={ht("下限")} value={item.targetMin ?? ''} onChange={event => setCriteria(current => current.map((value, at) => at === index ? { ...value, targetMin: Number(event.target.value) } : value))} /><input type="number" placeholder={ht("上限")} value={item.targetMax ?? ''} onChange={event => setCriteria(current => current.map((value, at) => at === index ? { ...value, targetMax: Number(event.target.value) } : value))} /></> : <input type="number" placeholder={ht("目标值")} value={item.targetValue ?? ''} onChange={event => setCriteria(current => current.map((value, at) => at === index ? { ...value, targetValue: Number(event.target.value) } : value))} />}</>}
          <input maxLength={300} placeholder={ht("验证方法")} value={item.validationMethod} onChange={event => setCriteria(current => current.map((value, at) => at === index ? { ...value, validationMethod: event.target.value } : value))} /><button className="icon-button" aria-label={ht("删除成功标准")} onClick={() => setCriteria(current => current.filter((_, at) => at !== index))}><Trash2 size={16} /></button></article>)}
        <div className="actions"><button className="secondary compact" disabled={criteria.length >= 20} onClick={addCriterion}><Plus size={16} />{hs("添加标准", false, false)}</button><button className="primary compact" disabled={savingCriteria || criteria.some(item => !item.title.trim())} onClick={() => void saveCriteria()}>{savingCriteria ? ht("保存中…") : ht("保存成功标准")}</button></div>
      </div></details>}

      {report.policyVersion === 'project-report-m2-v2' && <section className="project-goal-matrix"><header><span>01</span><h4>{hs("目标与成功标准矩阵", false, false)}</h4></header>{report.goalEvaluations?.length ? <div className="goal-matrix-list">{report.goalEvaluations.map(item => <details key={item.criterionId}><summary><strong>{item.criterion.title}</strong><span className={`goal-basis ${item.status}`}>{item.basis === 'ai_inference' ? item.status === 'insufficient_evidence' ? ht("证据不足") : item.status === 'conflicted' ? ht("资料矛盾") : hf("AI推定 · {0}置信", [item.confidence === 'high' ? ht("高") : item.confidence === 'medium' ? ht("中") : ht("低")]) : item.status === 'conflicted' ? ht("资料矛盾") : ht("数值验证")}</span></summary>{item.basis === 'ai_inference' && <div><p>{item.reasoning}</p><small>{hs("支持证据", false, true)}{item.supportingEvidenceIds?.length || 0} {hs("项 · 反例", true, true)}{item.counterEvidenceIds?.length || 0} {hs("项", true, false)}</small><p>{hs("仍需验证：", false, true)}{item.missingValidation?.join('；') || ht("无")}</p><p>{hs("适用条件：", false, true)}{item.applicableConditions?.join('；') || ht("未限定")}</p></div>}</details>)}</div> : <div className="project-report-empty compact">{hs("尚未设置成功标准，或当前报告需要更新。", false, false)}</div>}</section>}

      {report.policyVersion === 'project-report-m2-v2' && <section className="project-iteration-timeline"><header><span>02</span><h4>{hs("探究与迭代时间线", false, false)}</h4></header>{report.iterationEvents?.length ? <ol>{report.iterationEvents.map(item => <li key={item.eventId}><time>{item.occurredAt ? ht(formatAsOf(item.occurredAt)) : ht("时间待补充")}</time><strong>{item.title || item.type}</strong><p>{item.description}</p><small>{item.reasonStatus === 'recorded' ? hf("有来源记录：{0}", [item.reason]) : ht("修改原因待补充")}</small></li>)}</ol> : <div className="project-report-empty compact">{hs("暂无带证据的迭代节点。", false, false)}</div>}</section>}

      {report.policyVersion === 'project-report-m2-v2' && <section className="project-participation"><header><span>03</span><h4>{hs("团队、个人、AI与人工验证", false, false)}</h4></header><div>{[['teamOutcomes','团队成果'],['confirmedPersonalContributions','确认的个人贡献'],['aiAssistance','AI辅助'],['studentConfirmedChoices','学生确认的选择与修改'],['humanOrTestValidation','人工/实测验证'],['unattributed','无法归属']].map(([key,label]) => <article key={key}><strong>{ht(label)}</strong><span>{report.participation?.[key]?.length || 0} {hs("项", true, false)}</span></article>)}</div></section>}

      <div className="project-report-meta">
        <span>{hs("更新于：", false, true)}{ht(formatAsOf(report.updatedAt || report.asOf))}</span><span>{hs("项目资料：", false, true)}{report.coverage.materials.analyzed} {hs("份", true, false)}</span>
        <span>{hs("已形成可复用内容：", false, true)}{report.coverage.knowledge.analyzed} {hs("条", true, false)}</span><span>{hs("已确认成员贡献：", false, true)}{report.coverage.contributions.confirmed} {hs("项", true, false)}</span>
        {report.previousVersionId && <button className="project-report-diff-button" type="button" onClick={() => void compareWithPrevious()}><History size={14} />{hs("查看本次更新", false, false)}</button>}
      </div>

      {shownDifference && report.previousVersionId && <div className="project-report-diff" aria-label={ht("版本差异")}>
        {CHANGE_GROUPS.map(([key, label]) => <article key={key}><strong>{ht(label)} {shownDifference[key]?.length || 0}</strong>
          {(shownDifference[key] || []).slice(0, 3).map((item) => <small key={item.claimKey}>{item.displayStatement || item.statement}{item.displayReason || item.reason ? ` · ${item.displayReason || item.reason}` : ''}</small>)}
          {!shownDifference[key]?.length && <small>{hs("无", false, false)}</small>}
        </article>)}
      </div>}

      {report.sections?.length ? <div className="project-report-sections">
        {report.sections.map((section, index) => <article key={section.key}>
          <header><span>{String(index + 1).padStart(2, '0')}</span><h4>{section.title}</h4></header>
          <div className="project-report-section-items">
            {section.items.map((item) => <div key={item.claimKey}><span className={`report-status ${item.status}`}>{item.displayStatus || statusText(item.status)}</span><p>{item.displayStatement || item.statement}</p>
              {item.evidenceIds.length > 0 && <small>{hs("有", false, true)}{item.evidenceIds.length} {hs("项来源支持", true, false)}</small>}</div>)}
            {!section.items.length && <div className="project-report-empty compact">{hs("当前可见范围内暂无内容。", false, false)}</div>}
          </div>
        </article>)}
      </div> : <div className="project-report-body">
        <div><h4>{hs("主要成果与来源", false, false)}</h4><div className="project-report-list">
          {results.map((item) => <article key={item.evidenceId}><span><strong title={originalFileName(item.title)}>{item.displayTitle || item.title}</strong><small>{item.displayStatement || item.statement}</small></span>
            <button className="secondary compact" type="button" onClick={() => void openCitation(item.citationId)}><FileSearch size={15} />{hs("查看来源", false, false)}</button></article>)}
          {!results.length && <div className="project-report-empty compact">{hs("添加项目资料后，报告会在这里展示主要成果。", false, false)}</div>}
        </div></div>
        <div><h4>{hs("已记录信息与待确认事项", false, false)}</h4><div className="project-report-list">
          {report.claims.filter((item) => item.kind === 'fact').map((item) => <article key={item.claimKey}><span><strong>{hs("已记录", false, false)}</strong><small>{item.displayStatement || item.statement}</small></span></article>)}
          {(report.displayGaps || report.gaps).map((gap) => <article className="gap" key={gap}><AlertTriangle size={16} /><span><strong>{hs("待确认", false, false)}</strong><small>{gap}</small></span></article>)}
        </div></div>
      </div>}

      <div className="project-report-evidence-row">
        <h4>{hs("主要成果来源", false, false)}</h4>{results.map((item) => <button key={item.evidenceId} className="secondary compact" title={originalFileName(item.title)} type="button" onClick={() => void openCitation(item.citationId)}>
          <FileSearch size={15} />{item.displayTitle || item.title}</button>)}{!results.length && <span>{hs("暂无可查看来源", false, false)}</span>}
      </div>
      <footer className="project-report-footer"><span>{report.displayDisclaimer || report.disclaimer}</span>{report.status === 'empty' && <button type="button" onClick={onAddMaterials}>{hs("添加项目资料", false, false)}<ChevronRight size={15} /></button>}</footer>
    </>}
    {message && <div className="notice" role="status">{ht(message)}</div>}
    {citation && <aside className="project-report-citation" aria-label={ht("项目报告来源详情")}>
      <button className="icon-button" aria-label={ht("关闭来源")} type="button" onClick={() => setCitation(null)}><X size={17} /></button>
      <span>{hs("来源详情", false, false)}</span><h4 title={originalFileName(citation.title || citation.sourceId)}>{citation.displayTitle || citation.title || citation.sourceId}</h4>
      <dl><div><dt>{hs("来源", false, false)}</dt><dd>{citation.displaySourceType || citation.sourceType}</dd></div><div><dt>{hs("版本", false, false)}</dt><dd>{hs("第", false, true)}{citation.revision} {hs("版", true, false)}</dd></div>
        <div><dt>{hs("状态", false, false)}</dt><dd>{citation.displayAvailability || citation.availability}</dd></div><div><dt>{hs("位置", false, false)}</dt><dd>{citationLocation(citation)}</dd></div></dl>
    </aside>}
  </section>;
}
