import { ht, hf, hs, useHostUiLocale } from './host-ui-locale';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './planning-research.css';
import { boundedWork } from './bounded-work';
import { Star } from 'lucide-react';
import { usePlanningFavorites, type FavoriteApi } from './planning-favorites';
export type ResearchApi = FavoriteApi & {
  getCompetitionRecommendations?: (id: string) => Promise<string>;
  refreshCompetitionRecommendations?: (id: string) => Promise<string>;
  cancelCompetitionResearch?: (id: string) => Promise<string>;
  saveCompetitionPreferences?: (id: string, json: string) => Promise<string>;
  preparePlanningShare?: (id: string, kind: string) => Promise<string>;
  publishPlanningShare?: (id: string, kind: string, hash: string) => Promise<string>;
};
const labels = { pathways: '升学路径', schools: '择校建议', majors: '专业探索', careers: '职业岗位' };
const fields: Record<string, string> = { routeOptions: '路线比较', milestones: '阶段节点', schoolOptions: '院校梯度与匹配', eligibility: '准入要求与缺口', majorOptions: '专业与核心学科', trialCourses: '试学与探索', roleOptions: '岗位职责与能力差距', practiceTasks: '实践验证任务', studentBasis: '本地学生依据', facts: '已查证的互联网事实', inferences: '适配推断（不是确定结论）', missing: '待补充与待核实', conditions: '适用条件', limitations: '限制', alternatives: '备选方案', actions: '近期行动' };
const details = { pathways: ['routeOptions', 'milestones'], schools: ['schoolOptions', 'eligibility'], majors: ['majorOptions', 'trialCourses'], careers: ['roleOptions', 'practiceTasks'] };
type Source = { url: string; title: string; fetchedAt: string; publishedAt: string; official: boolean };
export type GuidanceSections = Record<keyof typeof labels, Record<string, string[]>>;
function Lines({ label, values }: { label: string; values?: string[] }) { return values?.length ? <section className="research-field"><h4>{ht(label)}</h4><ul>{values.map((text, i) => <li key={`${i}:${text}`}>{text}</li>)}</ul></section> : null; }
function Sources({ sources }: { sources: Source[] }) {
  useHostUiLocale(); return <section className="material-source-panel"><h3>{hs("本模块可核验来源", false, false)}</h3>{sources.map(source => <p key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{source.title}{source.official ? ht(" · 官方") : ''}</a><small>{hs("发布/更新：", false, true)}{source.publishedAt || ht("未提供")} {hs("· 抓取：", true, true)}{source.fetchedAt}</small></p>)}</section>; }
export function GuidanceContentPanel({ plan, tab, onTab }: { plan: { version: number; verifiedAt: string; sections?: GuidanceSections | null; findings: string[]; sources: Source[]; reviewAt: string }; tab: string; onTab: (tab: keyof typeof labels) => void }) {
  useHostUiLocale();
  if (!plan.sections) return <section className="material-source-panel"><h3>{hs("旧版尚未分别生成四类规划", false, false)}</h3><p>{hs("保留历史版本；请点击“手动更新”生成路线、院校、专业、职业四套独立决策，不再复用同一组通用行动。", false, false)}</p>{tab === 'overview' && <><Lines label={ht("旧版总览")} values={plan.findings} /><Sources sources={plan.sources} /></>}</section>;
  if (tab === 'overview') return <><p>{hs("版本", false, true)}{plan.version} {hs("· 来源核验：", true, true)}{new Date(plan.verifiedAt).toLocaleString()} {hs("· 复核：", true, true)}{new Date(plan.reviewAt).toLocaleDateString()}</p><div className="research-card-grid">{Object.entries(labels).map(([key, label]) => { const section = plan.sections![key as keyof typeof labels]; return <section className="material-source-panel" key={key}><h3>{ht(label)}</h3><Lines label={fields[details[key as keyof typeof details][0]]} values={section[details[key as keyof typeof details][0]]} /><Lines label={ht("近期行动")} values={section.actions} /><Lines label={ht("仍待核实")} values={section.missing} /><button className="secondary compact" onClick={() => onTab(key as keyof typeof labels)}>{hs("查看", false, true)}{ht(label)}</button></section>; })}</div></>;
  const key = tab as keyof typeof labels, section = plan.sections[key];
  if (!section) return <p>{hs("该模块尚无独立研究结果。", false, false)}</p>;
  return <><p>{hs("版本", false, true)}{plan.version} {hs("· 本模块只显示自己的依据、决策与引用。", true, false)}</p><div className="research-card-grid">{[...details[key], ...Object.keys(fields).filter(field => !Object.values(details).flat().includes(field))].map(field => <Lines key={field} label={fields[field]} values={section[field]} />)}</div><Sources sources={plan.sources.filter(source => section.sourceUrls.includes(source.url))} /></>;
}
async function read(work?: Promise<string>) { if (!work) throw Error('当前终端未接入此 Windows 主机能力'); return JSON.parse(await work); }
export function PlanningShareButton({ studentId, kind, api, disabled }: { studentId: string; kind: 'topics' | 'guidance'; api?: ResearchApi; disabled?: boolean }) {
  useHostUiLocale();
  const [preview, setPreview] = useState<{ content: string; name: string; sha256: string } | null>(null), [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const alive = useRef(true), epoch = useRef(0); useEffect(() => { alive.current = true; epoch.current++; setPreview(null); setBusy(false); setMessage(''); return () => { alive.current = false; epoch.current++; }; }, [studentId, kind]);
  async function run(publish: boolean) { const requestEpoch = epoch.current; setBusy(true); setMessage(''); try {
    const result = await boundedWork(read(publish ? api?.publishPlanningShare?.(studentId, kind, preview!.sha256) : api?.preparePlanningShare?.(studentId, kind)), publish ? 75000 : 20000, publish ? '等待上传回执超时，结果尚未确认。请刷新云端其他文档核对；本次不自动重试。' : '分享预览读取超时，请稍后重试；尚未发起上传。');
    if (!alive.current || epoch.current !== requestEpoch) return;
    if (!result.ok) throw Error(result.message);
    if (publish) { setPreview(null); setMessage(result.message); } else setPreview(result);
  } catch (error) { if (alive.current && epoch.current === requestEpoch) setMessage((error as Error).message); } finally { if (alive.current && epoch.current === requestEpoch) setBusy(false); } }
  return <div className="research-share"><button className="secondary compact" disabled={busy || disabled} onClick={() => void run(false)}>{busy ? ht("处理中…") : ht("分享至云端其他文档")}</button>{message && <p role="status">{ht(message)}</p>}{preview && createPortal(<div className="research-dialog-backdrop" onKeyDown={event => { if (event.key === 'Escape' && !busy) setPreview(null); }}><section className="research-dialog panel" role="dialog" aria-modal="true" aria-label={ht("确认云端分享")}><h2>{hs("确认分享", false, true)}{preview.name}</h2><p>{hs("上传到当前学生已绑定的云端“其他文档”。接收方须拥有该学生下载许可；不会公开发布或上传原始资料。", false, false)}</p><pre>{preview.content}</pre><div className="panel-heading"><button className="secondary compact" autoFocus disabled={busy} onClick={() => setPreview(null)}>{hs("取消", false, false)}</button><button className="primary" disabled={busy} onClick={() => void run(true)}>{hs("确认上传此摘要", false, false)}</button></div></section></div>, document.querySelector('.app-shell') || document.body)}</div>;
}
type Competition = { id: string; name: string; category: string; scope: string; organizer: string; officialUrl: string; eligibility: string; deadline: string; season: string; fees: string; status: string; matchReasons: string[]; preparation: string[]; risks: string[]; missing: string[]; sourceUrls: string[] };
type SetVersion = { id: string; version: number; createdAt: string; verifiedAt: string; candidates: Competition[]; limitations: string[]; sources: Source[] };
type CompetitionState = { current: SetVersion | null; versions: SetVersion[]; preferences: { automaticMonthlyCheck: boolean }; latestCheck?: { status: string; checkedAt: string; message?: string }; needsRefresh?: boolean };
function CompetitionCard({ item, sources, saved, disabled, onFavorite, savedAt, version }: {
  item: Competition; sources: Source[]; saved: boolean; disabled: boolean; onFavorite: () => void; savedAt?: string; version?: number;
}) {
  useHostUiLocale();
  const closed = item.deadline && Date.parse(`${item.deadline}T23:59:59Z`) < Date.now();
  return <article className="material-source-panel"><div className="panel-heading"><h3>{item.name}</h3><button className={`secondary compact ${saved ? 'active' : ''}`} aria-pressed={saved} disabled={disabled} onClick={onFavorite}><Star size={15} />{saved ? ht("取消收藏") : ht("收藏")}</button></div>
    {savedAt && <p className="favorite-version">{hs("收藏于", false, true)}{new Date(savedAt).toLocaleString()} {hs("· 原版本", true, true)}{version}</p>}
    <p>{item.organizer} · {item.scope === 'domestic' ? ht("国内") : ht("国际")} · {item.category === 'science_innovation' ? ht("科创") : ht("社会实践")}</p>
    <p>{closed ? ht("该届已截止，仅作下届准备参考") : ht("资格仍须逐项核实，推荐不等于可报名")} {hs("· 截止：", true, true)}{item.deadline || ht("尚未核实")} {hs("· 届别：", true, true)}{item.season || ht("待核实")}</p><p>{hs("资格：", false, true)}{item.eligibility}</p><p>{hs("费用：", false, true)}{item.fees || ht("待核实")}</p>
    <Lines label={ht("学生适配推断")} values={item.matchReasons} /><Lines label={ht("准备行动")} values={item.preparation} /><Lines label={ht("安全、伦理与费用风险")} values={item.risks} /><Lines label={ht("待核实")} values={item.missing} /><Sources sources={sources} />
  </article>;
}
export function CompetitionRecommendationsPanel({ studentId, api }: { studentId: string; api?: ResearchApi }) {
  useHostUiLocale();
  const [data, setData] = useState<CompetitionState | null>(null), [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [scope, setScope] = useState('all'), [category, setCategory] = useState('all'), [view, setView] = useState<'recommendations' | 'favorites'>('recommendations');
  const favorites = usePlanningFavorites<Competition>(studentId, 'competitions', api);
  const epoch = useRef(0); useEffect(() => { epoch.current++; setData(null); setView('recommendations'); setScope('all'); setCategory('all'); void run('load'); return () => { epoch.current++; }; }, [studentId]);
  async function run(action: 'load' | 'refresh' | 'settings', enabled?: boolean) {
    const requestEpoch = epoch.current; setBusy(true); setMessage('');
    try {
      const result = await read(action === 'refresh' ? api?.refreshCompetitionRecommendations?.(studentId) : action === 'settings' ? api?.saveCompetitionPreferences?.(studentId, JSON.stringify({ automaticMonthlyCheck: enabled })) : api?.getCompetitionRecommendations?.(studentId));
      if (epoch.current === requestEpoch) { if (result.current !== undefined) setData(result); setMessage(result.message || (!result.ok ? '读取失败' : '')); }
    } catch (error) { if (epoch.current === requestEpoch) setMessage((error as Error).message); } finally { if (epoch.current === requestEpoch) setBusy(false); }
  }
  async function cancel() { const requestEpoch = epoch.current; try { const result = await read(api?.cancelCompetitionResearch?.(studentId)); if (epoch.current === requestEpoch) setMessage(result.message); } catch (error) { if (epoch.current === requestEpoch) setMessage((error as Error).message); } }
  const rows = view === 'favorites' ? favorites.items.map(saved => ({ item: saved.candidate, sources: saved.sources, versionId: saved.versionId, savedAt: saved.savedAt, version: saved.version })) : (data?.current?.candidates || []).map(item => ({ item, sources: data!.current!.sources.filter(source => item.sourceUrls.includes(source.url)), versionId: data!.current!.id, savedAt: undefined, version: data!.current!.version }));
  const filtered = rows.filter(({ item }) => (scope === 'all' || item.scope === scope) && (category === 'all' || item.category === category));
  function changeView(next: typeof view) { setView(next); setScope('all'); setCategory('all'); }
  return <section className="panel planning-panel"><div className="panel-heading"><div><h2>{hs("推荐比赛", false, false)}</h2><p>{hs("结合兴趣、学科特长、升学/职业方向、已确认成长证据与项目经历研究，不自动报名。", false, false)}</p></div><div><button className="primary compact" disabled={busy} onClick={() => void run('refresh')}>{busy ? ht("研究处理中…") : ht("手动搜索更新")}</button>{busy && <button className="secondary compact" onClick={() => void cancel()}>{hs("取消研究", false, false)}</button>}</div></div>
    <nav className="planning-favorites-nav" aria-label={ht("比赛推荐与收藏")}><button className={`secondary compact ${view === 'recommendations' ? 'active' : ''}`} aria-pressed={view === 'recommendations'} onClick={() => changeView('recommendations')}>{hs("比赛推荐", false, false)}</button><button className={`secondary compact ${view === 'favorites' ? 'active' : ''}`} aria-pressed={view === 'favorites'} onClick={() => changeView('favorites')}>{hs("我的收藏比赛（", false, true)}{favorites.items.length}）</button><button className="secondary compact" disabled={favorites.busy} onClick={() => void favorites.load()}>{favorites.busy ? ht("读取收藏中…") : ht("刷新收藏")}</button></nav>
    {view === 'recommendations' ? <><p>{hs("自动模式：每月日常任务时间后的首次可用调度检查；学生资料实质变化也触发研究。主机仅手动模式、无许可或 Agent 不可用时不发起后台研究。", false, false)}</p><label className="checkbox-line"><input type="checkbox" disabled={busy || !data} checked={data?.preferences.automaticMonthlyCheck ?? true} onChange={event => void run('settings', event.target.checked)} />{hs("启用定期比赛研究", false, false)}</label></> : <p className="notice muted">{hs("收藏按当前学生保存，保留当时的依据与官方来源。收藏不更新报名资格或截止时间；参赛前请核对官方最新规则，不自动报名。", false, false)}</p>}
    {message && <p className="notice warning-notice" role="status">{ht(message)}</p>}{favorites.message && <p className="notice" role="status">{ht(favorites.message)}</p>}
    {view === 'recommendations' && data?.latestCheck && <p>{hs("最近检查：", false, true)}{new Date(data.latestCheck.checkedAt).toLocaleString()} · {data.latestCheck.status} · {ht(data.latestCheck.message)}</p>}
    {view === 'recommendations' && data?.needsRefresh && <p className="notice">{hs("学生依据已变化；下方为历史推荐，需要重新研究。", false, false)}</p>}
    <div className="planning-filter-row"><label>{hs("地区", false, false)}<select value={scope} onChange={e => setScope(e.target.value)}><option value="all">{hs("国内外全部", false, false)}</option><option value="domestic">{hs("国内", false, false)}</option><option value="international">{hs("国际", false, false)}</option></select></label><label>{hs("比赛类型", false, false)}<select value={category} onChange={e => setCategory(e.target.value)}><option value="all">{hs("全部", false, false)}</option><option value="science_innovation">{hs("科创竞赛", false, false)}</option><option value="social_practice">{hs("社会实践竞赛", false, false)}</option></select></label></div>
    {view === 'recommendations' && data?.current && <><p>{hs("版本", false, true)}{data.current.version} {hs("· 来源抓取", true, true)}{new Date(data.current.verifiedAt).toLocaleString()}{hs("；历史抓取不等于当前仍可报名。", true, false)}</p><Lines label={ht("研究限制")} values={data.current.limitations} /></>}
    <div className="research-card-grid">{filtered.map(row => <CompetitionCard key={row.item.id} item={row.item} sources={row.sources} saved={favorites.items.some(item => item.candidateId === row.item.id)} disabled={favorites.busy || !favorites.ready} onFavorite={() => void favorites.toggle(row.versionId, row.item.id)} savedAt={row.savedAt} version={row.version} />)}</div>
    {!filtered.length && <div className="empty-state"><strong>{view === 'favorites' ? favorites.busy ? ht("正在读取收藏…") : !favorites.ready ? ht("收藏暂未读取成功，请点击刷新收藏重试。") : favorites.items.length ? ht("当前筛选下没有收藏比赛") : ht("还没有收藏比赛") : data?.current ? ht("当前筛选下没有比赛推荐") : ht("尚无经过官方来源核验的比赛推荐")}</strong><span>{view === 'favorites' ? ht("可在比赛推荐中点击“收藏”，或调整筛选查看已有收藏。") : ht("调整筛选或点击手动更新。执行器或来源不足时不会生成通用或虚构的比赛。")}</span></div>}
    {view === 'recommendations' && Boolean(data?.versions.length) && <details><summary>{hs("历史版本（只读）", false, false)}</summary>{data!.versions.map(version => <details key={version.id}><summary>{hs("版本", false, true)}{version.version} · {new Date(version.createdAt).toLocaleString()}</summary>{version.candidates.map(item => <p key={item.id}>{item.name} · {item.eligibility} {hs("· 当时记录截止：", true, true)}{item.deadline || ht("未核实")} · <a href={item.officialUrl} target="_blank" rel="noreferrer">{hs("官方来源", false, false)}</a></p>)}</details>)}</details>}
  </section>;
}
