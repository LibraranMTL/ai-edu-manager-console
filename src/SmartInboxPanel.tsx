import { ht, hf, hs, useHostUiLocale } from './host-ui-locale';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import './smart-inbox.css';
const AutomationPanel = React.lazy(() => import('./SmartInboxAutomationPanel').then(module => ({ default: module.SmartInboxAutomationPanel })));
const CleanupPanel = React.lazy(() => import('./SmartInboxCleanupPanel'));
type AutomationState = { mode: 'normal' | 'limited' | 'paused'; running: boolean; processing: boolean; automaticEnabled: boolean; expired: boolean; error: string; sourceName: string; selectedCount: number; studentIds: string[]; heldCount: number; pendingCount: number; recoveryPendingCount?: number; technicalCount: number; expiresAt: string; modelPhase: string; selectedItems: { name: string; status: string; reasonCode?: string }[] };

type Schedule = { mode: 'manual' | 'interval' | 'daily' | 'weekly'; minutes: number; time: string; weekday: number };
type Target = { studentId: string; type: 'student' | 'project'; id: string; categoryId?: string; linkedStudentIds?: string[]; provisional?: boolean };
type Source = { id?: string; name: string; type?: string; folder: string; studentId: string; target: Target | null; enabled: boolean; automatic: boolean; autoAttributeShared?: boolean; confidenceThreshold?: number; staging: boolean; originalMode: string; recursive: boolean; allHistory: boolean; schedule: Schedule | null; detached?: boolean; managedRouting?: boolean; activationAt?: string; error?: string; waitingReason?: string; lastScanAt?: string; nextRunAt?: string };
type Row = { reasonCode?: string; suggestedTags?: string[]; id: string; revision: number; name: string; sourceId: string; sourceName: string; sourceType?: string; studentId: string; status: string; message: string; proposedTarget?: Target; target?: Target; suggestionConflict?: boolean; candidateTargets?: Target[]; reason?: string; size: number; manualLocked?: boolean; originalMissing?: boolean; reconcileAttempts?: number; reconcileExhausted?: boolean; blockReason?: { code: string; category: string; recoverable: boolean; message: string }; execution?: { stage: string; providerId: string; switched: boolean } };
type AgentStatus = { providerId: string; label: string; effectiveProviderId?: string; state: 'ready' | 'channel_ready' | 'login_required' | 'qualification_required' | 'cooldown' | 'unsupported' | 'unavailable'; automaticReady: boolean; message: string; fallbackStatus?: { state: string }; fallback?: { enabled: boolean; version: number; providerId?: string }; login?: { state: string; message: string } };
type UserRule = { id?: string; version?: number; expectedVersion?: number; name: string; studentId: string; sourceId: string; sourceAgent?: string; conversationKind?: string; action: 'deliver' | 'ignore'; target: Target | null; enabled: boolean; priority: number; includeWords: string[]; excludeWords: string[]; pathIncludes: string[]; extensions: string[]; projectAliases: string[]; updatedAt?: string };
type TrialResult = { id: string; name: string; eligible: boolean; suggestedAction: 'deliver' | 'ignore' | 'classify' | 'confirm'; reason: string; target?: Target | null; candidateIds?: string[]; ruleId?: string };
type RuleSuggestion = { id: string; count: number; draft: UserRule; basis?: string; feedback?: { accept: number; correct: number; ignore: number } };
type Trial = { previewId: string; expiresAt: string; total: number; page: number; pageSize: number; counts: Record<string, number>; results: TrialResult[] };
export type SmartInboxApi = { smartInboxAction?: (action: string, input?: unknown) => Promise<string>; onSmartInboxChanged?: (callback: () => void) => () => void };
const daily: Schedule = { mode: 'daily', minutes: 1440, time: '20:00', weekday: 1 };
const statuses: Record<string, string> = { pending: '等待分析', analyzing: '分析中', review: '需要确认', delivered: '已投递', ignored: '已忽略', retry: '等待重试', delivering: '投递中', archive_pending: '原件／分类待核对', delivery_reconcile: '投递待核对', execution_unknown: '执行待核对' };
const sourceTypes: Record<string, string> = { session: '自动会话', history: '对话历史', share: '分享资料', folder: '本机文件夹', download: '下载目录' };
const technicalWaitReasons = ['classification_invalid', 'extraction_incomplete', 'routing_verification_incomplete', 'analysis_budget_exhausted', 'awaiting_local_model', 'agent_fallback_disabled', 'local_model_suggestion', 'source_changed'];
const reasonGroups: Record<string, string> = { internal_task: '系统内部会话', student_conflict: '学生冲突', student_unknown: '学生待确认', no_candidate: '无安全候选', execution_unknown: '执行待核对', receipt_review: '回执待核对', original_missing: '原件失效', agent: '等待 Agent', technical_wait: '技术等待／自动恢复', classification_review: '分类待确认', other: '其他／处理中' };
const words = (value: string) => value.split(/[\n,，]+/).map(item => item.trim()).filter(Boolean);
function ScheduleFields({ value, onChange }: { value: Schedule; onChange: (s: Schedule) => void }) {
  useHostUiLocale();
  return <div className="form-grid"><label>{hs("扫描周期", false, false)}<select value={value.mode} onChange={e => onChange({ ...value, mode: e.target.value as Schedule['mode'] })}>
    <option value="daily">{hs("每天一次", false, false)}</option><option value="weekly">{hs("每周一次", false, false)}</option><option value="interval">{hs("按分钟／小时间隔", false, false)}</option><option value="manual">{hs("仅手动", false, false)}</option></select></label>
    {value.mode === 'interval' ? <label>{hs("间隔（分钟，60=1小时）", false, false)}<input type="number" min={15} max={525600} value={value.minutes} onChange={e => onChange({ ...value, minutes: Number(e.target.value) })} /></label> : null}
    {['daily', 'weekly'].includes(value.mode) ? <label>{hs("计划时间", false, false)}<input type="time" value={value.time} onChange={e => onChange({ ...value, time: e.target.value })} /></label> : null}
    {value.mode === 'weekly' ? <label>{hs("星期", false, false)}<select value={value.weekday} onChange={e => onChange({ ...value, weekday: Number(e.target.value) })}>{['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'].map((day, i) => <option key={i} value={i}>{ht(day)}</option>)}</select></label> : null}
  </div>;
}
export function SmartInboxPanel({ studentId, students, projects, api, legacy, onOpenAgentControl }: {
  studentId: string; students: { id: string; name: string }[]; projects: { id: string; name: string; studentIds: string[]; status?: string }[]; api: SmartInboxApi; legacy: React.ReactNode; onOpenAgentControl?: () => void;
}) {
  useHostUiLocale();
  const [tab, setTab] = useState('pending'), [sourceFilter, setSourceFilter] = useState(''), [page, setPage] = useState(1);
  const [reasonFilter, setReasonFilter] = useState(''), [reasonCounts, setReasonCounts] = useState<Record<string, number>>({});
  const [automation, setAutomation] = useState<AutomationState | null>(null);
  const [sources, setSources] = useState<Source[]>([]), [rows, setRows] = useState<Row[]>([]), [total, setTotal] = useState(0);
  const [defaults, setDefaults] = useState<Schedule>(daily), [form, setForm] = useState<Source | null>(null);
  const [selected, setSelected] = useState<string[]>([]), [busy, setBusy] = useState(false), [refreshing, setRefreshing] = useState(false), [rowBusy, setRowBusy] = useState<Set<string>>(new Set()), [message, setMessage] = useState('');
  const [targetStudent, setTargetStudent] = useState(studentId), [targetId, setTargetId] = useState(''), [categoryId, setCategoryId] = useState('');
  const [analysisStudent, setAnalysisStudent] = useState('');
  const [viewStudent, setViewStudent] = useState(studentId);
  const [agentStatus, setAgentStatus] = useState<AgentStatus | null>(null);
  const [userRules, setUserRules] = useState<UserRule[]>([]), [ruleForm, setRuleForm] = useState<UserRule | null>(null), [trial, setTrial] = useState<Trial | null>(null);
  const [ruleSuggestions, setRuleSuggestions] = useState<RuleSuggestion[]>([]);
  async function recoverAgent(action: string, extra: Record<string, unknown> = {}) {
    await run(async () => {
      setMessage(action === 'continueAgent' ? '正在自动校验并恢复，请稍候…' : '正在处理…');
      const result = await call<{ message?: string }>(action, { studentId: viewStudentRef.current, requestId: crypto.randomUUID(), ...extra });
      setMessage(result.message || '操作完成');
    });
  }
  const viewStudentRef = useRef(studentId);
  function changeViewStudent(id: string) { viewStudentRef.current = id; generation.current++; setViewStudent(id); setTargetStudent(id); setTargetId(''); setSourceFilter(''); setReasonFilter(''); setPage(1); setSelected([]); setRowBusy(new Set()); setDetail(null); setAgentStatus(null); }
  const [categories, setCategories] = useState<{ categoryId: string; name: string }[]>([]), [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const mounted = useRef(true), generation = useRef(0), running = useRef(false), lastUndo = useRef<{ id: string; revision: number }[]>([]);
  const refreshInFlight = useRef(new Map<string, Promise<void>>());
  const call = useCallback(async <T,>(action: string, input: unknown = {}): Promise<T> => {
    if (!api.smartInboxAction) throw Error('请更新Windows主机');
    const result = JSON.parse(await api.smartInboxAction(action, input)); if (!result.ok) throw Error(result.message || '操作未完成'); return result.data;
  }, [api]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; generation.current++; }; }, []);
  const refresh = useCallback(async () => {
    const student = viewStudentRef.current;
    const key = JSON.stringify({ tab, sourceFilter: student === viewStudent ? sourceFilter : '', student, page: student === viewStudent ? page : 1, reasonFilter });
    const pending = refreshInFlight.current.get(key);
    if (pending) return pending;
    const work = (async () => {
      const request = ++generation.current;
      const support = Promise.all([
        call<{ sources: Source[]; defaults: { schedule: Schedule }; error: string; automation?: AutomationState }>('sources'),
        student ? call<AgentStatus>('agentStatus', { studentId: student }) : Promise.resolve(null),
        tab === 'rules' ? call<UserRule[]>('rules', { studentId: student }) : Promise.resolve([] as UserRule[]),
        tab === 'rules' ? call<RuleSuggestion[]>('ruleSuggestions', { studentId: student }) : Promise.resolve([] as RuleSuggestion[]),
      ]);
      // Keep the concurrently requested support data observed even if the
      // page-list request fails first; its rejection is rethrown at await.
      void support.catch(() => {});
      const list = await call<{ rows: Row[]; total: number; reasonCounts?: Record<string, number> }>('list', { status: tab === 'delivered' ? 'delivered' : tab === 'ignored' ? 'ignored' : tab === 'processing' ? 'processing' : 'pending', sourceId: student === viewStudent ? sourceFilter : '', studentId: student, page: student === viewStudent ? page : 1, reasonGroup: tab === 'pending' ? reasonFilter : '', includeReasonCounts: tab === 'pending' });
      if (!mounted.current || request !== generation.current) return;
      setRows(list.rows); setTotal(list.total); setReasonCounts(list.reasonCounts || {}); setSelected([]);
      const [state, currentAgentStatus, currentRules, currentSuggestions] = await support;
      if (!mounted.current || request !== generation.current) return;
      setSources(state.sources); setDefaults(state.defaults.schedule); setAgentStatus(currentAgentStatus);
      setAutomation(state.automation || null);
      if (tab === 'rules') { setUserRules(currentRules); setRuleSuggestions(currentSuggestions); }
      if (state.error) setMessage(state.error);
    })();
    refreshInFlight.current.set(key, work);
    try { await work; } finally {
      if (refreshInFlight.current.get(key) === work) refreshInFlight.current.delete(key);
    }
  }, [call, page, sourceFilter, viewStudent, tab, reasonFilter]);
  useEffect(() => { if (tab !== 'legacy') void refresh().catch(e => { if (mounted.current) setMessage(e.message); }); }, [refresh, tab]);
  useEffect(() => api.onSmartInboxChanged?.(() => { void refresh().catch(e => { if (mounted.current) setMessage(e.message); }); }), [api, refresh]);
  useEffect(() => {
    let cancelled = false; setCategories([]); setCategoryId('');
    if (targetStudent && targetId) void call<{ projects: { id: string; categories: { categoryId: string; name: string }[] }[] }>('context', { studentId: targetStudent }).then(c => { if (!cancelled) setCategories(c.projects.find(p => p.id === targetId)?.categories || []); }).catch(() => {});
    return () => { cancelled = true; };
  }, [call, targetStudent, targetId]);
  async function run(work: () => Promise<void>) {
    if (running.current) return; running.current = true; setBusy(true); setMessage('');
    try { await work(); if (mounted.current) await refresh(); } catch (e) { if (mounted.current) setMessage((e as Error).message); }
    finally { running.current = false; if (mounted.current) setBusy(false); }
  }
  async function refreshNow() {
    if (refreshing) return;
    setRefreshing(true); setMessage('');
    try { await refresh(); }
    catch (e) { if (mounted.current) setMessage((e as Error).message); }
    finally { if (mounted.current) setRefreshing(false); }
  }
  async function runRow(id: string, work: () => Promise<void>) {
    if (rowBusy.has(id)) return;
    setRowBusy(current => new Set(current).add(id)); setMessage('');
    try { await work(); if (mounted.current) await refresh(); }
    catch (e) { if (mounted.current) setMessage((e as Error).message); }
    finally { if (mounted.current) setRowBusy(current => { const next = new Set(current); next.delete(id); return next; }); }
  }
  function targetName(t?: Target) { if (!t) return '等待推荐'; const shared = (t.linkedStudentIds?.length || 0) > 1 ? ` · ${t.linkedStudentIds?.length}名项目学生可见` : ''; return `${students.find(s => String(s.id) === t.studentId)?.name || '学生'} · ${t.type === 'student' ? '原始资料库' : projects.find(p => String(p.id) === t.id)?.name || '项目'}${t.categoryId ? ' · ' + t.categoryId : ''}${shared}${t.provisional ? ' · 自动暂定' : ''}`; }
  async function decide(action: string, chosen = rows.filter(r => selected.includes(r.id))) {
    const result = await call<{ results: { id: string; ok: boolean; message?: string }[] }>('decide', { requestId: crypto.randomUUID(), action,
      items: chosen.map(r => ({ id: r.id, revision: r.revision,
        ...(['confirm_student', 'reassign_student'].includes(action) ? { studentId: analysisStudent, confirmedStudentChange: action === 'reassign_student' } : {}),
        ...(action === 'correct' ? { confirmedStudentChange: true, target: { studentId: targetStudent, type: targetId ? 'project' : 'student', id: targetId, categoryId } } : {}) })) });
    if (action === 'ignore') lastUndo.current = chosen.filter(r => result.results.some(x => x.id === r.id && x.ok)).map(r => ({ id: r.id, revision: r.revision + 1 }));
    const count = result.results.filter(r => r.ok).length;
    if (['confirm_student', 'reassign_student'].includes(action) && count) { changeViewStudent(analysisStudent); setTab('pending'); }
    if (action === 'correct' && count) changeViewStudent(targetStudent);
    const name = students.find(s => s.id === analysisStudent)?.name || '所选学生';
    setMessage(`${count ? ['confirm_student', 'reassign_student'].includes(action) ? `已为${name}确认／更正学生并加入分析队列${count}项；列表已切换到该学生，完成后可在待处理／已投递查看。未更改整个来源绑定。` : action === 'ignore' ? `已移至“已忽略”${count}项，保留操作历史，未删除文件。` : `完成${count}项。` : '未完成任何操作。'}${result.results.filter(r => !r.ok).map(r => r.message).join('；')}`);
  }
  function newSource() { setForm({ name: '', folder: '', studentId: students.length === 1 ? String(students[0].id) : '', target: null, enabled: true, automatic: true, autoAttributeShared: true, staging: false, originalMode: 'keep', recursive: false, allHistory: false, schedule: null }); }
  function newRule() { const selectedStudent = viewStudent || studentId || String(students[0]?.id || ''); setRuleForm({ name: '', studentId: selectedStudent, sourceId: '', action: 'deliver', target: { studentId: selectedStudent, type: 'student', id: '' }, enabled: true, priority: 0, includeWords: [], excludeWords: [], pathIncludes: [], extensions: [], projectAliases: [] }); setTrial(null); }
  async function runTrial(rule?: UserRule, trialPage = 1) {
    const result = await call<Trial>(rule ? 'previewRule' : 'trial', rule ? { rule: { ...rule, expectedVersion: undefined }, page: trialPage, studentId: rule.studentId } : { page: trialPage, studentId: viewStudentRef.current });
    setTrial(result); setMessage(result.total ? `只读试算完成：${result.total}项；未投递、未忽略、未调用Agent。` : '没有找到可试算的分类待处理记录。');
  }
  const validProjects = projects.filter(p => p.studentIds.map(String).includes(targetStudent) && !['sealed', 'archived'].includes(p.status || ''));
  const selectedRows = rows.filter(r => selected.includes(r.id));
  const selectedArchivableUnknown = selectedRows.length > 0 && selectedRows.every(r => r.reconcileExhausted && ['execution_unknown', 'delivery_reconcile'].includes(r.status));
  const selectedRestartableUnknown = selectedRows.length > 0 && selectedRows.every(r => r.reconcileExhausted && r.status === 'execution_unknown' && !r.originalMissing);
  const analysisConflict = selectedRows.some(r => Boolean(r.studentId && r.studentId !== analysisStudent));
  const analysisUnavailable = selectedRows.some(r => r.originalMissing || !['pending', 'review', 'retry', 'delivered'].includes(r.status) || !sources.find(s => s.id === r.sourceId)?.enabled);
  const needsReassignment = analysisConflict || selectedRows.some(r => r.manualLocked || r.status === 'delivered');
  const manualCrossStudent = selectedRows.some(r => r.studentId && r.studentId !== targetStudent);
  const canAccept = selectedRows.length > 0 && selectedRows.every(r => !r.originalMissing && r.status === 'review' && r.proposedTarget && !r.suggestionConflict);
  const authorizationRows = rows.some(r => r.blockReason?.category === 'agent');
  const authorizationBlocked = authorizationRows && agentStatus?.state !== 'ready';
  const authorizationRecovered = authorizationRows && agentStatus?.state === 'ready';
  return <section className="panel smart-inbox" aria-label={ht("智能资料收件箱")}>
    <div className="panel-heading"><div><h2>{hs("资料收件箱", false, false)}</h2><p>{hs("一次配置来源，可信资料自动投递；需要判断的资料集中确认。", false, false)}</p></div><button disabled={refreshing} className="secondary" onClick={() => void refreshNow()}>{refreshing ? ht("刷新中…") : ht("刷新状态")}</button></div>
    {message ? <p className="notice" role="status" aria-live="polite">{ht(message)}</p> : null}
    {automation ? <section className="material-source-panel" aria-label={ht('自动处理状态与范围')}>
      <strong>{ht(automation.mode === 'limited' ? '限定范围自动处理' : automation.mode === 'paused' ? '自动处理已暂停' : '正常自动处理')}</strong>
      <p>{ht('主机运行中')} · {ht(automation.automaticEnabled ? '自动开关已开启' : '自动开关已关闭')} · {ht(automation.error || automation.expired || automation.mode === 'paused' ? '暂停派发' : automation.mode === 'limited' && !automation.selectedCount ? '未设置处理范围' : automation.processing ? '正在处理' : (automation.pendingCount || automation.recoveryPendingCount) ? '等待自动续跑' : automation.mode === 'limited' ? '本轮已结束' : '等待新资料')}</p>
      <p>{automation.mode === 'limited' ? hf('范围：{0}；{1}项资料；学生：{2}', [automation.sourceName || ht('未设置处理范围'), automation.selectedCount, automation.studentIds.map(id => students.find(s => String(s.id) === id)?.name || id).join('、')]) : ht('范围：已启用的来源与已授权学生')}</p>
      <p>{hf('处理中 {0} 项，技术等待 {1} 项，保留不派发 {2} 项', [automation.pendingCount, automation.technicalCount, automation.heldCount])}</p>
      <p>{ht('本机模型')}：{ht(automation.modelPhase === 'ready' ? '已就绪' : automation.modelPhase === 'disabled' ? '未启用' : '等待模型')}</p>
      {automation.expiresAt ? <p>{hf('范围有效期至 {0}', [new Date(automation.expiresAt).toLocaleString()])}{automation.expired ? ` · ${ht('范围已到期，等待重新核验')}` : ''}</p> : null}
      {automation.mode !== 'normal' ? <p>{ht('限定范围以外的历史资料不会自动启动；保留记录不会重派。')}</p> : null}
      {automation.error ? <p role="status">{ht(automation.error)}</p> : null}
      {automation.selectedItems?.length ? <details><summary>{ht('查看限定资料')}</summary><ul>{automation.selectedItems.map((item, index) => <li key={index}>{item.name} · {ht(technicalWaitReasons.includes(item.reasonCode || '') ? '技术等待' : statuses[item.status] || item.status)}</li>)}</ul></details> : null}
    </section> : null}
    <div className="actions" role="tablist" aria-label={ht("资料处理视图")}>{[['pending', '待处理'], ['automation', '自动处理／问题组'], ['cleanup', '自动回收'], ['processing', '后台处理中'], ['delivered', '已投递'], ['sources', '来源管理'], ['rules', '分类规则／试算'], ['ignored', '已忽略'], ['legacy', '原下载／分享入口']].map(([value, label]) => <button key={value} role="tab" aria-selected={tab === value} className={tab === value ? 'primary' : 'secondary'} onClick={() => { setTab(value); setPage(1); setSelected([]); setDetail(null); setTrial(null); }}>{ht(label)}</button>)}</div>
    {tab === 'legacy' ? legacy : tab === 'cleanup' ? <React.Suspense fallback={<p>{hs("正在加载自动回收…", false, false)}</p>}><CleanupPanel key={viewStudent} api={api} studentId={viewStudent} /></React.Suspense> : tab === 'automation' ? <React.Suspense fallback={<p>{hs("正在加载自动处理…", false, false)}</p>}><AutomationPanel key={viewStudent} api={api} studentId={viewStudent} students={students} projects={projects} /></React.Suspense> : tab === 'sources' ? <>
      <p>{hs("新来源默认每天20:00检查最近30天资料，保留原件。关闭应用、休眠或系统繁忙时会延后执行。", false, false)}</p>
      <button className="primary" disabled={busy} onClick={newSource}>{hs("添加来源文件夹", false, false)}</button>
      <details><summary>{hs("默认扫描周期", false, false)}</summary><ScheduleFields value={defaults} onChange={setDefaults} /><button disabled={busy} onClick={() => void run(async () => { await call('defaults', { schedule: defaults }); })}>{hs("保存默认周期", false, false)}</button></details>
      {sources.map(s => <section className="material-source-panel" key={s.id}><strong>{s.name}</strong><p>{ht(sourceTypes[s.type || '']) || ht("自定义来源")} · {s.automatic ? ht("高可信自动投递") : ht("仅生成分类建议")}{s.managedRouting ? ht(" · 由全局会话路由管理") : ''}</p><p style={{ overflowWrap: 'anywhere' }}>{s.folder || targetName({ studentId: s.studentId, type: 'student', id: '' })}</p>
        <p>{s.detached ? ht("已解除关联") : s.enabled ? ht("已开启") : ht("已暂停")} {hs("· 上次：", true, true)}{s.lastScanAt ? new Date(s.lastScanAt).toLocaleString() : ht("尚未扫描")} {hs("· 下次计划：", true, true)}{s.nextRunAt ? new Date(s.nextRunAt).toLocaleString() : ht("手动／暂停")}{s.activationAt ? hf(" · 授权边界：{0}", [new Date(s.activationAt).toLocaleString()]) : ''}</p>
        {s.error ? <p role="status">{s.error}</p> : null}
        {s.waitingReason ? <p>{s.waitingReason}</p> : null}
        <div className="actions">{!s.managedRouting && <button disabled={busy} onClick={() => setForm({ ...s })}>{hs("设置", false, false)}</button>}<button disabled={busy || s.detached || !s.enabled} onClick={() => void run(async () => { await call('scan', { id: s.id }); setMessage('已加入扫描队列，可继续使用其他功能。'); })}>{hs("立即扫描", false, false)}</button>
          {!s.managedRouting && <><button disabled={busy || s.detached} onClick={() => void run(async () => { await call(s.enabled ? 'pause' : 'saveSource', s.enabled ? { id: s.id } : { ...s, enabled: true }); })}>{s.enabled ? ht("暂停") : ht("开启")}</button>
          <button disabled={busy || s.detached} onClick={() => void run(async () => { await call('detach', { id: s.id }); })}>{hs("解除关联", false, false)}</button></>}</div>
      </section>)}
      {form ? <form className="material-source-panel" onSubmit={e => { e.preventDefault(); void run(async () => { await call('saveSource', form); setForm(null); }); }}>
        <h3>{form.id ? ht("来源设置") : ht("添加资料来源")}</h3>
        <label>{hs("来源处理方式", false, false)}<select value={!form.studentId ? 'shared' : form.target ? 'fixed' : 'smart'} onChange={event => setForm({ ...form, studentId: event.target.value === 'shared' ? '' : form.studentId || studentId || String(students[0]?.id || ''), target: event.target.value === 'fixed' ? { studentId: form.studentId || studentId || String(students[0]?.id || ''), type: 'student', id: '' } : null, autoAttributeShared: event.target.value === 'shared' })}><option value="smart">{hs("单学生智能分类", false, false)}</option><option value="fixed">{hs("固定投递目标", false, false)}</option><option value="shared">{hs("多人共享来源", false, false)}</option></select></label>
        <div className="form-grid"><label>{hs("名称", false, false)}<input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder={ht("例如：孩子的学习资料")} /></label>
          <label>{hs("所属学生", false, false)}<select value={form.studentId} disabled={Boolean(form.type && !['folder', 'download'].includes(form.type))} onChange={e => setForm({ ...form, studentId: e.target.value, target: null })}><option value="">{hs("共享来源，投递前确认学生", false, false)}</option>{students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label>{hs("投递位置", false, false)}<select disabled={!form.studentId} value={form.target ? form.target.type === 'student' ? '__student' : form.target.id : ''} onChange={e => setForm({ ...form, target: !e.target.value ? null : { studentId: form.studentId, type: e.target.value === '__student' ? 'student' : 'project', id: e.target.value === '__student' ? '' : e.target.value } })}><option value="">{hs("智能选择项目，不确定时确认", false, false)}</option><option value="__student">{hs("固定投递到学生原始资料库", false, false)}</option>{projects.filter(p => p.studentIds.map(String).includes(form.studentId) && !['sealed', 'archived'].includes(p.status || '')).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label></div>
        {!form.type || ['folder', 'download'].includes(form.type) ? <><p style={{ overflowWrap: 'anywhere' }}>{form.folder || ht("请选择本机文件夹")}</p>{!form.id ? <div className="actions">{[['documents', '选择文档目录'], ['pictures', '选择图片目录'], ['', '选择其他目录']].map(([recommended, label]) => <button type="button" disabled={busy} key={label} onClick={() => void run(async () => { const picked = await call<{ folder: string; canceled: boolean }>('choose', { recommended }); if (!picked.canceled) setForm(f => f ? { ...f, folder: picked.folder } : f); })}>{ht(label)}</button>)}</div> : null}</> : null}
        <label><input type="checkbox" checked={form.enabled} onChange={e => setForm({ ...form, enabled: e.target.checked })} />{hs("开启此来源", false, false)}</label>
        <label><input type="checkbox" checked={form.automatic} onChange={e => setForm({ ...form, automatic: e.target.checked })} />{hs("可信资料自动投递，其余集中确认", false, false)}</label>
        {!form.studentId ? <label><input type="checkbox" checked={form.autoAttributeShared !== false} onChange={e => setForm({ ...form, autoAttributeShared: e.target.checked })} />{hs("共享来源按明确学生主体或项目主题自动归属；多人项目向全体成员显示", false, false)}</label> : null}
        <label>{hs("自动投递可信阈值", false, false)}<input type="number" min={0.75} max={1} step={0.01} value={form.confidenceThreshold ?? 0.85} onChange={e => setForm({ ...form, confidenceThreshold: Number(e.target.value) })} /></label>
        <p>{hs("普通单项目建议默认0.85；多人项目或项目内学生归属冲突由系统按项目主归属自动解决，低置信目录先进入项目收件箱。图片、公式未完整识别只提示，不单独阻断。", false, false)}</p>
        <p>{hs("开启来源或点击立即扫描，将按需要使用已配置Agent分析资料正文及当前学生上下文，可能消耗额度。", false, false)}</p>
        <details><summary>{hs("高级设置", false, false)}</summary><label><input type="checkbox" checked={!form.schedule} onChange={e => setForm({ ...form, schedule: e.target.checked ? null : { ...defaults } })} />{hs("继承默认周期", false, false)}</label>{form.schedule ? <ScheduleFields value={form.schedule} onChange={schedule => setForm({ ...form, schedule })} /> : null}
          <label><input type="checkbox" checked={form.allHistory} onChange={e => setForm({ ...form, allHistory: e.target.checked })} />{hs("包含全部历史资料（否则首次仅处理最近30天）", false, false)}</label>
          {form.folder ? <><label><input type="checkbox" checked={form.recursive} onChange={e => setForm({ ...form, recursive: e.target.checked })} />{hs("包含子目录，自动跳过受管目录和链接", false, false)}</label>
            <label><input type="checkbox" checked={form.staging} onChange={e => setForm({ ...form, staging: e.target.checked, originalMode: e.target.checked ? 'archive' : 'keep' })} />{hs("这是专用中转目录；投递校验成功后清理中转原件，只在受管目标保留一份", false, false)}</label></> : null}</details>
        <div className="actions"><button type="submit" disabled={busy || (!form.folder && (!form.type || form.type === 'folder'))} className="primary">{hs("保存来源", false, false)}</button><button type="button" disabled={busy} onClick={() => setForm(null)}>{hs("取消", false, false)}</button></div>
      </form> : null}
    </> : tab === 'rules' ? <>
      <p>{hs("规则仅在限定学生／来源内生效。相同优先级冲突、目标失效或与正文明确项目证据矛盾时，一律转人工确认。", false, false)}</p>
      <div className="actions"><button className="primary" disabled={busy || !viewStudent} onClick={newRule}>{hs("添加规则", false, false)}</button><button disabled={busy} onClick={() => void run(() => runTrial())}>{hs("试算现有“大上下文”积压", false, false)}</button></div>
      {ruleSuggestions.length ? <details><summary>{hs("基于人工处理的规则建议（", false, true)}{ruleSuggestions.length}）</summary><p>{hs("建议默认停用，请检查并试算后自行保存、启用。", false, false)}</p>{ruleSuggestions.map(suggestion => <div className="actions" key={suggestion.id}><span>{suggestion.draft.name} · {suggestion.count} {hs("个不同资料 ·", true, true)}{suggestion.basis}{suggestion.feedback ? hf("（确认 {0}，纠正 {1}，忽略 {2}）", [suggestion.feedback.accept, suggestion.feedback.correct, suggestion.feedback.ignore]) : ''}</span><button disabled={busy} onClick={() => { setRuleForm(suggestion.draft); setTrial(null); }}>{hs("查看建议", false, false)}</button></div>)}</details> : null}
      {userRules.map(rule => <section className="material-source-panel" key={rule.id}><strong>{rule.name}</strong><p>{rule.enabled ? ht("已启用") : ht("已停用")} {hs("· 优先级", true, true)}{rule.priority} · {rule.action === 'ignore' ? ht("移至可恢复的“已忽略”") : hf("投递到 {0}", [targetName(rule.target || undefined)])}</p>
        <p>{hs("来源：", false, true)}{rule.sourceId ? sources.find(source => source.id === rule.sourceId)?.name || ht("来源已失效") : ht("该学生全部来源")} · Agent：{rule.sourceAgent || ht("不限")} {hs("· 资料性质：", true, true)}{rule.conversationKind || ht("不限")} {hs("· 正文包含：", true, true)}{rule.includeWords.join('、') || ht("不限")} {hs("· 排除词：", true, true)}{rule.excludeWords.join('、') || ht("无")} {hs("· 路径：", true, true)}{rule.pathIncludes.join('、') || ht("不限")} {hs("· 类型：", true, true)}{rule.extensions.join('、') || ht("不限")}</p>
        <div className="actions"><button disabled={busy} onClick={() => { setRuleForm({ ...rule, expectedVersion: rule.version }); setTrial(null); }}>{hs("编辑", false, false)}</button><button disabled={busy} onClick={() => void run(async () => { await call('saveRule', { ...rule, expectedVersion: rule.version, enabled: !rule.enabled }); })}>{rule.enabled ? ht("停用") : ht("启用")}</button></div></section>)}
      {!userRules.length ? <p>{hs("当前学生还没有人工分类规则。", false, false)}</p> : null}
      {ruleForm ? <form className="material-source-panel" onSubmit={event => { event.preventDefault(); void run(async () => { await call('saveRule', ruleForm); setRuleForm(null); setTrial(null); }); }}>
        <h3>{ruleForm.id ? ht("编辑分类规则") : ht("添加分类规则")}</h3>
        <div className="form-grid"><label>{hs("规则名称", false, false)}<input required value={ruleForm.name} onChange={event => setRuleForm({ ...ruleForm, name: event.target.value })} /></label>
          <label>{hs("学生", false, false)}<select value={ruleForm.studentId} disabled={Boolean(ruleForm.id)} onChange={event => { const id = event.target.value; setRuleForm({ ...ruleForm, studentId: id, sourceId: '', target: ruleForm.action === 'deliver' ? { studentId: id, type: 'student', id: '' } : null }); }}><option value="">{hs("请选择", false, false)}</option>{students.map(student => <option key={student.id} value={student.id}>{student.name}</option>)}</select></label>
          <label>{hs("来源", false, false)}<select value={ruleForm.sourceId} onChange={event => setRuleForm({ ...ruleForm, sourceId: event.target.value })}><option value="">{hs("该学生全部来源", false, false)}</option>{sources.filter(source => !source.studentId || source.studentId === ruleForm.studentId).map(source => <option key={source.id} value={source.id}>{source.name}</option>)}</select></label>
          <label>{hs("来源 Agent", false, false)}<input value={ruleForm.sourceAgent || ''} onChange={event => setRuleForm({ ...ruleForm, sourceAgent: event.target.value })} placeholder={ht("不限，如 codex")} /></label>
          <label>{hs("资料性质", false, false)}<select value={ruleForm.conversationKind || ''} onChange={event => setRuleForm({ ...ruleForm, conversationKind: event.target.value })}><option value="">{hs("不限", false, false)}</option><option value="internal_task">{hs("系统内部任务", false, false)}</option><option value="conversation">{hs("用户对话", false, false)}</option><option value="document">{hs("其他文档", false, false)}</option></select></label>
          <label>{hs("优先级", false, false)}<input type="number" min={-1000} max={1000} value={ruleForm.priority} onChange={event => setRuleForm({ ...ruleForm, priority: Number(event.target.value) })} /></label>
          <label>{hs("动作", false, false)}<select value={ruleForm.action} onChange={event => { const action = event.target.value as UserRule['action']; setRuleForm({ ...ruleForm, action, target: action === 'deliver' ? ruleForm.target || { studentId: ruleForm.studentId, type: 'student', id: '' } : null }); }}><option value="deliver">{hs("投递", false, false)}</option><option value="ignore">{hs("忽略（可恢复）", false, false)}</option></select></label>
          {ruleForm.action === 'deliver' ? <label>{hs("目标", false, false)}<select value={ruleForm.target?.type === 'project' ? ruleForm.target.id : '__student'} onChange={event => setRuleForm({ ...ruleForm, target: { studentId: ruleForm.studentId, type: event.target.value === '__student' ? 'student' : 'project', id: event.target.value === '__student' ? '' : event.target.value } })}><option value="__student">{hs("学生原始资料库", false, false)}</option>{projects.filter(project => project.studentIds.map(String).includes(ruleForm.studentId) && !['sealed', 'archived'].includes(project.status || '')).map(project => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label> : null}</div>
        <div className="form-grid"><label>{hs("正文包含词（逗号或换行）", false, false)}<textarea value={ruleForm.includeWords.join('\n')} onChange={event => setRuleForm({ ...ruleForm, includeWords: words(event.target.value) })} /></label><label>{hs("正文排除词", false, false)}<textarea value={ruleForm.excludeWords.join('\n')} onChange={event => setRuleForm({ ...ruleForm, excludeWords: words(event.target.value) })} /></label><label>{hs("会话／工作区路径包含", false, false)}<textarea value={ruleForm.pathIncludes.join('\n')} onChange={event => setRuleForm({ ...ruleForm, pathIncludes: words(event.target.value) })} /></label><label>{hs("文件类型（如 .md）", false, false)}<textarea value={ruleForm.extensions.join('\n')} onChange={event => setRuleForm({ ...ruleForm, extensions: words(event.target.value) })} /></label><label>{hs("项目别名", false, false)}<textarea value={ruleForm.projectAliases.join('\n')} onChange={event => setRuleForm({ ...ruleForm, projectAliases: words(event.target.value) })} /></label></div>
        <label><input type="checkbox" checked={ruleForm.enabled} onChange={event => setRuleForm({ ...ruleForm, enabled: event.target.checked })} />{hs("启用规则", false, false)}</label>
        {ruleForm.action === 'ignore' ? <p>{hs("自动忽略不会删除文件；必须包含正文、路径、文件类型或明确的系统内部任务条件。存在明确学习项目证据时会转人工确认。", false, false)}</p> : null}
        <div className="actions"><button type="submit" className="primary" disabled={busy || !ruleForm.studentId}>{hs("保存规则", false, false)}</button><button type="button" disabled={busy} onClick={() => void run(() => runTrial(ruleForm))}>{hs("保存前只读试算", false, false)}</button><button type="button" onClick={() => { setRuleForm(null); setTrial(null); }}>{hs("取消", false, false)}</button></div>
      </form> : null}
      {trial ? <section className="material-source-panel"><h3>{hs("试算预览（未执行）", false, false)}</h3><p>{hs("共", false, true)}{trial.total} {hs("项，第", true, true)}{trial.page} {hs("页：建议投递", true, true)}{trial.counts.deliver || 0}{hs("、调用候选分类", true, true)}{trial.counts.classify || 0}{hs("、建议忽略", true, true)}{trial.counts.ignore || 0}{hs("、技术等待", true, true)}{trial.counts.wait || 0}{hs("、需确认", true, true)}{trial.counts.confirm || 0}{hs("、跳过", true, true)}{trial.counts.ineligible || 0}{hs("。有效至", true, true)}{new Date(trial.expiresAt).toLocaleTimeString()}。</p>
        <div className="smart-inbox-table-wrap"><table className="smart-inbox-table"><thead><tr><th>{hs("资料", false, false)}</th><th>{hs("预计动作", false, false)}</th><th>{hs("依据／风险", false, false)}</th></tr></thead><tbody>{trial.results.map(result => <tr key={result.id}><td className="material-cell" data-label={ht("资料")}>{result.name}</td><td className="status-cell" data-label={ht("预计动作")}>{result.eligible ? ht({ deliver: '投递', ignore: '可恢复忽略', classify: '候选分类', confirm: '人工确认' }[result.suggestedAction]) : ht("跳过")}</td><td className="reason-cell" data-label={ht("依据／风险")}>{result.reason}{result.candidateIds?.length ? hf(" 候选：{0}", [result.candidateIds.map(id => projects.find(project => String(project.id) === id)?.name || id).join('、')]) : ''}</td></tr>)}</tbody></table></div>
        <div className="actions"><button disabled={busy || trial.page <= 1} onClick={() => void run(() => runTrial(ruleForm || undefined, trial.page - 1))}>{hs("上一页", false, false)}</button><button disabled={busy || trial.page * trial.pageSize >= trial.total} onClick={() => void run(() => runTrial(ruleForm || undefined, trial.page + 1))}>{hs("下一页", false, false)}</button></div>
        {ruleForm ? <p>{hs("规则草稿试算仅供预览；保存规则并重新试算后才能处理。", false, false)}</p> : null}
        <button className="primary" disabled={busy || Boolean(ruleForm) || !trial.results.some(result => result.eligible)} onClick={() => { const itemIds = trial.results.filter(result => result.eligible).map(result => result.id); if (window.confirm(hf("将重新核对并排队处理 {0} 项；正式处理仍会检查原件指纹、学生范围、回执、人工锁定和未知执行。是否继续？", [itemIds.length]))) void run(async () => { const result = await call<{ results: { ok: boolean; message?: string }[] }>('applyTrial', { previewId: trial.previewId, itemIds, confirmed: true }); setMessage(`已安全排队 ${result.results.filter(item => item.ok).length} 项；${result.results.filter(item => !item.ok).map(item => item.message).join('；')}`); setTrial(null); }); }}>{hs("确认后重新处理本页安全项", false, false)}</button></section> : null}
    </> : <>
      <div className="form-grid"><label>{hs("查看学生", false, false)}<select value={viewStudent} onChange={e => changeViewStudent(e.target.value)}>{!viewStudent ? <option value="">{hs("全部已授权学生", false, false)}</option> : null}{students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label>{hs("资料来源", false, false)}<select value={sourceFilter} onChange={e => { setSourceFilter(e.target.value); setPage(1); }}><option value="">{hs("全部来源", false, false)}</option>{sources.filter(s => !viewStudent || !s.studentId || s.studentId === viewStudent).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label></div>
      {tab === 'pending' ? <label>{hs("待处理原因", false, false)}<select value={reasonFilter} onChange={e => { setReasonFilter(e.target.value); setPage(1); }}><option value="">{hs("全部原因", false, false)}</option>{Object.entries(reasonGroups).filter(([key]) => reasonCounts[key]).map(([key, label]) => <option key={key} value={key}>{ht(label)}（{reasonCounts[key]}）</option>)}</select></label> : null}
      <p>{hs("当前显示该学生及待确认归属的共享资料。确认学生后自动切换到该学生；自动投递成功项在“已投递”，分析本身不会修改文档正文。", false, false)}</p>
      {tab === 'pending' && viewStudent && agentStatus ? <section className="material-source-panel" aria-label={ht("恢复当前学生Agent授权")}>
        <h3>{authorizationBlocked ? ht("等待 Agent，资料已保留") : authorizationRecovered ? ht("Agent 可用，可继续待办") : ht("分类 Agent 设置")}</h3>
        <p>{ht(agentStatus.message)} {hs("同一Agent的有效登录供已授权学生共用；切换学生无需重新登录。", true, false)}</p>
        {onOpenAgentControl ? <button onClick={onOpenAgentControl}>{hs("前往 AI 接入与调度中心", false, false)}</button> : <>
        {agentStatus.state === 'login_required' ? <><p>{hs("点击授权后自动打开官方登录页；不需要上传JSON或选择程序目录。", false, false)}</p><div className="actions"><button disabled={busy} onClick={() => void recoverAgent('authorizeAgent')}>{agentStatus.providerId === 'workbuddy' ? ht("自动准备并授权 WorkBuddy") : hf("重新授权 {0}", [agentStatus.label])}</button>
          <button disabled={busy} onClick={() => void recoverAgent('continueAgent')}>{hs("我已完成登录，继续", false, false)}</button></div></> : null}
        {agentStatus.login?.state === 'running' ? <p>{ht(agentStatus.login.message)}</p> : null}
        {['ready', 'channel_ready', 'qualification_required'].includes(agentStatus.state) ? <button disabled={busy} onClick={() => void recoverAgent('continueAgent', { providerId: agentStatus.effectiveProviderId || agentStatus.providerId })}>{hs("继续待办（复用已有登录）", false, false)}</button> : null}
        {['codex', 'workbuddy'].includes(agentStatus.providerId) ? <>
          <p>{hs("允许备用 Agent 后，本学生的资料可能提交给", false, true)}{agentStatus.providerId === 'workbuddy' ? ' Codex' : ' WorkBuddy'}{hs("。仅在主 Agent 尚未发送正文时切换；未知执行需先核对。", true, false)}</p>
          <button disabled={busy} onClick={() => void recoverAgent('saveFallback', { enabled: !agentStatus.fallback?.enabled,
            providerId: agentStatus.providerId === 'workbuddy' ? 'codex' : 'workbuddy', version: agentStatus.fallback?.version || 0, confirmed: true })}>
            {agentStatus.fallback?.enabled ? ht("关闭备用切换") : hf("允许 {0} 作为备用并继续", [agentStatus.providerId === 'workbuddy' ? 'Codex' : 'WorkBuddy'])}</button>
          {agentStatus.fallback?.enabled && agentStatus.fallbackStatus?.state === 'login_required' ? <div className="actions"><button disabled={busy} onClick={() => void recoverAgent('authorizeAgent', { providerId: agentStatus.fallback?.providerId })}>{hs("授权备用 Agent", false, false)}</button>
            <button disabled={busy} onClick={() => void recoverAgent('continueAgent', { providerId: agentStatus.fallback?.providerId })}>{hs("备用已登录，批量继续", false, false)}</button></div> : null}
        </> : null}
        </>}
      </section> : null}
      <div className="actions"><button disabled={!rows.length || busy} onClick={() => setSelected(rows.map(r => r.id))}>{hs("全选当前页", false, false)}</button><button disabled={busy} onClick={() => setSelected([])}>{hs("清空选择", false, false)}</button>
        {tab === 'pending' ? <><button className="primary" disabled={busy || !canAccept} onClick={() => void run(() => decide('accept'))}>{hs("确认建议并投递", false, false)}</button><button disabled={busy || !selectedRows.length || selectedRows.some(r => !['pending', 'review', 'retry'].includes(r.status))} onClick={() => void run(() => decide('ignore'))}>{hs("忽略", false, false)}</button><button disabled={busy || !selectedRows.length || selectedRows.some(r => !['review', 'retry'].includes(r.status))} onClick={() => void run(() => decide('retry'))}>{hs("重新分析", false, false)}</button><button disabled={busy || !selected.length} onClick={() => void run(() => decide('reconcile'))}>{hs("核对上次结果", false, false)}</button>
          <button disabled={busy || !selectedArchivableUnknown} title={ht("保留原执行、快照与审计记录，不删除原件，也不重新调用Agent")} onClick={() => void run(() => decide('archive_unknown'))}>{hs("归档未知执行", false, false)}</button>
          <button disabled={busy || !selectedRestartableUnknown} title={ht("保留旧执行审计并创建新的执行；将再次调用Agent")} onClick={() => { if (window.confirm(ht("将保留原执行、快照与审计记录，并创建新的独立执行；将再次调用Agent。是否继续？"))) void run(() => decide('restart_unknown')); }}>{hs("明确重新执行", false, false)}</button></> : null}
        {tab === 'ignored' ? <button disabled={busy || !selected.length} onClick={() => void run(() => decide('restore'))}>{hs("恢复待处理", false, false)}</button> : null}
        {lastUndo.current.length ? <button disabled={busy} onClick={() => void run(async () => { await call('decide', { requestId: crypto.randomUUID(), action: 'restore', items: lastUndo.current }); lastUndo.current = []; })}>{hs("撤销刚才的忽略", false, false)}</button> : null}
      </div>
      {['pending', 'delivered'].includes(tab) ? <section className="material-source-panel" aria-label={ht("仅确认学生，由AI分类")}><h3>{hs("确认／更正学生，由AI分类", false, false)}</h3>
        <p>{hs("先勾选同一学生的资料，再选择学生。无需指定项目；AI仅分析该学生范围，可信项按来源设置自动投递，其余推荐项目供您确认。", false, false)}</p>
        <div className="actions"><label>{hs("确认所属学生", false, false)}<select value={analysisStudent} onChange={e => setAnalysisStudent(e.target.value)}><option value="">{hs("请选择学生", false, false)}</option>{students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <button className="primary" disabled={busy || !analysisStudent || !selected.length || analysisUnavailable} onClick={() => void run(() => decide(needsReassignment ? 'reassign_student' : 'confirm_student'))}>{needsReassignment ? ht("更正学生并重新智能分类") : ht("确认学生并智能分类")}（{selected.length}{hs("项）", true, false)}</button></div>
        <p>{hs("仅处理所选资料，不改变整个来源。沿用已授权Agent；正文可能提交给该学生配置的Agent。来源未开启自动投递时，只生成建议。", false, false)}</p>
        {analysisStudent && analysisConflict ? <p role="status">{hs("点击更正将把所选资料归属改为", false, true)}{students.find(s => s.id === analysisStudent)?.name}{hs("，清除旧学生建议并重新分析。已投递资料在新目标成功后处理旧关联，已引用历史保留。", true, false)}</p> : null}
        {analysisUnavailable ? <p role="status">{hs("请仅选择原件有效、来源已开启且无执行待核对的资料。", false, false)}</p> : null}
      </section> : null}
      {tab !== 'ignored' ? <details><summary>{hs("手动指定位置并投递／纠正", false, false)}</summary><p>{hs("您自行选择学生和目标位置后直接投递，不等待AI推荐项目。", false, false)}</p><div className="form-grid"><label>{hs("学生", false, false)}<select value={targetStudent} onChange={e => { setTargetStudent(e.target.value); setTargetId(''); }}><option value="">{hs("请选择学生", false, false)}</option>{students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label>{hs("项目", false, false)}<select value={targetId} onChange={e => setTargetId(e.target.value)}><option value="">{hs("学生原始资料库", false, false)}</option>{validProjects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        {categories.length ? <label>{hs("分类", false, false)}<select value={categoryId} onChange={e => setCategoryId(e.target.value)}><option value="">{hs("保留现有分类／新资料不指定", false, false)}</option>{categories.map(c => <option key={c.categoryId} value={c.categoryId}>{c.name || c.categoryId}</option>)}</select></label> : null}</div>
        {manualCrossStudent ? <p>{hs("将所选资料更正为", false, true)}{students.find(s => s.id === targetStudent)?.name}{hs("。旧建议作废；已有引用保留更正记录。", true, false)}</p> : null}
        <button disabled={busy || !targetStudent || !selected.length || selectedRows.some(r => r.originalMissing || !['pending', 'review', 'retry', 'delivered'].includes(r.status))} onClick={() => void run(async () => { setMessage('正在校验原件并投递所选资料…'); await decide('correct'); })}>{manualCrossStudent ? ht("更正学生并按此位置投递") : ht("按此位置投递／纠正")}</button></details> : null}
      <div className="smart-inbox-table-wrap"><table className="smart-inbox-table"><colgroup><col className="select-column" /><col className="material-column" /><col className="status-column" /><col className="reason-column" /><col className="action-column" /></colgroup><thead><tr><th>{hs("选择", false, false)}</th><th>{hs("资料／来源", false, false)}</th><th>{hs("状态", false, false)}</th><th>{hs("投递位置与理由", false, false)}</th><th>{hs("操作", false, false)}</th></tr></thead><tbody>{rows.map(r => <tr key={r.id}><td className="selection-cell" data-label={ht("选择")}><input type="checkbox" aria-label={hf("选择{0}", [r.name])} checked={selected.includes(r.id)} onChange={e => setSelected(old => e.target.checked ? [...old, r.id] : old.filter(id => id !== r.id))} /></td>
        <td className="material-cell" data-label={ht("资料／来源")}><span className="material-name" title={r.name}>{r.name}</span><small style={{ display: 'block' }}>{hs("来源：", false, true)}{ht(sourceTypes[r.sourceType || '']) || ht("自定义来源")} · {r.sourceName} · {(r.size / 1024).toFixed(1)} KiB</small><small style={{ display: 'block' }}>{hs("所属学生：", false, true)}{r.studentId ? students.find(s => String(s.id) === r.studentId)?.name || ht("已绑定学生") : ht("待确认（上方可批量确认）")}</small></td>
        <td className="status-cell" data-label={ht("状态")}>{r.originalMissing && r.status !== 'ignored' ? ht("原件已失效") : !r.studentId && ['pending', 'review'].includes(r.status) ? ht("待确认学生")
          : r.status === 'review' && technicalWaitReasons.includes(r.reasonCode || '') && !r.originalMissing ? ht("技术等待") : r.status === 'execution_unknown' ? ht("执行待核对") : r.blockReason?.category === 'agent' ? ht("等待 Agent")
          : r.blockReason?.category === 'security' ? ht("需要人工处理") : r.blockReason?.category === 'resource' ? ht("等待资源，稍后继续") : r.status === 'analyzing' && r.execution?.stage === 'qualifying' ? ht("正在准备 Agent") : ht(statuses[r.status]) || r.status}</td>
        <td className="reason-cell" data-label={ht("投递位置与理由")}>{r.originalMissing ? ht("未投递，可移除待办记录") : r.blockReason ? (r.blockReason.category === 'unknown' ? ht("上次执行需核对") : ht("自动分类未完成，资料已保留"))
          : r.reconcileExhausted ? ht("自动核对已耗尽；可归档未知执行，或明确创建新执行") : r.suggestionConflict ? hf("多个候选，请手动指定：{0}", [(r.candidateTargets || []).map(targetName).join('；') || ht("请查看详情")]) : r.status === 'delivered' && r.target ? targetName(r.target) : r.proposedTarget ? targetName(r.proposedTarget) : !r.studentId ? ht("确认学生后推荐项目") : r.status === 'review' && ['classification_invalid', 'extraction_incomplete'].includes(r.reasonCode || '') ? ht("等待服务恢复后继续") : r.status === 'review' ? ht("待关联或确认归属") : ht("分析完成后推荐项目")}
          <small style={{ display: 'block' }}>{ht(r.blockReason?.message) || r.reason || ht(r.message)}</small>
          {r.suggestedTags?.length ? <small>{hs("建议标签：", false, true)}{r.suggestedTags.join('、')}</small> : null}
          {r.execution?.switched ? <small>{hs("已切换", false, true)}{r.execution.providerId} {hs("分析", true, false)}</small> : null}</td>
        <td className="row-actions" data-label={ht("操作")}><button disabled={rowBusy.has(r.id) || r.originalMissing} onClick={() => void runRow(r.id, async () => { await call('open', { id: r.id }); })}>{hs("原件", false, false)}</button><button disabled={rowBusy.has(r.id)} onClick={() => void runRow(r.id, async () => setDetail(await call('detail', { id: r.id }))) }>{hs("详情", false, false)}</button>{tab === 'pending' && ['pending', 'review', 'retry'].includes(r.status) ? <button disabled={rowBusy.has(r.id)} title={ht("移至已忽略，保留操作历史，不删除任何原件")} onClick={() => void runRow(r.id, () => decide('ignore', [r]))}>{hs("移除记录", false, false)}</button> : null}</td></tr>)}</tbody></table></div>
      {!rows.length ? <p>{hs("当前没有待办资料。可在来源管理中添加目录或立即扫描。", false, false)}</p> : null}
      <div className="actions"><button disabled={page <= 1 || busy} onClick={() => setPage(p => p - 1)}>{hs("上一页", false, false)}</button><span>{hs("第", false, true)}{page}{hs("页 · 共", true, true)}{total}{hs("项", true, false)}</span><button disabled={page * 25 >= total || busy} onClick={() => setPage(p => p + 1)}>{hs("下一页", false, false)}</button></div>
      {detail ? <details open><summary>{hs("资料诊断详情", false, false)}</summary><pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{JSON.stringify(detail, null, 2)}</pre><button onClick={() => setDetail(null)}>{hs("关闭详情", false, false)}</button></details> : null}
    </>}
  </section>;
}
