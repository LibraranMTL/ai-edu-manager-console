import React,{useEffect,useState,useRef} from 'react';
import {useHostUiLocale} from './host-ui-locale';
import {PracticeFilePreview} from './PracticeFilePreview';
import {HealthWorkspace,indicatorName,type Wiki,type HealthBridge} from './HealthWorkspace';
import type {TransferWatch} from './HealthTransfers';
import './health-desk.css';
import {digestionReceipt} from './health-receipt';

type Bridge=(sid:string,action:string,input?:Record<string,unknown>)=>Promise<string>;
type Common={id:string;api:Bridge};
type Receipt={source:string;op:string;received?:number;folder?:string;name:string;status:string};
type LegacyState={ownership:string;digestion:string;verification:string;originalHash:string;summaries:{id:string;title:string;status:string}[];trendPoints:number};
type Preview={actualPath?:string;legacy?:LegacyState;currentFolder?:string;name:string;mime?:string;bytes?:Uint8Array;text?:string;size:number;limited?:boolean;sha:string;history:Receipt[]};
export type PreviewBridge=(sid:string,body:{id:string;state:string})=>Promise<{ok:boolean;data?:Preview}>;
export type Space={home:string;mode?:string;raw?:string;wiki?:string;outputs?:string;version:number;enabled:boolean;online:boolean;source:string;last:number;status:string;scanInterval?:number;externalSync?:{snapshot:string;at:number}|null};
export type Counts={assets:number;included:number;awaitingDigest?:number;held:number;contextOnly?:number;historical?:Record<string,number>;pending:number;jobs:number;retries:number;gaps:number;completed:number};
type Asset={legacy?:LegacyState;id:string;name:string;kind:string;state:string;received?:number;exam?:string;reason?:string;digestionStatus?:string;fields:string};
type Item={rowid:number;source:string;reason:string;field:string;date?:string;name?:string;page?:number;resolution?:{type:string;name:string;value:number;op?:string;unit:string;source:string};
  evidence?:string;evidenceName?:string;evidenceDate?:string;at?:number;revision:string};
type Page<T>={items:T[];total:number;page:number};
type Translator=(zh:string,en:string)=>string;
function useWords(){
  const en=useHostUiLocale().startsWith('en');
  const t:Translator=(a,b)=>en?b:a;
  const labels:Record<string,string>={
    image:t('图片','Images'),document:t('办公文档','Documents'),text:t('文字','Text'),pdf:'PDF',audio:t('音频','Audio'),video:t('视频','Video'),other:t('其他','Other'),
    inactive:t('排除及隔离','Excluded or isolated'),archived:t('已归档','Archived'),reused:t('复用','Reused'),held:t('仅保留','Held'),excluded:t('已排除','Excluded'),quarantine:t('隔离','Isolated'),
    pending:t('待归档','Pending'),receiving:t('接收中','Receiving'),partial:t('部分完成','Partial'),ok:t('已处理','Processed'),
    education_batch:t('历史教育批次','Legacy education batch'),smart_inbox:t('智能收件箱','Smart inbox'),filesystem_discovery:t('原始目录','Originals folder'),
    bound_folder:t('自动导入目录','Linked folder'),history:t('历史导入','Import'),host:t('主机','Host'),student_session:t('学生端','Student'),student:t('学生端','Student'),teacher:t('教师端','Teacher'),
    windows_teacher:t('Windows 教师端','Windows teacher'),windows_student:t('Windows 学生端','Windows student'),
    recover:t('恢复','Restore'),correction:t('纠正','Correction'),identity_unresolved:t('归属未匹配','Identity unresolved'),indicator_unresolved:t('指标待核验','Evidence pending'),conversation_context_only:t('会话资料，仅保留上下文','Conversation retained as context'),
    unreadable:t('无法识别','Unreadable'),queued:t('等待扫描','Scheduled'),current:t('已扫描','Up to date'),
    blocked:t('来源不可用或绑定已变化','Folder unavailable or binding changed'),paused:t('已暂停','Paused'),
    conflict:t('同日读数冲突，需能区分测量时间的原件','Conflicting values. Supply the original with measurement times.'),
    missing_unit:t('请补充标有单位的报告页','Supply the page showing units.'),
    unsupported_unit:t('请补充标有完整单位的原件','Supply the original with full units.'),
    date_unresolved:t('请补充注明检查日期的原件','Supply a copy showing the examination date.'),
    ocr_failed:t('请补充这一页的清晰扫描件','Supply a clear scan of this page.'),
    ambiguous_value:t('现有原件的读数识别待核对','Current original reading needs reconciliation'),
    multiple_values:t('请补充能区分各次读数的原件','Supply the original identifying each reading.'),
    health_location_offline:t('归档位置不可用。','Storage unavailable.'),health_paused:t('健康收件已暂停。','Health intake paused.'),
    transfer_failed:t('操作未完成，原件仍保留。','Operation incomplete. Originals retained.'),
    target_exists:t('已有同名目录，请选择空的新位置。','Destination exists. Choose a new location.'),
    unsafe_path:t('不能与教育库、项目、健康目录或其他来源重叠。','Choose a separate location outside existing workspaces and sources.'),
    disk_full:t('可用空间不足。','Not enough free space.'),identity_conflict:t('身份冲突','Identity conflict'),
    pending_archive:t('请等待归档完成。','Wait for archiving to finish.'),source_changed:t('资料已更新，请刷新。','Data changed. Refresh and try again.'),
    migration_busy:t('有主机任务正在运行，请稍后重试。','Wait for host tasks to finish.'),
    transfer_busy:t('正在处理资料，请稍后重试。','Processing files. Try again shortly.'),
    archive_busy:t('正在归档，请稍后重试。','Archiving. Try again shortly.')
  };
  return {t,en,label:(k:string)=>labels[k]||k,clock:(n?:number)=>n?new Date(n).toLocaleString(en?'en-US':'zh-CN'):'—'};
}
function usePage<T>({api,id}:Common,action:string,body:object,refresh:number){
  const [value,set]=useState<Page<T>>(),[failed,fail]=useState(false);
  const request=JSON.stringify(body);
  useEffect(()=>{
    let alive=true;fail(false);set(undefined);
    const delay=setTimeout(()=>{
      void api(id,action,JSON.parse(request)).then(s=>{
        const result=JSON.parse(s);
        if(!result.ok)throw Error();
        if(alive)set(result.data);
      }).catch(()=>{if(alive)fail(true)});
    },action==='listHealth'?170:0);
    return ()=>{alive=false;clearTimeout(delay)};
  },[id,api,action,request,refresh]);
  return {value,failed};
}
function Pages({value,size,go}:{value:Page<unknown>;size:number;go:(p:number)=>void}){
  const {t}=useWords();
  return <div className="hd-pages"><span>{t('共','Total')} {value.total} · {value.page} / {Math.max(1,Math.ceil(value.total/size))}</span>
    <button type="button" disabled={value.page<=1} onClick={()=>go(value.page-1)}>{t('上一页','Previous')}</button>
    <button type="button" disabled={value.page*size>=value.total} onClick={()=>go(value.page+1)}>{t('下一页','Next')}</button></div>;
}
type Selection={id:string;state:string};
export function HealthOverview({id,api,counts,refresh,open}:{counts:Counts;refresh:number;open:(state:string,query?:string)=>void}&Common){
  const {t,label,clock}=useWords();
  const [done,toggle]=useState(false),[page,go]=useState(1);
  const {value,failed}=usePage<Item>({id,api},'suggestions',{done,page},refresh);
  return <>
    <div className="hd-totals">
      <button type="button" onClick={()=>open('archived')}><strong>{counts.included}</strong>{t('独立原件证据','Independent originals')}</button>
      <button type="button" onClick={()=>open('inactive')}><strong>{counts.assets-counts.included-(counts.awaitingDigest||0)}</strong>{t('排除及隔离','Excluded or isolated')}</button>
      <button type="button" onClick={()=>open('held')}><strong>{counts.held}</strong>{t('仅保留收件','Held receipts')}</button>
      <div><strong>{counts.jobs}</strong>{t('处理中','Processing')} · {t('重试','Retry')} {counts.retries}</div>
    </div>
    <p className="hd-meta">{t('归档原件','Archived originals')} {counts.assets}　{t('待消化或指标待核验','Awaiting digestion or evidence')} {counts.awaitingDigest||0}　{t('收件或归档中','Intake in progress')} {counts.pending}</p>
    {!!counts.contextOnly&&<p className="hd-meta">{t('已保留会话资料','Conversation files retained')} · {counts.contextOnly}　{t('会话中的引用及 AI 生成内容不作为体检实测指标。','Quoted and AI-generated content is excluded from measured health results.')}</p>}
    {Object.keys(counts.historical||{}).length>0&&<p className="hd-meta">{t('历史收件消化状态','Historical intake digestion')} · {t('已关联旧 Wiki / 图册','Existing Wiki/chart linked')} {counts.historical?.existing||0} · {t('已自动识别','Automatically extracted')} {counts.historical?.extracted||0} · {t('识别冲突','Extraction conflict')} {counts.historical?.conflict||0} · {t('不可读','Unreadable')} {counts.historical?.unreadable||0} · {t('待消化','Pending')} {counts.historical?.pending||0}<br/>{t('旧知识按其证据状态参与历史报告与趋势；新识别内容经独立核验后才能更新实测指标。','Historical knowledge contributes to reports and trends according to source status. Newly extracted content updates measurements after independent verification.')}</p>}
    {counts.held>(counts.contextOnly||0)&&!Object.keys(counts.historical||{}).length&&<p className="hd-meta">{t('仅保留收件的内容待独立核验后可更新指标。','Held receipts can update measurements after independent verification.')}</p>}
    <div className="hd-switch">
      <button type="button" aria-pressed={!done} onClick={()=>{toggle(false);go(1)}}>{t('资料补充建议','Missing evidence')} · {counts.gaps}</button>
      <button type="button" aria-pressed={done} onClick={()=>{toggle(true);go(1)}}>{t('自动完成记录','Automatically completed')} · {counts.completed}</button>
    </div>
    {failed?<p role="alert">{t('记录读取失败，请刷新。','Refresh to retry.')}</p>:!value?<p>{t('读取中…','Loading…')}</p>:<>
      {!value.total&&<p className="hd-empty">{done?t('补件匹配后会在这里记录来源与时间。','Matched evidence and timestamps will appear here.'):
        counts.included?t('当前资料未发现可追踪的缺项。','No outstanding evidence gaps detected.'):t('上传体检报告或导入历史资料后，这里会显示可补充的项目。','Upload a report or import files to see missing items.')}</p>}
      {value.items.map(g=><article className="hd-line" key={g.rowid}>
        <div><strong>{g.field?indicatorName(g.field,t):t('报告资料','Report')} · {g.date||t('日期待补','Date missing')}{g.page?' · P.'+g.page:''}</strong>
          <p>{done?(g.resolution?.type==='historical_covered'?t('已关联既有历史指标','Linked existing historical reading'):g.resolution?.type==='historical_unit_unprinted'?t('已关联原报告读数，单位未标注','Reported reading linked; unit unprinted'):g.resolution?.type==='specimen_reclassified'?t('已纠正标本分类','Specimen classification corrected'):t('已自动补齐','Resolved automatically'))+' · '+clock(g.at):label(g.reason)}</p>
          {done&&g.resolution&&<small>{g.resolution.name} · {g.resolution.op||''}{g.resolution.value} {g.resolution.unit||t('历史记录单位未注明','Unit not recorded')}</small>}
          <small>{t('来源','Source')} · {g.name||g.source.slice(0,12)} {done&&<> → {g.evidenceName||g.evidence?.slice(0,12)} · {g.evidenceDate} · {g.revision.slice(0,10)}</>}</small></div>
        {(done?g.evidenceName:g.name)&&<button type="button" onClick={()=>open('',done?g.evidence:g.source)}>{t('查看资料','View source')}</button>}
      </article>)}
      {value.total>8&&<Pages value={value} size={8} go={go}/>}
    </>}
  </>;
}
function Original({id,preview,selection,close,api,wiki,summarySources}:Common&{preview:PreviewBridge;selection:Selection;close:()=>void;wiki?:Wiki;summarySources:string[]}){
  const {t,label,clock}=useWords();
  const panel=useRef<HTMLElement>(null);
  const [data,set]=useState<Preview>(),[url,setUrl]=useState(''),[pdf,setPDF]=useState<File>(),[error,fail]=useState(false);
  useEffect(()=>{
    let active=true,objectURL='';
    panel.current?.focus();
    void preview(id,selection).then(result=>{
      if(!active)return;
      if(!result.ok||!result.data)throw Error();
      const {bytes,...info}=result.data;
      if(bytes&&info.mime){
        const file=new File([new Uint8Array(bytes)],info.mime==='application/pdf'?'report.pdf':info.name,{type:info.mime});
        if(info.mime==='application/pdf')setPDF(file);
        else{objectURL=URL.createObjectURL(file);setUrl(objectURL)}
      }
      set(info);
    }).catch(()=>{if(active)fail(true)});
    return ()=>{active=false;if(objectURL)URL.revokeObjectURL(objectURL)};
  },[id,selection,preview]);
  return <section className="hd-preview" tabIndex={-1} ref={panel} onKeyDown={e=>{if(e.key==='Escape')close()}}>
    <div className="health-head"><strong>{data?.name||t('原件预览','Original preview')}</strong><button type="button" onClick={close}>{t('关闭预览','Close preview')}</button></div>
    {error?<p role="alert">{t('原件不可用、格式不受支持或版本已变化。','Original unavailable, unsupported or changed.')}</p>:!data?<p>{t('正在核对原件…','Verifying original…')}</p>:<>
      {wiki&&<HealthWorkspace mode="summary" api={api} id={id} wiki={wiki} source={selection.id} relatedSources={summarySources} update={()=>{}}/>}
      <h4>{t('原件预览','Original preview')}</h4>
      {pdf?<PracticeFilePreview file={pdf}/>:url?data.mime?.startsWith('audio/')?<audio controls src={url} onError={()=>fail(true)}/>:
        data.mime?.startsWith('video/')?<video controls preload="metadata" src={url} onError={()=>fail(true)}/>:<img src={url} alt={data.name} onError={()=>fail(true)}/>:
        data.text!==undefined?<pre>{data.text}</pre>:<p>{t('此格式暂不支持内嵌预览。','Inline preview is unavailable for this format.')}</p>}
      {data.limited&&<p>{t('仅显示可提取的部分正文。','Partial extracted text only.')}</p>}
      <small>{(data.size/1024).toFixed(1)} KiB · SHA-256 {data.sha}</small>
      {data.actualPath&&<p className="hd-path">{t('原件实际位置','Actual original path')} · {data.actualPath}</p>}
      {data.legacy&&<p>{legacyLabel(data.legacy,t)} · {data.legacy.summaries.map(p=>p.title).join(' / ')}</p>}
      {data.currentFolder&&<p className="hd-path">{t('当前目录','Current folder')} · {data.currentFolder}</p>}
      <details open><summary>{t('来源历史','Source history')} · {data.history.length}</summary>
        {data.history.map((r,i)=><p key={i}>{clock(r.received)} · {label(r.source)} · {r.name} · {label(r.status)}<br/><small>{r.op} · {t('归档时','At intake')} {r.folder||t('未记录','Not recorded')}</small></p>)}</details>
    </>}
  </section>;
}
function legacyLabel(s:LegacyState,t:(zh:string,en:string)=>string){
  const ownership=s.ownership==='confirmed'?t('清单归属已确认','Ownership attested'):s.ownership==='conflict'?t('原件识别提示归属冲突','Original identity conflict detected'):t('归属待确定','Ownership unresolved');
  const digestion=({existing:t('已关联旧 Wiki / 图册','Existing Wiki/chart linked'),extracted:t('已自动识别','Automatically extracted'),unreadable:t('原件识别失败','Unreadable'),conflict:t('识别冲突','Extraction conflict'),pending:t('等待自动消化','Awaiting automatic digest')} as Record<string,string>)[s.digestion]||s.digestion;
  const verification=s.verification==='original_evidence'?t('有独立原件证据','Independent original evidence'):s.verification==='conflict'?t('核验冲突','Verification conflict'):t('独立内容核验待完善','Independent content verification pending');
  return [ownership,digestion,verification,t('原件哈希已核对','Original hash verified')].join(' · ');
}
const blank={query:'',kind:'',state:'',start:'',end:'',by:'exam',size:10,page:1};
export function HealthFiles({api,id,preview,initial,revision,refresh,busy,include,wiki,records=[]}:Common&{
  wiki?:Wiki;records?:{source:string;assetId?:string}[];
  preview:PreviewBridge;initial:{state:string;query:string};revision:string;refresh:number;busy:boolean;include:(id:string,value:boolean)=>void}){
  const {t,en,label,clock}=useWords();
  const [filter,set]=useState({...blank,...initial}),[selection,choose]=useState<Selection>();
  const {value,failed}=usePage<Asset>({api,id},'listHealth',filter,refresh);
  function change(fields:Partial<typeof blank>){choose(undefined);set({...filter,page:1,...fields})}
  useEffect(()=>choose(undefined),[id,revision]);
  useEffect(()=>{
    if(selection&&value&&!value.items.some(a=>a.id===selection.id&&a.state===selection.state))choose(undefined);
  },[selection,value]);
  return <section>
    <div className="hd-search">
      <input type="search" value={filter.query} maxLength={120} aria-label={t('搜索健康资料','Search health files')}
        placeholder={t('文件名、指标、来源、编号','File, measurement, source or ID')} onChange={e=>change({query:e.target.value})}/>
      <select value={filter.kind} onChange={e=>change({kind:e.target.value})} aria-label={t('资料类型','File type')}>
        <option value="">{t('全部类型','All types')}</option>{['pdf','image','document','text','audio','video','other'].map(k=><option key={k} value={k}>{label(k)}</option>)}</select>
      <select value={filter.state} onChange={e=>change({state:e.target.value})} aria-label={t('归档状态','Status')}>
        <option value="">{t('全部状态','All statuses')}</option>{['archived','held','inactive','excluded','quarantine','receiving','pending'].map(k=><option key={k} value={k}>{label(k)}</option>)}</select>
      <select value={filter.by} onChange={e=>change({by:e.target.value})} aria-label={t('日期类型','Date type')}>
        <option value="exam">{t('检查日期','Exam date')}</option><option value="received">{t('最近接收','Last received')}</option></select>
      <input type="date" aria-label={t('起始日期','From')} value={filter.start} max={filter.end} onChange={e=>change({start:e.target.value})}/>
      <input type="date" aria-label={t('截止日期','Through')} value={filter.end} min={filter.start} onChange={e=>change({end:e.target.value})}/>
      <button type="button" onClick={()=>change(blank)}>{t('重置','Reset')}</button>
    </div>
    <div className={selection?"hd-file-layout":undefined}><div>
    {failed?<p role="alert">{t('资料读取失败，请刷新。','Unable to list files. Refresh and try again.')}</p>:!value?<p>{t('读取资料中…','Loading files…')}</p>:<>
      {!value.total&&<p className="hd-empty">{t('没有匹配的资料。可重置筛选或上传原件。','No matching files. Reset filters or upload an original.')}</p>}
      {value.items.map(a=><article className="hd-line" key={a.id}>
        <div><small>{label(a.kind)} · {label(a.state)}{digestionReceipt(a.digestionStatus,en)} {a.reason&&a.reason!=='ok'&&!(a.reason==='identity_unresolved'&&a.legacy?.ownership==='confirmed')&&' · '+label(a.reason)}</small><p><strong>{a.name}</strong></p>{a.legacy&&<p><small>{legacyLabel(a.legacy,t)}</small></p>}
          <small>{t('检查','Exam')} {a.exam||'—'} · {t('收件','Received')} {clock(a.received)} · {a.id.slice(0,10)}</small>
          {!!a.fields&&<p>{a.fields.split(' ').map(k=>indicatorName(k,t)).join(' · ')}</p>}</div>
        <div className="hd-actions">
          {['archived','excluded'].includes(a.state)&&<button type="button" disabled={busy} onClick={()=>include(a.id,a.state==='excluded')}>{a.state==='excluded'?t('重新纳入','Include'):t('排除','Exclude')}</button>}
          {!['receiving','pending'].includes(a.state)&&<button type="button" disabled={busy} onClick={()=>choose({id:a.id,state:a.state})}>{t('原件摘要与预览','Summary & preview')}</button>}
        </div>
      </article>)}
      <div className="health-head"><select aria-label={t('每页条数','Page size')} value={filter.size} onChange={e=>change({size:Number(e.target.value)})}>
        {[10,20,50].map(n=><option key={n} value={n}>{n} {t('条 / 页','per page')}</option>)}</select>
        <Pages value={value} size={filter.size} go={p=>change({page:p})}/></div>
    </>}
    </div>{selection&&<Original key={selection.id+revision} id={id} api={api} wiki={wiki} summarySources={records.filter(r=>r.assetId===selection.id).map(r=>r.source)} preview={preview} selection={selection} close={()=>choose(undefined)}/>}</div>
  </section>;
}

export function HealthSettings({id,api,space,busy,lock,progress}:Common&{space:Space;busy:boolean;lock:(v:boolean)=>void;progress?:TransferWatch}){
  const {t,label,clock}=useWords();
  const [action,set]=useState(''),[message,show]=useState(''),[error,fail]=useState('');
  useEffect(()=>action?progress?.((sid,r)=>{if(sid===id)show(r.done+' / '+r.total)}):undefined,[id,progress,action]);
  const [interval,setIntervalValue]=useState(space.scanInterval??300000);
  useEffect(()=>setIntervalValue(space.scanInterval??300000),[id,space.scanInterval]);
  async function configure(kind:string){
    if(action||busy)return;
    lock(true);set(kind);show('');fail('');
    try{
      const r=JSON.parse(await api(id,kind,{version:space.version,enabled:!space.enabled,force:true,language:t('zh','en'),...(kind==='scanInterval'?{interval}:{})}));
      if(!r.ok){fail(label(r.code)||r.message);return}
      if(r.data.cancelled)return;
      show(kind==='scanSource'?[t('新归档','Archived')+' '+r.data.archived,t('复用','Reused')+' '+r.data.reused,
        t('仅保留','Held')+' '+r.data.held,t('失败','Failed')+' '+r.data.failed].join(' · '):t('设置已更新','Settings updated'));
    }catch{fail(t('操作未完成，请刷新后重试。','Operation incomplete. Refresh and try again.'))}
    finally{set('');lock(false)}
  }
  const button=(kind:string,text:string,blocked=false)=><button type="button" disabled={!!action||busy||blocked} onClick={()=>void configure(kind)}>{text}</button>;
  return <div className="hd-settings">
    <div className="hd-line"><div><strong>{t('健康档案','Health records')} · {space.enabled?t('已启用','Enabled'):t('已暂停','Paused')}</strong>
      <p>{t('暂停后保留原件，停止本学生的健康收件和处理。','Pausing preserves originals and stops health intake and processing for this student.')}</p></div>
      {button('enableHealth',space.enabled?t('暂停健康档案','Pause health records'):t('重新启用','Enable'))}</div>
    <h4>{t('主机归档位置','Host storage')}</h4>
    <p className="hd-path">{space.home}</p>
    <p>{t('选择新根目录后，系统复制并核对 raw、wiki 和 outputs，再切换三端的归档位置。旧目录保留，请继续妥善保管。','The host copies and verifies raw, wiki and outputs before switching all three roles. Keep the previous copy secure.')}</p>
    {space.mode==='vault'?<><p>{t('已接管原健康档案目录','Existing health vault mounted')}</p><p className="hd-path">{space.raw}<br/>{space.wiki}<br/>{space.outputs}</p></>:<>{button('takeover',t('直接接管已导入的健康档案','Mount existing imported health vault'),!space.online||!space.enabled)} {button('location',t('选择新位置并迁移','Choose location and migrate'),!space.online||!space.enabled)}</>}
    <h4>{t('专用自动导入目录','Automatic import folder')}</h4>
    <p className="hd-path">{space.source||t('未绑定','Not configured')}</p>
    <p>{t('仅选择本学生专用目录。后台按所选频率检查变化，复制新资料，保留源文件。解除绑定不会删除已归档资料。','Use a folder dedicated to this student. The host checks for changes at the selected frequency and copies new files. Unlinking keeps existing records.')}</p>
    <div className="hd-actions"><label>{t('自动扫描频率','Automatic scan frequency')}<select value={interval} disabled={busy||!!action} onChange={e=>setIntervalValue(Number(e.target.value))}>
      {[[0,t('关闭扫描','Disable scanning')],[300000,t('5分钟','5 minutes')],[3600000,t('1小时','1 hour')],[86400000,t('1天','1 day')],[604800000,t('1周','1 week')]].map(([value,title])=><option key={value} value={value}>{title}</option>)}
    </select></label>{button('scanInterval',t('保存扫描频率','Save scan frequency'),interval===(space.scanInterval??300000))}</div>
    {space.mode==='vault'&&<p>{t('共享档案同步（raw / wiki / outputs）','Shared archive sync (raw / wiki / outputs)')} · {space.externalSync?clock(space.externalSync.at)+' · '+space.externalSync.snapshot.slice(0,12):t('等待首次同步','Awaiting first sync')}</p>}
    {space.source&&<p>{label(space.status)} · {clock(space.last)}{space.status==='partial'&&t(' · 可在最近操作中查看缺项，补齐后重新扫描。',' · See recent operations for issues and rescan after correcting them.')}</p>}
    <div className="hd-actions">
      {space.mode!=='vault'&&button('bindSource',t('选择并绑定目录','Link a folder'),!space.enabled||!space.online)}
      {space.source&&<>{button('scanSource',t('立即扫描','Scan now'),!space.enabled||!space.online)}{button('clearSource',t('解除绑定','Unlink'))}</>}
    </div>
    <p role="status">{action?t('正在处理…','Working…'):''} {message}</p>
    {error&&<p role="alert">{error}</p>}
  </div>;
}

type Binding={k:string;issued:number;valid:boolean};
export function PatientBindings({id,api,revision,busy,refresh}:Common&{revision:string;busy:boolean;refresh:()=>void}){
  const {t,clock}=useWords();
  const [facility,setFacility]=useState(''),[patient,setPatient]=useState('');
  const [entries,setEntries]=useState<Binding[]>([]),[failed,fail]=useState(false),[saving,setSaving]=useState(false);
  const sequence=useRef(0);
  async function send(action:'list'|'bind'|'remove',k?:string){
    const token=++sequence.current;
    fail(false);setSaving(true);
    try{
      const res=JSON.parse(await api(id,'patientMap',{action,revision,k,...(action==='bind'?{facility:facility.trim(),patient:patient.trim()}:{})}));
      if(token!==sequence.current)return;
      if(!res.ok||!Array.isArray(res.data))throw Error();
      setEntries(res.data);
      if(action==='bind'){setFacility('');setPatient('')}
      if(action==='remove')refresh();
    }catch{if(token===sequence.current)fail(true)}
    finally{if(token===sequence.current)setSaving(false)}
  }
  useEffect(()=>{void send('list');return ()=>{sequence.current++}},[id,api,revision]);
  return <details className="hd-settings"><summary>{t('医疗机构与患者编号','Institution and patient ID')}</summary>
    <p>{t('仅用于新收资料。缺少学号时，须同时匹配机构、患者编号、姓名和出生日期。主机仅保存编号与机构的组合摘要。','For new uploads without a student ID, the institution, patient ID, name and birth date must all match. Only the institution and ID digest is stored in this list.')}</p>
    <div className="hd-pages">
      <label>{t('报告中的机构全称','Institution on report')} <input maxLength={120} value={facility} onChange={e=>setFacility(e.target.value)}/></label>
      <label>{t('患者编号','Patient ID')} <input maxLength={80} value={patient} autoComplete="off" onChange={e=>setPatient(e.target.value)}/></label>
      <button type="button" disabled={saving||busy||facility.trim().length<2||!/^[a-z0-9._-]{3,80}$/i.test(patient.trim())} onClick={()=>void send('bind')}>{t('绑定当前学生','Link to this student')}</button>
    </div>
    {failed&&<p role="alert">{t('未能更新绑定。请核对学生生日、编号是否已绑定及当前任务状态。','Could not update. Check the birth date, existing links and active tasks.')}</p>}
    {!!entries.length&&<p>{t('解除绑定会隔离仅依赖该绑定的原件，移除相关指标并申请撤销相关分享。','Unlinking isolates dependent originals, removes linked readings and queues revocation of related shares.')}</p>}
    {entries.map(row=><p key={row.k}>{clock(row.issued)} · {row.k.slice(0,12)} · {row.valid?t('已绑定','Linked'):t('已失效','Expired')}　<button type="button" className="secondary" disabled={saving||busy} onClick={()=>void send('remove',row.k)}>{t('解除绑定','Unlink')}</button></p>)}
  </details>;
}
