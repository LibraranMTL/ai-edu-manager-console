'use strict';
const {catalog,pretty}=require('./health-indicators.cjs');
const titles={
  health_management_advice:['健康管理建议','Health management recommendations'],health_summary:['健康摘要','Health summary'],health_checkup:['体检指标','Check-up measurements'],
  health_events:['检查与就诊（Visits）','Visits and examinations'],health_trend:['健康指标趋势','Measurement trends'],
  health_synthesis:['多来源健康汇总','Health sources compared'],combined_report:['学业与健康综合报告','Learning and health report'],
  learning_report:['学情报告摘要','Learning summary'],stage:['阶段总结','Stage summary'],changes:['阶段变化','Changes'],
  profile:['学习画像','Learning profile'],daily:['每周行动建议','Weekly action plan']
};
const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dates=w=>!w?'—':w.start===w.end?w.start:w.start+' – '+w.end;
const signed=n=>n==null?'—':(n>0?'+':'')+n;
const rate=(n,d)=>d?n+' / '+d+' · '+(100*n/d).toFixed(1)+'%':'—';
const where=p=>['page','line','column'].map((k,i)=>p?.[k]!=null?'PLC'[i]+'.'+p[k]:'').filter(Boolean).join(' ');
const day=d=>Date.parse(d)/86400000;
const scale=(min,max,left,right)=>x=>min===max?(left+right)/2:left+(right-left)*(x-min)/(max-min);
function message(a,t,historical=false){
  return {
    unknown_period:t('学情缺少明确起止日，两域分别展示。','No verified learning period. The two records are shown separately.'),
    separate_periods:historical?t('学情周期内没有独立核验的健康原件记录。历史知识证据另见下节。','No independently verified original records in this learning period. See imported historical knowledge below.'):
      t('学情周期内没有可用健康记录。请补充同期、带日期的原件。','No usable health evidence in this learning period. Add dated originals for this period.'),
    single_point:t('同期没有同一指标的两次有效测量。请保留下一次同项目的日期和单位。','No repeated measure in the period. Keep the date and unit with the next reading.'),
    comparable:t('变化量按同期最近两次有效测量计算。','Changes use the last two eligible dates in this period.')
  }[a.status];
}
const css=`
*{box-sizing:border-box}html{color:#193637;background:white;font:15px/1.58 system-ui,"Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums}
body{max-width:980px;margin:auto;padding:clamp(12px,3vw,36px);overflow-wrap:anywhere}
header{border-top:4px solid #116459;padding-top:12px}h1,h2,h3,p,figure,blockquote{margin:0 0 9px}
h1{font-size:clamp(22px,4vw,31px);line-height:1.25}h2{font-size:18px;margin-top:24px;border-bottom:1px solid #cddedb;padding-bottom:5px}
h3{font-size:15px}small,footer{color:#506769;font-size:13px}b,strong{color:#095f55}
header,footer{margin-bottom:16px}blockquote{border-left:3px solid #4168ac;padding:8px 14px;white-space:pre-wrap;background:#f5f8fd}
dl,.plots{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(100%,270px),1fr))}
dl{margin:14px 0}dl div,figure{border:1px solid #d5e4e0;padding:12px;border-radius:10px}dt{font-size:13px;color:#496566}dd{margin:3px 0 0;font-weight:650}
svg{display:block;width:100%;height:auto}figure{break-inside:avoid}figcaption{font-size:13px}
table{border-collapse:collapse;width:100%;text-align:left;font-size:14px;margin-bottom:12px}td,th{padding:8px 5px;border-bottom:1px solid #dae4e3;vertical-align:top}th{background:#f0f7f5}
.conflict{color:#913821;font-weight:bold}.ref{font:12px/1.55 ui-monospace,monospace;color:#526568;word-break:break-all}
.track{height:10px;margin:8px 0;background:#deebe9;border-radius:3px}.track i{background:#385fa7;height:100%;display:block}
@media screen and (max-width:520px){table,tbody,tr,td{display:block}thead{position:absolute;clip-path:inset(100%)}td{border:0;padding:1px}tr{padding:8px 0;border-bottom:1px solid #bfd1cd}td:before{content:attr(data-key) "  ";color:#506769;font-size:12px;display:inline-block;min-width:34%;padding-right:6px}}
@page{size:A4;margin:14mm}@media print{body{padding:0;font-size:10pt}html{print-color-adjust:exact}tr,blockquote,dl div{break-inside:avoid}h1,h2,h3{break-after:avoid}.plots{display:block}.plots figure{margin:7px auto;max-width:130mm}td,th{font-size:9pt}}
`;
function table(headers,rows){
  return '<table><thead><tr>'+headers.map(h=>'<th scope="col">'+safe(h)+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map(row=>'<tr>'+row.map((v,i)=>'<td data-key="'+safe(headers[i])+'">'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
}
function timeline(rows,a,t){
  const health=[...new Set(rows.filter(r=>r.event||r.notes?.length||Object.values(r.fields).some(v=>!v.conflict)).map(r=>r.date))];
  const submissions=Object.keys(a.tasks?.daily||{}).filter(d=>a.tasks.daily[d].submitted);
  const w=a.window,domain=[rows[0]?.date,rows.at(-1)?.date,w.start,w.end].filter(Boolean).sort();
  const x=scale(day(domain[0]),day(domain.at(-1)),14,346),at=d=>x(day(d));
  const label=t('学情周期、提交日与健康记录日','Learning period, submissions and health records');
  return `<figure><h3>${label}</h3>
    <svg viewBox="0 0 360 90" role="img" aria-label="${label}">
    <rect x="${at(w.start)-2}" width="${at(w.end)-at(w.start)+4}" y="5" height="58" fill="#e2ecfc"/>
    <path d="M14 22H346M14 48H346" stroke="#839799" stroke-dasharray="2 4"/>
    ${submissions.map(d=>`<rect x="${at(d)-3}" y="19" width="6" height="6" fill="#365ca6"><title>${d} · ${a.tasks.daily[d].submitted}</title></rect>`).join('')}
    ${health.map(d=>`<circle cx="${at(d)}" cy="48" r="3" fill="#09665b"><title>${d}</title></circle>`).join('')}
    <g fill="#284b50" font-size="11"><text x="10" y="80">${domain[0]}</text><text x="350" y="80" text-anchor="end">${domain.at(-1)}</text></g></svg>
    <figcaption>${t('浅蓝底为所选学情周期。上排方块为练习卡首次提交日，下排圆点为有效健康记录日。空白处没有可用记录。','Shading marks the learning window. Top squares mark first submissions. Lower dots mark eligible health dates. Blank areas have no eligible records.')}</figcaption></figure>`;
}
function plot(label,s,t){
  const p=s.points,last=s.latest,first=p[0],prev=p.at(-2);
  const low=p.reduce((n,v)=>Math.min(n,v.value),first.value),high=p.reduce((n,v)=>Math.max(n,v.value),first.value);
  const x=scale(day(first.date),day(last.date),68,302),y=scale(low,high,69,13);
  const title=label+' · '+last.value+' '+last.unit;
  return `<figure><h3>${safe(title)}</h3>
    ${prev?`<svg viewBox="0 0 312 99" role="img" aria-label="${safe(title)}">
      ${[...new Set([low,high])].map(n=>`<path stroke="#bbd3d0" d="M64 ${y(n)}H306"/><text text-anchor="end" x="60" y="${y(n)+4}" font-size="11" fill="#506769">${n}</text>`).join('')}
      ${p.map(v=>`<circle cx="${x(day(v.date))}" cy="${y(v.value)}" r="3.4" fill="#09665b"><title>${v.date} · ${v.value} ${safe(v.unit)}</title></circle>`).join('')}
      <g font-size="11" fill="#506769"><text x="5" y="93">${first.date}</text><text x="308" y="93" text-anchor="end">${last.date}</text></g></svg>`:''}
    <figcaption>${last.date} · ${prev?t('较 ','vs ')+prev.date+' ('+prev.value+') <b>'+signed(s.delta)+' '+safe(last.unit)+'</b>':t('仅一次读数','Single reading')}</figcaption></figure>`;
}
function comparison(a,t,label){
  if(!a.comparison)return '';
  const {halves,changes}=a.comparison;
  const value=p=>p.date+' · '+p.value+' '+safe(p.unit);
  return '<h3>'+t('同一周期前后段对照','Earlier and later parts of the same window')+'</h3>'+
    table([t('记录','Record'),...halves.map(dates),t('差值','Change')],[
      [t('首次提交张数','First submissions'),...halves.map(h=>h.submitted),signed(halves[1].submitted-halves[0].submitted)],
      [t('提交天数','Days with submissions'),...halves.map(h=>h.activeDays),signed(halves[1].activeDays-halves[0].activeDays)],
      ...changes.map(c=>[safe(label(c.key)),value(c.before),value(c.after),signed(c.delta)+' '+safe(c.after.unit)])
    ])+'<p>'+t('按日历中点分段，各取段内最后一次有效测量。两段的作业量、天数和测量频率可能不同，不能据此判断成绩或推断原因。','Split at the calendar midpoint, using the last eligible reading in each half. Workload, duration and sampling may differ. These counts do not establish achievement or causation.')+'</p>';
}
function learningSection(a,rows,t,label,historical){
  const tasks=a.tasks;
  let html='<h2>'+t('同期对照','Aligned evidence')+'</h2><p>'+message(a,t,!!historical)+'</p>';
  if(!a.window)return html;
  if(!a.pairs.length&&!a.advisory)html+='<small>'+t('暂无可核对的同期主题摘录，以下只统计现有记录。','No verified paired excerpts. Only recorded observations and counts are shown.')+'</small>';
  html+=`<dl><div><dt>${t('覆盖交集','Coverage intersection')}</dt><dd>${dates(a.overlap)}</dd></div>
    <div><dt>${t('同期有效健康记录日','Eligible health days')}</dt><dd>${a.matched.length}</dd></div></dl>`+timeline(rows,a,t)+comparison(a,t,label);
  html+='<h3>'+t('本期新建练习卡提交率','Submission rate for cards created in this window')+'</h3>';
  if(!tasks?.total)html+='<p>'+(!tasks?t('练习记录不可核对，提交率留空。','Practice ledger unavailable. No rate calculated.'):t('同期无新增有效练习卡，提交率留空。','No eligible new cards. No rate calculated.'))+'</p>';
  else{
    html+=`<strong>${rate(tasks.submitted,tasks.total)}</strong><div class="track"><i style="width:${100*tasks.submitted/tasks.total}%"></i></div>
      <p>${t('首次提交与健康记录同日','First submissions and health records on the same day')} · ${a.coincident.length} ${t('天','days')} ${a.coincident.join(' · ')}</p>`;
    if(tasks.submitted<tasks.total)html+='<p>'+t('可回到练习卡查看本期未提交的项目。','Review cards without a submission in this window.')+'</p>';
    html+=table([t('月份','Month'),t('按新建月分组的提交率','By creation month'),t('提交日','Submission days'),t('健康记录日','Health days'),t('同日','Both')],
      a.monthly.map(m=>[m.month,m.cohort?rate(m.cohort.submitted,m.cohort.created):'—',m.submissionDays,m.healthDays,m.sameDays]));
    html+=table([t('日期','Date'),t('新建','New cards'),t('首次提交','First submissions')],Object.entries(tasks.daily).map(([d,r])=>[d,r.created,r.submitted]));
    html+='<p class="ref">'+t('练习卡记录版本','Practice record revision')+' · '+tasks.revision+'</p>';
  }
  html+='<small>'+dates(a.window)+' · '+t('按 UTC+8 统计本期新建且有效的练习卡，每张卡在期内首次提交计一次。排除已替换卡和计划。提交不代表答对。','UTC+8. Each eligible card created in the window counts once, with its first submission within the window. Excludes replaced cards and plans. Submission does not imply correctness.')+'</small>';
  if(a.pairs.length){
    html+='<h2>'+t('同主题原文对照','Related source excerpts')+'</h2>';
    html+=table([t('观察日','Date'),t('健康原文','Health excerpt'),t('学情原文','Learning excerpt')],a.pairs.map(p=>[p.date+' · '+p.source.slice(0,12),safe(p.healthQuote),safe(p.learningQuote)]));
  }
  return html;
}
function details(r,label,conflict){
  const values=Object.entries(r.fields).map(([k,v])=>{
    const loc=r.locations?.[k];
    return [label(k),v.value,v.unit,v.conflict?conflict:'',where(loc),loc?.rawValue?'('+loc.rawValue+' '+loc.rawUnit+')':''].filter(Boolean).join(' ');
  });
  if(r.event)values.push(r.event+' '+where(r.eventLocation));
  for(const n of r.notes||[])values.push(n.label+' · '+n.value+' '+where(n));
  return values;
}
function historySection(h,t,label,period){
  if(h.visits)return '<h2>'+t('历史检查与就诊分析','Historical visits and examination analysis')+'</h2>'+h.pages.map(p=>'<figure><h3>'+safe(p.date||'')+' · '+safe(p.title)+'</h3><small>'+safe(p.status)+' · '+safe(p.path)+'</small><blockquote>'+safe(p.excerpt)+'</blockquote><div class="ref">SHA-256 '+p.sha256+'</div></figure>').join('');
  let html='<h2>'+t('历史健康 Wiki 与新增指标','Historical health Wiki and new measurements')+'</h2>'+
    '<p>'+t('沿用既有健康知识及图册。历史点来自已授权的消化成果，新点来自原件提取；同日冲突及无法确认单位的读数不用于合并曲线。','Uses the imported knowledge and chart data. Historical points come from authorized derived records; new points come from original extraction. Conflicts and unverified units are excluded from merged curves.')+'</p>'+
    '<dl><div><dt>'+t('引用的历史知识页','Historical knowledge pages cited')+'</dt><dd>'+h.pages.length+'</dd></div><div><dt>'+t('历史指标记录日','Historical measurement days')+'</dt><dd>'+h.days.length+'</dd></div></dl>';
  if(period)html+='<p>'+t('学情周期内的历史指标记录日','Historical measurement days in the learning period')+' · '+h.alignedDays.length+' · '+safe(h.alignedDays.join(' · '))+'</p>';
  if(h.pages.length){
    html+='<h3>'+t('已消化知识摘录','Imported knowledge excerpts')+'</h3>';
    html+=h.pages.map(p=>'<figure><h3>'+safe(p.title)+'</h3><small>'+safe(p.topic)+' · '+t('历史知识页（原状态有效）','Historical knowledge page (source status: current)')+
      '</small><blockquote>'+safe(p.excerpt)+'</blockquote><div class="ref">'+safe(p.path)+' · SHA-256 '+p.sha256+
      (p.sources.length?'<br>'+p.sources.map(s=>safe(s.name)+' · '+s.sha256.slice(0,12)).join('<br>'):'')+'</div></figure>').join('');
  }
  if(h.writebacks?.length){
    html+='<h3>'+t('历史知识页增量回写','Incremental updates to historical knowledge')+'</h3><p>'+
      t('以下新原件已写回对应历史知识的受管增量页，原有知识页和原状态保留。','The following original-derived records have been written back to managed incremental pages. The historical pages retain their original contents and status.')+'</p>'+
      table([t('历史知识及版本','Historical page and version'),t('新增记录日期','New record dates'),t('回写知识页及原件','Update page and originals')],h.writebacks.map(u=>[
        safe(u.base.title)+'<br><small>'+safe(u.base.path)+' · '+u.base.sha256.slice(0,12)+'</small>',
        safe(u.dates.join(' · ')),safe('wiki/'+u.id+'.md')+'<br>'+u.sources.map(s=>safe(s.name)+' · '+s.sha256.slice(0,12)).join('<br>')
      ]));
  }
  if(h.trends.length){
    html+='<h3>'+t('历史与新增读数合并趋势','Merged historical and new measurement trends')+'</h3><p>'+
      t('蓝色为历史消化读数，绿色为新增原件读数；相同读数合并保留来源。','Blue marks imported derived readings; green marks new original-derived readings. Equal readings retain both sources.')+'</p><div class="plots">';
    for(const s of h.trends){
      const p=s.points,first=p[0],last=p.at(-1),low=Math.min(...p.map(v=>v.value)),high=Math.max(...p.map(v=>v.value));
      const x=scale(day(first.date),day(last.date),68,302),y=scale(low,high,69,13);
      const title=label(s.key)+' · '+safe(s.unit);
      html+='<figure><h3>'+safe(title)+'</h3><svg viewBox="0 0 312 99" role="img" aria-label="'+safe(title)+'">'+
        [...new Set([low,high])].map(n=>'<path stroke="#bbd3d0" d="M64 '+y(n)+'H306"/><text text-anchor="end" x="60" y="'+(y(n)+4)+'" font-size="11">'+n+'</text>').join('')+
        (p.some(v=>v.op)?'':'<polyline fill="none" stroke="#6485a4" stroke-width="1.6" points="'+p.map(v=>x(day(v.date))+','+y(v.value)).join(' ')+'"/>')+
        p.map(v=>v.op?'<text x="'+x(day(v.date))+'" y="'+y(v.value)+'">'+safe(v.op)+v.value+'</text>':'<circle cx="'+x(day(v.date))+'" cy="'+y(v.value)+'" r="3.4" fill="'+(v.referenceStatus==='high'||v.referenceStatus==='low'?'#c62828':v.origin==='legacy'?'#365ca6':'#09665b')+'"><title>'+v.date+' · '+v.value+' '+safe(s.unit)+'</title></circle>').join('')+
        '<g font-size="11"><text x="5" y="93">'+first.date+'</text><text x="308" y="93" text-anchor="end">'+last.date+'</text></g></svg>'+
        '<figcaption>'+first.date+' – '+last.date+' · '+p.length+' '+t('次读数','readings')+'</figcaption>'+
        table([t('日期','Date'),t('读数','Reading'),t('来源','Sources')],p.map(v=>[v.date,safe(v.op||'')+v.value+' '+safe(s.unit)+(v.references?.length?'<br>'+v.references.map(r=>safe(r.text)).join(' / '):''),
          t(v.origin==='original'?'原件':v.origin==='both'?'历史与原件':'历史知识',v.origin==='original'?'Original':v.origin==='both'?'Both':'Historical')+
          '<br>'+v.links.map(l=>safe(l.name)+' · '+safe(l.sha256?.slice(0,12)||'')).join('<br>')]))+'</figure>';
    }
    html+='</div>';
  }
  return html+'<p class="ref">'+t('历史知识版本','Historical knowledge revision')+' · '+h.version+'</p>';
}
function managementSection(m,t){
  const suggestions=[
    [t('记录覆盖','Record coverage'),m.last?t('最近可用记录日期：','Latest available record: ')+m.last:t('暂无明确记录日期。','No verified record date.'),t('新检查、就诊或措施记录到达后更新档案，保留原报告及日期。','Update the record when new examinations, visits or interventions arrive, preserving reports and dates.')],
    [t('证据质量','Evidence quality'),m.conflicts.length?t('存在冲突指标，需使用有明确来源的后续记录。','Conflicting measurements require evidence with an explicit source.'):t('保留单位、检测日期及报告参考区间。','Preserve units, test dates and reported reference intervals.'),t('仅将可比较的确切读数用于变化分析。','Use comparable exact readings for changes over time.')],
    [t('专业解读','Expert interpretation'),t('从原始报告、症状及措施记录查看相关证据。','Consult the original reports, findings and intervention records.'),t('需要针对健康情况作判断时，可授权当前报告给真人专家解读。','For individualized interpretation, share the current report with a qualified expert.')]
  ];
  return '<h2>'+t('本期健康管理建议','Current health management recommendations')+'</h2>'+suggestions.map(([title,evidence,advice])=>'<article><h3>'+safe(title)+'</h3><p>'+safe(evidence)+'</p><p>'+safe(advice)+'</p></article>').join('');
}
function render(report,view,language,period){
  const {type,revision,observations:rows,overview:o,analysis:a,learning:l,byFile,range,historical,management}=JSON.parse(report.content);
  const en=language==='en',t=(zh,eng)=>en?eng:zh;
  const label=k=>catalog[k]?.[en?1:0]||k,title=t(...titles[type]);
  const names=new Map(view.records.map(r=>[r.source,r.relativePath?.split('/').at(-1)]));
  let html=`<!doctype html><!-- edu-health-output:${type} --><html lang="${en?'en':'zh-CN'}"><head><meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
  <meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>${css}</style></head><body>
  <header><small>${t('AI教育管家 · 学生','AI Education Manager · Student')} · ${safe(view.studentId)}</small>
  <h1>${title}</h1>${range?dates(range):''}</header>`;
  if(o){
    html+=`<dl><div><dt>${t('健康覆盖范围','Health coverage')}</dt><dd>${dates(o.coverage)}</dd></div>
      <div><dt>${t('有效记录日 / 全部记录日','Eligible / recorded days')}</dt><dd>${o.validDays} / ${o.days}</dd></div></dl>`;
    if(o.conflicts.length)html+='<p class="conflict">'+t('同日冲突，保留各来源读数并从趋势中剔除。','Conflicting readings are retained by source and excluded from trends. ')+safe(o.conflicts.map(c=>c.slice(0,10)+' '+label(c.slice(11))).join(' · '))+'</p>';
  }
  if(l){
    html+='<h2>'+t(...titles[l.kind])+' · '+dates(a?.period||period)+'</h2>';
    if(l.kind==='daily')html+='<p>'+t('本段为行动建议，不计入学习成果。','These recommendations are excluded from observed outcomes.')+'</p>';
    if(range)html+='<small>'+t('下方为完整周期的已发布摘要，统计仅取所选日期。','Full published summary below. Counts use the selected dates only.')+'</small>';
    html+='<blockquote>'+safe(l.summary)+'</blockquote><div class="ref">'+t('学情版本','Learning revision')+' · '+l.revision+'</div>';
  }
  if(management)html+=managementSection(management,t);
  if(a)html+=learningSection(a,rows,t,label,historical);
  if(historical&&type==='combined_report'){
    html+='<h2>'+t('历史健康证据覆盖','Historical health evidence coverage')+'</h2><p>'+t('历史记录日','Historical record days')+' '+historical.days.length+' · '+t('同期','In learning period')+' '+historical.alignedDays.length+' · '+t('知识来源','Knowledge sources')+' '+historical.pages.length+'</p>';
    html+='<details><summary>'+t('完整证据引用','Full evidence references')+'</summary>'+historySection(historical,t,label,a?.window)+'</details>';
  }else if(historical)html+=historySection(historical,t,label,a?.window);
  if(o){
    const trends=a?.matched.length?a.trends:o.trends;
    if(Object.keys(trends).length)html+='<h2>'+(a?.matched.length?t('学情同期测量','Measurements in the learning window'):t('健康测量 · 独立统计','Health measurements · separate analysis'))+
      '</h2><div class="plots">'+Object.entries(trends).map(([k,s])=>plot(label(k),s,t)).join('')+'</div>';
    const gaps=a?.window?a.gaps:o.gaps;
    if(gaps.length)html+='<h3>'+t('没有有效健康记录的日期','Dates without eligible health records')+'</h3><p>'+gaps.map(dates).join(' · ')+'</p>';
    if(byFile)html+='<h2>'+t('来源覆盖','Source coverage')+'</h2>'+table(['SHA-256',t('日期','Dates'),t('测量项目','Measures'),t('事件或观察日','Event or note days')],
      byFile.map(f=>[f.sourceHash.slice(0,12),f.dates.join(' · '),safe(f.fields.map(label).join(' · ')),f.events]));
    if(type!=='combined_report'){
      html+='<h2>'+t('读数与原件索引','Readings and original sources')+'</h2>';
    html+=table([t('日期与来源','Date and ID'),t('记录与位置','Evidence and location'),t('原件与版本','Original and SHA-256')],
      rows.map(r=>[r.date+(r.dateBasis==='report'?' · '+t('报告日','Report date'):'')+'<br>'+r.source.slice(0,12),details(r,label,t('【冲突】','[Conflict]')).map(safe).join('<br>')+(r.dateQuote?'<br>'+safe(r.dateQuote):''),
        safe(names.get(r.source))+'<div class="ref">'+r.sourceHash+'</div>']));
    }
  }
  html+='<footer>'+t('以上为记录对照，不能据此推断因果或作出医学诊断。原文保留来源语言。','The evidence is descriptive. It cannot establish causation or a diagnosis. Excerpts retain their original language.')+
    '<div class="ref">'+(revision?t('健康版本','Health revision')+' · '+revision+'<br>':'')+t('报告版本','Report revision')+' · '+report.revisionId+'</div></footer></body></html>';
  return html;
}
function markdown(report){
  const {type,observations,analysis:a,revision,learning:l,overview:o,historical,management}=JSON.parse(report.content);
  const text=s=>String(s).replace(/[\r\n]+/g,' ').replace(/[<>]/g,'').replace(/([\\*_[\]()#])/g,'\\$1');
  const lines=['<!-- edu-health-output:'+type+' -->','# '+titles[type].join(' / '),dates(o.coverage)];
  if(management)lines.push('## 健康管理建议 / Health management recommendations',
    '最近可用记录 / Latest available record · '+(management.last||'—'),
    '完整保留检查日期、单位、参考区间与原始资料。 / Preserve exam dates, units, reference intervals and originals.',
    '有冲突的读数保留来源，后续证据可补充。 / Preserve conflicting readings with their sources.',
    '个体健康情况可请真人专家解读。 / Request qualified expert interpretation for individual health decisions.');
  if(a){
    lines.push('## '+titles[l.kind].join(' / ')+' · '+dates(a.period),text(l.summary),l.revision,
      message(a,zh=>zh,!!historical),message(a,(_,en)=>en,!!historical),'交叠 / Overlap · '+dates(a.overlap),
      '同期记录日 / Aligned days · '+a.matched.join(' · '),'同期缺口 / Gaps · '+a.gaps.map(dates).join(' · '));
    if(a.tasks)lines.push('本期新建练习卡提交率 / Submissions for new cards (UTC+8) · '+rate(a.tasks.submitted,a.tasks.total),a.tasks.revision);
    if(a.comparison){
      for(const part of a.comparison.halves)lines.push(dates(part)+' · 首次提交 / First submissions · '+part.submitted+' · 提交日 / Active days · '+part.activeDays);
      for(const c of a.comparison.changes)lines.push(pretty(c.key)+' · '+c.before.date+' → '+c.after.date+' · Δ '+signed(c.delta)+' '+c.after.unit);
    }
    for(const p of a.pairs)lines.push(text(p.date+' · '+p.healthQuote+' / '+p.learningQuote)+' · '+p.source);
  }
  for(const [k,s] of Object.entries(a?a.trends:o.trends)){
    if(s.delta!=null)lines.push(pretty(k)+' · '+s.points.at(-2).date+' → '+s.latest.date+' · Δ '+signed(s.delta)+' '+s.latest.unit);
  }
  if(type!=='combined_report')for(const r of observations)lines.push('- '+r.date+(r.dateBasis==='report'?' (报告日 / report date)':'')+' · '+text(details(r,pretty,'(冲突 / Conflict)').join(' · '))+' · '+r.source+' · SHA-256 '+r.sourceHash);
  if(historical){
    lines.push('## 历史健康 Wiki 与新增指标 / Historical Wiki and new measurements',
      '既有知识与历史读数来自已授权的消化成果，独立原件记录另列。 / Imported derived records, with original-derived records identified separately.',
      '历史指标记录日 / Historical days · '+historical.days.join(' · '),'同期历史记录日 / Historical days in learning window · '+historical.alignedDays.join(' · '));
    for(const p of historical.pages)lines.push('### '+text(p.title),...(p.status?[text(p.status)+' · '+text(p.date||'')]:[]),text(p.excerpt),text(p.path)+' · SHA-256 '+p.sha256);
    if(historical.writebacks?.length){
      lines.push('### 历史知识页增量回写 / Incremental updates to historical knowledge');
      for(const u of historical.writebacks)lines.push('- '+text(u.base.title)+' · '+text(u.base.path)+' · '+u.base.sha256+' · '+u.dates.join(' · ')+' · wiki/'+u.id+'.md · '+u.sources.map(s=>text(s.name)+' · '+s.sha256).join(' / '));
    }
    for(const s of historical.trends){
      lines.push('### '+pretty(s.key)+' · '+s.unit);
      for(const p of s.points)lines.push('- '+p.date+' · '+(p.op||'')+p.value+' '+s.unit+' · '+p.origin+' · '+p.links.map(l=>text(l.name)+' · '+l.sha256).join(' / '));
    }
    lines.push('历史知识版本 / Historical knowledge revision · '+historical.version);
  }
  lines.push('记录对照不推断因果 / Descriptive only','健康版本 / Health revision · '+revision,'报告版本 / Report revision · '+report.revisionId);
  return lines.join('\n\n')+'\n';
}
module.exports={render,markdown};
