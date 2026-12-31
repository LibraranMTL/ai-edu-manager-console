import {indicatorReceipt,intakeMessage,digestionReceipt} from './health-receipt';
import {ht,hf,useUiLocale,LanguageControl} from './secondary-ui-locale';
import { useEffect, useRef, useState } from 'react';

type Student = { studentId: string; name: string };
type Project = { id: string; name: string; status: string };
type Receipt = { receipt?: {archiveStatus?:string;indicatorStatus?:string;digestionStatus?:string;folder?:string|null};studentId?:string;uploadId?:string;queueId: string; filename: string; state: string; lastError?: string };
export type CollectionState = {
  files: { id: string; name: string; sourceType: string }[];
  capture: { active: boolean; count: number; matchesTarget?: boolean; message?: string };
  auto?: { enabled: boolean; folder: string; studentName: string; projectName?: string; message?: string } | null;
};
type Call = <T>(action: string, input?: Record<string, unknown>) => Promise<T>;
const sourceLabels: Record<string, string> = {
  windows_teacher_terminal: '文件', windows_teacher_image: '图片',
  windows_teacher_screen_capture: '截屏', windows_teacher_agent_conversation: '智能体对话',
};
const empty = { files: [], capture: { active: false, count: 0 } } satisfies CollectionState;
type Tab = 'capture' | 'conversation' | 'auto' | '';

export function WindowsTeacherUpload({ student, projects, uploads, refresh, call }: {
  student: Student; projects: Project[]; uploads: Receipt[]; refresh: () => Promise<void>; call: Call;
}) {
  const receiptLocale=useUiLocale();
  const [targetChoice, setTargetChoice] = useState({sid:'',key:'student'});
  const [state, setState] = useState<CollectionState>(empty);
  const [panel, setPanel] = useState<Tab>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sources, setSources] = useState<{ id: string; name: string }[]>([]);
  const [sourceId, setSourceId] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [includeExisting, setIncludeExisting] = useState(false);
  const operation = useRef(0);
  const studentId = student.studentId;
  const domainEnglish=receiptLocale.startsWith('en');
  const availableProjects=projects.filter(item => item.status !== 'sealed');
  const requested=targetChoice.sid===studentId?targetChoice.key:'student';
  const projectId=availableProjects.find(item=>'project:'+item.id===requested)?.id||'';
  const domainIntent=requested==='student-health'?'health':'auto';
  const selectedKey=projectId?'project:'+projectId:domainIntent==='health'?'student-health':'student';
  const targetName=student.name+' · '+(availableProjects.find(item=>item.id===projectId)?.name||
    (domainIntent==='health'?(domainEnglish?'Health source library':'健康档案原始资料库'):ht("学生原始资料库")));
  const target={studentId,projectId,domainIntent:projectId?'auto':domainIntent};

  useEffect(() => {
    let live = true;
    const load = () => {
      const serial = operation.current;
      void call<CollectionState>('collection-state', target).then(value => {
        if (live && serial === operation.current) setState(value);
      }).catch(error => {
        if (live && serial === operation.current) setError(error.message);
      });
    };
    setState(empty);
    load();
    const timer = window.setInterval(load, 2600);
    return () => { live = false; ++operation.current; window.clearInterval(timer); };
  }, [studentId, projectId, domainIntent, call]);

  async function perform(task: () => Promise<void>) {
    ++operation.current;
    setBusy(true);
    setError('');
    try { await task(); }
    catch (error) { setError(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': Error: /, '') : String(error)); }
    finally { ++operation.current; setBusy(false); }
  }

  const action = (name: string, input: Record<string, unknown> = {}) => perform(async () => {
    setState(await call<CollectionState>(name, { ...target, ...input }));
  });

  function chooseCapture() {
    setPanel('capture');
    void perform(async () => {
      const result = await call<{ id: string; name: string }[]>('capture-sources');
      setSources(result);
      setSourceId(current => result.some(item => item.id === current) ? current : result[0]?.id || '');
    });
  }

  async function submit() {
    if (!window.confirm('确认将 ' + state.files.length + ' 项资料上传到 ' + targetName + '？')) return;
    await perform(async () => {
      await call('stage', target);
      setState(await call<CollectionState>('collection-state', target));
      await refresh();
    });
  }

  return <section className="card upload">
    <h2>{ht("上传到")}{student.name}</h2>
    <label>{ht("目标资料库")}<select value={selectedKey} onChange={event => { setTargetChoice({sid:studentId,key:event.target.value}); setPanel(''); setError(''); }}
      disabled={busy || !!state.capture.active}>
      <option value="student">{ht("学生原始资料库")}</option>
      <option value="student-health">{domainEnglish?'Health source library':'健康档案原始资料库'}</option>
      {availableProjects.map(item => <option key={item.id} value={'project:'+item.id}>{item.name}</option>)}</select></label>
    <div className="actions">
      <button disabled={busy} onClick={() => void action('pick-files')}>{ht("选择文件")}</button>
      <button disabled={busy} onClick={() => void action('pick-files', { kind: 'images' })}>{ht("选择图片")}</button>
      <button disabled={busy} onClick={chooseCapture}>{ht("屏幕采集 / 截屏")}</button>
      <button disabled={busy} onClick={() => setPanel('conversation')}>{ht("导入智能体对话")}</button>
      <button disabled={busy} onClick={() => setPanel('auto')}>{ht("自动投递文件夹")}</button>
    </div>
    {state.capture.active && <p className="reader-notice" role="status">
      {ht("正在截屏 ·")}{state.capture.count} {ht("张")}{!state.capture.matchesTarget && ht(' · 目标保持为开始采集时的学生和项目')}
      {' '}<button disabled={busy} onClick={() => void action('stop-capture')}>{ht("结束采集")}</button>
    </p>}
    {panel === 'capture' && <div className="collection-form">
      <h3>{ht("屏幕采集")}</h3>
      <label>{ht("采集对象")}<select value={sourceId} onChange={event => setSourceId(event.target.value)} disabled={busy}>
        {sources.length ? sources.map(item => <option value={item.id} key={item.id}>{item.name}</option>) : <option value="">{ht("暂无可采集屏幕或窗口")}</option>}
      </select></label>
      <p className="meta">{ht("连续采集每 15 秒截取一张，最多 20 张。采集结束后可核对草稿并上传。")}</p>
      <div className="actions">
        <button disabled={busy || !sourceId || state.capture.active} onClick={() => void action('capture-screen', { sourceId })}>{ht("截取一张")}</button>
        <button disabled={busy || !sourceId || state.capture.active} onClick={() => void action('capture-screen', { sourceId, continuous: true })}>{ht("开始连续采集")}</button>
      </div>
    </div>}
    {panel === 'conversation' && <div className="collection-form">
      <h3>{ht("导入智能体对话")}</h3>
      <label>{ht("对话标题")}<input value={title} maxLength={70} onChange={event => setTitle(event.target.value)} placeholder={ht("可留空")} /></label>
      <label>{ht("对话正文")}<textarea rows={6} value={content} onChange={event => setContent(event.target.value)} placeholder={ht("粘贴从智能体复制的对话")} /></label>
      <button disabled={busy || !content.trim()} onClick={() => void perform(async () => {
        setState(await call<CollectionState>('add-conversation', { ...target, title, content }));
        setTitle(''); setContent(''); setPanel('');
      })}>{ht("加入待上传")}</button>
    </div>}
    {panel === 'auto' && <div className="collection-form">
      <h3>{ht("自动投递文件夹")}</h3>
      {state.auto?.enabled && <div className="reader-notice">
        <strong>{ht("正在投递到")}{state.auto.studentName} · {state.auto.projectName || ht('学生原始资料库')}</strong>
        <p className="meta folder-path">{state.auto.folder}</p>
        {state.auto.message && <p>{state.auto.message}</p>}
        <button disabled={busy} onClick={() => void action('disable-auto')}>{ht("停止自动投递")}</button>
      </div>}
      <p className="meta">{ht("运行期间自动处理该文件夹最外层新增或修改的资料。投递目标固定为")}{targetName}。</p>
      <label className="collection-checkbox"><input type="checkbox" checked={includeExisting} onChange={event => setIncludeExisting(event.target.checked)} /> {ht("同时投递现有文件")}</label>
      <button disabled={busy} onClick={() => {
        if (window.confirm('从选定文件夹自动投递到 ' + targetName + '？')) void action('configure-auto', { includeExisting });
      }}>{state.auto?.enabled ? ht('更换文件夹和目标') : ht('选择文件夹并启用')}</button>
    </div>}
    {error && <p className="reader-notice" role="status">{ht(error)}</p>}
    {state.files.length > 0 && <section className="collection-drafts">
      <h3>{ht("待上传 ·")}{state.files.length} {ht("项")}</h3>
      <ul className="upload-list">{state.files.map(item => <li key={item.id}><span>{item.name}</span><small>{sourceLabels[item.sourceType] ? ht(sourceLabels[item.sourceType]) : ht('资料')}</small>
        <button disabled={busy} onClick={() => void action('discard-draft', { id: item.id })}>{ht("移除")}</button></li>)}</ul>
      <button className="primary" disabled={busy || state.capture.active && state.capture.matchesTarget} onClick={() => void submit()}>{ht("确认上传")}</button>
    </section>}
    {uploads.length > 0 && <section className="collection-drafts"><h3>{ht("上传记录")}</h3>
      {uploads.some(item => item.state !== 'received') && <button disabled={busy} onClick={() => void perform(async () => {
        await call('retry'); await refresh();
      })}>{ht("核对回执并重试")}</button>}
      <ul className="upload-list">{uploads.map(item => <li key={item.queueId}><span>{item.filename}</span><small>
        {item.state==='received'&&item.receipt?.archiveStatus&&<span>{item.studentId} · {item.receipt.archiveStatus==='held'?(receiptLocale.startsWith('en')?'Original retained only':'仅保留原件'):item.receipt.archiveStatus==='reused'?(receiptLocale.startsWith('en')?'Original reused':'复用原件'):(receiptLocale.startsWith('en')?'Archived':'已归档')} · {item.receipt.folder||'—'} · {item.uploadId}{digestionReceipt(item.receipt?.digestionStatus,receiptLocale.startsWith('en'))}{indicatorReceipt(item.receipt?.indicatorStatus,receiptLocale.startsWith('en'))} </span>}
        {item.state === 'received' ? ht('已收到') : item.state === 'uploading' ? ht('上传中') : ht('待核对')}{item.lastError ? ' · ' + intakeMessage(item.lastError,domainEnglish) : ''}
      </small></li>)}</ul>
    </section>}
  </section>;
}
