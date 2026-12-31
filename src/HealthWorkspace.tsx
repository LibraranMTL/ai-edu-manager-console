import React,{useEffect,useRef,useState} from 'react';
import {useHostUiLocale} from './host-ui-locale';
import './health-records.css';
import indicators from '../shared/health-indicators.json';
import {MarkdownView} from './MarkdownView';
type Translate=(zh:string,en:string)=>string;
export function indicatorName(key:string,t:Translate){
  const row=(indicators as Record<string,string[]>)[key];
  return row?t(row[0],row[1]):key;
}
type Pair={date:string;topic:string;source:string;healthQuote:string;learningQuote:string};
type ReadingSource={line?:number;column?:number;continued?:boolean;confidence?:string;page:number;method:string;quote:string;reference?:string;rawUnit:string;rawValue:string};
type ReferenceInterval={text:string;low?:number;high?:number;unit?:string;origin?:string};
type AnnualItem={sourceId:string;sourceTitle:string;sourcePath:string;signature?:string;status:string;legacy:boolean;section:string;context:string;text:string;years:string[];comparison:boolean;sourceUncertain?:boolean};
type AnnualReview={years:string[];items:AnnualItem[];sourceCount:number};
type IssueResolution={type:string;key:string;name:string;op?:string;value:number;unit:string;source:string;sha256:string;references?:ReferenceInterval[]};
type Job={batches?:{done:number;total:number};id:string;kind:string;status:string;attempt:number;reason:string;due:number};
type Evidence={source:string;date:string;topic:string;text:string;confidence:string};
export type Processing={
  records:{source:string;date:string;locations?:Record<string,ReadingSource>;
    issues?:{key?:string;page?:number;reason:string;quote?:string;resolution?:IssueResolution}[]}[];
  semantic?:{model:string;evidence:Evidence[];coverage?:{available:number;selected:number;omitted:number;batches:number;undated:number;possiblyClipped:number;summaryClipped:boolean;extraPairs:number}};jobs?:Job[]
};
export function HealthProcessing({data,read}:{data:Processing;read:(offset:number)=>Promise<Processing['records']>}){
  const [offset,setOffset]=useState(0),[rows,setRows]=useState<Processing['records']>([]);
  const [pending,setPending]=useState(false),[failed,setFailed]=useState(false);
  const request=useRef(0);
  async function load(start:number){
    const n=++request.current;
    setFailed(false);setPending(true);
    try{
      const page=await read(start);
      if(request.current===n){setRows(page);setOffset(start)}
    }catch{if(request.current===n){setRows([]);setFailed(true)}}
    finally{if(request.current===n)setPending(false)}
  }
  useEffect(()=>()=>{request.current++},[]);
  const t=useText();
  const coverage=data.semantic?.coverage;
  const text:Record<string,string>={
    evidence:t('资料补充完成','Evidence received'),publish:t('知识与报告更新','Knowledge and reports'),semantic:t('本机语义分析','Local language model'),ocr:t('页面识别补偿','Page recovery'),
    next_batch:t('已保存进度，等待下一批','Progress saved. Next batch queued'),ambiguous_columns:t('列对应关系不清','Ambiguous columns'),
    multiple_events:t('同日事件无法唯一定位','Ambiguous events on one date'),oversize_row:t('单行过长','Row too long'),direct:t('原文','Direct'),structured:t('表格','Table'),limited:t('识别受限','Limited'),
    embedded:t('文字层','Text layer'),text:t('文本','Text'),ocr_failed:t('页面未识别','Page unreadable'),
    missing_unit:t('缺少单位','Missing unit'),unsupported_unit:t('单位无法确认','Unverified unit'),
    ambiguous_value:t('读数无法确认','Ambiguous result'),multiple_values:t('同项多值','Multiple readings'),specimen_mismatch:t('标本类型不匹配','Specimen mismatch'),
    date_unresolved:t('日期不明','Uncertain date'),queued:t('排队中','Queued'),running:t('运行中','Running'),
    cancelled:t('已停止','Stopped'),succeeded:t('已完成','Complete'),sent:t('等待模型返回','Awaiting response'),
    stopped:t('已暂停','Paused'),paused:t('等待恢复','Paused'),blocked:t('暂不可处理','Blocked'),
    failed:t('失败','Failed'),deferred:t('已延后','Deferred'),retry_scheduled:t('等待重试','Retry scheduled'),
    scope_changed:t('资料范围已变','Sources changed'),unknown:t('执行结果未知','Outcome unknown'),
    delivery_unknown:t('尚无可靠回执，已停止重发','Delivery unknown. No automatic resend.'),
    invalid_result:t('模型结果未通过来源检查','Model response could not be verified'),
    retry_stopped:t('重试已停止，原件保留','Retries stopped. Original retained.'),
    local_model_required:t('等待本机 Ollama 模型，未发送至外部服务','Waiting for local Ollama. No external request.'),
    sleep:t('睡眠','Sleep'),activity:t('活动','Activities'),nutrition:t('饮食','Nutrition'),learning:t('学习','Learning'),
    measurement:t('测量','Measurements'),other:t('其他','Other')
  };
  return <>
    <details onToggle={event=>{if(event.currentTarget.open&&data.records.length&&!rows.length)void load(0)}}><summary>{t('逐项提取与原文','Readings and source excerpts')} · {data.records.length}</summary>
      {pending&&<p role="status">{t('正在核对来源…','Checking sources…')}</p>}
      {failed&&<p role="alert">{t('证据版本已变化或原件不可读，请刷新。','Evidence changed or source unavailable. Refresh the view.')}</p>}
      {data.records.length>25&&<div className="actions">
        <button type="button" disabled={pending||!offset} onClick={()=>void load(offset-25)}>{t('上一页','Previous')}</button>
        <span>{offset/25+1} / {Math.ceil(data.records.length/25)}</span>
        <button type="button" disabled={pending||offset+25>=data.records.length} onClick={()=>void load(offset+25)}>{t('下一页','Next')}</button>
      </div>}
      {rows.map(row=><div key={row.source} className="hw-audit">
        <b>{row.date||'—'} · {row.source.slice(0,12)}</b>
        {Object.entries(row.locations||{}).map(([key,loc])=><p key={key}>
          <strong>{indicatorName(key,t)}</strong>　{loc.page?'P.'+loc.page:'—'} · {loc.method==='ocr'?'OCR':text[loc.method]||loc.method}
          {loc.line&&<> · {t('行','Row')} {loc.line}</>}{loc.column&&<> · {t('列','Column')} {loc.column}</>}
          {loc.continued&&<> · {t('跨页续表','Continued table')}</>}{loc.confidence&&<> · {text[loc.confidence]}</>}
          {loc.reference&&<> · {t('原文参考区间','Reported interval')} {loc.reference} {loc.rawUnit}</>}
          <br/>{loc.quote}</p>)}
        {row.issues?.map((v,i)=><p key={i}><b className={v.resolution?'hw-evidence-resolved':'hw-evidence-pending'}>{v.resolution?.type==='historical_covered'?t('历史指标已纳入','Historical reading included'):v.resolution?.type==='historical_unit_unprinted'?t('原报告读数已关联','Reported reading linked'):v.resolution?.type==='specimen_reclassified'?t('已纠正标本分类','Specimen corrected'):t('未纳入','Excluded')}</b> · {v.resolution?indicatorName(v.resolution.key,t):v.key&&indicatorName(v.key,t)} {v.page?'P.'+v.page:''} · {v.resolution?t('原识别状态保留','Original extraction status retained'):text[v.reason]||v.reason}<br/>{v.resolution&&<>{v.resolution.op||''}{v.resolution.value} {v.resolution.unit||t('历史记录未标单位','Unit not recorded')} {v.resolution.references?.map((r,j)=><span key={j}> · {t('参考','Reference')} {r.text}</span>)}<br/>{t('来源：已关联历史原件','Source: linked historical original')} · {v.resolution.sha256.slice(0,12)}<br/></>}{v.quote}</p>)}
      </div>)}
    </details>
    <details open={!!data.semantic?.evidence.length}><summary>{t('本机语义分析','Local semantic analysis')} · {data.semantic?.evidence.length||0}</summary>
      {data.semantic&&<small>{data.semantic.model} · {t('摘录保留原文，测量项按统一单位显示。主题标签仅供检索。','Notes retain the original wording. Measurements use standardized units. Topic labels are for search only.')}</small>}
      {coverage&&<p>{t('选中片段','Selected excerpts')} {coverage.selected} / {coverage.available} · {coverage.batches} {t('批','batches')}
        {' · '}{t('未选中','Unselected')} {coverage.omitted} · {t('无日期记录','Undated records')} {coverage.undated}
        {!!coverage.possiblyClipped&&<> · {t('部分记录达到摘录上限','Some records reached the excerpt limit')}</>}
        {coverage.summaryClipped&&<> · {t('仅引用学情摘要前 2400 字符','First 2,400 characters of the learning summary only')}</>}
        {!!coverage.extraPairs&&<> · {t('未展示的关联','Additional pairs')} {coverage.extraPairs}</>}</p>}
      {data.semantic?.evidence.map((e,i)=><p key={i}><b>{text[e.topic]||e.topic}</b>　{e.date} · {e.source.slice(0,10)}<br/>{e.text}</p>)}
      {!data.semantic&&<p>{text[data.jobs?.find(j=>j.kind==='semantic')?.reason||'']||t('暂无已核验结果。','No verified result yet.')}</p>}
    </details>
    <details><summary>{t('处理任务与自动补偿','Processing and recovery')} · {data.jobs?.length||0}</summary>
      {data.jobs?.map(j=><p key={j.id}><b>{text[j.kind]}</b> · {text[j.status]||j.status} · {t('执行次数','Attempts')} {j.attempt}
        {j.batches&&<> · {t('已完成批次','Batches complete')} {j.batches.done}/{j.batches.total}</>}
        {j.reason&&<> · {text[j.reason]||j.reason}</>}
        {['queued','deferred'].includes(j.status)&&<> · {t('下次检查','Next check')} {new Date(j.due).toLocaleString()}</>}</p>)}
    </details>
  </>;
}

export type HealthBridge=(id:string,action:string,body?:Record<string,unknown>)=>Promise<string>;
export type WatchHealth=(listener:(id:string,revision:string)=>void)=>()=>void;
type Reading={value:number;unit:string;sources?:string[]};
type Point=Reading&{date:string;sources:string[];origin?:string};
type Trend={latest:Point;points:Point[];delta:number|null};
type Trends=Record<string,Trend>;
type HistoricalSeries={id:string;name:string;unit:string;key?:string;archive:string;sourceSha256:string;points:{date:string;value:number|null;op?:string;flag?:string;referenceStatus?:'low'|'high'|'within'|'unknown';valid:boolean;origin?:string;conflict?:boolean;eligible?:boolean;references?:ReferenceInterval[];links:{name:string;receipt?:string;sha256?:string}[]}[]};
type Page={signature:string;id:string;title:string;topic:string;status:string;sources:string[];legacy?:boolean;derived?:boolean;authorized?:boolean;path?:string;date?:string|null;versionConflict?:boolean;duplicate?:boolean;
  overlayOf?:string;writeback?:{id:string;signature:string;status:string;dates:string[];count:number}};
type WikiReference={source:string;date:string;sha256:string;path:string;
  locations?:Record<string,{page?:number;line?:number;column?:number;confidence?:string}>;
  notes?:{label:string;page?:number;line?:number;offset:number}[];receipt?:string;pageId?:string};
type Detail={signature?:string;title:string;id:string;status:string;body:string;sources:WikiReference[];legacy?:boolean;derived?:boolean;authorized?:boolean;path?:string;updated?:string;related?:{id:string;title:string}[];writeback?:Detail&{updateDates:string[]}};
type Quality={conflicts:number;partial:number;undated:number;repairs:number;unmapped:number;missingUnit:number;historicalResolved?:number;unitUnprinted?:number;missingLocation:number;
  missingReference:number;rebuilt:number;reused:number;retired:number;stale:number;orphans:number;duplicates:number;brokenLinks:number;protected:number;unsafe:number};
type Receipt={operationId:string;at:string;action:string;result:string;pages:string[];version:string;quality:Quality};
export type Wiki={annualReviews?:AnnualReview;revision:string;version:string;topics:string[];pages:Page[];trends:Trends;quality:Quality;receipts:Receipt[];
  legacyPages?:Page[];legacyDocuments?:Page[];legacyQuality?:{pages:number;current:number;needsReview:number;unresolvedLinks:number;conflicts:number;versionConflicts:number;writebacks?:number};legacyUnavailable?:boolean};
type Growth={assessment?:{revision:string;deduplicated:number;scores:{sources:{domain:string;id:string;source:string}[];dimensionId:string;level:number|null;status:string;groups:number;spanDays:number}[];
  objectives:{id:string;total:number|null;band?:{low:number;high:number}}[];ambiguousGroups:number};studentId:string;revision:string|null;rows:{date:string;source:string;months:number;fields:Record<string,Reading>;
  observations:{excerpt:string;dimensions:string[];reason:string}[]}[]};
const words:Record<string,string>={
  Profile:'个人档案',Visits:'检查与就诊',Summaries:'原件摘要',Indicators:'指标',Conditions:'症状与发现',
  Interventions:'措施记录',Synthesis:'多来源综合',Queries:'已保存的查询',current:'有效',conflicted:'同日冲突','needs-review':'证据不完整',draft:'草稿',stale:'已过时'
};
function useText(){
  const english=useHostUiLocale().startsWith('en');
  return (zh:string,en:string)=>english?en:zh;
}
async function read(api:HealthBridge,id:string,action:string,input?:Record<string,unknown>){
  const payload=JSON.parse(await api(id,action,input));
  if(!payload.ok)throw Error(payload.message);
  return payload.data;
}
function TrendsView({trends,onSource}:{trends:Trends;onSource?:(source:string)=>void}){
  const t=useText();
  return <div className="hw-trends">{Object.entries(trends).map(([key,{latest,points,delta}])=>{
    const values=points.map(p=>p.value),min=Math.min(...values),max=Math.max(...values);
    const first=Date.parse(points[0].date),span=Date.parse(latest.date)-first;
    const xy=points.map(p=>({x:4+(span?152*(Date.parse(p.date)-first)/span:76),y:max===min?22:38-32*(p.value-min)/(max-min)}));
    const name=indicatorName(key,t);
    return <article key={key}><span>{name} · {latest.date}</span>
      <div><strong>{latest.value} <small>{latest.unit}</small></strong>
      {points.length>1&&<svg viewBox="0 0 160 44" role="img" aria-label={name+' '+points.map(p=>p.date+' '+p.value).join(', ')}>
        <polyline points={xy.map(p=>p.x+','+p.y).join(' ')} fill="none" stroke="currentColor" strokeWidth="2"/>
        {xy.map((p,i)=><circle key={i} cx={p.x} cy={p.y} r="3" fill={points[i].origin==='legacy'?'#365ca6':points[i].origin?'#09665b':'currentColor'}><title>{points[i].date+' · '+points[i].value+' '+latest.unit}</title></circle>)}
      </svg>}</div>
      <small>{delta===null?t('仅一个有效测量日','One measurement day'):t('较 ','Since ')+points[points.length-2].date+'　'+(delta>0?'+':'')+delta+' '+latest.unit}</small>
      <details><summary>{t('各次读数与来源','Measurements and sources')}</summary>
        {points.map(point=><div key={point.date}><small>{point.date} · {point.value} {point.unit}</small>{point.sources.map(source=>onSource?
          <button key={source} type="button" className="secondary compact" onClick={()=>onSource(source)}>{t('查看原件','View original')} · {source.slice(0,10)}</button>:
          <small key={source}> · {source.slice(0,10)}</small>)}</div>)}
      </details>
    </article>;
  })}</div>;
}
function HistoricalTrendView({series,onSource}:{series:HistoricalSeries[];onSource?:(source:string)=>void}){
  const t=useText();
  const [choice,select]=useState(series[0]?.id||'');
  const [byDate,setByDate]=useState(false),[selectedDate,setSelectedDate]=useState('');
  const dates=[...new Set(series.flatMap(s=>s.points.map(p=>p.date).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d))))].sort().reverse();
  const day=dates.includes(selectedDate)?selectedDate:dates[0];
  const datedSeries=series.filter(s=>s.points.some(p=>p.date===day));
  const selector=<div className="hd-actions"><button type="button" aria-pressed={!byDate} onClick={()=>setByDate(false)}>{t('按指标','By measurement')}</button><button type="button" aria-pressed={byDate} onClick={()=>setByDate(true)}>{t('按检查日期','By exam date')}</button></div>;

  const current=series.find(s=>s.id===choice)||series[0];
  if(!current)return <p>{t('没有可显示的历史趋势数据。','No historical trend data is available.')}</p>;
  if(byDate)return <div className="hw-audit"><div className="health-head"><h4>{t('检查日期与指标','Exam date and measurements')}</h4>{selector}</div>
    <label>{t('选择检查日期','Choose exam date')}<select value={day||''} onChange={e=>setSelectedDate(e.target.value)}>{dates.map(d=><option key={d}>{d}</option>)}</select></label>
    {!day&&<p>{t('暂无明确检查日期。','No dated examinations.')}</p>}
    {datedSeries.map(s=><article key={s.id} className="hw-entry"><button type="button" onClick={()=>{select(s.id);setByDate(false)}}>{s.key?indicatorName(s.key,t):s.name} →</button>
      {s.points.filter(p=>p.date===day).map((p,i)=><div key={i}><strong className={p.referenceStatus==='low'||p.referenceStatus==='high'?'hw-out-of-range':undefined}>{p.op||''}{p.value??'—'} {s.unit}</strong> · {p.conflict?t('同日冲突','Same-day conflict'):!p.eligible?t('仅供追溯','Reference only'):p.origin==='legacy'?t('历史消化','Historical derived'):t('原件提取','Original extraction')}
        <small>{p.references?.map(r=>r.text).join(' / ')}</small>{p.links.map((l,j)=>l.receipt&&onSource?<button key={j} type="button" className="secondary compact" onClick={()=>onSource(l.receipt!)}>{l.name} · {t('查看原件','View original')}</button>:<small key={j}>{l.name}</small>)}</div>)}
    </article>)}</div>;
  const points=current.points.filter(p=>p.valid&&p.eligible!==false&&!p.op&&p.value!==null).sort((a,b)=>a.date.localeCompare(b.date));
  const distinct=points.length===new Set(points.map(p=>p.date)).size;
  const values=points.map(p=>({date:p.date,value:p.value!,unit:current.unit,sources:[] as string[],origin:p.origin,referenceStatus:p.referenceStatus,references:p.references||[]}));
  const bounds=values.map(p=>{
    const refs=p.references||[];
    const pairs=refs.filter(r=>r.low!==undefined&&r.high!==undefined&&r.unit===current.unit);
    const unique=new Map(pairs.map(r=>[JSON.stringify([r.low,r.high]),r]));
    return refs.length&&pairs.length===refs.length&&unique.size===1?[...unique.values()][0]:undefined;
  });
  const sameBounds=!!current.unit&&bounds.length>0&&bounds.every(r=>r&&r.low===bounds[0]?.low&&r.high===bounds[0]?.high);
  const shownBounds=current.unit?bounds.flatMap(r=>r&&r.low!==undefined&&r.high!==undefined?[r.low,r.high]:[]):[];
  const name=current.key?indicatorName(current.key,t):current.name;
  const low=values.length?Math.min(...values.map(p=>p.value),...shownBounds):0,high=values.length?Math.max(...values.map(p=>p.value),...shownBounds):0;
  const first=values[0],last=values.at(-1),span=first&&last?Date.parse(last.date)-Date.parse(first.date):0;
  const x=(date:string)=>60+(span?550*(Date.parse(date)-Date.parse(first.date))/span:275);
  const y=(value:number)=>high===low?94:150-115*(value-low)/(high-low);
  return <div className="hw-audit">
    <div className="health-head"><h4>{t('历史与新增指标趋势','Historical and new measurement trends')}</h4>{selector}</div>
    <p>{t('兼容单位的同类指标自动合并。历史消化读数与原件提取读数标明来源；同日冲突保留各读数并排除曲线。','Compatible readings are merged. Imported derived and original readings are identified; same-day conflicts remain in the list and are excluded from the curve.')}</p>
    <label>{t('选择指标','Select measurement')} <select value={current.id} onChange={e=>select(e.target.value)}>{series.map(s=><option key={s.id} value={s.id}>{s.key?indicatorName(s.key,t):s.name} · {s.points.length}</option>)}</select></label>
    {distinct&&first&&last?<div className="hw-integrated-chart"><div className="health-head"><strong>{name} · {last.value} {last.unit}</strong><small>{last.date} · {values.length} {t('次读数','readings')}</small></div>
      <svg viewBox="0 0 640 186" role="img" aria-label={name+' '+values.map(p=>p.date+' '+p.value).join(', ')}>
        {[...new Set([low,high])].map(v=><g key={v}><path d={`M60 ${y(v)}H610`} stroke="#90a9ba" strokeDasharray="4 4"/><text x="54" y={y(v)+4} textAnchor="end" fontSize="11" fill="currentColor">{v}</text></g>)}
        {sameBounds&&bounds[0]?.low!==undefined&&bounds[0]?.high!==undefined&&<rect x="60" width="550" y={y(bounds[0].high)} height={Math.max(1,y(bounds[0].low)-y(bounds[0].high))} fill="#81c6a9" opacity=".28"><title>{t('各报告一致的参考区间','Consistent reported interval')} {bounds[0].low}–{bounds[0].high} {current.unit}</title></rect>}
        {!sameBounds&&current.unit&&bounds.map((r,i)=>r&&r.low!==undefined&&r.high!==undefined?<g key={values[i].date}><line x1={x(values[i].date)} x2={x(values[i].date)} y1={y(r.high)} y2={y(r.low)} stroke="#438b70" strokeWidth="5" opacity=".45"/><title>{t('本次报告参考区间','Interval on this report')} {r.low}–{r.high} {current.unit}</title></g>:null)}
        {!current.points.some(p=>p.op||p.conflict)&&<polyline points={values.map(p=>x(p.date)+','+y(p.value)).join(' ')} stroke="#6485a4"  fill="none" strokeWidth="2"/>}
        {values.map(p=><circle key={p.date} cx={x(p.date)} cy={y(p.value)} r="5" fill={p.referenceStatus==='high'||p.referenceStatus==='low'?'#c62828':p.origin==='legacy'?'#365ca6':'#09665b'}><title>{p.date} · {p.value} {p.unit}{p.referenceStatus==='high'?' · '+t('高于本次参考区间','Above reported interval'):p.referenceStatus==='low'?' · '+t('低于本次参考区间','Below reported interval'):''}</title></circle>)}
        <text x="60" y="178" fontSize="12" fill="currentColor">{first.date}</text><text x="610" y="178" textAnchor="end" fontSize="12" fill="currentColor">{last.date}</text>
      </svg>{shownBounds.length>0&&<small>{sameBounds?t('浅绿色区域为各次报告一致的参考区间。','The green band shows a consistent reported reference interval.'):t('绿色竖线为对应日期报告的参考区间，条件性区间见读数原文。','Green markers show each report’s interval; conditional intervals appear in the source details.')}</small>}<small><span className="hw-legend legacy"/> {t('历史消化读数','Historical derived')}　<span className="hw-legend original"/> {t('原件提取或两者一致','Original or matched both')}　<span className="hw-legend out-of-range"/> {t('超出本次报告参考区间','Outside reported interval')}</small></div>:<p>{t('暂没有可绘图的有效日期读数。','No eligible dated readings to plot.')}</p>}
    {current.points.map((p,i)=><div className="hw-entry" key={i}><b>{p.date||t('日期未核实','Date unverified')}</b> <strong className={p.referenceStatus==='low'||p.referenceStatus==='high'?'hw-out-of-range':undefined}>{p.op||''}{p.value??'—'}</strong> {current.unit||t('单位未记录','Unit not recorded')}
      <small>{p.origin==='original'?t('原件提取','Original extraction'):p.origin==='both'?t('历史与原件','Historical and original'):t('历史消化','Historical derived')}{p.conflict?' · '+t('同日冲突','Same-day conflict'):''}{p.origin!=='original'&&p.eligible===false?' · '+t('仅供追溯','Reference only'):''}</small>
      {!!p.references?.length&&<small>{t('报告参考区间','Reported reference interval')} · {p.references.map(ref=>ref.text).join(' / ')} {p.references.some(ref=>ref.low===undefined||ref.high===undefined)&&t(' · 原文条件保留',' · Original conditions retained')}</small>}
      {p.links.map((link,j)=>link.receipt&&onSource?<button className="secondary compact" type="button" key={j} onClick={()=>onSource(link.receipt!)}>{link.name} · {t('查看原件','View original')}</button>:<small key={j}>{link.name} · {t('来源未建立链接','Source link unavailable')}</small>)}
    </div>)}
    {current.sourceSha256&&<small>{t('旧数据集指纹','Historical dataset fingerprint')} · {current.sourceSha256.slice(0,16)}</small>}
  </div>;
}
export function Alignment({value:a}:{value:{period?:{start:string;end:string};matched:string[];first:string;last:string;status:string;trends:Trends;pairs?:Pair[]}}){
  const t=useText();
  const note:Record<string,string>={
    unknown_period:t('学情报告缺少起止日期。保留两类记录，暂不比较同期变化。','No learning period is specified. The records are shown separately.'),
    separate_periods:t('两类记录没有重叠的日期，不能作同期比较。','No health records fall within the learning period.'),
    single_point:t('同期可比测量不足两次，暂不计算变化。','There are fewer than two comparable measurements in this period.'),
    comparable:t('以下变化仅描述同期记录，无法据此判断学习表现变化的原因。','These measurements cover the same period. They do not explain changes in learning performance.')
  };
  return <div className="hw-align"><b>{t('学业与健康时间对照','Learning and health timeline')}</b>
    <p>{t('健康记录','Health records')}　{a.first} — {a.last}</p>
    {a.period&&<p>{t('学情周期','Learning period')}　{a.period.start} — {a.period.end} · {a.matched.length} {t('个测量日','measurement days')}</p>}
    <p>{note[a.status]}</p><TrendsView trends={a.trends}/>
    {!!a.pairs?.length&&<><b>{t('同期主题线索 · 仅供对照','Same-period excerpts for comparison')}</b>
      {a.pairs.map((pair,i)=><div className="hw-audit" key={i}>
        <small>{pair.date} · {pair.source.slice(0,12)}</small>
        <p>{t('活动与健康','Health')}　{pair.healthQuote}</p><p>{t('学情','Learning')}　{pair.learningQuote}</p>
      </div>)}</>}
    </div>;
}
export function PreschoolHealth({api,watch,id,objective,baselineVersion,birthDate}:{baselineVersion:string;birthDate?:string;api:HealthBridge;watch?:WatchHealth;id:string;objective?:string}){
  const t=useText();
  const [data,setData]=useState<Growth>(),[failed,setFailed]=useState(false);
  useEffect(()=>{
    let version=0,active=true;
    async function update(){
      const local=++version;setData(undefined);setFailed(false);
      try{
        const r=await read(api,id,'preschool');
        if(active&&local===version&&r.studentId===id){setData(r);setFailed(false)}
      }catch{if(active&&local===version){setFailed(true);setData(undefined)}}
    }
    void update();
    const off=watch?.(sid=>{if(sid===id)void update()});
    return ()=>{active=false;off?.()};
  },[id,api,watch,baselineVersion,birthDate]);
  if(failed)return <p role="status">{t('健康来源暂不可用，未引用旧记录。','Health sources unavailable. Old records are hidden.')}</p>;
  if(!data||data.studentId!==id||!data.rows.length)return null;
  const rows=data.rows.map(r=>({...r,observations:r.observations.filter(o=>!objective||o.dimensions.some(d=>d.replace(/[a-z]+$/,'')===objective))}))
    .filter(r=>!objective||r.observations.length);
  if(!rows.length)return null;
  return <section className="pg-panel hw-growth"><header><h3>{objective?t('健康档案中的活动证据','Activity evidence from health records'):t('学前体格与活动记录','Preschool measurements and activities')}</h3>
    <small>{t('证据版本','Revision')} {data.revision?.slice(0,10)}</small></header>
    <p>{t('按记录日月龄匹配。体格测量和原文观察不直接改变发育评分。','Matched by age on the observation date. Measurements and notes do not directly affect developmental scores.')}</p>
    {data.assessment&&<small>{t('联合版本','Combined revision')} {data.assessment.revision.slice(0,10)} · {t('合并重复记录','Duplicates combined')} {data.assessment.deduplicated} · {t('冲突组','Conflicting groups')} {data.assessment.ambiguousGroups}</small>}
    {data.assessment?.scores.some(x=>!objective||x.dimensionId.startsWith(objective))&&<div className="hw-audit">
      <b>{t('联合评估 · 本机专用','Combined assessment · host only')}</b>
      <p>{t('按近 90 天独立活动分组。至少两组相隔 7 天且通过既有量表校验才显示级别。','Uses independent activities over 90 days. Levels require two groups at least seven days apart and a valid rubric check.')}</p>
      {data.assessment.scores.filter(x=>!objective||x.dimensionId.startsWith(objective)).map(x=><p key={x.dimensionId}>
        <b>{x.dimensionId}</b>　{x.level===null?(x.status==='conflict'?t('证据冲突','Evidence conflict'):t('继续积累','More evidence needed')):t('级别 ','Level ')+x.level}
        {' · '}{x.groups} {t('组','groups')} · {x.spanDays} {t('天','days')}
        {x.sources.map(s=><small key={s.id}> · {s.domain==='health'?t('健康','Health'):t('教育','Education')} {s.source.slice(0,10)}</small>)}</p>)}
      {data.assessment.objectives.filter(x=>!objective||x.id===objective).map(x=><p key={x.id}>{t('目标','Objective')} {x.id} · {t('联合总分','Combined total')} {x.total??'—'}
        {x.band&&<> · {t('年龄期望','Expected band')} {x.band.low}–{x.band.high}</>}</p>)}
    </div>}
    {rows.map(r=><div className="hw-entry" key={r.source}>
      <b>{r.date}</b> · {r.months} {t('月龄','months')} · {r.source.slice(0,10)}
      {!objective&&Object.entries(r.fields).map(([k,f])=><span key={k}>{indicatorName(k,t)} {f.value} {f.unit}{f.sources&&f.sources.length>1&&<> · {f.sources.length} {t('来源','sources')}</>}</span>)}
      {r.observations.map((o,i)=><p key={i}>{o.dimensions.join(' / ')}　{o.excerpt} · {o.reason==='anchored'?t('已匹配量表锚点','Rubric anchor matched'):o.reason==='missing_group'?t('缺活动编号，仅展示','Missing activity ID. Evidence only.'):t('仅展示证据','Evidence only')}</p>)}
    </div>)}
  </section>;
}
export function HealthWorkspace({api,id,wiki,update,onSource,mode='overview',source,relatedSources=[]}:{api:HealthBridge;id:string;wiki:Wiki;update:(patch:Partial<Wiki>)=>void;onSource?:(source:string)=>void;mode?:'overview'|'summary'|'maintenance';source?:string;relatedSources?:string[]}){
  const t=useText();
  const [tab,setTab]=useState(mode==='overview'?'overview':mode==='summary'?'Summaries':'quality'),[topic,setTopic]=useState('Summaries'),[page,setPage]=useState<Detail>();
  const [year,setYear]=useState('');
  const [input,setInput]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  const [legacy,setLegacy]=useState<{archives:number;items:{id:string;path:string;excerpt:string;pageId?:string;writeback?:boolean}[];truncated:boolean}>();
  const [legacyCoverage,setLegacyCoverage]=useState<{datasets:number;points:number;matched:number;unsupported:number;unverified:number;invalid:number;unitUnverified?:number;contextRequired?:number}>();
  const [historicalTrends,setHistoricalTrends]=useState<HistoricalSeries[]>();
  const seq=useRef(0);
  const detailDialog=useRef<HTMLDialogElement>(null);
  const detailTrigger=useRef<HTMLElement|null>(null);
  const [from,setFrom]=useState(''),[to,setTo]=useState('');
  const language=useHostUiLocale().startsWith('en')?'en':'zh';
  const legacyPages=wiki.legacyPages||[],legacyDocuments=wiki.legacyDocuments||[];
  const allPages=[...wiki.pages.filter(p=>!p.overlayOf),...legacyPages];
  useEffect(()=>()=>{seq.current++},[id,wiki.revision]);
  useEffect(()=>{
    let active=true;
    setHistoricalTrends(undefined);setLegacyCoverage(undefined);
    if(mode!=='overview')return;
    void read(api,id,'legacyCoverage').then(value=>{if(active)setLegacyCoverage(value)}).catch(()=>{if(active)setLegacyCoverage(undefined)});
    void read(api,id,'integratedTrends').then(value=>{if(active)setHistoricalTrends(value)}).catch(()=>{if(active)setHistoricalTrends(undefined)});
    return ()=>{active=false};
  },[api,id,wiki.revision,mode]);
  useEffect(()=>{
    if(page?.id&&![...wiki.pages,...legacyPages,...legacyDocuments].some(p=>p.id===page.id&&p.signature===page.signature&&p.writeback?.signature===page.writeback?.signature))setPage(undefined);
  },[wiki.pages,wiki.legacyPages,wiki.legacyDocuments,page]);
  useEffect(()=>{
    const dialog=detailDialog.current;
    if(page&&dialog&&!dialog.open)dialog.showModal();
    return ()=>{if(dialog?.open)dialog.close()};
  },[page]);
  const choose=(key:string)=>{seq.current++;setPage(undefined);setLegacy(undefined);setMessage('');setBusy(false);setYear('');setTab(key)};
  const closeDetail=()=>{setPage(undefined);requestAnimationFrame(()=>{if(detailTrigger.current?.isConnected)detailTrigger.current.focus()})};
  async function show(key?:string){
    if(!page)detailTrigger.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
    const token=++seq.current;
    setMessage('');setBusy(true);setPage(undefined);
    try{
      if(!key){
        if((!!from!==!!to)||(from&&to&&from>to)){
          setMessage(t('请同时选择起止日期，并检查日期顺序。','Choose both dates in chronological order.'));return;
        }
        const text=(from?from+' — '+to+' ':'')+input;
        const old=await read(api,id,'legacySearch',{query:input.trim().slice(0,120)}).catch(()=>undefined);
        if(seq.current!==token)return;
        if(old&&from)old.items=old.items.filter((x:{pageId?:string})=>legacyPages.some(p=>p.id===x.pageId&&p.date&&p.date>=from&&p.date<=to));
        setLegacy(old);
        const wikiFirst=!!old?.items.some((x:{pageId?:string})=>legacyPages.some(p=>p.id===x.pageId&&p.status==='current'&&p.authorized));
        const answer=await read(api,id,'query',{text,revision:wiki.revision,wikiFirst});
        if(seq.current!==token)return;
        const scan=answer.scan;
        const note=scan?t('已限量回查原件','Limited original lookup')+' · '+scan.files+' '+t('份','files')+
          (scan.limited?t('，未覆盖全部资料。',' · Some files were outside the limits.'):''):'';
        if(!answer.found){
          if(old?.items.length){setMessage(t('已找到历史 Wiki 页面，点击查看完整知识及原件来源。','Matching historical Wiki pages are available. Open a page to inspect its knowledge and original links.'));return}
          const reason=answer.reason==='unsupported'?t('请使用明确的指标、记录类型和日期。','Enter a measurement or record type and an explicit date.'):
            answer.reason==='too_many'?t('单日匹配超过 20 条，请缩小查询范围。','More than 20 matches on one day. Narrow the query.'):
            t('当前范围内证据不足，未保存答案。','Insufficient evidence in this scope. No answer was saved.');
          setMessage([reason,note].filter(Boolean).join(' '));return;
        }
        const c=answer.coverage;
        const summary=scan?t('仅展示原文线索，未写入档案。','Source excerpts only. Records unchanged.'):
          answer.reused?t('已复用当前版本的查询页。','Reused the current query page.'):t('已保存至查询专题。','Saved in Queries.');
        setMessage([summary,t('展示记录','Records shown')+' '+c.shown+' / '+c.total,
          c.missing.length?t('未命中 ','No match for ')+c.missing.join(t('、',', ')):'',note].filter(Boolean).join(' · '));
        if(answer.update)update(answer.update);
        setPage(answer.detail);return;
      }
      const result=await read(api,id,'wikiPage',{revision:wiki.revision,id:key});
      if(seq.current===token)setPage(result);
    }catch{if(seq.current===token)setMessage(t('来源已变化或无法读取，请刷新。','Sources changed or are unavailable. Refresh to continue.'))}
    finally{if(seq.current===token)setBusy(false)}
  }
  async function locate(target:string){
    try{await read(api,id,'locateHealth',{revision:wiki.revision,target});setMessage('')}
    catch{setMessage(t('文件未生成或版本已变化。','File unavailable or revision changed.'))}
  }
  async function inspectLegacyCoverage(){
    const token=++seq.current;setBusy(true);setMessage('');
    try{const result=await read(api,id,'legacyCoverage');if(seq.current===token)setLegacyCoverage(result)}
    catch{if(seq.current===token)setMessage(t('历史数据核对失败，请检查来源。','Historical data could not be checked.'))}
    finally{if(seq.current===token)setBusy(false)}
  }
  async function openHistoricalTrends(){
    const token=++seq.current;setBusy(true);setMessage('');
    try{const result=await read(api,id,'integratedTrends');if(seq.current===token)setHistoricalTrends(result)}
    catch{if(seq.current===token)setMessage(t('历史趋势暂不可用。','Historical trends unavailable.'))}
    finally{if(seq.current===token)setBusy(false)}
  }
  async function manage(format:'markdown'|'zip'|'review'){
    const token=++seq.current;
    setBusy(true);setMessage('');
    try{
      if(format==='review'){
        const result:Wiki=await read(api,id,'wikiMaintenance',{revision:wiki.revision});
        if(seq.current===token){update(result);setPage(undefined);setMessage(t('检查已完成，处理记录见下方。','Checks complete. See the activity log below.'))}
      }else{
        const result=await read(api,id,'wikiExport',{revision:wiki.revision,version:wiki.version,page:page?.writeback?.id||page?.id,format,language});
        if(seq.current===token&&!result.cancelled)setMessage(t('已导出至 ','Saved to ')+result.output);
      }
    }catch{if(seq.current===token)setMessage(t('操作未完成。请检查资料版本、目录或后台任务状态。','Action incomplete. Check the version, storage and active tasks.'))}
    finally{if(seq.current===token)setBusy(false)}
  }
  const actions:Record<string,string>={ingest:t('更新知识','Update'),refactor:t('修复结构','Repair'),review:t('自动检查','Check'),query:t('保存查询','Save query')};
  const q=wiki.quality;
  const summaryPages=allPages.filter(p=>p.topic==='Summaries'&&(!source||p.sources.some(s=>s===source||relatedSources.includes(s))));
  const topics=mode==='overview'?[
    ['overview',t('指标趋势','Measurement trends')],['Visits',t('就诊时间线','Visit timeline')],
    ['Conditions',t('症状与发现','Symptoms and findings')],['Interventions',t('干预措施','Interventions')],
    ['Queries',t('已保存查询','Saved queries')],['Synthesis',t('年度健康综述','Annual health review')]
  ]:mode==='summary'?[]:[['quality',t('自动质量检查','Quality checks')],['wiki',t('知识目录与日志','Knowledge directories and logs')]];
  const pages=allPages.filter(p=>p.topic===(tab==='wiki'?topic:tab));
  const annual=wiki.annualReviews;
  const years=annual?.years||[];
  const selectedYear=years.includes(year)?year:years[0]||'';
  const sortedPages=[...pages].sort((a,b)=>(b.date||b.title).localeCompare(a.date||a.title));
  const annualItems=annual?.items||[];
  const annualSection=(items:AnnualItem[])=>{
    const groups=new Map<string,AnnualItem[]>();
    for(const item of items){
      const key=[item.sourceId,item.section,item.context].join('|');
      const group=groups.get(key)||[];group.push(item);groups.set(key,group);
    }
    return [...groups.values()].map((group,i)=><article className="hw-audit" key={group[0].sourceId+i}>
      <strong>{group[0].context||group[0].section||group[0].sourceTitle}</strong>
      {group.map((item,n)=><p key={n}>{item.comparison&&<small className="hw-annual-tag">{t('跨年对照','Cross-year comparison')} · {item.years.join(' / ')}　</small>}{item.text}</p>)}
      <small>{group[0].legacy?t('历史 Synthesis','Historical Synthesis'):t('Synthesis 知识页','Synthesis knowledge page')} · {group[0].sourceTitle}{group[0].sourceUncertain?' · '+t('部分来源需核验','Some sources need verification'):''}</small>
      <button type="button" className="secondary compact" onClick={()=>void show(group[0].sourceId)}>{t('查看完整知识页','View full knowledge page')}</button>
    </article>);
  };
  const pageList=(items:Page[])=>items.length?items.map(p=><article className="hw-entry" key={p.id}>
    <button type="button" onClick={()=>void show(p.id)}>{p.date?p.date+' · ':''}{p.title}</button>
    <small>{t(words[p.status]||p.status,p.status)}{p.legacy?' · '+t('历史 Wiki','Historical Wiki'):''}{p.writeback?' · '+t('已回写','Updated'):''}{p.versionConflict?' · '+t('版本冲突','Version conflict'):''}</small>
  </article>):<p>{t('此专题暂无可查阅记录。','No records available for this topic.')}</p>;
  const directTopic=mode==='overview'&&['Visits','Conditions','Interventions','Queries','Synthesis'].includes(tab);
  return <section className={mode==='overview'?'hw-area hw-overview-layout':'hw-area'}>
    {!!topics.length&&<nav aria-label={t('健康知识','Health knowledge')}>{topics.map(([key,title])=><button key={key} type="button" aria-pressed={key===tab} onClick={()=>choose(key)}>{title}</button>)}</nav>}
    <div className="hw-overview-content">
    {mode==='summary'&&<section><h4>{t('原件摘要','Original summaries')}</h4>{pageList(summaryPages)}</section>}
    {directTopic&&<section>
      <h4>{topics.find(([key])=>key===tab)?.[1]}</h4>
      {tab==='Synthesis'?<>
        <p>{t('从 Synthesis 知识页抽取年度记载，保留跨年比较与原页出处。','Annual statements are extracted from Synthesis with cross-year comparisons and source references.')}</p>
        {!!years.length&&<label>{t('年份','Year')}<select value={selectedYear} onChange={e=>setYear(e.target.value)}>{years.map(y=><option key={y}>{y}</option>)}</select></label>}
        {selectedYear?annualSection(annualItems.filter(p=>p.years.includes(selectedYear))):<p>{t('Synthesis 尚无明确年份的记录。','No explicitly dated Synthesis statements yet.')}</p>}
        {!!annualItems.some(p=>!p.years.length)&&<details><summary>{t('未标年份的背景与风险','Undated context and risks')}</summary>{annualSection(annualItems.filter(p=>!p.years.length))}</details>}
        <details><summary>{t('原 Synthesis 知识页','Original Synthesis knowledge pages')}</summary>{pageList(sortedPages.filter(p=>!p.id.startsWith('Synthesis/annual-')))}</details>
      </>:pageList(sortedPages)}
    </section>}
    {tab==='overview'&&<>
      {historicalTrends?.length?<HistoricalTrendView series={historicalTrends} onSource={onSource}/>:Object.keys(wiki.trends).length?<TrendsView trends={wiki.trends} onSource={onSource}/>:<p>{t('暂无可比较的有效读数。','No usable measurements yet.')}</p>}
      <button type="button" className="secondary compact" disabled={busy} onClick={()=>void inspectLegacyCoverage()}>{t('核对历史趋势数据','Check historical trend data')}</button>
      {legacyCoverage&&legacyCoverage.datasets>0&&<p role="status">{t('历史数据集','Historical datasets')} {legacyCoverage.datasets} · {t('历史读数','Historical readings')} {legacyCoverage.points} · {t('与原件提取结果一致','Matched to extracted evidence')} {legacyCoverage.matched} · {t('待核对','Unverified')} {legacyCoverage.unverified} · {t('暂不支持','Unsupported')} {legacyCoverage.unsupported} · {t('格式异常','Invalid')} {legacyCoverage.invalid}<br/>
        {!!(legacyCoverage.unitUnverified||legacyCoverage.contextRequired)&&<>{t('待核对中：单位需核实','Unverified: unit evidence required')} {legacyCoverage.unitUnverified||0} · {t('检测方法或指标定义需核实','Assay or measurement definition required')} {legacyCoverage.contextRequired||0}<br/></>}
        {t('仅统计与已接收原件的系统提取结果在指标、日期、数值及单位上一致的读数；识别仍可能有误。历史数据不会直接写入正式指标。','Counts readings matching extracted evidence by measurement, date, value and unit. Extraction can still be wrong. Historical values are not directly written to official measurements.')}</p>}
      {!!legacyCoverage?.datasets&&<button type="button" className="secondary compact" disabled={busy} onClick={()=>void openHistoricalTrends()}>{t('刷新历史与新增趋势','Refresh integrated trends')}</button>}
    </>}
    {tab==='wiki'&&<>
      <small>raw → wiki → outputs　·　{t('证据','Evidence')} {wiki.revision.slice(0,12)} · Wiki {wiki.version.slice(0,12)}</small>
      <div className="hw-entry">{t('在主机定位','Locate on host')}
        <button type="button" className="secondary" onClick={()=>void locate('agent')}>AGENT.md</button>
        <button type="button" className="secondary" onClick={()=>void locate('index')}>index.md</button>
        <button type="button" className="secondary" onClick={()=>void locate('log')}>log.md</button>
      </div>
      {!!legacyDocuments.length&&<div className="hw-entry">{t('原有 Wiki 结构、日志及其他页面','Imported Wiki structure, log and other pages')}{legacyDocuments.map(p=><button key={p.id} type="button" className="secondary compact" onClick={()=>void show(p.id)}>{p.title}</button>)}</div>}
      {wiki.legacyQuality&&<p role="status">{t('已接入历史知识页','Imported historical pages')} {wiki.legacyQuality.pages} · {t('原状态有效','Source status current')} {wiki.legacyQuality.current} · {t('其他状态','Other statuses')} {wiki.legacyQuality.needsReview} · {t('已增量回写','Incrementally updated')} {wiki.legacyQuality.writebacks||0}</p>}
      {wiki.legacyUnavailable&&<p role="alert">{t('历史知识快照无法通过完整性检查，暂未纳入报告。','Historical snapshot unavailable or failed integrity checks; excluded from reports.')}</p>}
      <div className="hw-entry">
        <button type="button" className="secondary" disabled={busy||!wiki.pages.some(p=>p.topic==='Summaries')} onClick={()=>void manage('zip')}>{t('导出健康三层 ZIP','Export health ZIP')}</button>
        <small>{t('明文包含学生标识、有效原件、知识页、索引日志及已有健康摘要。综合报告另行导出。','Unencrypted. Includes student identity, active originals, Wiki, index, logs and available health summary. Combined report excluded.')}</small>
      </div>
      <div className="hw-browser"><div>{wiki.topics.map(k=><button key={k} type="button" aria-pressed={topic===k}
        onClick={()=>{choose('wiki');setTopic(k)}}>{t(words[k],k)}　{allPages.filter(p=>p.topic===k).length}</button>)}</div>
        <div>{!pages.length&&<p>{t('此专题暂无有效来源。','No active sources for this topic.')}</p>}
        {pages.map(p=><button key={p.id} type="button" aria-pressed={page?.id===p.id} onClick={()=>void show(p.id)}>
          {p.title} <small> · {t(words[p.status]||p.status,p.status==='needs-review'?'Incomplete':p.status)}{p.derived?' · '+t('自动消化','Automatic digest'):p.legacy?' · '+t('历史 Wiki','Historical Wiki'):''}{p.versionConflict?' · '+t('版本冲突','Version conflict'):''}{p.duplicate?' · '+t('重复快照','Duplicate snapshot'):''}{p.writeback?' · '+t('已回写','Updated')+' '+p.writeback.count+' '+t('条','records'):''}</small></button>)}</div>
      </div>
    </>}
    {tab==='Queries'&&<div className="hw-search">
      <label>{t('查找当前学生的记录','Search this student’s records')}
        <input value={input} maxLength={170} placeholder={t('如 身高、用药、2026-10-20 体检','Height, medication, or 2026-10-20 checkup')}
          onChange={e=>{choose('Queries');setInput(e.target.value)}} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();if(input.trim()&&!busy)void show()}}}/></label>
      <button type="button" className="primary" disabled={!input.trim()||busy} onClick={()=>void show()}>{t('查询','Search')}</button>
      {legacy&&legacy.archives>0&&<div><strong>{t('历史 Wiki 匹配页面','Matching historical Wiki pages')}</strong>
        {!legacy.items.length&&<p>{t('未找到匹配的历史文本。','No matching historical text.')}</p>}
        {legacy.items.map(item=><div key={item.id+'/'+item.path}><small>{item.path} · {item.id.slice(0,12)}{item.writeback?' · '+t('增量回写','Incremental update'):''}</small><pre>{item.excerpt}</pre>
          {item.pageId&&[...legacyPages,...legacyDocuments].some(p=>p.id===item.pageId)&&<button type="button" className="secondary compact" onClick={()=>void show(item.pageId)}>{t('查看完整知识页','View full knowledge page')}</button>}</div>)}
        {legacy.truncated&&<small>{t('最多显示 50 条。','Showing at most 50 matches.')}</small>}</div>}
      <div className="hw-dates">
        <label>{t('起始日期','From')}<input type="date" value={from} disabled={busy} onChange={e=>{choose('Queries');setFrom(e.target.value)}}/></label>
        <label>{t('结束日期','Through')}<input type="date" value={to} disabled={busy} onChange={e=>{choose('Queries');setTo(e.target.value)}}/></label>
        <button type="button" disabled={busy} onClick={()=>{choose('Queries');setFrom('');setTo('')}}>{t('不限日期','All dates')}</button>
      </div>
      <small>{t('可同时查多个专题，例如“身高和体重”或“用药和睡眠”。最多显示 20 条，保留完整的同日记录组。','Search multiple topics, such as height and weight or medication and sleep. Up to 20 records, keeping each day together.')}</small>
    </div>}
    {tab==='quality'&&<>
      <div className="hw-entry"><button type="button" className="secondary" disabled={busy} onClick={()=>void manage('review')}>{t('立即检查并自动修复','Check and repair now')}</button>
        <small>{t('自动维护派生页和索引。原件保持不变。','Maintains derived pages and the index. Originals remain unchanged.')}</small>
      </div>
      <div className="hw-trends">{[
        [t('同日冲突字段','Conflicting fields'),q.conflicts],[t('日期不明确','Uncertain dates'),q.undated],
        [t('独立原件提取部分可用','Partial original extraction'),q.partial],[t('无可映射字段','Unmapped records'),q.unmapped],
        [t('单位不明确（待解决）','Unverified units outstanding'),q.missingUnit],[t('已关联旧证据','Historical issues resolved'),q.historicalResolved||0],[t('历史记录未标单位','Historical unit not recorded'),q.unitUnprinted||0],[t('缺少原文定位','Missing locations'),q.missingLocation],
        [t('未提供参考区间','No reference interval'),q.missingReference],[t('发现孤页','Orphan pages found'),q.orphans],
        [t('重复副本','Duplicate copies'),q.duplicates],[t('失效链接或页面','Broken links or pages'),q.brokenLinks],
        [t('保留未处理项','Items kept untouched'),q.protected+q.unsafe]
      ].map(([label,count])=><article key={label}><span>{label}</span><strong>{count}</strong></article>)}</div>
      <p>{t('缺失的单位不补猜，同日冲突不进入趋势或学前体格记录。未知文件和不安全路径不进入知识索引。','Missing units are not inferred. Conflicts are excluded from trends and preschool measurements. Unknown files and unsafe paths stay outside the index.')}</p>
      {wiki.legacyQuality&&<div className="hw-audit"><h4>{t('历史知识质量检查','Historical knowledge quality')}</h4><p>{t('历史页面','Historical pages')} {wiki.legacyQuality.pages} · {t('已回写页面','Updated pages')} {wiki.legacyQuality.writebacks||0} · {t('原状态非有效','Non-current source status')} {wiki.legacyQuality.needsReview} · {t('未解析来源链接','Unresolved source links')} {wiki.legacyQuality.unresolvedLinks} · {t('知识版本冲突','Knowledge version conflicts')} {wiki.legacyQuality.versionConflicts} · {t('合并趋势冲突读数','Conflicting merged readings')} {wiki.legacyQuality.conflicts}</p></div>}
      <h4>{t('最近处理记录','Recent activity')}</h4>
      {wiki.receipts.map(r=><details key={r.operationId}><summary>{actions[r.action]} · {new Date(r.at).toLocaleString(language==='en'?'en-US':'zh-CN')} · {t('修复','Repairs')} {r.quality.repairs}</summary>
        <p>{t('重新编译','Rebuilt')} {r.quality.rebuilt} · {t('复用','Reused')} {r.quality.reused} · {t('移出索引','Retired')} {r.quality.retired} · {t('失效查询','Stale queries')} {r.quality.stale}</p>
        <small>{t('操作编号','Operation')} {r.operationId} · Wiki {r.version.slice(0,12)}</small>
        {r.pages.length>0&&<p>{r.pages.slice(0,12).join(' · ')}{r.pages.length>12?' …':''}</p>}
      </details>)}
    </>}
    {busy&&<p role="status">{t('正在读取证据…','Reading evidence…')}</p>}
    {message&&<p role="status">{message}</p>}
    {page&&<dialog ref={detailDialog} className="hw-detail-dialog" aria-labelledby="hw-detail-title" onCancel={event=>{event.preventDefault();closeDetail()}}>
      <article className="hw-detail"><header><h4 id="hw-detail-title">{page.title}</h4><button type="button" className="secondary compact" onClick={closeDetail}>{t('关闭','Close')}</button></header>
      {page.id&&(!page.legacy||page.writeback)&&<button type="button" className="secondary" disabled={busy} onClick={()=>void manage('markdown')}>{page.writeback?t('导出增量回写 Markdown','Export incremental update as Markdown'):t('导出当前页 Markdown','Export page as Markdown')}</button>}
      {busy&&<p role="status">{t('正在处理…','Working…')}</p>}{message&&<p role="status">{message}</p>}
      <p>{t(words[page.status]||page.status,page.status==='needs-review'?'Incomplete':page.status)}{page.derived?' · '+t('自动消化 · 独立核验','Automatic digest · independent verification'):page.legacy&&' · '+t('历史 Wiki · 保留原状态','Historical Wiki · original status')}</p>
      {page.legacy?<><small>{page.path} · SHA-256 {page.signature}</small><MarkdownView content={page.body.replace(/^\s*```mermaid\b/gmi,'```text').replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,'$1 ($2)')}/>{!!page.related?.length&&<div className="hw-entry">{t('相关历史知识页','Related historical pages')}{page.related.map(p=><button type="button" key={p.id} className="secondary compact" onClick={()=>void show(p.id)}>{p.title}</button>)}</div>}</>:<div>{page.body}</div>}
      {page.writeback&&<section className="hw-audit"><h4>{t('增量知识回写','Incremental knowledge update')}</h4>
        <p>{t('来源为新增原件自动消化记录','Automatically compiled from new originals')} · {t(words[page.writeback.status]||page.writeback.status,page.writeback.status)} · {page.writeback.updated?new Date(page.writeback.updated).toLocaleString():''}</p>
        <small> wiki/{page.writeback.id}.md · SHA-256 {page.writeback.signature}</small>
        <div className="hw-writeback-body">{page.writeback.body}</div>
        <details><summary>{t('新增原件与定位','New original sources and locations')} · {page.writeback.sources.length}</summary>
          {page.writeback.sources.map(r=><p key={r.source}>{r.date} · {r.path}<br/><small>SHA-256 {r.sha256}</small>{Object.entries(r.locations||{}).map(([k,l])=><small key={k}><br/>{indicatorName(k,t)} · P.{l.page||'—'} {l.line?'L.'+l.line:''}</small>)}{onSource&&<button className="secondary compact" type="button" onClick={()=>{closeDetail();onSource(r.source)}}>{t('查看原件','View original')}</button>}</p>)}</details></section>}
      <details><summary>{t('追溯原件','View sources')} · {page.sources.length}</summary>
        {page.sources.map(r=><p key={r.source}>{r.date||'—'}　{r.path}
          {Object.entries(r.locations||{}).map(([k,l])=><small key={k}><br/>{indicatorName(k,t)} · P.{l.page||'—'} {l.line?'L.'+l.line:''} {l.column?'C.'+l.column:''}
            {l.confidence==='limited'?t(' · 识别受限',' · Limited recognition'):''}</small>)}
          {r.notes?.map((n,i)=><small key={i}><br/>{n.label} · P.{n.page||'—'} {n.line?'L.'+n.line:''} · {t('偏移','Offset')} {n.offset}</small>)}
          <br/><small>{r.sha256?'SHA-256 · '+r.sha256:t('来源链接待补充','Source link unavailable')}</small>{r.receipt&&onSource&&<button type="button" className="secondary compact" onClick={()=>{closeDetail();onSource(r.receipt!)}}>{t('查看原件','View original')}</button>}{r.pageId&&<button type="button" className="secondary compact" onClick={()=>void show(r.pageId)}>{t('查看关联知识页','View linked knowledge page')}</button>}</p>)}</details></article></dialog>}
    </div>
  </section>;
}

