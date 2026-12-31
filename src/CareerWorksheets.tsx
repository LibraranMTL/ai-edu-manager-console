import React from 'react';
import { createHostUiLocalizer } from '../shared/host-ui-localization.cjs';
import catalog from '../shared/host-ui-en.json';
import './career-worksheets.css';

type Key = 'ani'|'fei';
type Detail = {table:Key;id:number}|{kind:'level'|'field'|'group';key:string};
type Evidence = {excerpt:string; reviewStatus?:string;effectiveDate?:string};
type Point = {id:number;stage:number;column:number;status:string;evidence?:Evidence[];pending?:Evidence[];plans?:{goal:string}[]};
type Metric = {points:Point[];score:number;facts:number;total:number;plans:number};
export type SheetData = {
  scope?:{asOf:string};stageNames:string[];columns:Record<Key,string[]>;stage?:number|null;assessed:boolean;ani:Metric;fei:Metric;
  milestones:string[];requirements:string[];groups?:string[];projectName:string;
  projectProof:{levels:(Evidence|null)[];fields:Record<string,Evidence|null>;groups:Record<string,Evidence|null>}|null;
  pmi:{level:number;score:number}|null;target?:{title:string;due:string}|null;goal?:string;
};
type Props = {data:SheetData;locale:string;open?:(detail:Detail)=>void};
const labels:Record<string,string>={evidence:'已举证',both:'举证＋规划',pending:'待核验',plan:'已规划',missing:'缺资料',approved:'已核验',rejected:'已驳回',revoked:'已撤回'};
const localizers = {en:createHostUiLocalizer(catalog,{locale:'en'}),'zh-CN':createHostUiLocalizer(catalog,{locale:'zh-CN'})};
function language(locale:string){
  const en=/^en/.test(locale);
  return {en, t:(zh:string,english:string)=>en?english:zh, text:localizers[en?'en':'zh-CN'].text};
}
const ages=['0–3','3–6','7–8','9–10','11–12','13–15','16–18','19–23','24–28','18–65','18–80','18–80'];
const phases=['感官探索期','游戏表现期','规则适应期','兴趣结晶期','项目孵化期','专业倾向期','倾向迭代期','就业规划期','规划执行期','规划兑现期 1','规划兑现期 2','规划兑现期 3'];
const phasesEn=['Sensory discovery','Play','Rules and routines','Interests','Project incubation','Specialization','Refinement','Career planning','Implementation','Realization 1','Realization 2','Realization 3'];
const focus=['小学 · 基础认知','中学 · 综合应用','大学 · 创新突破','就业 · 效率提升','创业 · 效能提升','产业 · 链主地位'];
const focusEn=['Foundations','Application','Innovation','Employment','Enterprise','Industry'];
const concepts=['知','力','功','率','效','利'];
const explanations=['在认知框架中弥补六类知识','将知识变为能力','在力方向上移动一段距离','单位时间成本最优','有用功与总功比','护城河与稳定利润'];
const conceptsEn=['Knowledge','Skills','Results','Efficiency','Impact','Value'];
function band(i:number){return i<5?0:i<7?1:i<9?2:i-6;}
function Widths({widths}:{widths:number[]}){
  const total=widths.reduce((a,b)=>a+b,0);
  return <colgroup>{widths.map((w,i)=><col key={i} style={{width:100*w/total+'%'}}/>)}</colgroup>;
}
function Footer({data,locale,code,cols}:{data:SheetData;locale:string;code:Key|'pmi';cols:number}){
  const {t}=language(locale);
  const project=code==='pmi', metric=data[code];
  const facts=project?(data.pmi?.level??0):data[code].facts;
  const total=project?13:data[code].total;
  const missing=project?[]:data[code].points.filter(p=>!['both','evidence'].includes(p.status));
  const next=missing.find(p=>p.stage===data.stage)??missing[0];
  const title=code==='ani'?t('学业导航指数','Academic Navigation Index'):project?t('项目成熟指数','Project Maturity Index'):t('未来就业指数','Future Employment Index');
  const left=code==='fei'?5:4;
  const rows=[
    [t('我目前的态势如何？','Where am I now?'),(project?t('连续核验级别','Verified levels'):t('已举证','Evidence'))+' '+facts+'/'+total+(project?'':' · '+t('已规划','Planned')+' '+data[code].plans)],
    [t('我希望未来的态势？','What is my goal?'),data.target?.title||data.goal||'—'],
    [t('我前进的障碍是什么？','What needs attention?'),project?t('尚未连续核验','Levels remaining')+' '+(total-facts):t('尚未举证','Without evidence')+' '+(total-facts)],
    [t('我应如何采取行动？','What is next?'),project?(data.pmi&&facts<13?t('核对第','Check level ')+(facts+1)+t('级凭证',''):'—'):next?t('核对点位','Check point')+' '+next.id:'—']
  ];
  return <tbody className="cw-foot">
    <tr><th colSpan={left}>{title} {code.toUpperCase()}</th><td colSpan={cols-left}>{data.assessed&&metric?metric.score.toFixed(2):'—'} · {project?t('原方案加权参考','Weighted reference'):t('12 学段举证覆盖','Evidence across 12 stages')}</td></tr>
    {rows.map(([q,a],i)=><tr key={q}>{!i&&<th rowSpan={4}>{t('规划','Plan')}</th>}<th colSpan={left-1}>{q}</th><td colSpan={cols-left}>{a}</td></tr>)}
    <tr><th colSpan={left}>{t('备注','Notes')}</th><td colSpan={cols-left}>{project?t('空白金额无已核实数据，金额单位为万元。','Blank amounts are unknown. Unit: CNY 10,000.'):t('黄色为参考表重点区域。规划与待核验资料不计为已举证。','Yellow marks focus areas. Plans and pending materials do not count as evidence.')}</td></tr>
  </tbody>;
}

export function NavigationSheet({data,table,locale,open,filter='all',currentStage=null}:Props&{table:Key;filter?:string;currentStage?:number|null}){
  const {en,t,text}=language(locale);
  const ani=table==='ani', columns=data.columns[table], width=columns.length;
  const matches=(p:Point)=>filter==='all'||(filter==='stage'?p.stage===currentStage:!['both','evidence'].includes(p.status)&&(currentStage===null||p.stage===currentStage||!!p.pending?.length));
  const rows=data.stageNames.map((_,i)=>i).reverse().map(i=>({i,points:data[table].points.filter(p=>p.stage===i)})).filter(r=>r.points.some(matches));
  const names=ani?[['管理 A','管理 B','管理 C','基础类','产品类','方法类'],['文字要求类','数学模型类','量质效指标类','计量单位类','产品与服务','工艺与方法'],['L','M','E','S','E','T'],columns,['作家等','数学家等','企业家等','科学家等','工程师等','技师等']]:[columns,['20%','10%','60%','10%'],['教育制度','岗位能力','科研项目评价','成果评价']];
  const english=ani?[['Mgmt A','Mgmt B','Mgmt C','Basic','Product','Method'],['Writing','Models','Metrics','Units','Services','Process'],names[2],columns,['Writers','Mathematicians','Founders','Scientists','Engineers','Technicians']]:[columns,names[1],['Education','Job skills','Research','Outcomes']];
  const groups=ani?[[t('管理标准（制度创新）','Management standards'),t('技术标准（技术创新）','Technical standards')],[t('社会科学 · 人的发展规律','Social sciences'),t('自然科学 · 物质运动规律','Natural sciences')],[t('文科 · 德智体美劳','Humanities'),t('工科 · 德智体美劳','Engineering')]]:[[t('学历教育（保底线）20%','Formal education 20%'),t('科技教育（拉高线）80%','STEM education 80%')]];
  if(!rows.length)return <p className="cn-empty">{text('当前无可显示的点位')}</p>;
  return <div className="cw-scroll" lang={locale}><table className={'cw-grid cw-'+table} aria-label={text(ani?'学业导航表':'未来就业表')}>
    <Widths widths={ani?[28,28,35,35,64,37,37,37,37,37,37]:[28,28,35,35,62,56,56,63,56]}/>
    <thead><tr><th rowSpan={1+groups.length+names.length} colSpan={5} className="cw-corner">
      <b>{t('科教产人','Science · Education · Industry · People')}</b>
      {t('协同性 / 立德 · 科教产人一表通','Coordination and character')}<br/>{t('系统性 / 新格局 · 校家社我一表通','School · Family · Community · Self')}
    </th><th colSpan={width}>{ani?t('标准体系','Standards'):t('教育强国建设规划纲要（2024–2035）· 立德树人','Education development plan 2024–2035')}</th></tr>
    {groups.map((pair,i)=><tr key={i} className={i?'cw-green':''}>{pair.map(label=><th colSpan={width/2} key={label}>{label}</th>)}</tr>)}
    {(en?english:names).map((row,i)=><tr key={i} className={ani&&i>=3?'cw-green':''}>{row.map((label,c)=><th key={c} scope="col">{text(label)}</th>)}</tr>)}</thead>
    <tbody>{rows.map(({i,points},r)=>{
      const group=band(i);
      const span=(fn:(idx:number)=>number)=>r&&fn(rows[r-1].i)===fn(i)?0:rows.filter(row=>fn(row.i)===fn(i)).length;
      const section=span(n=>Number(n>=9)), count=span(band);
      return <tr key={i} data-stage={i}>
        {!!section&&<th rowSpan={section}>{i>=9?t('需求业','Work'):t('学供给','Study')}</th>}
        {!!count&&<><th rowSpan={count}>{(en?focusEn:focus)[group]}</th><th rowSpan={count} className="cw-concept">{(en?conceptsEn:concepts)[group]}{!en&&<small>{explanations[group]}</small>}</th></>}
        <th className={'cw-yellow'+(i===data.stage?' cw-current':'')} scope="row">{ages[i]}{t('岁','')}<br/>{text(data.stageNames[i])}</th>
        <th className="cw-yellow">{(en?phasesEn:phases)[i]}</th>
        {columns.map((label,c)=>{
          const p=points.find(point=>point.column===c);
          if(!p||!matches(p))return <td key={c} className="cw-muted">—</td>;
          const snippet=p.evidence?.[0]?.excerpt||p.plans?.[0]?.goal||p.pending?.[0]?.excerpt;
          const state=text(labels[p.status]||p.status);
          const title=[table.toUpperCase()+' '+p.id,text(data.stageNames[i]),text(label),state,snippet].filter(Boolean).join(' · ');
          const cell=<><strong>{p.id}</strong><small>{state}</small></>;
          return <td className={(ani?c%3!==0:c===1||c===2)?'cw-yellow':''} key={c} data-point={p.id} title={title}>
            {open?<button type="button" aria-label={title} onClick={()=>open({table,id:p.id})}>{cell}</button>:cell}</td>;
        })}
      </tr>;
    })}</tbody>
    <Footer data={data} locale={locale} code={table} cols={5+width}/>
  </table></div>;
}


export function ProjectSheet({data,locale,open}:Props){
  const {en,t,text}=language(locale);
  const proof=data.projectProof;
  const activate=(detail:Detail,label:string)=>open?<button type="button" onClick={()=>open(detail)}>{label}</button>:label;
  const excerpt=(value:string)=>value.length>38?Array.from(value).slice(0,36).join('')+'…':value;
  const status=(item?:Evidence|null)=>text(labels[item?item.reviewStatus||'pending':'missing']||'—');
  const levels=[...data.milestones].reverse();
  const prompts=[t('问题意识','Questions'),t('探究能力','Inquiry'),t('反思改进','Reflection'),t('合作能力','Collaboration')];
  const fields=['name','baseline','qcd','problem','testing','role'];
  const names=['项目名称','比较基准','优化指标','真实问题','测试标准','本人贡献'];
  // A single stored benchmark covers all three comparisons; keep one evidence target (15).
  const parts=[
    [t('产业链','Industry'),t('上游','Inputs'),[7,8,9],9],
    ['',t('本级','Project'),[1,2,3],0],
    ['',t('下游','Uses'),[4,5,6],0],
    [t('知识链','Knowledge'),t('标准','Standards'),[10,11],5],
    ['',t('产权','IP'),[12,13,14],0],
    [t('竞争力','Position'),t('全球比','Global'),[15,16,17],3],
    [t('补充','More'),t('举证','Proof'),[18,19,20],3]
  ] as const;
  return <div className="cw-scroll" lang={locale}><table className="cw-grid cw-pmi" aria-label={text('项目规划表')}>
    <Widths widths={en?[30,30,21,44,97,76,28,28,28,38]:[21,21,28,35,71,99,35,36,35,36]}/>
    <thead><tr><th colSpan={4} rowSpan={2}>{t('权责发生制','Accrual basis')}<br/>{t('统一度量衡','Common measures')}</th>
      <th colSpan={2}>{t('Q（级别）18','Q · Level 18')}</th><th colSpan={3}>{t('C（万元）19','C · CNY 10,000 · 19')}</th><th>D 20</th></tr>
      <tr>{[t('13 级里程碑','13 milestones'),t('该级别的技术凭证 · 管理标准 + 技术标准','Evidence and standards'),t('投资总额','Total'),t('自筹经费','Own'),t('财补基金','Grants'),t('年月日','Date')].map(h=><th key={h}>{h}</th>)}</tr>
    </thead>
    <tbody>{levels.map((name,i)=>{
      const n=13-i, item=proof?.levels[n-1];
      const group=({13:t('创业就业','Work'),6:t('大学','College'),4:t('中学','Secondary'),2:t('小学','Primary')} as Record<number,string>)[n];
      const tone=n>=4&&n<=7?'cw-gold':'';
      return <tr key={n} data-level={n}>
        {!i&&<th rowSpan={13}>{t('生产力 · 科技','Technology')}</th>}{group&&<th rowSpan={n===13?7:2}>{group}</th>}
        <th className={tone}>{n}{t('级','')}</th><th className={tone}>{activate({kind:'level',key:String(n)},text(name))}</th>
        <td className={tone}>{text(data.requirements[n-1])}</td>
        <td className={n<5?'cw-green':'cw-yellow'} title={item?.excerpt}>{item?<>{excerpt(item.excerpt)} · {status(item)}</>:prompts[n-1]||'—'}</td>
        {[0,1,2].map(k=><td className="cw-yellow" key={k}>—</td>)}<td className="cw-yellow">{item?.effectiveDate||'—'}</td>
      </tr>;
    })}<tr><th colSpan={4}>{t('小计','Subtotal')}</th><td colSpan={2}>{t('连续核验级别','Verified levels')} {data.pmi?.level??'—'}/13</td><td colSpan={4} className="cw-yellow">—</td></tr></tbody>
    <tbody>{parts.map(([chain,section,ids,span])=>ids.map((id,i)=>{
      const field=id<=3||id>=18;
      const index=id>=18?id-15:id-1;
      const key=field?fields[index]:String(Math.min(id,15));
      const item=field?proof?.fields[key]:proof?.groups[key];
      const comparison=id>=15&&id<=17;
      const label=field?text(names[index]):comparison?[t('领跑','Leading'),t('并跑','Alongside'),t('跟随','Following')][id-15]:text(data.groups?.[id-4]||'—');
      const detail:Detail={kind:field?'field':'group',key};
      return <tr key={id}>
        {!i&&!!span&&<th rowSpan={span}>{chain}</th>}{!i&&<th rowSpan={ids.length}>{section}</th>}
        <th colSpan={2}>{comparison?id+' '+label:activate(detail,(id<18?id+' ':'')+label)}</th>
        {(!comparison||i===0)&&<td colSpan={6} className="cw-yellow" rowSpan={comparison?3:1} title={item?.excerpt}>
          {comparison&&activate(detail,text('竞争力对标')+' · ')}{excerpt(item?.excerpt||(id===1?data.projectName:'')||'—')} · {status(item)}
        </td>}
      </tr>;
    }))}</tbody>
    <Footer data={data} locale={locale} code="pmi" cols={10}/>
  </table></div>;
}


// Only render the saved report's own snapshot. Never substitute the current overview.
export function WorksheetReport({data,content,locale,unavailable,render}:Props&{content:string;unavailable:number;render:(source:string)=>React.ReactNode}){
  const {text,t}=language(locale);
  const start=content.indexOf('\n## '+text('学业导航表')+'\n');
  const appendix=content.indexOf('\n## '+text('证据或规划')+'\n',start);
  if(start<0||!data?.ani?.points||!data?.fei?.points||!data.milestones)return <>{render(content)}</>;
  return <>
    <section className="cn-sheet">
      {!!unavailable&&<p role="status">{text('部分历史来源已失效或撤回')} · {unavailable}</p>}
      {render(content.slice(0,start))}
    </section>
    {(['ani','fei','pmi'] as const).map(key=><section key={key} className="cn-sheet cn-worksheets">
      <h2>{text(key==='ani'?'学业导航表':key==='fei'?'未来就业表':'项目规划表')} · {data.scope?.asOf}</h2>
      {key==='pmi'?<><p>{data.projectName||text('尚未选择项目')}</p><ProjectSheet data={data} locale={locale}/></>:
        <NavigationSheet data={data} table={key} locale={locale}/>}
    </section>)}
    {appendix>start?<section className="cn-sheet">{render(content.slice(appendix))}</section>:
      <details className="cn-sheet"><summary>{t('原版报告明细','Original report details')}</summary>{render(content.slice(start))}</details>}
  </>;
}
