import { ht, hf, hs, useHostUiLocale } from './host-ui-locale';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, CircleAlert, FolderKanban, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import { ExpertConsultationCard } from './ExpertConsultationCard';
import './learning-workbench.css';

type Projection = {
  student: { id: string; name: string }; updatedAt: string;
  todayBestAction: { title: string; reason: string; actionKey: string };
  loop: Array<{ key: string; label: string; status: string; count: number; metric: string }>;
  weeklyMaterials: { available: boolean; assetTotal: number; weeklyUploadedMaterials: number; weekStart: string; weekEnd: string;
    currentDate: string; undatedAssetCount: number; days: Array<{ date: string; label: string; uploads: number | null }> };
  dimensions: Array<{ key: string; label: string; status: string; summary: string; summaryIsSystem?: boolean }>;
  weeklyActions: Array<{ actionKey?: string; id?: string; title: string; status: string }>;
  focusProject: null | { id: string; name: string; milestone: string; risk: string; reportStatus: string };
  expertConsultation?: { draft?: unknown; authorizationValid?: boolean; reviewed?: boolean };
  expertEntryEnabled?: boolean;
};
type Api = {
  getLearningWorkbenchProjection?: (studentId: string) => Promise<string>;
  onSubsystemProgress?: (callback: (payload: { name: string; status: string }) => void) => () => void;
};

export function LearningWorkbenchPanel({ api, studentId, studentName, onPrimaryAction, onProject, onExpert, onUnavailable }: {
  api?: Api; studentId: string; studentName: string; onPrimaryAction: () => void; onProject: (projectId: string) => void;
  onExpert: () => void; onUnavailable?: () => void;
}) {
  useHostUiLocale();
  const [projection, setProjection] = useState<Projection | null>(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const requestGeneration = useRef(0);
  async function refresh() {
    const generation = ++requestGeneration.current;
    if (!studentId || !api?.getLearningWorkbenchProjection) { setProjection(null); setLoading(false); return; }
    setLoading(true); setMessage('');
    try {
      const result = JSON.parse(await api.getLearningWorkbenchProjection(studentId));
      if (generation !== requestGeneration.current) return;
      if (!result.ok) { if (result.code === 'learning_workbench_disabled') onUnavailable?.(); throw new Error(result.message || '学情工作台加载失败。'); }
      setProjection(result.projection);
    } catch (error) { if (generation === requestGeneration.current) setMessage(error instanceof Error ? error.message : '学情工作台加载失败。'); }
    finally { if (generation === requestGeneration.current) setLoading(false); }
  }
  useEffect(() => { void refresh(); return () => { requestGeneration.current++; }; }, [studentId]);
  useEffect(() => api?.onSubsystemProgress?.((payload) => {
    if (['tasks', 'assets', 'projects'].includes(payload.name) && payload.status === 'ready') void refresh();
  }), [api, studentId]);
  if (!studentId) return <section className="panel workbench-empty"><Sparkles size={30} /><h2>{hs("先建立或选择学生档案", false, false)}</h2><p>{hs("学情工作台严格按学生隔离，不会把其他学生的结论带入当前页面。", false, false)}</p></section>;
  if (loading) return <section className="panel workbench-empty"><RefreshCw className="spin" size={24} /><p>{hs("正在汇总", false, true)}{studentName} {hs("的只读学情工作台…", true, false)}</p></section>;
  if (!projection) return <section className="panel workbench-empty"><CircleAlert size={26} /><p>{ht(message) || ht("暂时无法读取学情工作台。")}</p><button className="secondary" onClick={() => void refresh()}>{hs("重试", false, false)}</button></section>;
  const knownUploads = projection.weeklyMaterials.days.filter(item => item.uploads !== null).map(item => Number(item.uploads || 0));
  const maxUploads = Math.max(1, ...knownUploads);
  return <div className="learning-workbench" aria-label={ht("学情工作台")}>
    <section className="panel workbench-hero">
      <div><span className="eyebrow">{projection.student.name} {hs("· 学情工作台", true, false)}</span><h2>{hs("今天最值得推进的一件事", false, false)}</h2><h3>{projection.weeklyActions.length ? projection.todayBestAction.title : ht(projection.todayBestAction.title)}</h3><p>{ht(projection.todayBestAction.reason)}</p>
        <button className="primary" onClick={onPrimaryAction}>{projection.weeklyActions.length ? projection.todayBestAction.title : ht(projection.todayBestAction.title)}<ArrowRight size={18} /></button></div>
      <aside><ShieldCheck size={22} /><strong>{hs("依据边界", false, false)}</strong><span>{hs("只汇总已有记录；未知维度保持待观察，不生成总分。", false, false)}</span><small>{hs("更新于", false, true)}{new Date(projection.updatedAt).toLocaleString('zh-CN')}</small></aside>
    </section>
    <section className="panel workbench-loop"><div className="workbench-heading"><div><span className="eyebrow">{hs("学习闭环", false, false)}</span><h2>{hs("资料如何转化为下一步行动", false, false)}</h2></div><button className="ghost compact" onClick={() => void refresh()}><RefreshCw size={16} />{hs("刷新", false, false)}</button></div>
      <div className="workbench-loop-grid">
        <ol>{projection.loop.map((step, index) => <li className={step.status} key={step.key}><span>{index + 1}</span><div><strong>{ht(step.label)}</strong><small>{ht(step.metric)}</small></div></li>)}</ol>
        <aside className="workbench-weekly-materials" aria-label={ht("单学生本周资料统计")}>
          <div className="weekly-materials-title"><div><span className="eyebrow">{hs("单学生资料统计", false, false)}</span><h3>{hs("本周资料上传", false, false)}</h3></div><small>{projection.weeklyMaterials.weekStart && projection.weeklyMaterials.weekEnd ? hf("{0} 至 {1}", [projection.weeklyMaterials.weekStart, projection.weeklyMaterials.weekEnd]) : ht("统计周期暂不可用")}</small></div>
          <div className="weekly-materials-summary"><div><span>{hs("累计文件资产", false, false)}</span><strong>{projection.weeklyMaterials.assetTotal}</strong><small>{hs("项", false, false)}</small></div><div><span>{hs("本周新上传", false, false)}</span><strong>{projection.weeklyMaterials.weeklyUploadedMaterials}</strong><small>{hs("份", false, false)}</small></div></div>
          {projection.weeklyMaterials.available && projection.weeklyMaterials.days.length === 7 ? <div className="weekly-materials-chart" role="img" aria-label={hf("本周新上传资料 {0} 份", [projection.weeklyMaterials.weeklyUploadedMaterials])}>
            {projection.weeklyMaterials.days.map(day => { const height = day.uploads === null ? 0 : Math.max(day.uploads === 0 ? 3 : 14, (Number(day.uploads) / maxUploads) * 100); return <div className="weekly-material-day" key={day.date}><span>{day.uploads === null ? '—' : day.uploads}</span><div className={day.uploads === null ? 'unknown' : ''}><i style={{ height: `${height}%` }} /></div><strong>{ht(day.label)}</strong><small>{day.date.slice(5)}</small></div>; })}
          </div> : <p className="weekly-materials-unavailable">{hs("资料统计暂不可用，请刷新后重试。", false, false)}</p>}
          <p className="weekly-materials-boundary">{hs("文件数量用于呈现资料流转，不代表掌握度或学习效果。", false, false)}</p>
        </aside>
      </div>
    </section>
    <div className="workbench-main-grid">
      <section className="panel workbench-dimensions"><div className="workbench-heading"><div><span className="eyebrow">{hs("五维学情", false, false)}</span><h2>{hs("不合成总分的证据摘要", false, false)}</h2></div></div><div className="dimension-grid">{projection.dimensions.map(item => <article key={item.key} className={item.status === 'unknown' ? 'unknown' : ''}><span>{ht(item.label)}</span><strong>{item.summaryIsSystem ? ht(item.summary) : item.summary}</strong><small>{item.status === 'unknown' ? ht("待观察") : ht("基于现有记录")}</small></article>)}</div></section>
      <section className="panel workbench-actions"><span className="eyebrow">{hs("本周行动", false, false)}</span><h2>{hs("最多三项，保持可执行", false, false)}</h2>{projection.weeklyActions.length ? <ol>{projection.weeklyActions.map((item, index) => <li key={item.actionKey || item.id || index}><span>{index + 1}</span><strong>{item.title}</strong></li>)}</ol> : <p>{hs("暂无行动建议，先完成一次学习反馈。", false, false)}</p>}</section>
    </div>
    <div className="workbench-bottom-grid">
      <section className="panel workbench-project"><FolderKanban size={24} /><div><span className="eyebrow">{hs("重点项目", false, false)}</span><h2>{projection.focusProject?.name || ht("暂无关联项目")}</h2>{projection.focusProject ? <><p>{hs("里程碑：", false, true)}{projection.focusProject.milestone}</p><p className="risk">{hs("主要风险：", false, true)}{projection.focusProject.risk}</p><button className="secondary" onClick={() => onProject(projection.focusProject!.id)}>{hs("查看项目与报告", false, false)}</button></> : <p>{hs("可从“项目与成果”建立项目。", false, false)}</p>}</div></section>
      {projection.expertEntryEnabled !== false && <ExpertConsultationCard sourcePage="windows_home" onAuthorize={onExpert} />}
    </div>
  </div>;
}
