import {HealthOverview,HealthFiles,HealthSettings,type Space,type Counts,type PreviewBridge} from './HealthDesk';
import {HealthTransfers,type TransferWatch} from './HealthTransfers';
import {indicatorReceipt,digestionReceipt} from './health-receipt';
import React,{useState,useEffect} from 'react';
import {useHostUiLocale} from './host-ui-locale';
import './health-records.css';
import {HealthReports} from './HealthReports';
import {HealthWorkspace,HealthProcessing,indicatorName,type Processing,type Wiki,type WatchHealth} from './HealthWorkspace';

type Bridge=(id:string,action:string,body?:Record<string,unknown>)=>Promise<string>;
type Choice={name?:string;domain?:string;objectId:string; revisionId:string; type:string; content?:string;date?:string};
type Form={nationality?:string;residenceVisaStatus?:string;englishName?:string;formerNames?:string;otherNames?:string};
export function ResidenceFields({value,change}:{value:Form;change:(fields:Form)=>void}){
  const en=useHostUiLocale().startsWith('en');
  return <><label>{en?'English name (optional)':'英文名（可选）'}<input name="englishName" autoComplete="off" maxLength={120} value={value.englishName||''} onChange={e=>change({englishName:e.target.value})}/></label>
    <label>{en?'Former names (optional)':'曾用名（可选）'}<input name="formerNames" autoComplete="off" maxLength={480} value={value.formerNames||''} placeholder={en?'Separate names with semicolons':'多个姓名用分号分隔'} onChange={e=>change({formerNames:e.target.value})}/></label>
    <label>{en?'Other names (optional)':'其他姓名（可选）'}<input name="otherNames" autoComplete="off" maxLength={480} value={value.otherNames||''} placeholder={en?'Separate names with semicolons':'多个姓名用分号分隔'} onChange={e=>change({otherNames:e.target.value})}/></label>
    <label>{en?'Nationality (optional)':'国籍（可选）'}<input name="nationality" autoComplete="off" maxLength={100} value={value.nationality||''} onChange={e=>change({nationality:e.target.value})}/></label>
    <label>{en?'Visa status in country of residence (optional)':'居住国签证身份（可选）'}<input name="residenceVisaStatus" autoComplete="off" maxLength={100} value={value.residenceVisaStatus||''} onChange={e=>change({residenceVisaStatus:e.target.value})}/></label></>;
}
function useLabels(){
  const en=useHostUiLocale().startsWith('en');
  const tr=(zh:string,english:string)=>en?english:zh;
  const labels:Record<string,string>={
    learning_report:tr('学情报告摘要','Learning report summary'),
    health_management_advice:tr('健康管理建议','Health management recommendations'),health_summary:tr('健康资料摘要','Health summary'),health_checkup:tr('体检指标','Check-up measurements'),
    health_trend:tr('健康指标趋势','Health trends'),health_events:tr('检查与就诊（Visits）','Visits and examinations'),
    health_synthesis:tr('多来源健康汇总','Multi-source health summary'),combined_report:tr('学业与健康综合报告','Learning and health report'),
    education_batch:tr('历史教育批次','Legacy education batch'),smart_inbox:tr('智能收件箱','Smart inbox'),filesystem_discovery:tr('原始目录','Originals folder'),
    bound_folder:tr('自动导入目录','Linked folder'),history:tr('历史导入','Import'),host:tr('主机','Host'),
    student:tr('学生端','Student'),teacher:tr('教师端','Teacher'),student_session:tr('学生端','Student'),
    windows_student:tr('Windows 学生端','Windows student'),windows_teacher:tr('Windows 教师端','Windows teacher'),
    recover:tr('恢复','Restore'),correction:tr('分类纠正','Reclassification'),
    retired:tr('已移出健康档案','Removed from health'),original:tr('原件','Original'),archived:tr('已归档','Archived'),held:tr('仅保留原件','Original retained only'),
    reused:tr('复用原件','Original reused'),pending:tr('待归档','Pending'),identity_unresolved:tr('归属未匹配','Identity unresolved'),indicator_unresolved:tr('指标待核验','Evidence pending'),identity_conflict:tr('身份冲突','Identity conflict'),conversation_context_only:tr('会话资料，仅保留上下文','Conversation retained as context'),
    awaiting_receipt:tr('识别已恢复，等待原终端回查','Recovered. Awaiting original terminal receipt.'),missing_unit:tr('缺少单位','Missing unit'),unsupported_unit:tr('未知单位','Unknown unit'),ocr_failed:tr('页面未识别','Unreadable page'),
    multiple_values:tr('同一项目多值','Multiple results'),ambiguous_value:tr('读数不明确','Ambiguous reading'),specimen_mismatch:tr('标本类型不匹配，未计入该指标','Specimen does not match this measurement'),unreadable:tr('无法识别','Unreadable'),partial:tr('仅部分指标可用','Partial results'),date_unresolved:tr('日期不确定','Date unresolved')
  };
  return {tr,en,label:(key:string)=>labels[key]||key};
}
async function invoke(api:Bridge,id:string,action:string,body?:Record<string,unknown>){
  const r=JSON.parse(await api(id,action,body));if(!r.ok)throw Error(r.message);return r.data;
}
type Row={source:string;assetId?:string;relativePath?:string;canRestore?:boolean;date:string;event?:string;fields:Record<string,{value:number;unit:string;conflict:boolean}>};
type Snapshot=Omit<Processing,'records'>&{reportRefresh?:Record<string,{checked:number;revision:string}>;studentId:string;space:Space;summary?:Counts;revision:string;excluded?:{source:string;name:string;restorable:number}[];wiki:Wiki;folder:string;devices:{id:string;name:string}[];teachers:string[];records:(Row&Processing['records'][number])[];reports:Choice[];
  receipts:{archivedFolder?:string;issues?:{page?:number;key?:string;reason:string}[];op:string;source:string;archiveStatus:string;indicatorStatus?:string;digestionStatus?:string;assetId?:string;name:string;reason:string}[];
  consultations:{operationId:string;type:string;recipient:string;expiresAt:number;revoked:boolean;revokePending?:boolean;pending:boolean}[]};
export function HealthRecords({id,name,api,watch,expert,progress,preview}:{preview:PreviewBridge;progress?:TransferWatch;id:string;name:string;api:Bridge;watch?:WatchHealth;expert:(type:string,revision:string)=>void}){
  const {tr,label,en}=useLabels();
  const [data,setData]=useState<Snapshot>(),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const version=React.useRef(0),transferring=React.useRef(false);
  const reportType='combined_report';
  const [tab,selectTab]=useState('overview'),[initial,filter]=useState({state:'',query:''});
  const [refresh,bump]=useState(0);
  function openFiles(state='',query=''){filter({state,query});selectTab('files')}
  function lock(value:boolean){transferring.current=value;setBusy(value);if(!value)void run()}
  const available=!!data?.space?.enabled&&data.space.online;
  async function run(action='snapshot',body?:Record<string,unknown>){
    if(transferring.current)return;
    const request=++version.current;
    setBusy(true);setError('');
    try{
      const next=await invoke(api,id,action,body);
      const value=['receipt','revoke'].includes(action)?await invoke(api,id,'snapshot'):next;
      if(request===version.current&&value.studentId===id){setData(value);bump(v=>v+1)}
    }catch(e){
      const latest=!['restore','snapshot'].includes(action)?await invoke(api,id,'snapshot').catch(()=>undefined):undefined;
      if(request===version.current){setError(en&&/[\u3400-\u9fff]/.test((e as Error).message)?'Health action unavailable. Check the student, folder and current revision.':(e as Error).message);setData(latest?.studentId===id?latest:undefined)}
    }finally{if(request===version.current)setBusy(false)}
  }
  useEffect(()=>{
    void run();
    let timer:ReturnType<typeof setTimeout>|undefined;
    const off=watch?.(sid=>{
      if(sid!==id||transferring.current)return;
      clearTimeout(timer);
      timer=setTimeout(()=>void run(),250);
    });
    return ()=>{version.current++;clearTimeout(timer);off?.()};
  },[id,watch]);
  return <section className="health-records">
    <div className="health-head"><h3>{tr('健康档案','Health records')} · {name}</h3><div>
      <button type="button" className="secondary compact" disabled={busy} onClick={()=>run()}>{tr('刷新','Refresh')}</button>
      {error&&<button type="button" className="secondary compact" disabled={busy} onClick={()=>run('restore')}>{tr('从原件重建','Rebuild from originals')}</button>}
      <button type="button" className="primary compact" disabled={busy||!available} onClick={()=>run('upload')}>{tr('上传健康资料','Upload health file')}</button></div></div>
    <small>{id} · {data?.folder||data?.space?.home}</small>
    <nav className="hd-tabs" aria-label={tr('健康档案视图','Health views')}>
      {Object.entries({overview:tr('健康总览','Overview'),reports:tr('分析报告','Analysis reports'),files:tr('详细资料','Detailed records'),settings:tr('设置','Settings')}).map(([key,text])=>
        <button type="button" key={key} disabled={busy||(!available&&key!=='settings')} aria-current={tab===key?'page':undefined}
          onClick={()=>key==='files'?openFiles():selectTab(key)}>{text}</button>)}
    </nav>
    {error&&<p role="alert">{error}</p>}
    {data&&!available&&<div className="hd-empty"><p>{!data.space.online?tr('归档目录不可用，已停止写入。请重新连接原磁盘。','Storage unavailable. Reconnect the original disk.'):tr('该学生的健康档案已暂停，原件保留。','Health records paused. Originals are retained.')}</p>
      {tab!=='settings'&&<button type="button" onClick={()=>selectTab('settings')}>{tr('打开设置','Open settings')}</button>}</div>}
    {data&&available&&tab==='reports'&&<HealthReports key={id}
      id={id} revision={data.revision} records={data.records} reports={data.reports} en={en} label={label}
      api={api} expert={expert} initial={reportType} refreshInfo={data.reportRefresh} refreshReport={()=>run()} open={source=>openFiles('',source)}/>}
    {data&&available&&tab==='overview'&&<>
      {data.wiki&&<HealthWorkspace key={id+data.revision} id={id} api={api} wiki={data.wiki} onSource={source=>openFiles('',source)}
        update={patch=>setData(old=>old?.studentId===id&&old?.wiki&&old.wiki.version===data.wiki?.version?
          {...old,wiki:{...old.wiki,...patch}}:old)}/>}
    </>}
    {data&&available&&tab==='files'&&<>
      <button type="button" className="secondary compact" onClick={()=>void invoke(api,id,'openHealthOriginals',{revision:data.revision}).catch(()=>setError(tr('无法打开原件文件夹，请刷新。','Unable to open originals folder. Refresh to retry.')))}>{tr('原始资料文件夹查看','Open originals folder')}</button>
      <details><summary>{tr('资料处理记录','Processing history')}</summary>{data.summary&&<HealthOverview id={id} api={api} counts={data.summary} refresh={refresh} open={openFiles}/>}
      <HealthProcessing key={id+data.revision} data={data} read={offset=>invoke(api,id,"readingsPage",{offset,revision:data.revision})}/>
      <details><summary>{tr('最近归档','Recent intake')} · {data.receipts.length}</summary>
      {data.receipts.map((r,i)=><p key={i}>{label(r.source)} · {r.name} · {label(r.archiveStatus)}{digestionReceipt(r.digestionStatus,en)}{indicatorReceipt(r.indicatorStatus,en)} {r.reason!=='ok'&&label(r.reason)}
        {r.issues?.map((x,k)=><small key={k}><br/>{x.page?'P.'+x.page:''} {x.key&&indicatorName(x.key,tr)} · {label(x.reason)}</small>)}<br/><small>{r.op} {r.assetId&&" · "+r.assetId} · {['archived','reused'].includes(r.archiveStatus)?<>{tr('归档时','At intake')} {r.archivedFolder||tr('未记录','Not recorded')}<br/>{tr('当前目录','Current folder')} {data.folder}</>:'—'}</small></p>)}</details>
      </details>
      <HealthFiles key={id+initial.state+initial.query} id={id} api={api} wiki={data.wiki} records={data.records} preview={preview} initial={initial} refresh={refresh} revision={data.revision} busy={busy}
        include={(source,include)=>void run('inclusion',{id:source,revision:data.revision,include})}/>
      <p className="hd-meta">{tr('排除保留原件，并更新知识页、学前成长及报告。相关分享会申请撤销，离线时等待同步。','Excluding keeps the original, updates the Wiki, preschool view and reports, and queues related shares for revocation.')}</p>
        {data.records.some(r=>!r.canRestore)&&<button type="button" disabled={busy} className="secondary" onClick={()=>void run('restore')}>
          {tr('从原件更新旧版来源标识','Refresh legacy source identities from originals')}</button>}
    </>}
    {data&&tab==='settings'&&<>
      <HealthSettings id={id} api={api} busy={busy} progress={progress} space={data.space} lock={lock}/>
      {available&&data.wiki&&<details><summary>{tr('知识库维护','Knowledge library maintenance')}</summary><HealthWorkspace mode="maintenance" id={id} api={api} wiki={data.wiki} update={patch=>setData(old=>old?.studentId===id&&old.wiki?{...old,wiki:{...old.wiki,...patch}}:old)} onSource={source=>openFiles('',source)}/></details>}
      {available&&<HealthTransfers id={id} api={api} progress={progress} disabled={busy} records={data.records.filter(r=>!r.assetId)} revision={data.revision} lock={lock}/>}
      {available&&<details><summary>{tr('教师设备上传权限','Teacher device upload access')}</summary>
      {!data.devices.length&&<p>{tr('暂无已连接的教师设备。','No connected teacher devices.')}</p>}
      {data.devices.map(d=><label key={d.id}><input type="checkbox" disabled={busy} checked={data.teachers.includes(d.id)} onChange={e=>run('permission',{deviceId:d.id,enabled:e.target.checked})}/><span>{d.name} · {d.id}</span></label>)}</details>}
      {data.consultations.map(r=><p key={r.operationId}>{label(r.type)} · {r.recipient} · {new Date(r.expiresAt).toLocaleString()}　
        {r.revoked?tr('已撤销','Revoked'):r.expiresAt<=Date.now()?tr('已过期','Expired'):<>
        {r.revokePending&&<span role="status">{tr('撤销待同步，接收方可能仍可读取','Revocation pending. Access may still be available.')}</span>}
        {r.pending&&!r.revokePending&&<button type="button" className="secondary" disabled={busy} onClick={()=>run('receipt',{operationId:r.operationId})}>{tr('查询回执','Check receipt')}</button>}
        <button type="button" className="secondary" disabled={busy} onClick={()=>run('revoke',{operationId:r.operationId})}>{tr('撤销分享','Revoke access')}</button></>}</p>)}
    </>}
  </section>;
}
export function ExpertScope({api,id,name,type,kind,revisionId}:{api:Bridge;kind?:string;id:string;name:string;type:string;revisionId:string}){
  const {tr,label,en}=useLabels();
  const [code,setCode]=useState(''),[busy,setBusy]=useState(false),[err,setErr]=useState(''),[done,setDone]=useState('');
  const [preview,setPreview]=useState<{canIssue:boolean;recipient:string;choices:Choice[];operationId:string;expiresAt:number}>(),[selected,setSelected]=useState<string[]>([]);
  const mounted=React.useRef(false);
  const openId=React.useRef('');
  useEffect(()=>{
    mounted.current=true;
    return ()=>{
      mounted.current=false;
      if(openId.current)void invoke(api,id,'cancel',{operationId:openId.current}).catch(()=>{});
    };
  },[api,id]);
  useEffect(()=>{
    if(!preview)return;
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!busy)void run('cancel')};
    window.addEventListener('keydown',escape);
    return ()=>window.removeEventListener('keydown',escape);
  },[preview,busy]);
  async function run(action:string){
    setBusy(true);setErr('');
    try{
      const r=await invoke(api,id,action,{type,kind,revisionId,code,operationId:preview?.operationId,selected,consent:action==='issue'});
      openId.current=action==='prepare'?r.operationId:'';
      if(!mounted.current){
        if(openId.current)void invoke(api,id,'cancel',{operationId:openId.current}).catch(()=>{});
        return;
      }
      if(action==='issue')setDone(r.grantId);
      if(action==='cancel')setCode('');
      setPreview(action==='prepare'?r:undefined);setSelected([]);
    }catch(e){setErr((e as Error).message)}finally{setBusy(false)}
  }
  return <section className="health-records">
    <h3>{tr('请真人专家解读','Request human expert interpretation')} · {name}</h3>
    <p>{label(type)}<br/><small className="fingerprint">{revisionId}</small></p>
    <p>{tr('用途为真人专家解读，仅分享本次勾选的版本。确认后才联网核对一次性配对码。','For expert interpretation only. The one-time pairing code is checked online only on submission.')}</p>
    {type==='combined_report'&&<p>{tr('正文包含完整学情摘要、所选健康记录和可用的练习卡统计。','Includes the full learning summary, selected health records and available practice counts.')}</p>}
    {done?<p role="status">{tr('已授权，可从健康档案撤销。','Access granted. Revoke it from Health records.')} {done}</p>:!preview?
      <><label>{tr('接收方一次性配对码','Recipient pairing code')}<input value={code} inputMode="numeric" maxLength={8} onChange={e=>setCode(e.target.value.replace(/\D/g,''))}/></label>
      <button type="button" disabled={busy||code.length!==8} onClick={()=>run('prepare')}>{tr('查看本次分享范围','Preview sharing scope')}</button></>:
      <><p>{tr('接收方配对码','Recipient pairing code')} · {preview.recipient}<br/>{tr('有效至','Expires')} {new Date(preview.expiresAt).toLocaleString()}</p>
        {preview.choices.map(o=><div key={o.objectId}>
          <label><input type="checkbox" disabled={busy} checked={selected.includes(o.objectId)} onChange={e=>setSelected(e.target.checked?[...selected,o.objectId]:selected.filter(x=>x!==o.objectId))}/><span>{label(o.type)} {o.domain==='health'&&tr('健康','Health')} {o.name} {o.date}<br/><small className="fingerprint">{o.revisionId}</small></span></label>
          {o.content&&<ReportWarnings content={o.content} en={en}/>}
          {o.content&&<details><summary>{tr('预览版本内容','Preview version')}</summary><pre>{JSON.stringify(JSON.parse(o.content),null,2)}</pre></details>}
        </div>)}
        <p className="scope-note">{tr('仅分享所选版本。撤销后无法收回已下载的副本。','Only selected versions are shared. Revoking access does not erase downloaded copies.')}</p>
        {!preview.canIssue&&<p role="status">{tr('当前仅可本地预览。请先在云端文档中绑定学生并开通来源许可。','Local preview only. Bind the student and enable source access in Cloud documents before sharing.')}</p>}
        <div className="scope-actions"><button type="button" disabled={busy} onClick={()=>run('cancel')}>{tr('取消','Cancel')}</button>
        <button type="button" className="share-version" disabled={busy||!preview.canIssue||selected.length>16||!selected.includes(preview.choices[0].objectId)} onClick={()=>run('issue')}>{tr('授权并分享所选版本','Authorize and share selected versions')}</button></div></>}
    {err&&<p role="alert">{err}</p>}
  </section>;
}

function ReportWarnings({content,en}:{content:string;en:boolean}){
  const {range,overview}=JSON.parse(content);
  return <>{range&&<p>{range.start} – {range.end}</p>}
    {overview?.conflicts?.length>0&&<p>{en?'Conflicting readings included. Excluded from trends.':'包含同日冲突读数，已从趋势中剔除。'} {overview.conflicts.join(' · ')}</p>}</>;
}
type Grant={grantId:string;studentId:string;expiresAt:number;objects:(Choice&{sha256:string})[]};
export function ExpertReceived({api}:{api:(action:string,input?:Record<string,unknown>)=>Promise<string>}){
  const {label,tr}=useLabels();
  const [grants,setGrants]=useState<Grant[]>([]),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  const [preview,setPreview]=useState<{text:string;expiresAt:number;grantId:string}>();
  const [expanded,setExpanded]=useState(false);
  const requestVersion=React.useRef(0),opened=React.useRef(false),working=React.useRef(false);
  useEffect(()=>()=>{opened.current=false;requestVersion.current++},[]);
  useEffect(()=>{
    if(!preview)return;
    const timer=setTimeout(()=>setPreview(undefined),Math.min(30000,Math.max(0,preview.expiresAt-Date.now())));
    return ()=>clearTimeout(timer);
  },[preview]);
  // Check only authorization metadata during an open receiver session. Any
  // revoked grant or unavailable service clears the transient report preview.
  useEffect(()=>{
    if(!expanded||!grants.length)return;
    const refresh=async()=>{
      if(!opened.current||working.current)return;
      const version=++requestVersion.current;
      working.current=true;
      try{
        const result=JSON.parse(await api('list'));
        if(!result.ok||!Array.isArray(result.data?.grants))throw Error('Grant unavailable');
        if(version!==requestVersion.current||!opened.current)return;
        const current:Grant[]=result.data.grants;
        setGrants(current);
        setPreview(old=>old&&current.some(g=>g.grantId===old.grantId&&g.expiresAt>Date.now())?old:undefined);
      }catch{
        if(version===requestVersion.current&&opened.current){setGrants([]);setPreview(undefined);}
      }finally{if(version===requestVersion.current)working.current=false}
    };
    const timer=setInterval(()=>void refresh(),5000);
    return ()=>clearInterval(timer);
  },[expanded,grants.length,api]);
  async function load(action:string,g?:Grant,o?:Choice){
    const version=++requestVersion.current;
    working.current=true;setMessage('');setPreview(undefined);setBusy(true);
    try{
      const r=JSON.parse(await api(action,{grantId:g?.grantId,studentId:g?.studentId,...o}));
      if(!r.ok)throw Error(r.message);
      if(version!==requestVersion.current||!opened.current)return;
      if(action==='list'){
        setGrants(r.data.grants);
        if(!r.data.grants.length)setMessage(tr('暂无有效授权','No active grants'));
      }else if(action==='preview'&&g&&g.expiresAt>Date.now())setPreview({text:r.data.text,expiresAt:g.expiresAt,grantId:g.grantId});
      else if(r.data.saved)setMessage(tr('已另存所选版本','Selected version saved'));
    }catch{
      if(version===requestVersion.current&&opened.current){setGrants([]);setMessage(tr('未获得有效许可或服务不可用。','No valid grant or service unavailable.'))}
    }finally{
      if(version===requestVersion.current){working.current=false;setBusy(false)}
    }
  }
  return <details className="health-records" onToggle={e=>{
    opened.current=e.currentTarget.open;setExpanded(opened.current);
    if(!opened.current){requestVersion.current++;working.current=false;setBusy(false);setPreview(undefined);setGrants([])}
  }}>
    <summary>{tr('真人专家解读 · 接收的报告','Expert interpretation · Received reports')}</summary>
    <p>{tr('请使用下方接收配对码。仅可读取分享方本次选中的版本。','Use the receiving code below. Access is limited to selected versions.')}</p>
    <button type="button" disabled={busy} onClick={()=>load('list')}>{tr('查询有效授权','Check active grants')}</button>
    {grants.map(g=><section key={g.grantId}>
      <p>{g.studentId} · {new Date(g.expiresAt).toLocaleString()}</p>
      {g.objects.map(o=><div key={o.objectId}><small>{label(o.type)} · {o.revisionId}</small>
        <div className="scope-actions">{o.type!=='original'&&<button disabled={busy} onClick={()=>load('preview',g,o)}>{tr('预览','Preview')}</button>}
        <button disabled={busy} onClick={()=>load('download',g,o)}>{tr('另存本次版本','Save this version')}</button></div></div>)}
    </section>)}
    {message&&<p role="status">{message}</p>}
    {preview&&<pre>{preview.text}</pre>}
  </details>;
}
