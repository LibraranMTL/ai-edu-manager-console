import React, {useEffect, useRef, useState} from 'react';
import {ArrowRight, ChevronRight, Compass, FileText, Flag, FolderOpen, Printer, RefreshCw, UserRound, X} from 'lucide-react';
import {ht, hostGradeDisplayName, useHostUiLocale} from './host-ui-locale';
import './career-navigation.css';
import {MarkdownView} from './MarkdownView';

type Table = 'ani' | 'fei';
type Metric = Table | 'pmi' | 'lsi' | 'level';
type Proof = { id: string; materialId: string; sourceUri: string; excerpt: string; effectiveDate?: string; reviewStatus?: string; quantification?: Record<string,string> };
type Plan = { goal: string; action: string; due: string };
type Point = { id: number; stage: number; column: number; status: string; evidence: Proof[]; pending: Proof[]; plans: Plan[] };
type Coverage = { score: number; facts: number; hits: number; total: number; plans: number; points: Point[];
  reference?: {total:number;facts:number;completed:number;score:number;evidenceScore:number;plans:number;weightedScore:number|null;
    cells:{stage:number;column:number;detailIds:number[];quantified:boolean;evidence:boolean;planned:boolean}[]} };
type Scope = { term: string; asOf: string; stage: number | null; grade: number | null };
type Checkpoint = { table: Table; pointId: number; due: string };
type Target = { title: string; grade: number | null; level: number | null; due: string; items: Checkpoint[]; confirmed: boolean; projectId?: string };
type History = {id: string; at: string; scope: Scope; ruleVersion: string; projectId: string;
  ani: Pick<Coverage,'score'|'facts'|'total'>; fei: Pick<Coverage,'score'|'facts'|'total'>;
  level: number | null; pmi: number | null; lsi: number | null; points: {table: Table; id: number; status: string; refs: string[]}[]};
type Navigation = {scope: Scope; scopeConfirmed: boolean; assessed: boolean; revision: number; ruleVersion: string;
  reference?: {version:string;stages:{label:string;focus:string;model:string}[];dimensions:{label:string;standard:string;indicator:string}[];
    projectBoundaries?:{key:string;label:string;indicator:string}[];
    sources:{id:string;title:string;locator:string;ani?:number;fei?:number;pmi?:number}[];feiWeights:number[];pmiStatus:string;lsi:null};
  goal: string; stage: number | null; age: number | null; target: Target | null;
  progress: {total:number; done:number; overdue:number; actual:number|null; planned:number|null; deviation:number|null; gaps:Checkpoint[]};
  ani: Coverage; fei: Coverage; pmi: {score:number; level:number; coreCount:number; groupCount:number}|null; lsi: number|null;
  projectId: string; projectName: string; projectProof: {levels:(Proof|null)[]; fields:Record<string,Proof|null>; groups:Record<string,Proof|null>}|null;
  projects: {id:string;name:string}[]; materials: {id:string;name:string}[];
  stageNames: string[]; gradeLabels: string[]; milestones: string[]; requirements: string[]; groups:string[]; columns: Record<Table,string[]> };
type Report = { document?:{content:string;reportLocale:string}; id:string; at:string; navigation:Navigation; student?:{name:string;school:string} };
type Detail = {table:Table;id:number} | {kind:'level'|'field'|'group';key:string};
type Props = {student: {id:string;name:string;grade:string;school:string;goal:string} | null; tab:string;
  api?: {academicsGrowthAction?:(input:unknown)=>Promise<unknown>}; onTab:(tab:string)=>void;
  initialScope?:boolean; onInbox:()=>void; onEditStudent:()=>void; onPlanProject:()=>void; onExpert:(revision?:string)=>void };
const tables:Table[]=['ani','fei'];
const indices={ani:'12学段举证ANI',fei:'12学段举证FEI',pmi:'项目加权参考指数',lsi:'兼容综合指数',level:'项目级别'};
const states:Record<string,string>={evidence:'已举证',both:'举证＋规划',pending:'待核验',plan:'已规划',missing:'缺资料',approved:'已核验',rejected:'已驳回',revoked:'已撤回'};
const core:Record<string,string>={name:'项目名称',baseline:'比较基准',qcd:'优化指标',problem:'真实问题',testing:'测试标准',role:'本人贡献'};
const quantificationLabels:Record<string,string>={tool:'标准化工具原文',data:'结构化数据原文',curve:'学习曲线原文'};
const nfmt=(n?:number|null)=>n==null?'—':n.toFixed(2);
const date=(value:string)=>value.slice(0,10);
const reverse=<T,>(items:T[])=>items.slice().reverse();
const percent=(n:number|null)=>n===null?'—':n.toFixed(0)+'%';

function Panel({title,aside,children,className=''}:{title:string;aside?:React.ReactNode;children:React.ReactNode;className?:string}) {
  return <section className={'cn-panel '+className}><header className="cn-panel-head"><h2>{ht(title)}</h2>{aside}</header>{children}</section>;
}
function Chip({status}:{status:string}) {return <span className={'cn-chip '+status}>{ht(states[status]||status)}</span>;}
function ReferenceSummary({data,table,open}:{data:Navigation;table?:Table;open?:(d:Detail)=>void}) {
  const rule=data.reference;
  if(!rule)return null;
  return <Panel title="参考资料评分口径">
    <p>{tables.map(key=><span key={key}>{key.toUpperCase()} · {ht('量化工具覆盖')} {data.assessed?nfmt(data[key].reference?.score)+'%':'—'}　</span>)}</p>
    <details open={Boolean(table)}><summary>{ht('查看四阶段汇总与评分依据')}</summary>
    <p>{ht('12学段保留原始点位；小学、中学、大学、就业创业汇总为24/16格，同格多份资料只计一次。学前资料单列准备记录。')}</p>
    {(table?[table]:tables).map(key=>{
      const value=data[key].reference;
      if(!value)return null;
      return <div key={key}><h3>{key.toUpperCase()} · {ht('量化工具覆盖')} {data.assessed?nfmt(value.score)+'%':'—'} · {value.completed}/{value.total}</h3>
        <p>{ht('有材料')} {value.facts}/{value.total} · {ht('规划')} {value.plans}/{value.total}</p>
        <div className="cn-table-wrap"><table className="cn-table"><thead><tr><th>{ht('学段')}</th>{data.columns[key].map(label=><th key={label}>{ht(label)}</th>)}</tr></thead><tbody>{rule.stages.map((stage,i)=><tr key={stage.label}><th title={ht(stage.focus)}>{ht(stage.label)}</th>{value.cells.filter(c=>c.stage===i).map(c=>{
          const label=ht(c.quantified?'量化条件齐备':c.evidence?'有材料，量化条件未齐':c.planned?'已规划':'缺资料');
          const point=data[key].points.find(p=>c.detailIds.includes(p.id)&&p.evidence.length)||data[key].points.find(p=>c.detailIds.includes(p.id));
          return <td key={c.column}>{open&&point?<button className="cn-link" onClick={()=>open({table:key,id:point.id})}>{label}</button>:label}</td>;
        })}</tr>)}</tbody></table></div>
        {key==='fei'&&<p>{ht('FEI主指标按16格等权；20%/10%/60%/10%另作参考加权，不混入主指标。')} {data.assessed?nfmt(value.weightedScore)+'%':'—'}</p>}
      </div>;
    })}
    <p>{ht('量化工具覆盖要求同一条已核验证据包含标准化工具、结构化数据和学习曲线原文；规划、待核验及缺项资料不计完成。')}</p>
    <details><summary>{ht('六类素养评分指标')}</summary>{rule.dimensions.map(d=><p key={d.label}><strong>{ht(d.label)} · {ht(d.standard)}</strong>：{ht(d.indicator)}</p>)}{rule.stages.map(s=><p key={s.label}>{ht(s.label)} · {ht(s.focus)}</p>)}</details>
    <p>{ht('项目90点与130要素采用不同资料口径，完整逐项映射尚未确认，暂不输出这两个百分比及相应LSI；现有PMI保留为原方案加权参考。')}</p>
    <p>{ht('20%与80%仅为资料中的框架参考线，不代表能力、就业、交易或盈利概率。')}</p>
    <details><summary>{ht('规则来源与版本')}</summary><p>{rule.version}</p>{rule.sources.map(s=><p key={s.id}>{s.title} · {s.locator}{s.pmi?' · PMI '+s.pmi:''}</p>)}</details>
    </details>
  </Panel>;
}
function Drawer({title,close,children}:{title:string;close:()=>void;children:React.ReactNode}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const dialog=ref.current;dialog?.showModal();return ()=>dialog?.close();},[]);
  return <dialog ref={ref} className="cn-drawer" aria-labelledby="cn-drawer-title" onCancel={e=>{e.preventDefault();close();}}>
    <header><h2 id="cn-drawer-title">{ht(title)}</h2><button type="button" autoFocus aria-label={ht('关闭详情')} onClick={close}><X size={20}/></button></header>
    {children}
  </dialog>;
}
function Instruments({data,onTab}:{data:Navigation;onTab?:(tab:string)=>void}) {
  const score=(key:'ani'|'fei'|'pmi'|'lsi')=>!data.assessed?null:key==='lsi'?data.lsi:data[key]?.score;
  return <div className="cn-instruments">{(['ani','fei','pmi','lsi'] as const).map(key=>{
    const info=key==='ani'||key==='fei'?<>{ht('举证')} {data[key].facts}/{data[key].total} · {ht('规划')} {data[key].plans}</>:
      key==='pmi'&&data.pmi?<>{ht('连续核验级别')} {data.pmi.level}/13</>:ht(score(key)==null?'待评估':'规则试算');
    const body=<><span>{ht(indices[key])}<b>{key.toUpperCase()}</b></span><strong>{nfmt(score(key))}</strong><small>{info}</small></>;
    return onTab&&key!=='lsi'?<button type="button" className={'cn-metric '+key} key={key} onClick={()=>onTab('career-'+key)}>{body}<ChevronRight size={15}/></button>:<div className={'cn-metric '+key} key={key}>{body}</div>;
  })}</div>;
}
function Radar({data}:{data:Navigation}) {
  const xy=(i:number,r:number)=>[140+Math.sin(i*Math.PI/3)*r,109-Math.cos(i*Math.PI/3)*r];
  const points=data.columns.ani.map((_,column)=>data.ani.points.filter(p=>p.column===column&&(data.stage==null||p.stage===data.stage)));
  const polygon=(get:(p:Point[])=>number)=>points.map((p,i)=>xy(i,69*get(p)/Math.max(1,p.length)).join(',')).join(' ');
  return <Panel title="能力罗盘" aside={<span>{data.stage===null?ht('全部学段'):ht(data.stageNames[data.stage])}</span>}>
    <svg className="cn-radar" viewBox="0 0 280 218" role="img" aria-label={ht('六类能力的举证和规划覆盖')}>
      {[.25,.5,.75,1].map(scale=><polygon key={scale} points={points.map((_,i)=>xy(i,69*scale).join(',')).join(' ')} fill="none" stroke="var(--cn-line)"/>)}
      {data.columns.ani.map((label,i)=>{const [x,y]=xy(i,94),[ex,ey]=xy(i,69);return <g key={label}><line x1="140" y1="109" x2={ex} y2={ey} stroke="var(--cn-line)"/><text x={x} y={y} textAnchor="middle">{ht(label)}</text></g>;})}
      <polygon points={polygon(p=>p.filter(x=>x.evidence.length||x.plans.length).length)} className="cn-radar-union"/>
      <polygon points={polygon(p=>p.filter(x=>x.evidence.length).length)} className="cn-radar-facts"/>
    </svg><div className="cn-legend"><span>{ht('已举证')}</span><span>{ht('总覆盖')}</span></div>
  </Panel>;
}
function Distance({current,target,unit}:{current:number|null;target:number|null|undefined;unit:string}) {
  if(target==null)return <span>{ht('目标待设置')}</span>;
  if(current==null)return <span>{ht('当前位置待确认')}</span>;
  const diff=target-current;
  return <strong>{diff===0?ht('已到达目标位置'):<>{ht(diff>0?'还差':'已越过目标')} {Math.abs(diff)} {ht(unit)}</>}</strong>;
}
function GrowthAxis({data,openStage}:{data:Navigation;openStage:(stage:number)=>void}) {
  const {grade}=data.scope;
  const target=data.target?.grade;
  const stageOf=(n:number)=>n<=6?2+Math.floor((n-1)/2):n<=9?5:6;
  const stageButton=(stage:number)=>{
    const points=data.ani.points.filter(p=>p.stage===stage);
    const facts=points.filter(p=>p.evidence.length).length;
    const hits=points.filter(p=>p.evidence.length||p.plans.length).length;
    return <button className={'cn-stage '+(stage===data.stage?'current':'')} type="button" onClick={()=>openStage(stage)}><span>{ht(data.stageNames[stage])}</span><b>{hits}/{points.length}</b><i style={{background:'linear-gradient(90deg, var(--cn-green) '+100*facts/points.length+'%, #a1b7da '+100*facts/points.length+'% '+100*hits/points.length+'%, var(--cn-wash) '+100*hits/points.length+'%)'}}/></button>;
  };
  return <Panel title="年级成长导航" aside={<span>↑ {ht('从一年级向上成长')}</span>}>
    <div className="cn-distance"><span className="cn-position">{grade?ht(data.gradeLabels[grade-1]):ht('年级位置待确认')}</span><Distance current={grade} target={target} unit="个年级"/><span className="cn-target">{target?ht(data.gradeLabels[target-1]):'—'}</span></div>
    <div className="cn-years">
      <span className="cn-year-track" aria-hidden="true"><i style={{height:grade?((grade-.5)*100/12)+'%':'0%'}}/>{grade&&target&&target!==grade?<em style={{bottom:((Math.min(grade,target)-.5)*100/12)+'%',height:(Math.abs(target-grade)*100/12)+'%'}}/>:null}</span>
      {reverse(data.gradeLabels).map((label,i)=>{const number=12-i,stage=stageOf(number);return <React.Fragment key={label}><div className={'cn-year '+(number===grade?'current ':'')+(number===target?'target':'')} style={{gridRow:i+1}}>{ht(label)}{number===grade&&<small>{ht('当前')}</small>}{number===target&&<small>{ht('目标')}</small>}</div>
        {([12,9,6,4,2].includes(number))&&<div className="cn-stage-slot" style={{gridRow:(i+1)+' / span '+(number>6?3:2)}}>{stageButton(stage)}</div>}</React.Fragment>;})}
    </div>
    <details><summary>{ht('入学前、升学及后续发展方向')}</summary><div className="cn-other-stages">{[11,10,9,8,7,1,0].map(stage=><React.Fragment key={stage}>{stageButton(stage)}</React.Fragment>)}</div></details>
  </Panel>;
}
function ProjectRoute({data,open}:{data:Navigation;open:(detail:Detail)=>void}) {
  const level=data.pmi?.level??0,target=data.target?.projectId===data.projectId?data.target.level:null;
  return <Panel title="项目里程碑航线" aside={<span>{data.projectName||ht('项目待选择')}</span>}>
    <div className="cn-distance"><span className="cn-position">{data.pmi?level+'/13':ht('待评估')}</span><Distance current={data.pmi?level:null} target={target} unit="个关卡"/><span className="cn-target">{target?target+'/13':'—'}</span></div>
    <div className="cn-route">
      {reverse(data.milestones).map((name,i)=>{
        const step=13-i;
        const proof=data.projectProof?.levels[step-1];
        const flags=[step===level&&level>0?'current':'',step===target?'target':'',data.pmi&&step===level+1?'next':'',target&&step>Math.min(level,target)&&step<=Math.max(level,target)?'gap':''].join(' ');
        return <button key={name} type="button" className={flags} onClick={()=>open({kind:'level',key:String(step)})}>
          <span className="cn-node">{step}</span><strong>{ht(name)}</strong><small>{ht(data.requirements[step-1])}</small>
          <span className="cn-route-status">{step===level&&level>0?ht('当前'):step===level+1&&data.pmi?ht('下一站'):proof?.reviewStatus==='approved'?ht('已核验'):proof&&(!proof.reviewStatus||proof.reviewStatus==='pending')?ht('待核验'):''}{step===target&&<em>{ht('目标')}</em>}</span>
        </button>;
      })}
    </div>
  </Panel>;
}
function Peer({data}:{data:Navigation}) {
  return <Panel title="同龄平均值对比" aside={<span>{data.age===null?ht('年龄待补充'):data.age+' '+ht('岁')}</span>}>
    {tables.map(table=><div className="cn-peer" key={table}><b>{table.toUpperCase()}</b><span>{ht('本人')}</span><div className="cn-progress"><i style={{width:(data.assessed?data[table].score:0)+'%'}}/></div><strong>{nfmt(data.assessed?data[table].score:null)}</strong></div>)}
    <p className="cn-note">{ht('暂无同龄基准')}</p>
  </Panel>;
}
function TargetSummary({data,edit}:{data:Navigation;edit?:()=>void}) {
  const {target,progress:p}=data;
  return <Panel title="目标进度" className="cn-goal" aside={edit&&<button className="secondary compact" onClick={edit}><Flag size={15}/>{ht('设置目标')}</button>}>
    <h3>{target?.title||data.goal||ht('尚未设置目标')}</h3>{target&&<p>{ht(target.confirmed?'目标已确认':'候选目标')} · {target.due}</p>}
    {p.total>0&&<><div className="cn-goal-stats"><div><span>{ht('已核验完成')}</span><strong>{p.done}/{p.total}</strong></div><div><span>{ht('待完成点位')}</span><strong>{p.total-p.done}</strong></div><div><span>{ht(target?.confirmed?'计划偏离':'候选计划试算')}</span><strong>{(p.deviation??0)>0?'+':''}{p.deviation?.toFixed(1)} <small>{ht('个百分点')}</small></strong></div></div>
      <div className="cn-progress cn-target-progress"><i style={{width:percent(p.actual)}}/><em style={{left:percent(p.planned)}}/></div>
      <p>{ht('实绩')} {percent(p.actual)} · {ht('计划')} {percent(p.planned)} · {ht('逾期')} {p.overdue}</p></>}
  </Panel>;
}
function Trend({history,save,open}:{history:History[];save:()=>void;open:(id:string)=>void}) {
  const [metric,setMetric]=useState<Metric>('ani');
  const [selected,setSelected]=useState('');
  const rows=history.slice(-12);
  const entry=rows.find(r=>r.id===selected)||rows.at(-1);
  const max=metric==='level'?13:100;
  const value=(h:History,fact=false)=>metric==='ani'||metric==='fei'?(fact?100*h[metric].facts/h[metric].total:h[metric].score):h[metric];
  const compatible=(a:History,b:History)=>a.ruleVersion===b.ruleVersion&&a.scope.stage===b.scope.stage&&a.scope.term===b.scope.term&&
    (metric==='ani'||metric==='fei'||a.projectId===b.projectId);
  const xy=(i:number,val:number)=>({x:rows.length===1?300:48+i*504/(rows.length-1),y:152-126*val/max});
  const idx=rows.findIndex(r=>r.id===entry?.id),previous=rows[idx-1];
  const changes=entry&&previous?[...new Set([...entry.points,...previous.points].map(p=>p.table.toUpperCase()+' '+p.id))].filter(key=>{
    const [table,id]=key.split(' ');const get=(row:History)=>row.points.find(p=>p.table===table.toLowerCase()&&p.id===Number(id));
    return JSON.stringify(get(entry))!==JSON.stringify(get(previous));
  }):[];
  return <Panel title="历史趋势" aside={<button className="secondary compact" onClick={save}>{ht('保存评估记录')}</button>}>
    <div className="cn-filters">{(['ani','fei','level','pmi','lsi'] as const).map(k=><button key={k} aria-pressed={k===metric} onClick={()=>setMetric(k)}>{k==='level'?ht(indices.level):k.toUpperCase()}</button>)}</div>
    {!rows.length?<p className="cn-empty">{ht('保存评估后可查看历史趋势。')}</p>:<>
      <svg className="cn-trend" viewBox="0 0 600 187" role="img" aria-label={ht('已保存评估的历史趋势')}>
        {(metric==='level'?[0,4,8,13]:[0,25,50,75,100]).map(v=><g key={v}><line x1="48" x2="552" y1={xy(0,v).y} y2={xy(0,v).y} stroke="var(--cn-line)"/><text x="14" y={xy(0,v).y+4}>{v}</text></g>)}
        {(metric==='ani'||metric==='fei'?[false,true]:[false]).flatMap(fact=>rows.map((row,i)=>{
          const v=value(row,fact),prior=rows[i-1],pv=prior?value(prior,fact):null;
          if(v==null)return null;
          const {x,y}=xy(i,v),p=pv==null?null:xy(i-1,pv);
          return <g key={row.id+String(fact)} className={fact?'cn-trend-fact':'cn-trend-main'}>{p&&compatible(prior,row)&&<path d={metric==='level'?'M'+p.x+','+p.y+' H'+x+' V'+y:'M'+p.x+','+p.y+' L'+x+','+y}/>}<circle cx={x} cy={y} r="4"><title>{row.scope.asOf+' · '+v.toFixed(2)}</title></circle></g>;
        }))}
      </svg>
      {(metric==='ani'||metric==='fei')&&<div className="cn-legend"><span>{ht('总覆盖')}</span><span>{ht('已举证覆盖')}</span></div>}
      <div className="cn-filters">{rows.map(row=><button title={row.at} key={row.id} aria-pressed={entry?.id===row.id} onClick={()=>setSelected(row.id)}>{row.scope.asOf} · {row.at.slice(11,16)}</button>)}</div>
      {entry&&<div className="cn-history"><span>{entry.scope.term} · {nfmt(value(entry))}</span>{previous&&!compatible(previous,entry)&&<small>{ht('评估范围或规则变化，曲线已分段。')}</small>}{changes.length>0&&<small>{ht('变化点位')} {changes.join('、')}</small>}<button className="secondary compact" onClick={()=>open(entry.id)}>{ht('查看当次报告')}</button></div>}
    </>}
  </Panel>;
}

function ScopeForm({data,onSave,onEditStudent}:{data:Navigation;onSave:(scope:Scope,projectId:string)=>Promise<boolean>;onEditStudent:()=>void}) {
  const [scope,setScope]=useState(()=>{
    const {asOf}=data.scope;
    const month=Number(asOf.slice(5,7));
    const schoolYear=Number(asOf.slice(0,4))-(month<8?1:0);
    return {...data.scope,term:data.scope.term||schoolYear+'–'+(schoolYear+1)+' '+ht(month<8?'第二学期':'第一学期')};
  });
  const [project,setProject]=useState(data.projectId);
  const update=(patch:Partial<Scope>)=>setScope(s=>({...s,...patch}));
  return <form className="cn-form" onSubmit={e=>{e.preventDefault();void onSave(scope,project);}}>
    <button type="button" className="secondary" onClick={onEditStudent}>{ht('编辑学生档案')}</button>
    <label>{ht('学期')}<input required maxLength={80} value={scope.term} onChange={e=>update({term:e.target.value})}/></label>
    <label>{ht('评估日期')}<input required type="date" value={scope.asOf} onChange={e=>update({asOf:e.target.value})}/></label>
    <label>{ht('确认学段')}<select required value={scope.stage??''} onChange={e=>update({stage:e.target.value===''?null:Number(e.target.value),grade:null})}><option value="">{ht('请选择')}</option>{data.stageNames.map((s,i)=><option key={s} value={i}>{ht(s)}</option>)}</select></label>
    <label>{ht('标准年级')}<select value={scope.grade??''} onChange={e=>{
      const grade=Number(e.target.value)||null;
      update(grade?{grade,stage:grade<=6?2+Math.floor((grade-1)/2):grade<=9?5:6}:{grade:null});
    }}><option value="">{ht('暂不设置')}</option>{data.gradeLabels.map((g,i)=><option key={g} value={i+1}>{ht(g)}</option>)}</select></label>
    <label>{ht('关联项目')}<select value={project} onChange={e=>setProject(e.target.value)}><option value="">{ht('尚未选择项目')}</option>{data.projects.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}</select></label>
    <button className="primary">{ht('确认评估范围')}</button>
  </form>;
}
function TargetForm({data,defaultGoal,onSave}:{data:Navigation;defaultGoal:string;onSave:(target:Target)=>Promise<boolean>}) {
  const [target,setTarget]=useState<Target>(()=>data.target?{...data.target,level:data.target.projectId===data.projectId?data.target.level:null}:{title:data.goal||defaultGoal,grade:null,level:null,due:'',items:[],confirmed:false});
  const [stage,setStage]=useState(data.stage??6);
  const update=(patch:Partial<Target>)=>setTarget(t=>({...t,...patch}));
  return <form className="cn-form" onSubmit={e=>{e.preventDefault();const confirmer=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value');void onSave({...target,confirmed:confirmer==='confirm'});}}>
    <label>{ht('主目标')}<input value={target.title} required maxLength={100} onChange={e=>update({title:e.target.value})}/></label>
    <label>{ht('目标日期')}<input type="date" required value={target.due} onChange={e=>update({due:e.target.value})}/></label>
    <label>{ht('成长导航目标年级')}<select value={target.grade??''} onChange={e=>update({grade:Number(e.target.value)||null})}><option value="">{ht('暂不设置')}</option>{data.gradeLabels.map((g,i)=><option key={g} value={i+1}>{ht(g)}</option>)}</select></label>
    <label>{ht('项目目标级别')}<select value={target.level??''} disabled={!data.projectId} onChange={e=>update({level:Number(e.target.value)||null})}><option value="">{ht('暂不设置')}</option>{data.milestones.map((g,i)=><option key={g} value={i+1}>{i+1} · {ht(g)}</option>)}</select></label>
    <label>{ht('目标点位学段')}<select value={stage} onChange={e=>setStage(Number(e.target.value))}>{data.stageNames.map((g,i)=><option key={g} value={i}>{ht(g)}</option>)}</select></label>
    <p>{ht('已选择点位')} {target.items.length}</p>
    {tables.flatMap(table=>data[table].points.filter(p=>p.stage===stage).map(p=>{
      const checkpoint=target.items.find(i=>i.table===table&&i.pointId===p.id);
      const label=table.toUpperCase()+' '+p.id+' · '+ht(data.columns[table][p.column]);
      const rest=target.items.filter(i=>i!==checkpoint);
      return <div className="cn-checkpoint" key={table+p.id}><label><input type="checkbox" checked={!!checkpoint} onChange={e=>update({items:e.target.checked?[...rest,{table,pointId:p.id,due:target.due}]:rest})}/>{label}</label>
        {checkpoint&&<input type="date" aria-label={label+' '+ht('检查日期')} value={checkpoint.due} max={target.due} required onChange={e=>update({items:target.items.map(i=>i===checkpoint?{...i,due:e.target.value}:i)})}/>}</div>;
    }))}
    <div className="cn-actions"><button className="secondary" value="draft">{ht('保存候选目标')}</button><button className="primary" value="confirm">{ht('确认目标')}</button></div>
  </form>;
}
function Matrix({data,table,filter,currentStage,open}:{data:Navigation;table:Table;filter:string;currentStage:number|null;open?:(d:Detail)=>void}) {
  const points=data[table].points.filter(p=>filter==='all'||(filter==='stage'?p.stage===currentStage:
    !p.evidence.length&&(currentStage===null||p.stage===currentStage||p.pending.length)));
  const rows=[...points].sort((a,b)=>b.stage-a.stage||a.column-b.column);
  return <div className="cn-table-wrap"><table className="cn-table"><thead><tr>{['点位','学段','维度','证据或规划','状态'].map(h=><th key={h}>{ht(h)}</th>)}</tr></thead>
    <tbody>{rows.map(p=><tr key={p.id} className={p.stage===data.stage?'cn-current-row':''}><td>{open?<button className="cn-link" onClick={()=>open({table,id:p.id})}>{table.toUpperCase()} {p.id}</button>:p.id}</td>
      <td>{ht(data.stageNames[p.stage])}</td><td>{ht(data.columns[table][p.column])}</td>
      <td>{p.evidence[0]?.excerpt||p.plans[0]?.goal||p.pending[0]?.excerpt||'—'}</td><td><Chip status={p.status}/></td></tr>)}</tbody></table>
    {!rows.length&&<p className="cn-empty">{ht('当前无可显示的点位')}</p>}</div>;
}
function ProjectTable({data,open}:{data:Navigation;open?:(d:Detail)=>void}) {
  const rows=[...reverse(data.milestones).map((name,i)=>({name,kind:'level' as const,key:String(13-i),hint:data.requirements[12-i],proof:data.projectProof?.levels[12-i]})),
    ...Object.entries(core).map(([key,name])=>({kind:'field' as const,key,name,hint:data.reference?.projectBoundaries?.find(p=>p.key===key)?.indicator||'',proof:data.projectProof?.fields[key]})),
    ...data.groups.map((name,i)=>({kind:'group' as const,key:String(i+4),name,hint:'',proof:data.projectProof?.groups[i+4]}))];
  return <div className="cn-table-wrap"><table className="cn-table"><thead><tr><th>{ht('里程碑与要素')}</th><th>{ht('证据要求或摘录')}</th><th>{ht('状态')}</th></tr></thead><tbody>
    {rows.map(({kind,key,name,hint,proof})=><tr key={kind+key}><td>{open?<button className="cn-link" onClick={()=>open({kind,key})}>{kind==='level'?key+' · ':''}{ht(name)}</button>:ht(name)}</td><td>{proof?.excerpt||(hint?ht(hint):'—')}</td><td><Chip status={proof?proof.reviewStatus||'pending':'missing'}/></td></tr>)}
  </tbody></table></div>;
}
function PointDrawer({data,detail,act,onInbox,close,message}:{data:Navigation;detail:Detail;act:(input:Record<string,unknown>)=>Promise<boolean>;onInbox:()=>void;close:()=>void;message:string}) {
  const table='table' in detail?detail.table:null;
  const point=table&&'id' in detail?data[table].points[detail.id-1]:null;
  const proof='kind' in detail?(detail.kind==='level'?data.projectProof?.levels[Number(detail.key)-1]:detail.kind==='field'?data.projectProof?.fields[detail.key]:data.projectProof?.groups[detail.key]):null;
  const title=point&&table?table.toUpperCase()+' '+point.id+' · '+ht(data.columns[table][point.column]):
    'kind' in detail?ht(detail.kind==='level'?data.milestones[Number(detail.key)-1]:detail.kind==='field'?core[detail.key]:data.groups[Number(detail.key)-4]):'';
  const [tab,setTab]=useState('review');
  const [material,setMaterial]=useState('');
  const [excerpt,setExcerpt]=useState('');
  const [contribution,setContribution]=useState('');
  const [quantification,setQuantification]=useState<Record<string,string>>({});
  const [day,setDay]=useState(data.scope.asOf);
  const [reviewDates,setReviewDates]=useState<Record<string,string>>({});
  const [plan,setPlan]=useState(point?.plans[0]||{goal:'',action:'',due:''});
  const proofs=point?[...point.evidence,...point.pending]:proof?[proof]:[];
  return <Drawer title={title} close={close}>{message&&<p role="status">{ht(message)}</p>}
    {'kind' in detail&&detail.kind==='level'&&<p className="cn-note">{ht(data.requirements[Number(detail.key)-1])}</p>}
    <div className="cn-filters">{[['review','确认举证'],['collect','资料采集'],...(point?[['plan','点位规划']]:[])].map(([id,label])=><button key={id} aria-pressed={tab===id} onClick={()=>setTab(id)}>{ht(label)}</button>)}</div>
    {tab==='review'&&<>{!proofs.length&&<p className="cn-empty">{ht('暂无可核验依据')}</p>}
      {proofs.map(p=><article className="cn-evidence" key={p.id}><Chip status={p.reviewStatus||'pending'}/><p>{p.excerpt}</p>
        {p.quantification&&Object.entries(p.quantification).map(([key,value])=><p key={key}><strong>{ht(quantificationLabels[key]||key)}</strong>：{value}</p>)}
        <small>{data.materials.find(m=>m.id===p.materialId)?.name||p.materialId} · {p.effectiveDate||'—'}</small>
        {p.reviewStatus!=='approved'&&<label className="cn-review-date">{ht('举证日期')}<input required type="date" max={data.scope.asOf} value={reviewDates[p.id]??p.effectiveDate??''} onChange={e=>setReviewDates(d=>({...d,[p.id]:e.target.value}))}/></label>}
        <div className="cn-actions"><button className="secondary compact" onClick={()=>void act({action:'open-source',evidenceId:p.id})}>{ht('查看原始材料')}</button>
          {p.reviewStatus==='approved'?<button className="secondary compact" onClick={()=>void act({action:'review-navigation',status:'revoked',evidenceId:p.id,projectId:table?'':data.projectId})}>{ht('撤回举证')}</button>:
            <><button className="primary compact" disabled={!(reviewDates[p.id]??p.effectiveDate)} onClick={()=>void act({action:'review-navigation',status:'approved',effectiveDate:reviewDates[p.id]??p.effectiveDate,evidenceId:p.id,projectId:table?'':data.projectId})}>{ht('核验通过')}</button><button className="secondary compact" onClick={()=>void act({action:'review-navigation',status:'rejected',evidenceId:p.id,projectId:table?'':data.projectId})}>{ht('驳回')}</button></>}
        </div></article>)}</>}
    {tab==='collect'&&<form className="cn-form" onSubmit={async e=>{e.preventDefault();if(await act({action:'attach-navigation-evidence',detail,materialId:material,excerpt,effectiveDate:day,contribution,quantification,projectId:table?'':data.projectId}))setTab('review');}}>
      <label>{ht('选择已归档材料')}<select required value={material} onChange={e=>setMaterial(e.target.value)}><option value="">{ht('请选择')}</option>{data.materials.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
      <div className="cn-actions"><button type="button" className="secondary" disabled={!material} onClick={()=>void act({action:'queue',materialIds:[material]})}>{ht('分析所选材料')}</button><button type="button" className="secondary" onClick={onInbox}><FolderOpen size={16}/>{ht('前往资料收件箱')}</button></div>
      <label>{ht('原文摘录')}<textarea required minLength={3} maxLength={2000} value={excerpt} onChange={e=>setExcerpt(e.target.value)}/></label>
      {table&&<fieldset><legend>{ht('量化工具依据（可选，须引用同一材料）')}</legend>{Object.entries(quantificationLabels).map(([key,label])=><label key={key}>{ht(label)}<textarea maxLength={2000} value={quantification[key]||''} onChange={e=>setQuantification({...quantification,[key]:e.target.value})}/></label>)}</fieldset>}
      {!table&&<label>{ht('本人角色及贡献原文')}<textarea required minLength={3} maxLength={1000} value={contribution} onChange={e=>setContribution(e.target.value)}/></label>}
      <label>{ht('举证日期')}<input required type="date" max={data.scope.asOf} value={day} onChange={e=>setDay(e.target.value)}/></label><button className="primary" disabled={!table&&!data.projectId}>{ht('保存待核验依据')}</button>
    </form>}
    {point&&table&&tab==='plan'&&<form className="cn-form" onSubmit={async e=>{e.preventDefault();if(await act({action:'save-navigation',patch:{plan:{table,pointId:point.id,...plan}}}))close();}}>
      <label>{ht('目标')}<input required value={plan.goal} onChange={e=>setPlan({...plan,goal:e.target.value})}/></label>
      <label>{ht('行动')}<textarea required value={plan.action} onChange={e=>setPlan({...plan,action:e.target.value})}/></label>
      <label>{ht('完成日期')}<input required type="date" value={plan.due} onChange={e=>setPlan({...plan,due:e.target.value})}/></label>
      <div className="cn-actions"><button className="primary">{ht('保存规划')}</button>{point.plans.length>0&&<button type="button" className="secondary" onClick={()=>void act({action:'save-navigation',patch:{plan:{table,pointId:point.id,remove:true}}})}>{ht('撤回规划')}</button>}</div>
    </form>}
  </Drawer>;
}
function ReportMatrix({data,table}:{data:Navigation;table:Table}) {
  return <div className="cn-table-wrap"><table className="cn-table"><thead><tr><th>{ht('学段')}</th>
    {data.columns[table].map(col=><th key={col}>{ht(col)}</th>)}</tr></thead><tbody>
    {reverse(data.stageNames).map((stage,i)=><tr key={stage}><th>{ht(stage)}</th>{data[table].points.filter(p=>p.stage===11-i).map(p=>
      <td key={p.id}>{p.id} <Chip status={p.status}/></td>)}</tr>)}</tbody></table></div>;
}
function ReportSheets({student,report,unavailable}:{student:NonNullable<Props['student']>;report:Report;unavailable:string[]}) {
  if(report.document)return <article className="cn-report" lang={report.document.reportLocale}><MarkdownView content={report.document.content}/></article>;
  const data=report.navigation;
  const gap=data.progress.gaps.slice(0,3);
  return <article className="cn-report">
    <section className="cn-sheet cn-cover"><span>{ht('AI教育管家')}</span><h1>{ht('学业导航诊断报告')}</h1><p>{report.student?.name||student.name} · {report.student?.school||student.school}</p><dl><dt>{ht('评估范围')}</dt><dd>{data.scope.term} · {data.scope.asOf}</dd><dt>{ht('确认学段')}</dt><dd>{data.stage===null?'—':ht(data.stageNames[data.stage])}</dd><dt>{ht('关联项目')}</dt><dd>{data.projectName||'—'}</dd><dt>{ht('规则版本')}</dt><dd>{data.ruleVersion} · {ht('规则试算')}</dd><dt>{ht('报告版本')}</dt><dd>{report.id}</dd></dl></section>
    <section className="cn-sheet"><h2>{ht('整体解读')}</h2><p>ANI {nfmt(data.ani.score)} · {ht('已举证')} {data.ani.facts}/{data.ani.total}，{ht('已规划')} {data.ani.plans}。</p>
      <p>FEI {nfmt(data.fei.score)} · {ht('已举证')} {data.fei.facts}/{data.fei.total}，{ht('已规划')} {data.fei.plans}。</p><p>{ht('新版12学段指标仅计算已核验证据，规划另列；PMI及兼容LSI沿用原方案加权，不是90/130要素指标。')}</p><Peer data={data}/></section>
    <section className="cn-sheet"><h2>{ht('诊断摘要')}</h2><Instruments data={data}/><TargetSummary data={data}/><p>{ht('连续核验级别')} {data.pmi?.level??'—'}/13</p></section>
    <section className="cn-sheet"><h2>{ht('学业导航表')}</h2><ReportMatrix data={data} table="ani"/></section>
    <section className="cn-sheet"><h2>{ht('未来就业表')}</h2><ReportMatrix data={data} table="fei"/></section>
    <section className="cn-sheet"><h2>{ht('项目规划表')}</h2>{data.projectId?<ProjectTable data={data}/>:<p>{ht('尚未选择项目')}</p>}</section>
    <section className="cn-sheet"><h2>{ht('行动与依据')}</h2><ol>{gap.map(p=><li key={p.table+p.pointId}>{ht('补充举证')} {p.table.toUpperCase()} {p.pointId} · {p.due}</li>)}{gap.length<3&&data.pmi&&data.pmi.level<13&&<li>{ht('下一站')} · {ht(data.requirements[data.pmi.level])}</li>}{!gap.length&&!data.pmi&&<li>{ht('设置目标并安排检查日期')}</li>}</ol>
      {data.projectProof&&[...data.projectProof.levels,...Object.values(data.projectProof.fields),...Object.values(data.projectProof.groups)].filter(r=>r?.reviewStatus==='approved').map((r,i)=><p key={i}>PMI · {r?.effectiveDate} · {r?.excerpt} · {r?.sourceUri}</p>)}
      {unavailable.length>0&&<p className="cn-note">{ht('部分历史来源已失效或撤回')} · {unavailable.length}</p>}
      {tables.flatMap(t=>data[t].points.flatMap(p=>p.evidence.map(r=><p key={r.id}>{t.toUpperCase()} {p.id} · {r.effectiveDate} · {r.excerpt} · {r.sourceUri}{unavailable.includes(r.id)?' · '+ht('来源已失效'):''}</p>)))}
    </section>
  </article>;
}

export default function CareerNavigationPanel({student,tab,api,onTab,initialScope,onInbox,onEditStudent,onPlanProject,onExpert}:Props) {
  useHostUiLocale();
  const [data,setData]=useState<Navigation|null>(null);
  const [history,setHistory]=useState<History[]>([]);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [drawer,setDrawer]=useState<'scope'|'target'|Detail|null>(initialScope?'scope':null);
  const [filter,setFilter]=useState('stage');
  const [filterStage,setFilterStage]=useState<number|null>(null);
  const [report,setReport]=useState<Report|null>(null);
  const [unavailable,setUnavailable]=useState<string[]>([]);
  const request=useRef(0);
  const mounted=useRef(true);
  const working=useRef(false);
  async function call<T>(input:Record<string,unknown>) {
    if(!student||!api?.academicsGrowthAction)throw Error(ht('当前环境未连接 Windows 主机。'));
    const raw=await api.academicsGrowthAction({studentId:student.id,...input});
    const result=(typeof raw==='string'?JSON.parse(raw):raw) as {ok:boolean;message?:string}&T;
    if(!result?.ok)throw Error(result?.message||ht('成长数据处理失败。'));
    return result;
  }
  async function load() {
    const id=++request.current;
    try{
      const result=await call<{navigation:Navigation;careerHistory:History[]}>({action:'career-overview'});
      if(mounted.current&&id===request.current){setData(result.navigation);setHistory(result.careerHistory);}
    }catch(e){if(mounted.current&&id===request.current)setMessage((e as Error).message);}
  }
  useEffect(()=>{mounted.current=true;if(student)void load();const timer=window.setInterval(()=>{if(student&&!working.current)void load();},15000);
    return()=>{mounted.current=false;request.current++;window.clearInterval(timer);};},[student?.id,api]);
  async function act(input:Record<string,unknown>) {
    if(working.current)return false;
    working.current=true;setBusy(true);setMessage('');
    try{
      const result=await call<{queued?:number;report?:Report}>({...input,revision:data?.revision});
      if(!mounted.current)return false;
      if(result.report){reportRequest.current++;setReport(result.report);setUnavailable([]);void openReport(result.report.id);}
      if(input.action!=='open-source')setMessage(ht(input.action==='queue'?(result.queued?'已排入后台分析，结果会自动更新。':'没有新的待分析材料。'):'已保存，相关结果已重新计算。'));
      await load();return true;
    }catch(e){if(mounted.current){setMessage((e as Error).message);await load();}return false;}
    finally{working.current=false;if(mounted.current)setBusy(false);}
  }
  const reportRequest=useRef(0);
  async function openReport(reportId?:string) {
    const id=++reportRequest.current;
    try{
      const result=await call<{report:Report|null;unavailable:string[]}>({action:'career-report',reportId});
      if(mounted.current&&reportRequest.current===id){setReport(result.report);setUnavailable(result.unavailable);}
    }catch(e){if(mounted.current&&reportRequest.current===id)setMessage((e as Error).message);}
  }
  useEffect(()=>{if(tab==='career-report'&&!report&&student)void openReport();},[tab,student?.id]);
  const matrix=tab==='career-ani'?'ani':tab==='career-fei'?'fei':null;
  const isReport=tab==='career-report';
  if(!student)return <section className="panel">{ht('请先选择或新建学生档案。')}</section>;
  if(!data)return <section className="panel" role="status"><p>{ht(message)||ht('正在读取成长数据…')}</p>{message&&<button className="secondary" onClick={()=>void load()}>{ht('重试')}</button>}</section>;
  const openScope=()=>setDrawer('scope');
  const openStage=(stage:number)=>{setFilterStage(stage);setFilter('stage');onTab('career-ani');};
  const save=()=>void act({action:'save-career-report'});
  const print=()=>{
    const report=document.querySelector('.cn-report');
    if(!report)return;
    const surface=document.createElement('div');surface.className='cn-print-surface';surface.append(report.cloneNode(true));
    document.body.append(surface);document.body.classList.add('cn-printing');
    window.addEventListener('afterprint',()=>{surface.remove();document.body.classList.remove('cn-printing');},{once:true});window.print();
  };
  return <div className="cn">
    <header className="cn-heading"><div><h2>{ht(isReport?'诊断报告':matrix?(matrix==='ani'?'学业导航表':'未来就业表'):tab==='career-pmi'?'项目规划表':'学业导航驾驶舱')}</h2>
      <p>{student.name} · {hostGradeDisplayName(student.grade)||ht('年级位置待确认')} · {data.scope.term||ht('评估范围待确认')} · {data.projectName||ht('项目待选择')}</p></div>
      <div className="cn-actions">{(!matrix&&tab!=='career-pmi')&&<button className="secondary cn-expert" onClick={()=>onExpert(isReport?report?.id:history.at(-1)?.id)}><UserRound size={16}/>{ht('请真人专家解读')}</button>}
        {!isReport&&<button className="secondary" disabled={busy} onClick={()=>void act({action:'queue'})}><RefreshCw size={15}/>{ht('更新资料分析')}</button>}
        <button className="primary" onClick={openScope}>{ht(data.scopeConfirmed?'调整评估范围':'确认评估范围')}</button></div>
    </header>
    {message&&<p className="cn-notice" role="status">{ht(message)}</p>}
    {!isReport&&<ReferenceSummary data={data} table={matrix||undefined} open={d=>setDrawer(d)}/>}
    {matrix?<Panel title={indices[matrix]} aside={<span>{nfmt(data.assessed?data[matrix].score:null)} · {data[matrix].facts}/{data[matrix].total}</span>}>
      <div className="cn-filters">{[['stage','按学段'],['all','全部点位'],['gaps','待补录']].map(([id,label])=><button key={id} aria-pressed={id===filter} onClick={()=>setFilter(id)}>{ht(label)}</button>)}
        {filter==='stage'&&<select aria-label={ht('选择学段')} value={filterStage??data.stage??''} onChange={e=>setFilterStage(Number(e.target.value))}><option value="" disabled>{ht('请选择')}</option>{data.stageNames.map((s,i)=><option key={s} value={i}>{ht(s)}</option>)}</select>}</div>
      <Matrix data={data} table={matrix} filter={filter==='stage'&&filterStage===null&&data.stage===null?'all':filter} currentStage={filterStage??data.stage} open={setDrawer}/>
    </Panel>:tab==='career-pmi'?<><Panel title="项目评估" aside={<button className="secondary" onClick={onPlanProject}>{ht('创建项目草稿')}</button>}><div className="cn-actions"><button className="secondary" onClick={openScope}>{ht('关联项目')}</button><strong>{data.projectName||ht('尚未选择项目')}</strong>{data.pmi&&<span>PMI {nfmt(data.assessed?data.pmi.score:null)} · {ht('连续核验级别')} {data.pmi.level}/13 · {ht('核心要素')} {data.pmi.coreCount}/3 · {ht('支撑要素')} {data.pmi.groupCount}/12</span>}</div></Panel>
      {data.projectId&&<><ProjectRoute data={data} open={setDrawer}/><Panel title="项目证据"><ProjectTable data={data} open={setDrawer}/></Panel></>}</>:isReport?<>
      <div className="cn-actions"><button className="secondary" disabled={busy} onClick={save}><RefreshCw size={15}/>{ht('生成当前诊断报告')}</button>{report&&<><select aria-label={ht('报告版本')} value={report.id} onChange={e=>void openReport(e.target.value)}>{reverse(history).map(h=><option key={h.id} value={h.id}>{h.scope.asOf} · {h.at.slice(11,19)} · {h.id.slice(0,8)}</option>)}</select><button className="primary" onClick={print}><Printer size={16}/>{ht('打印 / 保存 PDF')}</button></>}</div>
      {report?<ReportSheets student={student} report={report} unavailable={unavailable}/>:<p className="cn-empty">{ht('确认评估范围后可生成诊断报告。')}</p>}
    </>:<>
      <Instruments data={data} onTab={onTab}/>
      <TargetSummary data={data} edit={()=>setDrawer('target')}/>
      <Trend history={history} save={save} open={id=>{void openReport(id);onTab('career-report');}}/>
      <div className="cn-pair"><Radar data={data}/><Peer data={data}/></div>
      <div className="cn-pair cn-navigation-pair"><GrowthAxis data={data} openStage={openStage}/><ProjectRoute data={data} open={setDrawer}/></div>
      <Panel title="下一步行动"><div className="cn-action-list">
        {data.progress.gaps.slice(0,3).map(g=><button key={g.table+g.pointId} onClick={()=>setDrawer({table:g.table,id:g.pointId})}><Flag size={18}/><span>{ht('补充举证')} {g.table.toUpperCase()} {g.pointId} · {g.due}</span><ArrowRight size={16}/></button>)}
        {!data.progress.gaps.length&&<button onClick={()=>setDrawer('target')}><Compass size={18}/><span>{ht('设置目标并安排检查日期')}</span><ArrowRight size={16}/></button>}
        <button onClick={onInbox}><FolderOpen size={18}/><span>{ht('前往资料收件箱')}</span><ArrowRight size={16}/></button>
        <button onClick={()=>onTab('career-report')}><FileText size={18}/><span>{ht('查看诊断报告')}</span><ArrowRight size={16}/></button>
      </div></Panel>
    </>}
    {drawer==='scope'&&<Drawer title="学业导航评估" close={()=>setDrawer(null)}>{message&&<p role="status">{ht(message)}</p>}<ScopeForm data={data} onEditStudent={onEditStudent} onSave={async (scope,projectId)=>{const ok=await act({action:'save-navigation',patch:{scope,projectId}});if(ok)setDrawer(null);return ok;}}/></Drawer>}
    {drawer==='target'&&<Drawer title="确认目标与计划" close={()=>setDrawer(null)}>{message&&<p role="status">{ht(message)}</p>}<TargetForm data={data} defaultGoal={student.goal} onSave={async target=>{const ok=await act({action:'save-navigation',patch:{target,goal:target.title}});if(ok)setDrawer(null);return ok;}}/></Drawer>}
    {drawer&&typeof drawer==='object'&&<PointDrawer key={JSON.stringify(drawer)} data={data} detail={drawer} message={message} act={act} onInbox={onInbox} close={()=>setDrawer(null)}/>}
  </div>;
}
