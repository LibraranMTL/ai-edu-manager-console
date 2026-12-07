import { ht, hf, hs, hostTargetDisplayName, useHostUiLocale } from './host-ui-locale';
import React, { useEffect, useMemo, useState } from 'react';
import { Bot, CheckCircle2, Clipboard, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import './learning-companion.css';

type Action = { label: string; summary: string; configMode: 'visual' | 'goal' | 'session' };
type Group = { id: string; label: string; actions: string[] };
type PageState = { student: { id: string; name: string }; selectedTarget: null | { id?: string; kind?: string; displayName: string; verified: boolean; capabilities: Record<string, boolean> };
  scope: 'conversation' | 'student' | 'project'; project: null | { id: string; name: string }; modeGroups: Group[]; actions: Record<string, Action>; boundary: string };
type Api = { getCompanionLearningPage?: (studentId: string) => Promise<string>;
  copyCompanionLearningPrompt?: (studentId: string, actionId: string, config: Record<string, unknown>) => Promise<string>;
  showQuickCapture?: () => Promise<string> };

export function LearningCompanionPanel({ api, studentId, studentName }: { api?: Api; studentId: string; studentName: string }) {
  useHostUiLocale();
  const [page, setPage] = useState<PageState | null>(null);
  const [groupId, setGroupId] = useState('study');
  const [actionId, setActionId] = useState('flashcards');
  const [goal, setGoal] = useState('');
  const [difficulty, setDifficulty] = useState('适中');
  const [duration, setDuration] = useState('15分钟');
  const [quantity, setQuantity] = useState('auto');
  const [customQuantity, setCustomQuantity] = useState('');
  const [style, setStyle] = useState('standard');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    if (!studentId || !api?.getCompanionLearningPage) { setPage(null); return; }
    setBusy(true); setMessage('');
    try {
      const result = JSON.parse(await api.getCompanionLearningPage(studentId));
      if (!result.ok) throw new Error(result.message || '学习模式暂不可用。');
      setPage(result);
      const firstGroup = result.modeGroups?.find((item: Group) => item.id === groupId) || result.modeGroups?.[0];
      if (firstGroup && !firstGroup.actions.includes(actionId)) setActionId(firstGroup.actions[0]);
    } catch (error) { setPage(null); setMessage(error instanceof Error ? error.message : '学习模式读取失败。'); }
    finally { setBusy(false); }
  }
  useEffect(() => { void load(); }, [studentId]);
  const group = page?.modeGroups.find(item => item.id === groupId) || page?.modeGroups[0];
  const action = page?.actions[actionId];
  const scopeLabel = page?.scope === 'student' ? `当前学生：${page.student.name}` : page?.scope === 'project' ? `当前项目：${page.project?.name || '待选择'}` : '当前 Agent 对话';
  const config = useMemo(() => action?.configMode === 'visual'
    ? { quantity, customQuantity, style, goal }
    : action?.configMode === 'goal' ? { goal } : { difficulty, duration, goal }, [action?.configMode, quantity, customQuantity, style, difficulty, duration, goal]);
  async function copyPrompt() {
    if (!page || !action || !api?.copyCompanionLearningPrompt) return;
    setBusy(true); setMessage('');
    try {
      const result = JSON.parse(await api.copyCompanionLearningPrompt(studentId, actionId, config));
      setMessage(result.message || (result.ok ? '提示词已复制。' : '提示词复制失败。'));
    } catch (error) { setMessage(error instanceof Error ? error.message : '提示词复制失败。'); }
    finally { setBusy(false); }
  }
  if (!studentId) return <section className="panel learning-companion-empty"><Sparkles size={28} /><h2>{hs("请先选择学生", false, false)}</h2><p>{hs("学习模式提示词严格绑定当前学生，不会沿用其他学生范围。", false, false)}</p></section>;
  if (!page) return <section className="panel learning-companion-empty"><Bot size={28} /><h2>{busy ? hf("正在读取 {0} 的学习模式…", [studentName]) : ht("学习模式暂不可用")}</h2>{message && <p>{ht(message)}</p>}<button className="secondary" onClick={() => void load()} disabled={busy}><RefreshCw size={16} />{hs("重试", false, false)}</button></section>;
  return <section className="panel learning-companion-page" aria-label={ht("学习模式")}>
    <header className="learning-companion-heading"><div><span className="eyebrow">AGENT LEARNING COMPANION</span><h2>{page.student.name} {hs("· 学习模式", true, false)}</h2><p>{hs("与工具条使用同一套动作、提示词和 Agent 设置；这里只复制提示词，不自动发送，也不自动写回档案。", false, false)}</p></div><button className="secondary compact" onClick={() => void load()} disabled={busy}><RefreshCw size={16} />{hs("刷新设置", false, false)}</button></header>
    <div className="learning-companion-context"><span><Bot size={16} /><strong>{hostTargetDisplayName(page.selectedTarget) || ht("通用 Agent")}</strong>{page.selectedTarget?.verified ? ht(" · 已验证") : ht(" · 剪贴板模式")}</span><span><ShieldCheck size={16} />{ht(scopeLabel)}</span><small>{ht(page.boundary)}</small></div>
    <nav className="learning-companion-groups" aria-label={ht("学习模式分类")}>{page.modeGroups.map(item => <button key={item.id} className={item.id === group?.id ? 'active' : ''} aria-pressed={item.id === group?.id} onClick={() => { setGroupId(item.id); setActionId(item.actions[0]); setMessage(''); }}>{ht(item.label)}</button>)}</nav>
    <div className="learning-companion-layout">
      <div className="learning-companion-actions">{(group?.actions || []).map(id => { const item = page.actions[id]; return item ? <button key={id} className={id === actionId ? 'active' : ''} aria-pressed={id === actionId} onClick={() => { setActionId(id); setMessage(''); }}><strong>{ht(item.label)}</strong><span>{ht(item.summary)}</span></button> : null; })}</div>
      <aside className="learning-companion-config">
        <div><span className="eyebrow">{hs("本次设置", false, false)}</span><h3>{ht(action?.label)}</h3><p>{ht(action?.summary)}</p></div>
        {action?.configMode === 'visual' && <><div className="learning-companion-fields"><label>{hs("数量", false, false)}<select value={quantity} onChange={event => setQuantity(event.target.value)}><option value="1">{hs("1 张", false, false)}</option><option value="2">{hs("2 张", false, false)}</option><option value="auto">{hs("自动", false, false)}</option><option value="custom">{hs("自定义", false, false)}</option></select></label><label>{hs("风格", false, false)}<select value={style} onChange={event => setStyle(event.target.value)}><option value="simple">{hs("简洁", false, false)}</option><option value="standard">{hs("标准", false, false)}</option><option value="anime">{hs("动漫", false, false)}</option></select></label></div>{quantity === 'custom' && <label>{hs("自定义数量（1–50 张）", false, false)}<input type="number" min="1" max="50" value={customQuantity} onChange={event => setCustomQuantity(event.target.value)} /></label>}</>}
        {action?.configMode === 'session' && <div className="learning-companion-fields"><label>{hs("难度", false, false)}<select value={difficulty} onChange={event => setDifficulty(event.target.value)}><option>{hs("基础", false, false)}</option><option>{hs("适中", false, false)}</option><option>{hs("进阶", false, false)}</option></select></label><label>{hs("时长", false, false)}<select value={duration} onChange={event => setDuration(event.target.value)}><option>{hs("5分钟", false, false)}</option><option>{hs("10分钟", false, false)}</option><option>{hs("15分钟", false, false)}</option><option>{hs("30分钟", false, false)}</option></select></label></div>}
        <label>{hs("本次目标（可选）", false, false)}<textarea maxLength={180} rows={4} value={goal} onChange={event => setGoal(event.target.value)} placeholder={ht("例如：围绕本周正在学习的内容，先诊断理解再给下一步。")} /></label>
        <button className="primary" onClick={() => void copyPrompt()} disabled={busy}><Clipboard size={17} />{busy ? ht("正在准备…") : ht("复制并开始")}</button>
        {message && <div className="learning-companion-message" role="status"><CheckCircle2 size={16} />{ht(message)}</div>}
        <button className="ghost compact" onClick={() => void api?.showQuickCapture?.()}>{hs("打开工具条调整目标 Agent 与资料范围", false, false)}</button>
      </aside>
    </div>
  </section>;
}
