import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './windows-teacher.css';

type Student = { studentId: string; name: string; grade: string };
type Project = { id: string; name: string; status: string };
type Connection = { address: string; hostId: string; deviceId: string };
type Status = { status: 'pending' | 'active'; hostName: string; scope: 'all' | 'selected'; agent: boolean; revision: number };
type Host = { address: string; name: string; hostId: string };
type Upload = { queueId: string; filename: string; studentId: string; state: string; lastError?: string; target: { type: string; id: string } };
type Agent = { detected?: boolean; configured?: boolean; error?: string };
type Snapshot = { connection: Connection | null; enabled: boolean; agents: Record<string, Agent>; uploads: { items: Upload[] } };
type Action = { action: string; [key: string]: unknown };
type Entry = { name: string; path: string };
type Report = { title: string; id: string; available: boolean };
type TeacherBridge = { action: <T>(input: Action) => Promise<T> };
type Tab = 'archives' | 'reports' | 'growth' | 'projects' | 'upload';

function invoke<T>(action: string, input: Record<string, unknown> = {}) {
  const api = (window as Window & { teacherTerminal?: TeacherBridge }).teacherTerminal;
  return api ? api.action<T>({ ...input, action }) : Promise.reject(Error('请使用 Windows 教师端客户端。'));
}

function asError(error: unknown) { return error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': Error: /, '') : String(error); }
const tabs: { value: Tab; name: string }[] = [
  { value: 'archives', name: '教育档案' }, { value: 'reports', name: '学情报告' },
  { value: 'growth', name: '成长模型' }, { value: 'projects', name: '关联项目' }, { value: 'upload', name: '上传资料' },
];
const providerNames: Record<string, string> = { codex: 'Codex', workbuddy: 'WorkBuddy' };

function TeacherApp() {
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
    <header className="top">
      <div className="brand"><span className="mark" aria-hidden="true">教</span><div><strong>AI教育管家</strong><small>Windows 教师端</small></div></div>
      <nav aria-label="主要功能">
        <button className={work ? 'active' : ''} onClick={() => setView('work')}>学生工作台</button>
        <button className={connectionView ? 'active' : ''} onClick={() => setView('connection')}>主机连接</button>
        <button className={view === 'agents' ? 'active' : ''} onClick={() => setView('agents')}>外部 Agent</button>
      </nav>
      <span className={'connection ' + (connected ? 'online' : '')} role="status">{connected ? status?.hostName + ' · 在线' : status?.status === 'pending' ? '待主机审批' : connectionId ? '已配对 · 主机不可达' : '尚未配对'}</span>
    </header>
    {message && <div className="notice" role="status">{message}<button aria-label="关闭提示" onClick={() => setMessage('')}>×</button></div>}
    {connectionView && <main className="settings">
      <h1>主机连接</h1>
      <section className="card">
        <h2>{connectionId ? '当前主机' : '添加主机'}</h2>
        <p>输入主机「Windows 教师设备」中生成的六位配对码。同一局域网内只有一台主机时，教师端会自动连接。</p>
        {connectionAddress && <p className="meta">已保存地址 {connectionAddress}</p>}
        <form onSubmit={event => { event.preventDefault(); if (!busy && pairCode.length === 6) void pair(); }}>
          <label>六位配对码<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={pairCode} placeholder="输入六位数字"
            onChange={event => setPairCode(event.target.value.replace(/\D/g, '').slice(0, 6))} /></label>
          <button className="primary" type="submit" disabled={busy || pairCode.length !== 6}>{connectionId ? '重新配对' : '连接主机'}</button>
        </form>
        <details open={connectionId ? true : undefined}>
          <summary>手动选择主机或连接远程主机</summary>
          <label>主机地址<input value={address} placeholder="例如 192.168.3.55:18779" onChange={event => setAddress(event.target.value)} /></label>
          <div className="actions">
            <button disabled={busy} onClick={() => void perform(async () => {
              const items = await invoke<Host[]>('discover');
              setFound(items);
              if (items.length === 1) setAddress(items[0].address);
              return items.length > 1 ? '请选择要连接的主机。' : items.length === 1 ? '已选择附近的主机。' : '未发现附近主机，可手工输入主机地址。';
            })}>发现局域网主机</button>
            {connectionId && <button disabled={busy || !address.trim()} onClick={() => void perform(async () => { await invoke('relocate', { address }); await load(); return '已核验原主机并更新地址。'; })}>更新主机地址</button>}
            {connectionId && <button disabled={busy} onClick={() => void perform(load)}>检查连接</button>}
          </div>
          {found.length > 1 && <ul className="plain">{found.map(host => <li key={host.hostId + host.address}><button onClick={() => setAddress(host.address)}>{host.name || '附近主机'} · {host.address}</button></li>)}</ul>}
        </details>
      </section>
    </main>}
    {view === 'agents' && <main className="settings">
      <h1>外部 Agent</h1>
      <section className="card">
        <h2>只读查询</h2>
        <p>开启后，教师端运行期间可查询主机授权的学生，并在同一会话中比较多位学生。</p>
        <p className="meta">{snapshot?.enabled && status?.agent ? '本机桥接已开启' : !status?.agent ? '等待主机授权' : '本机桥接已关闭'}</p>
        <button className="primary" disabled={busy || (!snapshot?.enabled && (!connected || !status?.agent))} onClick={() => void perform(async () => {
          await invoke(snapshot?.enabled ? 'disable-agent' : 'enable-agent'); await load();
        })}>{snapshot?.enabled ? '关闭查询' : '开启查询'}</button>
      </section>
      {Object.entries(providerNames).map(([provider, name]) => {
        const info = snapshot?.agents[provider];
        return <section className="card" key={provider}>
          <h2>{name}</h2>
          <p className="meta">{info?.error || (info?.configured ? '连接器已配置' : info?.detected ? '检测到配置目录，连接器未配置' : '尚未发现配置目录')}</p>
          <div className="actions">{(['install', 'verify', 'remove'] as const).map(mode => <button key={mode} disabled={busy || mode === 'verify' && !info?.configured} onClick={() => void perform(async () => {
            if (mode === 'remove' && !window.confirm('确认从此 Agent 移除教师查询连接器？')) return;
            const result = await invoke<{ verified?: boolean; authorized?: boolean; restartRequired?: boolean }>('manage-agent', { provider, mode });
            await load();
            if (result.verified) return result.authorized ? '本机 MCP 与主机授权均已通过检查。请在 Agent 新会话中试查。' : '本机 MCP 工具列表已通过检查。开启授权后可验证主机连接。';
            return result.restartRequired ? '配置已更新，请重启 ' + name + ' 并新建会话。' : '配置已核对。';
          })}>{mode === 'install' ? info?.configured ? '安装 / 修复' : '一键安装' : mode === 'verify' ? '验证连接' : '卸载'}</button>)}</div>
        </section>;
      })}
    </main>}
    {work && <main className="work">
      <aside className="roster">
        <div className="roster-header"><h2>学生</h2><span>{visible.length} 人</span></div>
        <input aria-label="搜索授权学生" placeholder="搜索姓名、年级或档案 ID" value={filter} onChange={event => setFilter(event.target.value)} />
        <div className="roster-list">{visible.length ? visible.map(student => <button key={student.studentId} aria-pressed={selected === student.studentId} className={selected === student.studentId ? 'selected' : ''} onClick={() => setSelected(student.studentId)}>
          <span className="avatar">{student.name[0] || '学'}</span><span><strong>{student.name}</strong><small>{student.grade || student.studentId}</small></span>
        </button>) : <p className="meta">{query ? '没有匹配的学生。' : '没有可查看的学生。'}</p>}</div>
      </aside>
      <section className="detail">
        {current ? <>
          <div className="student-heading"><div><span className="eyebrow">学生档案</span><h1>{current.name}</h1></div><span className="meta">{current.grade || current.studentId}</span></div>
          <nav className="tabs" aria-label="学生资料">{tabs.map(item => <button key={item.value} className={tab === item.value ? 'active' : ''} onClick={() => setTab(item.value)}>{item.name}</button>)}</nav>
          <StudentPane key={current.studentId + ':' + tab + ':' + status?.revision} student={current} tab={tab}
            uploads={snapshot?.uploads.items.filter(item => item.studentId === current.studentId) || []} refresh={load} />
        </> : <p>从左侧选择学生。</p>}
      </section>
    </main>}
  </div>;
}

function StudentPane({ student, tab, uploads, refresh }: { student: Student; tab: Tab; uploads: Upload[]; refresh: () => Promise<void> }) {
  const [files, setFiles] = useState<Entry[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState('');
  const [content, setContent] = useState('');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('正在读取…');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<string[]>([]);
  const [page, setPage] = useState<{ id: string; nextOffset: number; contentHash: string }>();
  const requestCount = useRef(0);
  const studentId = student.studentId;

  useEffect(() => {
    const section = tab === 'upload' ? 'projects' : tab;
    let live = true;
    void invoke<{ ok: boolean; files?: Entry[]; projects?: Project[]; result?: { reports?: Report[] }; summary?: unknown }>('read', { studentId, section })
      .then(data => {
        if (!live) return;
        if (!data.ok) throw Error('主机暂未返回资料。');
        setFiles(data.files || []); setReports(data.result?.reports || []); setProjects(data.projects || []);
        if (data.summary) setContent(formatGrowth(data.summary));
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

  function showRead(section: string, item: string, label: string, file = '', more?: { nextOffset: number; contentHash: string }) {
    if (!more) { setContent(''); setTitle(label); setPage(undefined); }
    void request(async current => {
      const value = await invoke<{ ok: boolean; content?: string; result?: { content: string; truncated?: boolean; nextOffset?: number; contentHash?: string; uri?: string } }>('read',
        { studentId, section, item, file, ...(more ? { offset: more.nextOffset, contentHash: more.contentHash } : {}) });
      if (!current()) return;
      if (!value.ok) throw Error('资料不可读取或已变化，请重新打开。');
      const body = value.result?.content ?? value.content ?? '';
      setContent(prev => more ? prev + body : body);
      const result = value.result;
      setPage(result?.truncated && typeof result.nextOffset === 'number' && result.contentHash ? { id: item, nextOffset: result.nextOffset, contentHash: result.contentHash } : undefined);
      if (result?.uri) setTitle(label.split(' · edu://')[0] + ' · ' + result.uri);
    });
  }
  return <div className="pane">
    {message && <div className="inline-message" role="status">{message}</div>}
    {tab === 'archives' && <ul className="documents">{files.map(item => <li key={item.path}><button onClick={() => showRead('archives', item.path, item.name)}>{item.name}</button></li>)}
      {!files.length && !message && <li className="meta">暂无可查看的教育档案。</li>}</ul>}
    {tab === 'reports' && <ul className="documents">{reports.map(report => <li key={report.id}><button disabled={!report.available} onClick={() => showRead('reports', report.id, report.title)}>{report.title}{!report.available && ' · 暂未发布'}</button></li>)}</ul>}
    {tab === 'projects' && <>
      <ul className="documents">{projects.map(item => <li key={item.id}><button aria-pressed={project === item.id} onClick={() => {
        setProject(item.id); setFiles([]); setContent(''); setTitle('');
        void request(async current => {
          const result = await invoke<{ files: Entry[] }>('read', { studentId, section: 'project-files', item: item.id });
          if (current()) setFiles(result.files);
        });
      }}>{item.name}</button></li>)}{!projects.length && !message && <li className="meta">暂无本设备可查看的项目。</li>}</ul>
      {project && <ul className="documents">{files.map(item => <li key={item.path}><button onClick={() => showRead('project-file', project, item.name, item.path)}>{item.name}</button></li>)}
        {!files.length && !busy && <li className="meta">该项目暂无公开知识。</li>}</ul>}
    </>}
    {tab === 'upload' && <section className="card upload">
      <h2>上传到 {student.name}</h2>
      <label>目标资料库<select value={project} onChange={event => { setProject(event.target.value); setDraft([]); }} disabled={busy}><option value="">学生原始资料库</option>
        {projects.filter(item => item.status !== 'sealed').map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <div className="actions">
        <button disabled={busy} onClick={() => void request(async current => { const chosen = await invoke<string[]>('pick-files', { studentId, projectId: project }); if (current()) setDraft(chosen); })}>选择文件</button>
        <button className="primary" disabled={busy || !draft.length} onClick={() => void request(async current => {
          if (!window.confirm('确认将 ' + draft.length + ' 个文件上传到 ' + student.name + ' · ' + (projects.find(p => p.id === project)?.name || '学生原始资料库') + '？')) return;
          await invoke('stage', { studentId, projectId: project }); if (current()) setDraft([]); await refresh();
        })}>确认上传</button>
        {uploads.some(item => item.state !== 'received') && <button disabled={busy} onClick={() => void request(async () => { await invoke('retry'); await refresh(); })}>核对回执并重试</button>}
      </div>
      <ul className="plain">{draft.map((name, index) => <li key={index}>{name}</li>)}</ul>
      {uploads.length > 0 && <ul className="upload-list">{uploads.map(item => <li key={item.queueId}><span>{item.filename}</span><small>{item.state === 'received' ? '已收到' : item.state === 'uploading' ? '上传中' : '待核对'}{item.lastError ? ' · ' + item.lastError : ''}</small></li>)}</ul>}
    </section>}
    {(title || content) && <article className="article">{title && <h2>{title}</h2>}<pre>{content}</pre>
      {page && <button disabled={busy} onClick={() => showRead('reports', page.id, title, '', page)}>继续读取报告</button>}</article>}
  </div>;
}

function formatGrowth(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(formatGrowth).filter(Boolean).join('\n');
  if (!value || typeof value !== 'object') return typeof value === 'number' ? String(value) : '';
  const labels: Record<string, string> = { summary: '概述', total: '总计', generatedAt: '更新时间', studentName: '学生', weekly: '每周变化', topics: '主题', title: '', name: '', count: '数量', description: '', week: '周次', archived: '已归档' };
  const entries = Object.entries(value).filter(([key]) => !['ok', 'studentId', 'schema', 'version', 'id', 'path'].includes(key));
  return entries.map(([key, item]) => {
    const content = formatGrowth(item);
    return content ? (labels[key] === undefined ? '' : labels[key] ? labels[key] + '  ' : '') + content : '';
  }).filter(Boolean).join('\n');
}

createRoot(document.getElementById('root')!).render(<TeacherApp />);
