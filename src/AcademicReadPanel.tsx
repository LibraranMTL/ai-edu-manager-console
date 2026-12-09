import {useEffect,useRef,useState} from 'react';
import {renderTerminalMarkdown} from './terminal-markdown.js';
import './academic-read.css';

type Objective={id:string;labels:{zh:string;en:string};total:number|null;band:{low:number;high:number}|null;classification:string};
type Point={id:number;stage:number;column:number;status:string;evidence:{excerpt:string}[];pending:{excerpt:string}[];plans:{goal:string;action:string;due:string}[]};
type Metric={score:number;facts:number;plans:number;total:number;points:Point[]};
type Data={ok:boolean;message?:string;objectives?:Objective[];observations?:{id:string;dimensionId:string;excerpt:string;observedAt:string}[];
  materials?:{id:string;name:string;recordedAt:string}[];dashboard?:{observed:number;tracked:number;materialCount:number;activities:number;checkpoints:{at:string;objectives:Objective[]}[]};
  preschoolReports?:{id:string;createdAt:string;reportLocale:string}[];careerHistory?:{id:string;at:string}[];
  navigation?:{assessed:boolean;scope:{term:string;asOf:string};ani:Metric;fei:Metric;pmi:{score:number;level:number}|null;lsi:number|null;
    english?:{stageNames:string[];columns:{ani:string[];fei:string[]};milestones:string[];requirements:string[]};
    stageNames:string[];columns:{ani:string[];fei:string[]};projectName:string;milestones:string[];requirements:string[];
    target?:{title:string;due:string};progress?:{actual:number|null;planned:number|null;deviation:number|null;overdue:number};
    projectProof:{levels:({excerpt:string}|null)[];fields:Record<string,{excerpt:string}|null>;groups:Record<string,{excerpt:string}|null>}|null};
  report?:{content:string;reportLocale:string}|null;unavailable?:string[]};
export type AcademicReadInput={module:'preschool'|'career';periodDays?:number;reportId?:string};
type Props={studentId:string;module:AcademicReadInput['module'];locale:string;read:(input:AcademicReadInput)=>Promise<Data>};

const statuses:Record<string,[string,string]>={missing:['缺资料','Missing evidence'],pending:['待核验','Pending verification'],plan:['已规划','Planned'],evidence:['已举证','Evidence available'],both:['举证＋规划','Evidence and plan'],below:['低于期望','Below expected range'],within:['符合期望','Within expected range'],above:['高于期望','Above expected range'],unknown:['证据或规则不足','Insufficient evidence or rules']};
export default function AcademicReadPanel({studentId,module,locale,read}:Props){
  const en=/^en/.test(locale),t=(zh:string,english:string)=>en?english:zh;
  const [data,setData]=useState<Data>();const [message,setMessage]=useState('');const [tab,setTab]=useState(0);
  const [days,setDays]=useState(90);const [stage,setStage]=useState(-1);const [reportId,setReportId]=useState('');
  const [report,setReport]=useState<Data>();const sequence=useRef(0),reader=useRef(read);reader.current=read;
  useEffect(()=>{const request=++sequence.current;setData(undefined);setReport(undefined);setReportId('');setMessage('');
    void reader.current({module,periodDays:days}).then(result=>{if(request!==sequence.current)return;if(!result.ok)throw Error(result.message);setData(result);})
      .catch(()=>{if(request===sequence.current)setMessage(t('主机暂不支持此模块或读取失败，请更新配套主机后重试。','This module is unavailable. Update the paired host and retry.'));});
    return()=>{sequence.current++;};},[studentId,module,days]);
  useEffect(()=>{setTab(0);setStage(-1);},[studentId,module]);
  const loadReport=async(id:string)=>{const request=++sequence.current;setReportId(id);setReport(undefined);setMessage('');
    try{const result=await reader.current({module,reportId:id});if(request===sequence.current){if(!result.ok)throw Error();setReport(result);}}
    catch{if(request===sequence.current)setMessage(t('报告暂不可读取，请刷新后重试。','The report is unavailable. Refresh and retry.'));}};
  const tabs=module==='preschool'?[t('成长总览','Growth overview'),t('成长指标','Growth indicators'),t('档案记录','Archive records'),t('阶段报告','Stage reports')]:
    [t('导航概览','Navigation overview'),t('学业导航表','Academic navigation'),t('未来就业表','Career readiness'),t('项目规划表','Project planning'),t('诊断报告','Diagnostic reports')];
  const number=(value:number|null|undefined)=>value==null?'—':Number.isInteger(value)?value:value.toFixed(2);
  const state=(value:string)=>statuses[value]?.[en?1:0]||value;
  const reports=module==='preschool'?(data?.preschoolReports||[]).map(r=>({id:r.id,label:r.createdAt.slice(0,10)+' · '+r.reportLocale})):
    (data?.careerHistory||[]).map(r=>({id:r.id,label:r.at.slice(0,10)+' · '+r.id.slice(0,8)}));
  const baseNav=data?.navigation;
  const nav=baseNav&&en&&baseNav.english?{...baseNav,...baseNav.english}:baseNav;
  return <section className="academic-read"><header><h2>{t('学业与成长','Academics and growth')} · {module==='preschool'?t('学前成长','Preschool growth'):t('生涯导航','Career navigation')}</h2>
    <span>{t('主机计算结果 · 当前授权范围内只读','Host assessment · Read-only within your authorization')}</span></header>
    <nav aria-label={t('模块标签','Module tabs')}>{tabs.map((label,index)=><button key={label} aria-pressed={tab===index} onClick={()=>setTab(index)}>{label}</button>)}</nav>
    {module==='preschool'&&<label>{t('观察周期','Observation period')} <select value={days} onChange={e=>setDays(Number(e.target.value))}><option value={90}>{t('最近90天','Past 90 days')}</option><option value={30}>{t('最近30天','Past 30 days')}</option></select></label>}
    {message&&<p role="status">{message}</p>}{!data&&!message&&<p role="status">{t('正在读取…','Loading…')}</p>}
    {data&&module==='preschool'&&<>
      {tab===0&&<><div className="academic-metrics">{[[t('已观察指标','Observed indicators'),data.dashboard?.observed],[t('连续跟踪','Tracked indicators'),data.dashboard?.tracked],[t('归档材料','Archived materials'),data.dashboard?.materialCount],[t('活动次数','Activities'),data.dashboard?.activities]].map(([label,value])=><article key={label}><span>{label}</span><strong>{value??'—'}</strong></article>)}</div>
        <p>{t('缺少观察保持未知；单次材料不等于稳定能力。','Missing observations remain unknown. A single observation does not establish stable ability.')}</p></>}
      {(tab===0||tab===1)&&<div className="academic-table"><table><thead><tr>{[t('指标','Indicator'),t('总分','Total'),t('年龄期望范围','Expected age range'),t('状态','Status'),t('发展趋势','Trend')].map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>{data.objectives?.map(row=><tr key={row.id}><th>{row.id} · {row.labels?.[en?'en':'zh']}</th><td>{number(row.total)}</td><td>{row.band?row.band.low+'–'+row.band.high:'—'}</td><td>{state(row.classification)}</td><td><GrowthLine rows={(data.dashboard?.checkpoints||[]).map(point=>({at:point.at,value:point.objectives.find(o=>o.id===row.id)?.total??null,band:point.objectives.find(o=>o.id===row.id)?.band??null}))} label={row.labels?.[en?'en':'zh']}/></td></tr>)}</tbody></table></div>}
      {tab===2&&<><ul>{data.materials?.map(row=><li key={row.id}>{row.name} · {row.recordedAt?.slice(0,10)||'—'}</li>)}</ul>{data.observations?.map(row=><blockquote key={row.id}><small>{row.observedAt?.slice(0,10)||'—'} · {row.dimensionId}</small><p>{row.excerpt}</p></blockquote>)}</>}
    </>}
    {nav&&module==='career'&&<>
      {tab===0&&<><p>{nav.scope.term} · {nav.scope.asOf} · {nav.projectName||t('尚未选择项目','No project selected')}</p><div className="academic-metrics">{(['ani','fei','pmi','lsi'] as const).map(key=><article key={key}><span>{key.toUpperCase()}</span><strong>{number(nav.assessed?(key==='lsi'?nav.lsi:nav[key]?.score):null)}</strong>{(key==='ani'||key==='fei')&&<small>{t('举证','Evidence')} {nav[key].facts}/{nav[key].total} · {t('规划','Plans')} {nav[key].plans}</small>}</article>)}</div>{nav.target&&<p>{nav.target.title} · {nav.target.due} · {t('实际','Actual')} {number(nav.progress?.actual)}% · {t('计划','Planned')} {number(nav.progress?.planned)}% · {t('偏差','Deviation')} {number(nav.progress?.deviation)}%</p>}<p>{t('指数表示举证与规划覆盖，规划不代表已达成。','Indices describe evidence and planning coverage. A plan does not establish achievement.')}</p></>}
      {(tab===1||tab===2)&&(()=>{const key=tab===1?'ani':'fei';return <><label>{t('学段','Stage')} <select value={stage} onChange={e=>setStage(Number(e.target.value))}><option value={-1}>{t('全部学段','All stages')}</option>{nav.stageNames.map((label,index)=><option value={index} key={index}>{label}</option>)}</select></label><div className="academic-table"><table><thead><tr>{[t('点位','Point'),t('学段','Stage'),t('维度','Dimension'),t('状态','Status'),t('证据或规划','Evidence or plan')].map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>{nav[key].points.filter(p=>stage<0||stage===p.stage).map(p=><tr key={p.id}><th>{key.toUpperCase()} {p.id}</th><td>{nav.stageNames[p.stage]}</td><td>{nav.columns[key][p.column]}</td><td>{state(p.status)}</td><td>{p.evidence[0]?.excerpt||p.pending[0]?.excerpt||p.plans[0]?.goal||'—'}</td></tr>)}</tbody></table></div></>;})()}
      {tab===3&&<><h3>{nav.projectName||t('尚未选择项目','No project selected')}</h3><p>PMI {number(nav.pmi?.score)} · {t('连续核验级别','Verified continuous level')} {nav.pmi?.level??'—'}/13</p><ol>{nav.milestones.map((label,index)=><li key={index}><strong>{label}</strong><p>{nav.projectProof?.levels[index]?.excerpt||nav.requirements[index]}</p></li>)}</ol></>}
    </>}
    {data&&tab===tabs.length-1&&<section><label>{t('报告版本','Report version')} <select value={reportId} onChange={e=>void loadReport(e.target.value)}><option value="" disabled>{t('请选择报告版本','Choose a report version')}</option>{reports.slice().reverse().map(row=><option key={row.id} value={row.id}>{row.label}</option>)}</select></label>
      {!reports.length&&<p>{t('主机尚无已保存的报告版本。','The host has no saved report versions.')}</p>}
      {!!report?.unavailable?.length&&<p role="status">{t('部分历史来源已失效或撤回','Some historical sources are unavailable or withdrawn')}</p>}
      {report?.report&&<article lang={report.report.reportLocale}><div className="terminal-markdown" dangerouslySetInnerHTML={{__html:renderTerminalMarkdown(report.report.content)}}/></article>}</section>}
  </section>;
}
function GrowthLine({rows,label}:{rows:{at:string;value:number|null;band?:{low:number;high:number}|null}[];label:string}){
  const timed=rows.map(row=>({...row,time:Date.parse(row.at)})).filter(row=>Number.isFinite(row.time)).sort((a,b)=>a.time-b.time);
  const known=timed.filter(row=>row.value!==null);if(!known.length)return <span>—</span>;
  const first=timed[0].time,last=timed[timed.length-1].time;
  const x=(time:number)=>first===last?90:8+164*(time-first)/(last-first);
  const max=Math.max(1,...known.map(row=>row.value!),...timed.flatMap(row=>row.band?[row.band.high]:[]));
  const y=(value:number)=>44-36*value/max;let connected=false,path='';
  timed.forEach(row=>{if(row.value===null){connected=false;return;}path+=(connected?' L':' M')+x(row.time)+','+y(row.value);connected=true;});
  const bands:string[]=[];let section:typeof timed=[];
  const flush=()=>{if(section.length>1)bands.push(section.map(row=>x(row.time)+','+y(row.band!.high)).join(' ')+' '+section.slice().reverse().map(row=>x(row.time)+','+y(row.band!.low)).join(' '));section=[];};
  timed.forEach(row=>{if(row.band)section.push(row);else flush();});flush();
  return <svg viewBox="0 0 180 52" role="img" aria-label={label}>{bands.map((points,index)=><polygon key={index} points={points} fill="currentColor" opacity="0.1"/>)}<path d={path} fill="none" stroke="currentColor" strokeWidth="2"/>{timed.map((row,index)=>row.value===null?null:<circle key={index} cx={x(row.time)} cy={y(row.value)} r="3"><title>{row.at.slice(0,10)} · {row.value}</title></circle>)}</svg>;
}
