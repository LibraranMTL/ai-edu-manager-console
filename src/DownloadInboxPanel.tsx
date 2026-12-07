import { ht, hf, hs, useHostUiLocale } from './host-ui-locale';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { CaptureApi } from './CaptureInboxPanel';
import type { SmartInboxApi } from './SmartInboxPanel';
const SmartInboxPanel = React.lazy(() => import('./SmartInboxPanel').then(module => ({ default: module.SmartInboxPanel })));
const CaptureInboxPanel = React.lazy(() => import('./CaptureInboxPanel').then(module => ({ default: module.CaptureInboxPanel })));
type DownloadFile = { fileId: string; name: string; type: string; byteSize: number; modifiedAt: string; status: string; message: string; supported: boolean; selectable: boolean; targetName?: string; archivePath?: string };
type Result = { results: { ok: boolean; message?: string; status?: string }[]; canceled?: boolean };
export type DownloadInboxApi = CaptureApi & SmartInboxApi & {
  getDownloadInboxSettings?: () => Promise<string>;
  configureDownloadInbox?: (action: 'choose' | 'disconnect') => Promise<string>;
  listDownloadInboxFiles?: () => Promise<string>;
  deliverDownloadInboxFiles?: (ids: string[], target: { studentId: string; type: 'student' | 'project'; id?: string }) => Promise<string>;
  trashDownloadInboxFiles?: (ids: string[]) => Promise<string>;
  openDownloadInboxFolder?: () => Promise<string>;
};
const labels: Record<string, string> = { pending: '待处理', review: '待确认', preparing: '准备中', delivering: '投递中', interrupted: '上次未完成，可重试', failed: '投递失败，可重试', archive_pending: '已投递，原件待核对', delivered: '已投递', execution_unknown: '执行待核对', delivery_reconcile: '投递待核对' };
async function unwrap<T>(work?: Promise<string>): Promise<T> {
  if (!work) throw Error('此功能需要更新后的 Windows 主机');
  const value = JSON.parse(await work); if (!value.ok) throw Error(value.message || '操作失败'); return value.data;
}
export function DownloadInboxPanel(props: React.ComponentProps<typeof LegacyDownloadInboxPanel>) {
  useHostUiLocale();
  const [quickLegacy, setQuickLegacy] = useState(Boolean(props.openSharesRequest));
  useEffect(() => { if (props.openSharesRequest) setQuickLegacy(true); }, [props.openSharesRequest]);
  if (!props.api?.smartInboxAction) return <LegacyDownloadInboxPanel {...props} />;
  if (quickLegacy) return <><button className="secondary" onClick={() => setQuickLegacy(false)}>{hs("返回智能资料收件箱", false, false)}</button><LegacyDownloadInboxPanel {...props} /></>;
  return <React.Suspense fallback={<section className="panel">{hs("正在加载资料收件箱…", false, false)}</section>}><SmartInboxPanel key={props.studentId} {...props} api={props.api} legacy={<LegacyDownloadInboxPanel {...props} />} /></React.Suspense>;
}
function LegacyDownloadInboxPanel({ studentId, students, projects, api, openSharesRequest = 0 }: {
  studentId: string; students: { id: string; name: string }[];
  projects: { id: string; name: string; studentIds: string[]; status?: string }[]; api?: DownloadInboxApi; openSharesRequest?: number; onOpenAgentControl?: () => void;
}) {
  useHostUiLocale();
  const [tab, setTab] = useState<'downloads' | 'shares'>('downloads');
  useEffect(() => { if (openSharesRequest) setTab('shares'); }, [openSharesRequest]);
  const [folder, setFolder] = useState(''), [files, setFiles] = useState<DownloadFile[]>([]), [skipped, setSkipped] = useState(0);
  const [selected, setSelected] = useState<string[]>([]), [targetStudent, setTargetStudent] = useState(''), [target, setTarget] = useState('student');
  const [search, setSearch] = useState(''), [filter, setFilter] = useState('pending'), [sort, setSort] = useState('latest'), [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const mounted = useRef(false), generation = useRef(0), running = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; generation.current++; }; }, []);
  useEffect(() => { setSelected([]); setTargetStudent(''); setTarget('student'); }, [studentId]);
  async function refresh() {
    const request = ++generation.current;
    const value = await unwrap<{ folder: string; files: DownloadFile[]; skipped: number }>(api?.listDownloadInboxFiles?.());
    if (mounted.current && request === generation.current) { setFolder(value.folder); setFiles(value.files); setSkipped(value.skipped); setSelected([]); }
  }
  useEffect(() => { void refresh().catch(error => { if (mounted.current) setMessage(error.message); }); }, []);
  async function run(work: () => Promise<void>) {
    if (running.current) return;
    running.current = true; setBusy(true); setMessage('');
    try { await work(); } catch (error) { if (mounted.current) setMessage((error as Error).message); }
    finally { running.current = false; if (mounted.current) setBusy(false); }
  }
  const availableProjects = projects.filter(project => project.studentIds.map(String).includes(targetStudent) && !['sealed', 'archived'].includes(project.status || ''));
  const visible = useMemo(() => files.filter(file => (filter === 'all' || (filter === 'delivered' ? file.status === 'delivered' : file.status !== 'delivered'))
    && file.name.toLocaleLowerCase().includes(search.toLocaleLowerCase())).sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name, 'zh-CN') : sort === 'size' ? b.byteSize - a.byteSize : b.modifiedAt.localeCompare(a.modifiedAt)), [files, filter, search, sort]);
  const pages = Math.max(1, Math.ceil(visible.length / 25)), activePage = Math.min(page, pages), rows = visible.slice((activePage - 1) * 25, activePage * 25);
  function select(id: string, checked: boolean) { setSelected(value => checked ? [...value.filter(item => item !== id), id] : value.filter(item => item !== id)); }
  async function configure(action: 'choose' | 'disconnect') {
    const result = await unwrap<{ folder: string; canceled?: boolean }>(api?.configureDownloadInbox?.(action));
    if (!result.canceled && mounted.current) { setSelected([]); setTargetStudent(''); setTarget('student'); setPage(1); await refresh(); }
  }
  async function process(action: 'deliver' | 'trash') {
    const ids = [...selected];
    const destination = { studentId: targetStudent, type: target === 'student' ? 'student' as const : 'project' as const, ...(target === 'student' ? {} : { id: target }) };
    const value = await unwrap<Result>(action === 'deliver' ? api?.deliverDownloadInboxFiles?.(ids, destination) : api?.trashDownloadInboxFiles?.(ids));
    if (value.canceled) { if (mounted.current) setMessage('已取消回收'); return; }
    await refresh();
    if (mounted.current) setMessage(`完成 ${value.results.filter(item => item.ok).length} 项；未完成 ${value.results.filter(item => !item.ok).length} 项。${value.results.filter(item => !item.ok).map(item => item.message).join('；')}`);
  }
  return <section className="panel" aria-label={ht("资料收件箱")}>
    <div className="panel-heading"><div><h2>{hs("资料收件箱", false, false)}</h2><p>{hs("先归集，再选择学生与项目投递。浏览下载文件不会移动或上传原件。", false, false)}</p></div></div>
    <div className="actions" role="tablist" aria-label={ht("资料收件箱来源")}>
      <button role="tab" aria-selected={tab === 'downloads'} className={tab === 'downloads' ? 'primary' : 'secondary'} onClick={() => setTab('downloads')}>{hs("下载文件", false, false)}</button>
      <button role="tab" aria-selected={tab === 'shares'} className={tab === 'shares' ? 'primary' : 'secondary'} onClick={() => setTab('shares')}>{hs("分享资料", false, false)}</button>
    </div>
    {tab === 'shares' ? studentId ? <React.Suspense fallback={<p>{hs("正在加载分享资料…", false, false)}</p>}><CaptureInboxPanel key={`${studentId}:${openSharesRequest}`} studentId={studentId} mode="share" api={api}
      projects={projects.filter(project => project.studentIds.map(String).includes(studentId) && !['sealed', 'archived'].includes(project.status || ''))} /></React.Suspense> : <p>{hs("请先选择或新建学生档案，分享资料按学生隔离。", false, false)}</p> : <>
      <section className="material-source-panel"><strong>{hs("下载文件收件箱", false, false)}</strong><p style={{ overflowWrap: 'anywhere' }}>{folder || ht("尚未关联文件夹")}</p>
        <div className="actions"><button className="primary" disabled={busy} onClick={() => void run(() => configure('choose'))}>{folder ? ht("更换文件夹") : ht("选择／新建文件夹")}</button>
          <button className="secondary" disabled={busy || !folder} onClick={() => void run(async () => { await unwrap(api?.openDownloadInboxFolder?.()); })}>{hs("打开文件夹", false, false)}</button>
          <button className="secondary" disabled={busy || !folder} onClick={() => void run(refresh)}>{hs("刷新", false, false)}</button>
          <button className="secondary" disabled={busy || !folder} onClick={() => void run(() => configure('disconnect'))}>{hs("断开关联", false, false)}</button></div>
        <p>{hs("在 WPS 的“另存为”或浏览器下载保存时选择此目录。可在资源管理器中右键文件夹，手动固定到“快速访问／主页”。本功能不改变其他软件的保存设置。", false, false)}</p>
        <p>{hs("与智能收件箱共用投递记录。专用中转目录投递校验成功后只保留受管原件；普通来源保留原件。已投递资料可回到“已投递”中纠正。临时文件、链接或仍在写入的文件已跳过", false, true)}{skipped} {hs("项。", true, false)}</p>
      </section>
      {folder ? <>
        <div className="form-grid"><label>{hs("搜索文件", false, false)}<input aria-label={ht("搜索下载文件")} value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} /></label>
          <label>{hs("浏览状态", false, false)}<select value={filter} onChange={event => { setFilter(event.target.value); setPage(1); setSelected([]); }}><option value="pending">{hs("待处理", false, false)}</option><option value="delivered">{hs("已投递", false, false)}</option><option value="all">{hs("全部", false, false)}</option></select></label>
          <label>{hs("排序", false, false)}<select value={sort} onChange={event => { setSort(event.target.value); setPage(1); }}><option value="latest">{hs("最近修改优先", false, false)}</option><option value="name">{hs("文件名", false, false)}</option><option value="size">{hs("文件大小", false, false)}</option></select></label></div>
        <div className="form-grid"><label>{hs("投递学生", false, false)}<select aria-label={ht("投递学生")} disabled={busy || !studentId} value={targetStudent} onChange={event => { setTargetStudent(event.target.value); setTarget('student'); }}><option value="">{hs("请选择学生", false, false)}</option>{students.map(student => <option key={student.id} value={student.id}>{student.name}</option>)}</select></label>
          <label>{hs("投递位置", false, false)}<select aria-label={ht("投递位置")} disabled={busy || !targetStudent} value={target} onChange={event => setTarget(event.target.value)}><option value="student">{hs("学生原始资料库", false, false)}</option>{availableProjects.map(project => <option key={project.id} value={project.id}>{project.name} {hs("· 项目收件箱", true, false)}</option>)}</select></label></div>
        {!studentId ? <p>{hs("没有当前学生，可以浏览和回收下载文件；选择当前学生后才能投递。", false, false)}</p> : null}
        <div className="actions"><button className="secondary" disabled={busy || !rows.some(file => file.selectable)} onClick={() => setSelected(value => [...new Set([...value, ...rows.filter(file => file.selectable).map(file => file.fileId)])])}>{hs("全选当前页", false, false)}</button>
          <button className="secondary" disabled={busy || !selected.length} onClick={() => setSelected([])}>{hs("清空选择", false, false)}</button>
          <button className="primary" disabled={busy || !studentId || !targetStudent || !selected.length || selected.some(id => !files.find(file => file.fileId === id)?.supported)} onClick={() => void run(() => process('deliver'))}>{hs("投递选中资料／重试归档", false, false)}</button>
          <button className="secondary" disabled={busy || !selected.length} onClick={() => void run(() => process('trash'))}>{hs("移入 Windows 回收站", false, false)}</button></div>
        <p>{hs("共", false, true)}{visible.length} {hs("项 · 已选择", true, true)}{selected.length} {hs("项 · 每批最多 100 项", true, true)}{busy ? ht(" · 正在处理，请等待结果；后台目标不会随学生切换改变") : ''}</p>
        <div style={{ overflow: 'auto', maxHeight: 'min(45vh, 360px)' }}><table style={{ width: '100%', textAlign: 'left' }}><thead><tr><th>{hs("选择", false, false)}</th><th>{hs("文件名", false, false)}</th><th>{hs("类型／大小", false, false)}</th><th>{hs("修改时间", false, false)}</th><th>{hs("处理状态", false, false)}</th></tr></thead><tbody>{rows.map(file => <tr key={file.fileId}>
          <td><input type="checkbox" style={{ width: 18, height: 18, minHeight: 18, padding: 0 }} aria-label={hf("选择 {0}", [file.name])} disabled={busy || !file.selectable} checked={selected.includes(file.fileId)} onChange={event => select(file.fileId, event.target.checked)} /></td>
          <td style={{ maxWidth: 280, overflowWrap: 'anywhere' }}>{file.name}</td><td>{file.type || ht("未知")} · {(file.byteSize / 1024 / 1024).toFixed(2)} MiB</td><td>{new Date(file.modifiedAt).toLocaleString()}</td>
          <td>{ht(labels[file.status]) || file.status}{file.targetName ? <div>{file.targetName}</div> : null}{file.message ? <div>{ht(file.message)}</div> : null}{file.archivePath ? <div style={{ maxWidth: 280, overflowWrap: 'anywhere' }}>{hs("原件：", false, true)}{file.archivePath}</div> : null}</td>
        </tr>)}</tbody></table></div>
        {!rows.length ? <p>{hs("当前没有符合条件的文件。保存或下载到上述文件夹后，点击刷新。", false, false)}</p> : null}
        <div className="actions"><button className="secondary" disabled={activePage <= 1} onClick={() => setPage(activePage - 1)}>{hs("上一页", false, false)}</button><span>{activePage} / {pages}</span><button className="secondary" disabled={activePage >= pages} onClick={() => setPage(activePage + 1)}>{hs("下一页", false, false)}</button></div>
      </> : null}
    </>}
    {message ? <p role="status">{ht(message)}</p> : null}
  </section>;
}
