import React, {useEffect, useRef, useState} from 'react';
import {Archive, ArrowDown, ArrowRight, ArrowUp, BarChart3, CheckCircle2, FileText, FolderOpen, RefreshCw, Search, X} from 'lucide-react';
import {ht, hf, useHostUiLocale} from './host-ui-locale';
import './preschool-growth.css';
import {PreschoolHealth,type HealthBridge,type WatchHealth} from './HealthWorkspace';
import {MarkdownView} from './MarkdownView';

type TextPair = {zh:string; en:string};
type Dimension = {
  id:string; objectiveId:string; status:string;
  labels:{title:TextPair; objective:TextPair};
  anchors:{level:number; labels:TextPair}[];
};
type Score = {
  dimensionId:string; level:number|null; publication:string; evidenceIds:string[];
  validFrom:string; validTo:string; claim?:{expiresAt:string};
  coverage:{groups:number;spanDays:number};
};
type Objective = {
  id:string; labels:TextPair; dimensionIds:string[];total:number|null;
  band:{low:number;high:number}|null;classification:string;
};
type Snapshot = {id:string;at:string;rubricVersion:string;objectives:Objective[];scores:Score[]};
type Observation = {
  id:string;materialId:string;dimensionId:string;level:number;excerpt:string;
  observedAt:string;confidence:string;assistance:string;
};
type Material = {id:string;name:string;type:string;recordedAt:string;observationIds:string[]};
type Change = {objectiveId:string;delta:number;first:{at:string;total:number};last:{at:string;total:number}};
type Domain = {id:string;name:string;objectives:string[];observed:number};
type Job = {id:string;materialIds:string[];status:string;error:string;createdAt:string;materialErrors?:{materialId:string;message:string}[]};
type FrozenReport = {id:string;createdAt:string;reportLocale:string;periodDays:number;assessmentDate?:string;content:string};
type View = {
  preschoolReports?:Omit<FrozenReport,'content'>[];
  ok:boolean;message?:string;ageMonths:number|null;updatedAt:string;rubricVersion:string;
  dimensions:Dimension[];objectives:Objective[];scores:Score[];observations:Observation[];
  materials:Material[];snapshots:Snapshot[];jobs:Job[];periodDays:number;
  dashboard:{total:number;observed:number;tracked:number;up:number;stable:number;down:number;
    materialCount:number;activities:number;undatedMaterials:number;
    domains:Domain[];changes:Change[];checkpoints:Snapshot[]};
};
type Props = {
  student:{id:string;name:string;birthDate?:string}|null;
  mode:'development';tab:string;
  api?:{academicsGrowthAction?:(input:unknown)=>Promise<unknown>;studentHealth?:HealthBridge;onHealthRevision?:WatchHealth};
  onTab?:(tab:string)=>void;
  onExpert?:(reportId:string)=>void;
};
const statusKey=(score?:Score)=>score?.publication==='published'?'AI 正式画像':score?.level!=null?'初步估计':'持续积累';
const classification:Record<string,string>={below:'低于期望',within:'符合期望',above:'高于期望',unknown:'证据或规则不足'};

function Trend({snapshots,objective,formatDate}:{snapshots:Snapshot[];objective:Objective;formatDate:(v:string)=>string}) {
  const rows=snapshots.map(s=>({at:s.at,...s.objectives.find(o=>o.id===objective.id)}));
  if(!rows.length)return <div className="pg-chart-empty">{ht('暂无可比较的历史数据。')}</div>;
  const maximum=Math.ceil((Math.max(1,...rows.flatMap(p=>[p.total??0,p.band?.high??0]))+1)/4)*4;
  const first=Date.parse(rows[0].at),last=Date.parse(rows.at(-1)!.at);
  const x=(at:string)=>last===first?300:48+504*(Date.parse(at)-first)/(last-first);
  const y=(value:number)=>190-155*value/maximum;
  const segments:typeof rows[]=[];
  for(const row of rows){
    if(!row.band){segments.push([]);continue;}
    if(!segments.length)segments.push([]);
    segments.at(-1)!.push(row);
  }
  let path='';
  let connected=false;
  for(const p of rows){
    if(p.total==null){connected=false;continue;}
    path+=(connected?' L':' M')+x(p.at)+','+y(p.total);
    connected=true;
  }
  return <><svg className="pg-chart" viewBox="0 0 600 225" role="img" aria-label={ht('目标总分发展趋势')}>
    {segments.filter(p=>p.length).map((part,i)=>part.length===1?<rect key={i} x={rows.length===1?48:x(part[0].at)-3} width={rows.length===1?504:6} y={y(part[0].band!.high)} height={y(part[0].band!.low)-y(part[0].band!.high)} className="pg-age-band"/>:
      <polygon key={i} className="pg-age-band" points={[...part.map(p=>[x(p.at),y(p.band!.high)]),...part.slice().reverse().map(p=>[x(p.at),y(p.band!.low)])].map(p=>p.join(',')).join(' ')}/>)}
    {[0,1,2,3,4].map(i=><g key={i}><line x1="48" x2="552" y1={y(maximum*i/4)} y2={y(maximum*i/4)} stroke="#dce6e7"/><text x="14" y={y(maximum*i/4)+4}>{maximum*i/4}</text></g>)}
    <path d={path} className="pg-trend-line"/>
    {rows.map(p=>p.total==null?null:<g key={p.at}><circle cx={x(p.at)} cy={y(p.total)} r="4" className="pg-trend-dot"/><title>{formatDate(p.at)} · {p.total}</title></g>)}
    <text x="48" y="216">{formatDate(rows[0].at)}</text><text x="552" y="216" textAnchor="end">{formatDate(rows.at(-1)!.at)}</text>
  </svg><div className="pg-legend"><span>{ht('观察分值')}</span><span>{ht('年龄期望范围')}</span></div></>;
}
function Panel({title,children,action}:{title:string;children:React.ReactNode;action?:React.ReactNode}) {
  return <section className="pg-panel"><header><h3>{ht(title)}</h3>{action}</header>{children}</section>;
}
export default function AcademicsGrowthPanel({student,tab,api,onTab,onExpert}:Props) {
  const locale=useHostUiLocale();
  const english=/^en(?:-|$)/i.test(locale);
  const localized=(labels?:TextPair)=>labels?.[english?'en':'zh']||ht('量表文本待配置');
  const formatDate=(value:string)=>value?new Date(value).toLocaleDateString(english?'en-US':'zh-CN'):'—';
  const [data,setData]=useState<View|null>(null);
  const [report,setReport]=useState<FrozenReport|null>(null);
  const [unavailable,setUnavailable]=useState<string[]>([]);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [days,setDays]=useState(90);
  const [selected,setSelected]=useState('7');
  const [search,setSearch]=useState('');
  const [domain,setDomain]=useState('');
  const [archiveSearch,setArchiveSearch]=useState('');
  const [opened,setOpened]=useState<string|null>(null);
  const active=useRef(true);
  const serial=useRef(0);
  const dialog=useRef<HTMLDialogElement>(null);
  const call=async(input:Record<string,unknown>)=>{
    if(!student||!api?.academicsGrowthAction)throw Error(ht('当前环境未连接 Windows 主机。'));
    const raw=await api.academicsGrowthAction({...input,studentId:student.id});
    const result=(typeof raw==='string'?JSON.parse(raw):raw) as View&{queued?:number;report?:FrozenReport|null;unavailable?:string[]};
    if(!result?.ok)throw Error(result?.message||ht('成长数据处理失败。'));
    return result;
  };
  async function load() {
    const id=++serial.current;
    try{
      const result=await call({action:'overview',periodDays:days});
      if(active.current&&id===serial.current)setData(result);
    }catch(e){if(active.current&&id===serial.current)setMessage((e as Error).message);}
  }
  useEffect(()=>{
    active.current=true;setData(null);setReport(null);setUnavailable([]);setMessage('');setOpened(null);
    void load();
    const interval=window.setInterval(()=>void load(),15000);
    return()=>{active.current=false;serial.current++;window.clearInterval(interval);};
  },[student?.id,api,days]);
  useEffect(()=>{
    if(opened)dialog.current?.showModal();
    return()=>dialog.current?.close();
  },[opened]);
  async function act(input:Record<string,unknown>) {
    if(busy)return;
    setBusy(true);
    try{
      const result=await call(input);
      if(!active.current)return;
      if('report' in result){setReport(result.report||null);setUnavailable(result.unavailable||[]);}
      if(input.action!=='open-source')setMessage(ht(input.action==='queue'?(result.queued?'已排入后台分析，结果会自动更新。':'没有新的待分析材料。'):'已保存，相关结果已重新计算。'));
      await load();
    }catch(e){if(active.current)setMessage((e as Error).message);}
    finally{if(active.current)setBusy(false);}
  }
  if(!student)return <section className="panel"><h2>{ht('学前成长')}</h2><p>{ht('请先选择或新建学生档案。')}</p></section>;
  if(!data)return <section className="panel" role="status"><p>{ht(message)||ht('正在读取成长数据…')}</p><button className="secondary" onClick={()=>void load()}>{ht('重试')}</button></section>;
  const dashboard=data.dashboard;
  const objectives=data.objectives;
  const objective=objectives.find(o=>o.id===selected)||objectives[0];
  const currentTab=tab||'development-dashboard';
  const checkpoints=dashboard.checkpoints;
  const change=dashboard.changes.find(row=>row.objectiveId===objective.id);
  const dimensions=data.dimensions.filter(d=>objective.dimensionIds.includes(d.id));
  const orderedMaterials=data.materials.slice().sort((a,b)=>Date.parse(b.recordedAt||'1970-01-01')-Date.parse(a.recordedAt||'1970-01-01'));
  const currentMaterial=data.materials.find(m=>m.id===opened);
  const scoreFor=(id:string)=>data.scores.find(s=>s.dimensionId===id);
  const titleFor=(id:string)=>localized(objectives.find(o=>o.id===id)?.labels);
  const openIndicator=(id:string)=>{setSelected(id);onTab?.('development-overview');};
  const materialStatus=(material:Material)=>{
    const job=data.jobs.slice().reverse().find(j=>j.materialIds.includes(material.id));
    const error=job?.materialErrors?.find(e=>e.materialId===material.id)?.message;
    if(error)return {text:ht('分析失败'),detail:ht(error)};
    if(material.observationIds.length)return {text:hf('关联{0}项指标',[new Set(data.observations.filter(o=>o.materialId===material.id).map(o=>data.dimensions.find(d=>d.id===o.dimensionId)?.objectiveId)).size]),detail:''};
    if(job?.status==='succeeded')return {text:ht('已归档，暂无行为线索'),detail:''};
    return {text:ht(({running:'正在分析',queued:'等待分析',failed:'分析失败'} as Record<string,string>)[job?.status||'']||'已归档'),detail:ht(job?.error||'')};
  };
  const proof=(o:Observation)=><article className="pg-observation" key={o.id}>
    <strong>{o.dimensionId} · {localized(data.dimensions.find(d=>d.id===o.dimensionId)?.labels.title)} · {ht('估计级别')} {o.level}</strong>
    <p>{o.excerpt}</p><small>{formatDate(o.observedAt)} · {ht(({low:'低置信度',medium:'中置信度',high:'高置信度'} as Record<string,string>)[o.confidence]||'待确认')} · {ht(({independent:'独立完成',supported:'有帮助',unknown:'帮助情况未知'} as Record<string,string>)[o.assistance]||'帮助情况未知')}</small>
    <div className="pg-actions"><button className="secondary compact" disabled={busy} onClick={()=>void act({action:'open-source',observationId:o.id})}>{ht('查看原始材料')}</button><button className="secondary compact" disabled={busy} onClick={()=>void act({action:'correct',observationId:o.id,reason:'用户撤回此观察依据'})}>{ht('撤回此依据并重算')}</button></div>
  </article>;
  const print=()=>{
    const report=document.querySelector('.ag-report');
    if(!report)return;
    document.querySelector('.ag-print-surface')?.remove();
    const surface=document.createElement('div');surface.className='ag-print-surface';surface.append(report.cloneNode(true));
    document.body.append(surface);document.body.classList.add('ag-printing');
    window.addEventListener('afterprint',()=>{surface.remove();document.body.classList.remove('ag-printing');},{once:true});
    window.print();
  };
  if(tab==='ability-profiles')return <section className="pg"><h3>{ht('AI 已发布能力')}</h3>
    {data.scores.filter(s=>s.publication==='published').map(s=><article className="pg-observation" key={s.dimensionId}>
      <strong>{s.dimensionId} · {localized(data.dimensions.find(d=>d.id===s.dimensionId)?.labels.title)}</strong>
      <p>{ht('AI 生成的推断')} · {ht('级别')} {s.level} · {hf('{0}次活动',[s.coverage.groups])}</p><small>{formatDate(s.validFrom)} — {formatDate(s.validTo)}</small>
    </article>)}{!data.scores.some(s=>s.publication==='published')&&<p>{ht('暂无自动发布的能力画像。')}</p>}</section>;
  if(tab==='ability-evidence')return <section className="pg"><h3>{ht('AI 能力依据')}</h3>{data.observations.map(proof)}{message&&<p role="status">{ht(message)}</p>}</section>;
  if(tab==='ability-changes')return <section className="pg"><h3>{ht('AI 能力历史')}</h3>{checkpoints.map(s=><p key={s.id}>{formatDate(s.at)} · {s.scores.filter(s=>s.publication==='published').map(s=>s.dimensionId+' '+s.level).join(' · ')||ht('持续积累')}</p>)}</section>;
  return <div className="pg">
    <div className="pg-profile"><div><strong>{student.name}</strong><span>{data.ageMonths===null?ht('年龄待补充'):hf('{0}岁{1}个月',[Math.floor(data.ageMonths/12),data.ageMonths%12])}</span></div>
      <label>{ht('观察周期')}<select value={days} onChange={e=>setDays(Number(e.target.value))}><option value="90">{ht('最近90天')}</option><option value="30">{ht('最近30天')}</option></select></label>
      <small>{ht('更新于')} {formatDate(data.updatedAt)}</small><button className="secondary" disabled={busy} onClick={()=>void act({action:'queue'})}><RefreshCw size={15}/>{ht('更新资料分析')}</button>
    </div>
    {message&&<div className="pg-notice" role="status">{ht(message)}</div>}
    {api?.studentHealth&&['development-dashboard','development-records'].includes(currentTab)&&
      <PreschoolHealth key={student.id} baselineVersion={data.updatedAt} birthDate={student.birthDate} id={student.id} api={api.studentHealth} watch={api.onHealthRevision}/>}
    {currentTab==='development-dashboard'&&<>
      <div className="pg-kpis">
        <div className="pg-kpi"><span>{ht('已观察指标')}<FileText size={19}/></span><strong>{dashboard.observed} / {dashboard.total}</strong><small>{hf('{0}项待积累',[dashboard.total-dashboard.observed])}</small><div className="pg-bar"><i style={{width:dashboard.observed*100/dashboard.total+'%'}}/></div></div>
        <div className="pg-kpi"><span>{ht('连续跟踪')}<CheckCircle2 size={19}/></span><strong>{dashboard.tracked} <small>{ht('项')}</small></strong><small>{ht('具有两期可比记录')}</small></div>
        <div className="pg-kpi"><span>{ht('近期变化')}<BarChart3 size={19}/></span><div className="pg-change-count"><b>{dashboard.up}<ArrowUp size={18}/></b><b>{dashboard.stable}<ArrowRight size={18}/></b><b>{dashboard.down}<ArrowDown size={18}/></b></div><small>{hf('{0}项可比指标',[dashboard.tracked])}</small></div>
        <div className="pg-kpi"><span>{ht('档案积累')}<Archive size={19}/></span><strong>{dashboard.materialCount} <small>{ht('份')}</small></strong><small>{hf('来自{0}次独立活动',[dashboard.activities])}</small>{dashboard.undatedMaterials>0&&<small>{hf('另有{0}份日期待补充',[dashboard.undatedMaterials])}</small>}</div>
      </div>
      <div className="pg-dashboard-pair">
        <Panel title="领域观察覆盖"><p className="pg-muted">{ht('已观察指标 / 本领域指标')}</p><div className="pg-domain-bars">{dashboard.domains.map(d=><button key={d.id} onClick={()=>{setDomain(d.id);openIndicator(d.objectives[0]);}}><span>{ht(d.name)}</span><div className="pg-bar"><i style={{width:d.observed*100/d.objectives.length+'%'}}/></div><b>{d.observed}/{d.objectives.length}</b></button>)}</div></Panel>
        <Panel title="连续观察的变化"><p className="pg-muted">{ht('同一指标与期初比较')}</p>
          {dashboard.tracked?<><div className="pg-change-bar">{[['up',dashboard.up],['stable',dashboard.stable],['down',dashboard.down]].map(([key,value])=><span key={key} className={String(key)} style={{flex:Number(value),display:value?'':'none'}}>{value}</span>)}</div>
            <div className="pg-change-legend"><span>{ht('提升')} {dashboard.up}</span><span>{ht('稳定')} {dashboard.stable}</span><span>{ht('回落')} {dashboard.down}</span></div>
            {dashboard.changes.slice(0,4).map(row=><button className="pg-change-row" key={row.objectiveId} onClick={()=>openIndicator(row.objectiveId)}><span>{titleFor(row.objectiveId)}</span><b className={row.delta>0?'pg-up':row.delta<0?'pg-down':''}>{row.delta>0?'+':''}{row.delta}</b><small>{formatDate(row.first.at)} — {formatDate(row.last.at)}</small></button>)}
          </>:<p className="pg-empty">{ht('形成两期完整记录后显示变化。')}</p>}
        </Panel>
      </div>
      <div className="pg-dashboard-bottom">
        <Panel title="本期成长观察" action={<button className="pg-link" onClick={()=>openIndicator(selected)}>{ht('查看成长指标')} →</button>}>
          <ul className="pg-summary">{dashboard.changes.slice(0,3).map(row=><li key={row.objectiveId}>{titleFor(row.objectiveId)} · {ht(row.delta>0?'较期初提升':row.delta<0?'较期初回落':'近期保持稳定')}{row.delta!==0&&' '+Math.abs(row.delta)}</li>)}
            {!dashboard.tracked&&<li>{ht('相关证据仍在积累，后续监测可形成连续记录。')}</li>}
            {dashboard.total>dashboard.observed&&<li>{hf('{0}项指标仍在自然积累材料。',[dashboard.total-dashboard.observed])}</li>}</ul>
        </Panel>
        <Panel title="最近档案" action={<button className="pg-link" onClick={()=>onTab?.('development-records')}>{ht('打开档案记录')} →</button>}>
          {orderedMaterials.slice(0,3).map(m=><button className="pg-material-link" key={m.id} onClick={()=>setOpened(m.id)}><FolderOpen size={18}/><span>{m.name}<small>{formatDate(m.recordedAt)} · {materialStatus(m).text}</small></span><ArrowRight size={15}/></button>)}
          {!orderedMaterials.length&&<p className="pg-empty">{ht('暂无归档材料')}</p>}
        </Panel>
      </div>
    </>}
    {currentTab==='development-overview'&&<div className="pg-indicator-layout">
      <aside className="pg-indicator-browser"><h3>{hf('{0}项成长指标',[objectives.length])}</h3>
        <label className="pg-search"><Search size={15}/><input aria-label={ht('搜索指标')} placeholder={ht('搜索指标')} value={search} onChange={e=>setSearch(e.target.value)}/></label>
        <select aria-label={ht('领域筛选')} value={domain} onChange={e=>setDomain(e.target.value)}><option value="">{ht('全部领域')}</option>{dashboard.domains.map(d=><option key={d.id} value={d.id}>{ht(d.name)}</option>)}</select>
        <nav aria-label={ht('成长指标列表')}>{objectives.filter(o=>(!domain||dashboard.domains.find(d=>d.id===domain)?.objectives.includes(o.id))&&(!search|| (o.id+' '+localized(o.labels)).toLowerCase().includes(search.toLowerCase()))).map(o=><button className={objective.id===o.id?'active':''} key={o.id} onClick={()=>setSelected(o.id)}><b>{o.id}</b><span>{localized(o.labels)}</span></button>)}</nav>
      </aside>
      <main className="pg-indicator-main">
        {api?.studentHealth&&['4','5','6','7'].includes(objective.id)&&
          <PreschoolHealth key={student.id} baselineVersion={data.updatedAt} birthDate={student.birthDate} id={student.id} api={api.studentHealth} watch={api.onHealthRevision} objective={objective.id}/>}
        <Panel title="目标总分与年龄期望"><h2 className="pg-objective-title">{objective.id} · {localized(objective.labels)}</h2>
          <div className="pg-chart-row"><div><Trend objective={objective} snapshots={checkpoints} formatDate={formatDate}/></div><div className="pg-current"><span>{ht('当前总分')}</span><strong>{objective.total??'—'}</strong><span>{ht(classification[objective.classification]||'证据或规则不足')}</span>
            {objective.band&&<small>{ht('年龄期望范围')} {objective.band.low}—{objective.band.high}</small>}
            {change&&<small>{ht('较期初')} {change.delta>0?'+':''}{change.delta}</small>}</div></div>
          <p className="pg-muted">{ht('同一目标内的完整维度求和；缺少任一维度时不生成总分。')}</p>
        </Panel>
        <Panel title="观察行为"><div className="pg-table-wrap"><table className="pg-table"><thead><tr>{['维度','估计级别','证据覆盖','状态'].map(h=><th key={h}>{ht(h)}</th>)}</tr></thead><tbody>
          {dimensions.map(d=>{const score=scoreFor(d.id);return <tr key={d.id}><td>{d.id} · {localized(d.labels.title)}</td><td>{score?.level??'—'}</td><td>{hf('{0}次活动',[score?.coverage.groups||0])} · {hf('{0}天',[Math.round(score?.coverage.spanDays||0)])}</td><td>{ht(d.status==='active'?statusKey(score):'量表规则未配置')}</td></tr>;})}
          <tr><th>{ht('目标总分')}</th><td>{objective.total??'—'}</td><td>{objective.band?objective.band.low+'—'+objective.band.high:'—'}</td><td>{ht(classification[objective.classification]||'证据或规则不足')}</td></tr>
        </tbody></table></div>
          <details className="pg-checkpoints"><summary>{ht('阶段监测汇总表')}</summary><div className="pg-table-wrap"><table className="pg-table"><thead><tr><th>{ht('监测日期')}</th>{dimensions.map(d=><th key={d.id}>{d.id}</th>)}<th>{ht('总分')}</th></tr></thead><tbody>{checkpoints.map(row=><tr key={row.id}><td>{formatDate(row.at)}</td>{dimensions.map(d=><td key={d.id}>{row.scores.find(s=>s.dimensionId===d.id)?.level??'—'}</td>)}<td>{row.objectives.find(o=>o.id===objective.id)?.total??'—'}</td></tr>)}</tbody></table></div></details>
          <details className="pg-anchors"><summary>{ht('查看行为描述与级别锚点')}</summary>{dimensions.map(d=><div key={d.id}><h4>{d.id} · {localized(d.labels.title)}</h4>{d.anchors.map(a=><article key={a.level}><b>{ht('级别')} {a.level}</b><p>{localized(a.labels)}</p></article>)}</div>)}</details>
        </Panel>
      </main>
      <aside className="pg-evidence-aside"><Panel title="观察摘要"><ul className="pg-summary"><li>{hf('{0}个子维度',[dimensions.length])} · {hf('{0}个已有估计值',[dimensions.filter(d=>scoreFor(d.id)?.level!=null).length])}</li><li>{ht('评分窗90天；按活动去重。未配置的量表不参与评分，未观察到不等于零分。')}</li></ul></Panel>
        <Panel title="支持依据">{data.observations.filter(o=>objective.dimensionIds.includes(o.dimensionId)).slice(-4).reverse().map(o=><button className="pg-material-link" key={o.id} onClick={()=>setOpened(o.materialId)}><FileText size={17}/><span>{data.materials.find(m=>m.id===o.materialId)?.name||o.materialId}<small>{formatDate(o.observedAt)} · {o.dimensionId}</small></span></button>)}
          {!data.observations.some(o=>objective.dimensionIds.includes(o.dimensionId))&&<p className="pg-empty">{ht('暂无有效观察')}</p>}</Panel>
      </aside>
    </div>}
    {currentTab==='development-records'&&<Panel title="档案记录"><label className="pg-search"><Search size={16}/><input placeholder={ht('搜索档案')} aria-label={ht('搜索档案')} value={archiveSearch} onChange={e=>setArchiveSearch(e.target.value)}/></label>
      {orderedMaterials.filter(m=>m.name.toLowerCase().includes(archiveSearch.toLowerCase())).map(m=><button className="pg-archive-row" key={m.id} onClick={()=>setOpened(m.id)}><FileText size={23}/><span><strong>{m.name}</strong><small>{formatDate(m.recordedAt)} · {m.type.toUpperCase()} · {materialStatus(m).text}</small>{materialStatus(m).detail&&<small>{materialStatus(m).detail}</small>}</span><ArrowRight size={17}/></button>)}
      {!orderedMaterials.length&&<p className="pg-empty">{ht('暂无归档材料')}</p>}
      <details><summary>{ht('后台处理记录')}</summary>{data.jobs.map(j=><p key={j.id}>{formatDate(j.createdAt)} · {ht(({queued:'等待分析',running:'正在分析',succeeded:'处理完成',failed:'分析失败'} as Record<string,string>)[j.status]||j.status)} · {ht(j.error)}</p>)}</details>
    </Panel>}
    {currentTab==='development-report'&&<section className="pg-panel"><header><h2>{ht('阶段成长报告')}</h2><div className="pg-actions">
      <button className="primary" disabled={busy} onClick={()=>void act({action:'save-preschool-report',periodDays:days})}>{ht('生成阶段报告')}</button>
      <select aria-label={ht('报告版本')} value={report?.id||''} onChange={e=>void act({action:'preschool-report',reportId:e.target.value})}><option value="" disabled>{ht('请选择报告版本')}</option>{data.preschoolReports?.slice().reverse().map(row=><option key={row.id} value={row.id}>{row.assessmentDate||row.createdAt.slice(0,10)} · {row.periodDays} · {row.reportLocale}</option>)}</select>
      {report&&onExpert&&<button className="secondary" onClick={()=>onExpert(report.id)}>{ht('请真人专家解读')}</button>}
      {report&&<button className="secondary" onClick={print}>{ht('打印 / 保存 PDF')}</button>}</div></header>
      {unavailable.length>0&&<p role="status">{ht('部分历史来源已失效或撤回')} · {unavailable.length}</p>}
      {report?<article className="ag-report" lang={report.reportLocale}><MarkdownView content={report.content}/></article>:<p>{ht('尚无已保存的阶段报告。')}</p>}
    </section>}
    <p className="pg-footnote">{ht('AI推断 · 点击指标可查看趋势、年龄期望与材料依据')}</p>
    {opened&&<dialog ref={dialog} className="pg-dialog" aria-labelledby="pg-dialog-title" onCancel={e=>{e.preventDefault();setOpened(null);}}><header><h2 id="pg-dialog-title">{currentMaterial?.name||ht('档案记录')}</h2><button className="secondary compact" aria-label={ht('关闭详情')} onClick={()=>setOpened(null)}><X size={18}/></button></header>
      {message&&<p role="status">{ht(message)}</p>}{currentMaterial&&<><p>{formatDate(currentMaterial.recordedAt)} · {materialStatus(currentMaterial).text}</p><button className="secondary" disabled={busy} onClick={()=>void act({action:'open-source',materialId:currentMaterial.id})}>{ht('查看原始材料')}</button></>}
      {data.observations.filter(o=>o.materialId===opened).map(proof)}
      {!data.observations.some(o=>o.materialId===opened)&&<p className="pg-empty">{ht('此档案暂无有效行为观察。')}</p>}
    </dialog>}
  </div>;
}
