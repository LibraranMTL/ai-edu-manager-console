import {ht,hf,useUiLocale,LanguageControl} from './secondary-ui-locale';
import { type ComponentProps, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { GrowthOverview, TeacherReader, renderPlanning, type TeacherDocument } from './WindowsTeacherDocuments';
import { WindowsTeacherUpload, type CollectionState } from './WindowsTeacherUpload';
import teacherVersion from '../windows-teacher-version.json';
import './windows-teacher.css';
import AcademicReadPanel from './AcademicReadPanel';

type Student = { studentId: string; name: string; grade: string };
type Project = { id: string; name: string; status: string };
type Connection = { address: string; hostId: string; deviceId: string };
type Status = { status: 'pending' | 'active'; hostName: string; scope: 'all' | 'selected'; agent: boolean; revision: number };
type Host = { address: string; name: string; hostId: string };
type Upload = { queueId: string; filename: string; studentId: string; state: string; lastError?: string; target: { type: string; id: string } };
type Agent = { detected?: boolean; configured?: boolean; error?: string };
type Snapshot = { connection: Connection | null; enabled: boolean; capture?: CollectionState['capture']; agents: Record<string, Agent>; uploads: { items: Upload[] } };
type Action = { action: string; [key: string]: unknown };
type Entry = { name: string; path: string };
type Report = { title: string; id: string; available: boolean };
type TeacherBridge = { action: <T>(input: Action) => Promise<T> };
type Tab = 'preschool' | 'career' | 'archives' | 'reports' | 'growth' | 'planning' | 'projects' | 'weekly' | 'upload';
type Growth = ComponentProps<typeof GrowthOverview>['growth'];
const planningChoices = [
  { key: 'guidance', title: '成长规划', hint: '近期行动、升学路径、专业与职业探索' },
  { key: 'topics', title: '推荐选题', hint: '选题理由、实施路径与预期成果' },
  { key: 'competitions', title: '推荐比赛', hint: '匹配理由、截止时间及官方来源' },
] as const;

function invoke<T>(action: string, input: Record<string, unknown> = {}) {
  const api = (window as Window & { teacherTerminal?: TeacherBridge }).teacherTerminal;
  return api ? api.action<T>({ ...input, action }) : Promise.reject(Error('请使用 Windows 教师端客户端。'));
}

function asError(error: unknown) { return error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': Error: /, '') : String(error); }
const tabs: { value: Tab; name: string }[] = [
  {value:'preschool',name:'学前成长'},{value:'career',name:'生涯导航'},
  { value: 'archives', name: '教育档案' }, { value: 'reports', name: '学情报告' },
  { value: 'growth', name: '成长档案' }, { value: 'planning', name: '规划与推荐' },
  { value: 'projects', name: '关联项目' }, { value: 'weekly', name: '每周知识增长图' }, { value: 'upload', name: '上传资料' },
];
const providerNames: Record<string, string> = { codex: 'Codex', workbuddy: 'WorkBuddy' };

function TeacherApp() {
  useUiLocale();
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [status, setStatus] = useState<Status>();
  const [students, setStudents] = useState<Student[]>([]);
  const [view, setView] = useState<'work' | 'connection' | 'agents'>('work');
  const [address, setAddress] = useState('');
  const [pairCode, setPairCode] = useState('');
  const [found, setFound] = useState<Host[]>([]);
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState('');
  const [tab, setTab] = useState<Tab>('archives');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);
  const connectionAddress = snapshot?.connection?.address;
  const connectionId = snapshot?.connection?.deviceId;
  const connected = Boolean(connectionId && status?.status === 'active');

  const load = useCallback(async () => {
    const current = ++sequence.current;
    const local = await invoke<Snapshot>('snapshot');
    if (current !== sequence.current) return;
    setSnapshot(local);
    if (!local.connection) {
      setStatus(undefined);
      setStudents([]);
      return;
    }
    try {
      const remote = await invoke<Status>('status');
      if (current !== sequence.current) return;
      setStatus(remote);
      if (remote.status === 'active') {
        const { students: next } = await invoke<{ students: Student[] }>('students');
        if (current !== sequence.current) return;
        setStudents(next);
        setSelected(previous => next.some(student => student.studentId === previous) ? previous : next[0]?.studentId || '');
      } else setStudents([]);
    } catch (error) {
      if (current !== sequence.current) return;
      setStatus(undefined);
      setStudents([]);
      throw error;
    }
  }, []);

  useEffect(() => {
    void load().catch(error => setMessage(asError(error)));
    const timer = window.setInterval(() => { void load().catch(() => {}); }, 12000);
    return () => { clearInterval(timer); ++sequence.current; };
  }, [load]);

  useEffect(() => { if (connectionAddress) setAddress(connectionAddress); }, [connectionAddress]);

  async function perform(operation: () => Promise<string | void>) {
    setBusy(true);
    setMessage('');
    try {
      const result = await operation();
      if (result) setMessage(result);
    } catch (error) { setMessage(asError(error)); }
    finally { setBusy(false); }
  }

  const pair = () => perform(async () => {
    await invoke('pair', { address, code: pairCode });
    setPairCode('');
    setView('work');
    await load();
    return '已连接。';
  });

  const current = students.find(student => student.studentId === selected);
  const query = filter.trim().toLocaleLowerCase();
  const visible = students.filter(student => !query || [student.name, student.studentId, student.grade].some(value => value.toLocaleLowerCase().includes(query)));
  const work = connected && view === 'work';
  const connectionView = view === 'connection' || !connected && view === 'work';
  return <div className="app">
    <header className="top"><LanguageControl/>
      <div className="brand"><span className="mark" aria-hidden="true">{ht("教")}</span><div><strong>{ht("AI教育管家")}</strong><small>{ht("Windows 教师端")}</small></div></div>
      <nav aria-label={ht("主要功能")}>
        <button className={work ? 'active' : ''} onClick={() => setView('work')}>{ht("学生工作台")}</button>
        <button className={connectionView ? 'active' : ''} onClick={() => setView('connection')}>{ht("主机连接")}</button>
        <button className={view === 'agents' ? 'active' : ''} onClick={() => setView('agents')}>{ht("外部 Agent")}</button>
      </nav>
      <button disabled={busy} onClick={()=>void perform(async()=>{
        const update=await invoke<{available:boolean;versionName:string}>('check-update');
        if(update.available){if(window.confirm(hf('发现新版本 {0}，立即下载？',[update.versionName])))await invoke('open-update');return hf('发现新版本 {0}',[update.versionName]);}
        return ht('当前已是最新正式版本。');
      })}>{ht('检测更新')}</button>
      <span className={'connection ' + (connected ? 'online' : '')} role="status">{connected ? status?.hostName + ht(' · 在线') : status?.status === 'pending' ? ht('待主机审批') : connectionId ? ht('已配对 · 主机不可达') : ht('尚未配对')}</span>
    </header>
    {snapshot?.capture?.active && <div className="notice" role="status">{ht("正在连续截屏 ·")}{snapshot.capture.count} {ht("张")}<button onClick={() => void perform(async () => { await invoke('stop-capture', { studentId: '', projectId: '' }); await load(); })}>{ht("停止截屏")}</button>
    </div>}
    {message && <div className="notice" role="status">{ht(message)}<button aria-label={ht("关闭提示")} onClick={() => setMessage('')}>×</button></div>}
    {connectionView && <main className="settings">
      <h1>{ht("主机连接")}</h1>
      <section className="card">
        <h2>{connectionId ? ht('当前主机') : ht('添加主机')}</h2>
        <p>{ht("输入主机「Windows 教师设备」中生成的六位配对码。同一局域网内只有一台主机时，教师端会自动连接。")}</p>
        {connectionAddress && <p className="meta">{ht("已保存地址")}{connectionAddress}</p>}
        <form onSubmit={event => { event.preventDefault(); if (!busy && pairCode.length === 6) void pair(); }}>
          <label>{ht("六位配对码")}<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={pairCode} placeholder={ht("输入六位数字")}
            onChange={event => setPairCode(event.target.value.replace(/\D/g, '').slice(0, 6))} /></label>
          <button className="primary" type="submit" disabled={busy || pairCode.length !== 6}>{connectionId ? ht('重新配对') : ht('连接主机')}</button>
        </form>
        <details open={connectionId ? true : undefined}>
          <summary>{ht("手动选择主机或连接远程主机")}</summary>
          <label>{ht("主机地址")}<input value={address} placeholder={ht("例如 192.168.3.55:18779")} onChange={event => setAddress(event.target.value)} /></label>
          <div className="actions">
            <button disabled={busy} onClick={() => void perform(async () => {
              const items = await invoke<Host[]>('discover');
              setFound(items);
              if (items.length === 1) setAddress(items[0].address);
              return items.length > 1 ? ht('请选择要连接的主机。') : items.length === 1 ? ht('已选择附近的主机。') : ht('未发现附近主机，可手工输入主机地址。');
            })}>{ht("发现局域网主机")}</button>
            {connectionId && <button disabled={busy || !address.trim()} onClick={() => void perform(async () => { await invoke('relocate', { address }); await load(); return '已核验原主机并更新地址。'; })}>{ht("更新主机地址")}</button>}
            {connectionId && <button disabled={busy} onClick={() => void perform(load)}>{ht("检查连接")}</button>}
          </div>
          {found.length > 1 && <ul className="plain">{found.map(host => <li key={host.hostId + host.address}><button onClick={() => setAddress(host.address)}>{host.name || ht('附近主机')} · {host.address}</button></li>)}</ul>}
        </details>
      </section>
    </main>}
    {view === 'agents' && <main className="settings">
      <h1>{ht("外部 Agent")}</h1>
      <section className="card">
        <h2>{ht("只读查询")}</h2>
        <p>{ht("开启后，教师端运行期间可查询主机授权的学生，并在同一会话中比较多位学生。")}</p>
        <p className="meta">{snapshot?.enabled && status?.agent ? ht('本机桥接已开启') : !status?.agent ? ht('等待主机授权') : ht('本机桥接已关闭')}</p>
        <button className="primary" disabled={busy || (!snapshot?.enabled && (!connected || !status?.agent))} onClick={() => void perform(async () => {
          await invoke(snapshot?.enabled ? 'disable-agent' : 'enable-agent'); await load();
        })}>{snapshot?.enabled ? ht('关闭查询') : ht('开启查询')}</button>
      </section>
      {Object.entries(providerNames).map(([provider, name]) => {
        const info = snapshot?.agents[provider];
        return <section className="card" key={provider}>
          <h2>{name}</h2>
          <p className="meta">{info?.error || (info?.configured ? ht('连接器已配置') : info?.detected ? ht('检测到配置目录，连接器未配置') : ht('尚未发现配置目录'))}</p>
          <div className="actions">{(['install', 'verify', 'remove'] as const).map(mode => <button key={mode} disabled={busy || mode === 'verify' && !info?.configured} onClick={() => void perform(async () => {
            if (mode === 'remove' && !window.confirm(ht('确认从此 Agent 移除教师查询连接器？'))) return;
            const result = await invoke<{ verified?: boolean; authorized?: boolean; restartRequired?: boolean }>('manage-agent', { provider, mode });
            await load();
            if (result.verified) return result.authorized ? ht('本机 MCP 与主机授权均已通过检查。请在 Agent 新会话中试查。') : ht('本机 MCP 工具列表已通过检查。开启授权后可验证主机连接。');
            return result.restartRequired ? '配置已更新，请重启 ' + name + ' 并新建会话。' : ht('配置已核对。');
          })}>{mode === 'install' ? info?.configured ? ht('安装 / 修复') : ht('一键安装') : mode === 'verify' ? ht('验证连接') : ht('卸载')}</button>)}</div>
        </section>;
      })}
    </main>}
    {work && <main className="work">
      <aside className="roster">
        <div className="roster-header"><h2>{ht("学生")}</h2><span>{visible.length} {ht("人")}</span></div>
        <input aria-label={ht("搜索授权学生")} placeholder={ht("搜索姓名、年级或档案 ID")} value={filter} onChange={event => setFilter(event.target.value)} />
        <div className="roster-list">{visible.length ? visible.map(student => <button key={student.studentId} aria-pressed={selected === student.studentId} className={selected === student.studentId ? 'selected' : ''} onClick={() => setSelected(student.studentId)}>
          <span className="avatar">{student.name[0] || ht('学')}</span><span><strong>{student.name}</strong><small>{student.grade || student.studentId}</small></span>
        </button>) : <p className="meta">{query ? ht('没有匹配的学生。') : ht('没有可查看的学生。')}</p>}</div>
      </aside>
      <section className="detail">
        {current ? <>
          <div className="student-heading"><div><span className="eyebrow">{ht("学生档案")}</span><h1>{current.name}</h1></div><span className="meta">{current.grade || current.studentId}</span></div>
          <nav className="tabs" aria-label={ht("学生资料")}>{tabs.map(item => <button key={item.value} className={tab === item.value ? 'active' : ''} onClick={() => setTab(item.value)}>{ht(item.name)}</button>)}</nav>
          <StudentPane key={current.studentId + ':' + tab + ':' + status?.revision} student={current} tab={tab}
            uploads={snapshot?.uploads.items.filter(item => item.studentId === current.studentId) || []} refresh={load} />
        </> : <p>{ht("从左侧选择学生。")}</p>}
      </section>
    </main>}
    <footer className="app-legal">
      <span>{ht("Windows 教师端")}{teacherVersion.versionName}</span>
      <span>{ht("版权所有 ©")}{teacherVersion.copyrightOwner}</span>
    </footer>
  </div>;
}

function StudentPane({ student, tab, uploads, refresh }: { student: Student; tab: Tab; uploads: Upload[]; refresh: () => Promise<void> }) {
  const [files, setFiles] = useState<Entry[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState('');
  const [document, setDocument] = useState<TeacherDocument>();
  const [growth, setGrowth] = useState<Growth>();
  const [weeks, setWeeks] = useState<string[]>([]);
  const [message, setMessage] = useState('正在读取…');
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState<{ id: string; nextOffset: number; contentHash: string }>();
  const requestCount = useRef(0);
  const academicLocale=useUiLocale();
  const studentId = student.studentId;

  useEffect(() => {
    if (['planning','preschool','career'].includes(tab)) { setMessage(''); return; }
    const section = tab === 'upload' ? 'projects' : tab === 'weekly' ? 'growth-weeks' : tab;
    let live = true;
    void invoke<{ ok: boolean; files?: Entry[]; projects?: Project[]; result?: { reports?: Report[] }; growth?: Growth; weeks?: string[] }>('read', { studentId, section })
      .then(data => {
        if (!live) return;
        if (!data.ok) throw Error('主机暂未返回资料。');
        setFiles(data.files || []); setReports(data.result?.reports || []); setProjects(data.projects || []);
        setGrowth(data.growth); setWeeks(data.weeks || []);
        setMessage('');
      }).catch(error => { if (live) setMessage(asError(error)); });
    return () => { live = false; ++requestCount.current; };
  }, [studentId, tab]);

  async function request(operation: (current: () => boolean) => Promise<void>) {
    const serial = ++requestCount.current;
    const current = () => serial === requestCount.current;
    setMessage(''); setBusy(true);
    try { await operation(current); }
    catch (error) { if (current()) setMessage(asError(error)); }
    finally { if (current()) setBusy(false); }
  }

  function openDocument(title: string, read: () => Promise<Partial<TeacherDocument>>) {
    const base = { title, student: student.name };
    setPage(undefined);
    setDocument({ ...base, message: '正在读取…' });
    void request(async current => {
      try {
        const result = await read();
        if (current()) setDocument({ ...base, ...result });
      } catch (error) {
        if (current()) setDocument({ ...base, message: asError(error) });
      }
    });
  }

  function showRead(section: string, label: string, query: { item?: string; file?: string }, more?: { nextOffset: number; contentHash: string }) {
    const base = { title: label, student: student.name };
    if (!more) { setDocument({ ...base, message: '正在读取…' }); setPage(undefined); }
    void request(async current => {
      try {
        const value = await invoke<{ ok: boolean; content?: string; status?: string; updatedAt?: string; code?: string;
          result?: { content: string; truncated?: boolean; nextOffset?: number; contentHash?: string } }>('read',
          { studentId, section, ...query, ...(more ? { offset: more.nextOffset, contentHash: more.contentHash } : {}) });
        if (!current()) return;
        if (!value.ok) throw Error(value.code === 'REPORT_CHANGED' ? ht('报告已更新，请关闭后重新打开。') : ht('主机暂未找到这份资料。'));
        const body = value.result?.content ?? value.content ?? '';
        const meta = value.updatedAt ? '更新于 ' + value.updatedAt.slice(0, 10) : undefined;
        setDocument(previous => ({ ...base, meta, markdown: (more ? previous?.markdown || '' : '') + body,
          ...(!body && !more ? { message: '这份资料暂时没有正文。' } : {}) }));
        const result = value.result;
        setPage(result?.truncated && typeof result.nextOffset === 'number' && result.contentHash && query.item
          ? { id: query.item, nextOffset: result.nextOffset, contentHash: result.contentHash } : undefined);
      } catch (error) {
        if (current()) setDocument(previous => ({ ...base, markdown: more ? previous?.markdown : undefined, message: asError(error) }));
      }
    });
  }

  function closeDocument() {
    ++requestCount.current;
    setDocument(undefined);
    setPage(undefined);
    setBusy(false);
  }

  return <div className="pane">
    {message && <div className="inline-message" role="status">{ht(message)}</div>}
    {tab === 'archives' && <ul className="documents">{files.map(item => <li key={item.path}><button onClick={() => showRead('archive-file', item.name, { file: item.path })}>{item.name}</button></li>)}
      {!files.length && !message && <li className="meta">{ht("暂无可查看的教育档案。")}</li>}</ul>}
    {tab === 'reports' && <ul className="documents">{reports.map(report => <li key={report.id}><button disabled={!report.available} onClick={() => showRead('reports', report.title, { item: report.id })}>{report.title}{!report.available && ht(' · 暂未发布')}</button></li>)}</ul>}
    {tab === 'projects' && <>
      <ul className="documents">{projects.map(item => <li key={item.id}><button aria-pressed={project === item.id} onClick={() => {
        setProject(item.id); setFiles([]);
        void request(async current => {
          const result = await invoke<{ files: Entry[] }>('read', { studentId, section: 'project-files', item: item.id });
          if (current()) setFiles(result.files);
        });
      }}>{item.name}</button></li>)}{!projects.length && !message && <li className="meta">{ht("暂无本设备可查看的项目。")}</li>}</ul>
      {project && <section className="pane-section">
        <div className="pane-title"><h2>{ht("项目知识")}</h2><button onClick={() => showRead('project-report', ht('项目综合报告'), { item: project })}>{ht("查看项目综合报告")}</button></div>
        <ul className="documents">{files.map(item => <li key={item.path}><button onClick={() => showRead('project-file', item.name, { item: project, file: item.path })}>{item.name}</button></li>)}
          {!files.length && !busy && <li className="meta">{ht("该项目暂无公开知识。")}</li>}</ul>
      </section>}
    </>}
    {(tab==='preschool'||tab==='career')&&<AcademicReadPanel studentId={studentId} module={tab} locale={academicLocale} read={input=>invoke('read',{studentId,section:'academics-growth',...input})}/>}
    {tab === 'growth' && growth && <GrowthOverview growth={growth} />}
    {tab === 'growth' && !growth && !message && <p className="meta">{ht("主机暂未返回成长档案，请检查配套主机版本。")}</p>}
    {tab === 'planning' && <ul className="document-launchers">{planningChoices.map(item => <li key={item.key}>
      <button onClick={() => openDocument(item.title, async () => {
        const value = await invoke<Parameters<typeof renderPlanning>[1]>('read', { studentId, section: item.key });
        return renderPlanning(item.key, value);
      })}><strong>{ht(item.title)}</strong><span>{ht(item.hint)}</span></button>
    </li>)}</ul>}
    {tab === 'weekly' && <section className="pane-section"><h2>{ht("按周查看")}</h2>
      {!weeks.length && !message && <p className="meta">{ht("主机尚未生成可查看的周增长图。")}</p>}
      <ul className="documents">{weeks.map(week => <li key={week}><button onClick={() => openDocument(ht('每周知识增长图 · ') + week, async () => {
        const value = await invoke<{ imageBase64?: string; mimeType?: string; generatedAt?: string }>('read', { studentId, section: 'growth-image', item: week });
        if (!value.imageBase64 || value.mimeType !== 'image/png') throw Error('主机暂未返回可查看的图片。');
        return { imageBase64: value.imageBase64, meta: value.generatedAt ? '生成于 ' + value.generatedAt.slice(0, 10) : undefined };
      })}>{ht("查看")}{week}</button></li>)}</ul>
    </section>}
    {tab === 'upload' && <WindowsTeacherUpload student={student} projects={projects} uploads={uploads} refresh={refresh} call={invoke} /> }
    {document && <TeacherReader model={document} busy={busy} onClose={closeDocument}
      onLink={url => { void invoke('open-link', { url }).catch(error => setMessage(asError(error))); }}
      onMore={page ? () => showRead('reports', document.title, { item: page.id }, page) : undefined} />}
  </div>;
}

createRoot(document.getElementById('root')!).render(<TeacherApp />);
