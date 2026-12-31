import React,{useEffect,useState} from 'react';
import './health-reports.css';

type Report={type:string;revisionId:string;display?:Body;content?:string};
type Range={start:string;end:string};
type Body={
  learning?:{kind:string;summary:string};
  observations?:{source:string;date:string}[];
  overview?:{coverage:Range|null;conflicts:string[];validDays:number};
  analysis?:{matched:string[];tasks?:{total:number;submitted:number};advisory:boolean};
  historical?:{days:number;alignedDays:number;pages:number;series:number;writebacks?:number};
};
type Props={
  refreshInfo?:Record<string,{checked:number;revision:string}>;refreshReport?:()=>void;
  id:string;revision:string;reports:Report[];en:boolean;initial:string;
  label:(type:string)=>string;expert:(type:string,revision:string)=>void;
  open:(source:string)=>void;records:{source:string;relativePath?:string}[];
  api:(id:string,action:string,input?:Record<string,unknown>)=>Promise<string>;
};
const body=(report:Report):Body=>report.display??JSON.parse(report.content||'{}');
const preferred=(reports:Report[])=>reports.find(r=>r.type==='combined_report')||reports[0];
const translator=(en:boolean)=>(zh:string,english:string)=>en?english:zh;
function combinedPending(reports:Report[],en:boolean){
  const t=translator(en);
  const health=reports.some(r=>r.type==='health_summary');
  const learning=reports.some(r=>r.type==='learning_report');
  if(learning&&!health)return t('已有学情摘要，等待有效健康记录入档。仅保留的收件暂不纳入分析。','Learning summary available. Waiting for eligible health records. Retained-only files are excluded from analysis.');
  if(health&&!learning)return t('已有健康记录，等待符合条件的已发布学情摘要。','Health records available. Waiting for an eligible published learning summary.');
  return t('等待有效健康记录与已发布学情摘要。','Waiting for eligible health records and a published learning summary.');
}
export function ReportHighlights({reports,en,label,expert,show}:Pick<Props,'reports'|'en'|'label'|'expert'>&{show:(type:string)=>void}){
  const t=translator(en);
  return <section className="hr-highlights">
    {!reports.some(r=>r.type==='combined_report')&&<article>
      <div className="health-head"><h3>{label('combined_report')}</h3><small>{t('待生成','Pending')}</small></div>
      <p>{combinedPending(reports,en)}</p>
      <button type="button" className="secondary compact" onClick={()=>show('combined_report')}>{t('查看生成条件','View report requirements')} →</button>
    </article>}
    {reports.filter(r=>['health_summary','combined_report','learning_report'].includes(r.type)).map(r=>{
      const {overview:o,analysis:a,learning:l,historical:h}=body(r);
      return <article key={r.revisionId}>
        <div className="health-head"><h3>{label(r.type)}</h3>
          <button type="button" className="secondary compact" onClick={()=>expert(r.type==='learning_report'?l!.kind:r.type,r.revisionId)}>
            {t('请真人专家解读','Request human expert interpretation')}</button></div>
        {a?<p>{t('同期健康记录日','Aligned health days')} <strong>{a.matched.length}</strong>　{t('本期新建练习卡已提交','New cards submitted')} <strong>{a.tasks?.total?a.tasks.submitted+' / '+a.tasks.total:'—'}</strong></p>:
          o?<p>{o.coverage?o.coverage.start+' – '+o.coverage.end:'—'}　{t('有效记录日','Eligible days')} <strong>{o.validDays}</strong>　{t('冲突项','Conflicts')} <strong>{o.conflicts.length}</strong></p>:
          <p>{t('暂无同期健康记录，展示学情原文。','Showing the learning summary without health evidence.')}</p>}
        {h&&<p>{t('历史知识页','Historical pages')} <strong>{h.pages}</strong> · {t('指标序列','Series')} <strong>{h.series}</strong> · {t('历史记录日','Historical days')} <strong>{h.days}</strong>{!!h.writebacks&&<> · {t('增量回写页','Updated pages')} <strong>{h.writebacks}</strong></>}{a&&<> · {t('同期历史记录日','Aligned historical days')} <strong>{h.alignedDays}</strong></>}</p>}
        <button type="button" className="secondary compact" onClick={()=>show(r.type)}>{t('查看报告与依据','View report and sources')} →</button>
      </article>;
    })}
  </section>;
}

async function read<T>(api:Props['api'],id:string,action:string,payload:Record<string,unknown>):Promise<T>{
  const result=JSON.parse(await api(id,action,payload));
  if(!result.ok)throw Error(result.message);
  return result.data;
}
export function HealthReports({id,revision,reports,en,label,initial,expert,open,records,api,refreshInfo,refreshReport}:Props){
  const t=translator(en);
  const [language,setLanguage]=useState(en?'en':'zh');
  const [type,select]=useState(initial);
  const [draft,edit]=useState({start:'',end:''});
  const [filtered,apply]=useState<{range:Range;reports:Report[];version:string}>();
  const [output,display]=useState<{key:string;html:string}>();
  const [error,fail]=useState(''),[note,notify]=useState(''),[busy,lock]=useState(false);
  const version=JSON.stringify([revision,reports.map(r=>r.revisionId)]);
  const outdated=!!filtered&&filtered.version!==version;
  const [catalog,setCatalog]=useState<{version:string;items:Report[];failed?:boolean}>();
  const showExtras=false;
  useEffect(()=>{
    let active=true;
    if(showExtras)void read<Report[]>(api,id,'reportCatalog',{revision})
      .then(items=>{if(active)setCatalog({version,items})})
      .catch(()=>{if(active)setCatalog({version,items:[],failed:true})});
    return ()=>{active=false};
  },[id,api,revision,version,showExtras]);
  const extras=catalog?.version===version?catalog.items:[];
  const list=(outdated?[]:filtered?.reports??[...reports,...extras]).filter(r=>['combined_report','health_management_advice'].includes(r.type)),range=filtered?.range;
  const [firstVersion]=useState(version);
  const selected=list.find(r=>r.type===type);
  const current=selected?.type,revisionId=selected?.revisionId;
  const visibleType=current??type;
  const key=JSON.stringify([version,revisionId,language,range]);
  const html=output?.key===key?output.html:'';
  const changed=t('报告不可用或版本已变化，请刷新。','Report unavailable or changed. Refresh the view.');
  useEffect(()=>{
    let active=true;
    fail('');notify('');display(undefined);
    if(current)void read<string>(api,id,'reportDocument',{type:current,revision,revisionId,range,language})
      .then(value=>{if(active)display({key,html:value})}).catch(()=>{if(active)fail(changed)});
    return ()=>{active=false};
  },[id,api,revision,current,revisionId,range,language,key,changed]);
  const data=selected?body(selected):undefined;
  const names=new Map(records.map(r=>[r.source,r.relativePath?.split('/').at(-1)]));
  async function run(action:string,format?:string){
    lock(true);fail('');notify('');
    try{
      if(action==='periodReports'){
        const result=await read<Report[]>(api,id,action,{revision,range:draft});
        apply({range:draft,reports:result,version});
      }else{
        const result=await read<{path?:string;printed?:boolean}>(api,id,action,{revision,revisionId,type:current,range,language,format,
          target:current==='health_summary'?'summary':'combined'});
        if(result.path)notify(t('已保存至 ','Saved to ')+result.path);
        if(result.printed===false)notify(t('未完成打印。','Print was cancelled or did not finish.'));
      }
    }catch{fail(action==='reportExport'?t('未能输出。请核对版本和目录，较大报告可缩短日期或导出 HTML。','Output unavailable. Check the revision and folder. For large reports shorten the range or use HTML.'):changed)}
    finally{lock(false)}
  }
  return <section className="hr-reader">
    <div className="health-head"><small>{t('每月自动检查更新 · 新证据即时更新','Monthly update check · Refresh on new evidence')}{refreshInfo?.[type]?.checked?' · '+t('最近检查','Last checked')+' '+new Date(refreshInfo[type].checked).toLocaleDateString():''}</small>
      <button type="button" className="secondary compact" disabled={busy} onClick={()=>refreshReport?.()}>{t('立即更新','Update now')}</button></div>
    {!filtered&&showExtras&&catalog?.version!==version&&<p role="status">{t('正在生成专题报告目录…','Preparing additional reports…')}</p>}
    {!filtered&&catalog?.version===version&&catalog.failed&&<p role="alert">{t('专题报告暂时不可用，请刷新。','Additional reports unavailable. Refresh the view.')}</p>}
    {outdated?<p role="status">{t('报告已更新，原筛选日期已保留。请重新应用日期范围或选择全部日期。','Report updated. Your dates are saved. Reapply the range or select all dates.')}</p>:
      firstVersion!==version&&<p role="status">{t('已切换到新版报告。','Showing the updated report.')}</p>}
    <div className="hr-tools">
      <label>{t('起始日','From')}<input type="date" value={draft.start} disabled={busy} onChange={e=>edit({...draft,start:e.target.value})}/></label>
      <label>{t('截止日','Through')}<input type="date" value={draft.end} disabled={busy} onChange={e=>edit({...draft,end:e.target.value})}/></label>
      <button type="button" className="secondary compact" disabled={busy||!draft.start||!draft.end||draft.start>draft.end} onClick={()=>void run('periodReports')}>{t('应用日期','Apply dates')}</button>
      <button type="button" className="secondary compact" disabled={busy} onClick={()=>{apply(undefined);edit({start:'',end:''});fail('');notify('')}}>{t('全部日期','All dates')}</button>
    </div>
    <p className="hd-meta">{range?range.start+' – '+range.end:t('全部日期','All dates')} · {t('筛选按记录日生效。学情摘要按原报告周期完整引用。','Filters apply to record dates. Learning summaries retain their full original period.')}</p>
    {error&&<p role="alert">{error}</p>}{note&&<p role="status">{note}</p>}
    {outdated?null:<>
      <div className="hr-tools">
        <label>{t('报告','Report')}<select disabled={busy} value={visibleType} onChange={e=>select(e.target.value)}>
          {['combined_report','health_management_advice'].map(k=><option key={k} value={k}>{label(k)}{list.some(r=>r.type===k)?'':' · '+t('待生成','Pending')}</option>)}
        </select></label>
        <label>{t('报告语言','Report language')}<select value={language} disabled={busy} onChange={e=>setLanguage(e.target.value)}>
          <option value="zh">中文</option><option value="en">English</option>
        </select></label>
      </div>
      {!selected?<div role="status"><h3>{label(type)} · {t('待生成','Pending')}</h3>
        <p>{type==='health_management_advice'?t('当前范围尚无可用健康记录。','No eligible health records in this scope.'):range?t('所选日期范围内尚无可用综合报告，请调整日期或选择全部日期。','No combined report is available for these dates. Adjust the range or select all dates.'):combinedPending(reports,en)}</p>
      </div>:<>
      <div className="health-head"><h3>{label(selected.type)}</h3>
        <button type="button" className="secondary compact" disabled={busy||!html} onClick={()=>expert(selected.type==='learning_report'?data!.learning!.kind:selected.type,selected.revisionId)}>{t('请真人专家解读','Request human expert interpretation')}</button>
      </div>
      {!list.some(r=>r.type==='combined_report'||r.type==='learning_report')&&<p>{t('没有符合条件的学情摘要，仅展示健康记录。','No eligible learning summary. Showing health evidence only.')}</p>}
      {current==='learning_report'&&<p>{t('没有符合条件的健康记录，仅展示已发布学情摘要。','No eligible health records. Showing only the published summary.')}</p>}
      <div className="hr-tools">
        {['html','pdf','print'].map(format=><button type="button" key={format} className="secondary compact" disabled={busy||!html}
          onClick={()=>void run('reportExport',format)}>{format==='print'?t('打印','Print'):t('导出 ','Export ')+format.toUpperCase()}</button>)}
        {!range&&['health_summary','combined_report'].includes(selected.type)&&<button type="button" disabled={busy||!html} className="secondary compact" onClick={()=>void run('locateHealth')}>{t('定位 Markdown','Locate Markdown')}</button>}
      </div>
      {html?<iframe title={label(selected.type)} sandbox="" referrerPolicy="no-referrer" srcDoc={html}/>:!error&&<p role="status">{t('正在生成预览…','Preparing preview…')}</p>}
      {html&&current!=='combined_report'&&data?.observations&&<details><summary>{t('回查健康原件','Find original health files')} · {data.observations.length}</summary>
        {data.observations.map(r=><button key={r.source} type="button" className="secondary compact" onClick={()=>open(r.source)}>
          {r.date} · {names.get(r.source)} · {r.source.slice(0,12)}</button>)}
      </details>}
      </>}
    </>}
  </section>;
}
