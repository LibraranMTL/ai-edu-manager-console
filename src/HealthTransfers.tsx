import React,{useEffect,useState} from 'react';
import {useHostUiLocale} from './host-ui-locale';

type Progress={stage:string;done:number;total:number};
export type TransferWatch=(callback:(sid:string,info:Progress)=>void)=>()=>void;
type Outcome={kind:string;scope?:string;id:string;studentId?:string;studentRecords?:unknown[];output?:string;pending?:boolean;legacySnapshot?:{id:string;files:number;reused:boolean;issues:number};
  cancelled?:boolean;issues?:{file:string;reason:string}[];[key:string]:unknown};
type Props={id:string;api:(id:string,action:string,input?:Record<string,unknown>)=>Promise<string>;progress?:TransferWatch;
  revision?:string;records?:{source:string;relativePath?:string}[];disabled?:boolean;
  lock?:(busy:boolean)=>void;refresh?:(result:Outcome)=>void};
type Entry={result:Outcome;at:number;status?:string};
export function HealthTransfers({id,api,progress,revision,records=[],disabled,lock,refresh}:Props){
  const en=useHostUiLocale().startsWith('en');
  const t=(zh:string,english:string)=>en?english:zh;
  const [scope,select]=useState('health'),[asset,choose]=useState('');
  const [active,start]=useState(''),[step,update]=useState<Progress>(),[last,show]=useState<Outcome>();
  const [error,warn]=useState(''),[recent,list]=useState<Entry[]>([]);
  const [legacyQuery,setLegacyQuery]=useState(''),[legacyResults,setLegacyResults]=useState<{archives:number;items:{id:string;path:string;excerpt:string}[];truncated:boolean}>();
  const [legacySources,setLegacySources]=useState<{id:string;count:number;approved:number;named?:number}[]>([]);
  const [attestTarget,setAttestTarget]=useState('');
  const [aliasTarget,setAliasTarget]=useState('');
  const [englishName,setEnglishName]=useState('');
  const scopes:Record<string,string>={health:t('健康资料','Health'),education:t('教育原件','Education originals'),
    combined:t('教育原件和健康资料','Education originals and health'),snapshot:t('健康状态快照','Health state snapshot')};
  const labels:Record<string,string>={
    toHealth:t('教育 → 健康','Education → Health'),toEducation:t('健康 → 教育','Health → Education'),
    cleanup:t('暂存副本未能清理','Scratch copy retained'),system:t('系统目录','System folder'),recovery_blocked:t('资料索引异常或上一次恢复尚未完成，已停止写入。','Ledger unavailable or previous recovery incomplete. Writes stopped.'),
    transfer_busy:t('正在处理资料，稍后重试。','A transfer is in progress. Try later.'),archive_busy:t('主机正在归档，稍后重试。','Archiving in progress. Try later.'),
    history:t('历史导入','Import'),legacy_copy:t('保存历史知识快照','Preserving historical snapshot'),backup:t('备份','Backup'),recover:t('恢复','Restore'),correction:t('分类纠正','Reclassification'),
    verify:t('核对备份','Checking backup'),screen:t('检查领域','Checking content'),extract:t('重提指标','Extracting measurements'),
    commit:t('写入并重建','Saving and rebuilding'),archived:t('新归档','Archived'),held:t('仅保留','Held'),reused:t('已复用','Reused'),
    quarantine:t('隔离','Isolated'),excluded:t('已排除','Excluded'),education:t('教育原件','Education files'),failed:t('失败','Failed'),links:t('附件引用','Attachments'),issueCount:t('提示','Issues'),
    fileCount:t('文件','Files'),reextracted:t('重提取','Reprocessed'),running:t('进行中','In progress'),interrupted:t('已中断','Interrupted'),
    stopped:t('已停止','Stopped'),finished:t('已结束','Finished'),legacy:t('历史总结或生成物','Legacy or generated'),
    outside:t('目录外引用','External link'),missing:t('未找到唯一附件','Attachment missing or ambiguous'),unsupported:t('格式不支持','Unsupported format'),
    invalid_link:t('无效引用','Invalid reference'),link:t('链接文件','Linked file'),unreadable:t('无法读取','Unreadable'),
    identity_conflict:t('学生身份冲突，未合并账户。','Student identity conflict. Accounts were not merged.'),
    education_boundary:t('含健康信息或无法确认资料可进入教育库。','Health information found or education eligibility uncertain.'),
    shared_source:t('原件还被其他账户或项目引用。','This file has other owners or references.'),
    published_source:t('仍有处理任务、共享引用或缺少原件指纹，暂不能安全移出。','Busy, shared or missing a verified fingerprint. The original was retained.'),
    snapshot_requires_originals:t('请先恢复包含原件的备份。','Restore a backup with originals first.'),
    no_health_evidence:t('未识别到健康内容。','No health evidence detected.'),
    legacy_structure_ambiguous:t('旧档案的 raw 或 wiki 目录不唯一，请先整理目录。','The legacy raw or wiki folder is missing or ambiguous.'),
    unsafe_path:t('请检查目录范围、文件名和链接。','Check folder boundaries, file names and links.'),
    source_changed:t('来源已变更，请刷新。','Source changed. Refresh and try again.'),
    restore_unverified:t('来源完整性或本地事实版本无法核实，已停止恢复。','Recovery stopped because source integrity or local evidence could not be verified.'),
    invalid_package:t('请选择学生分域包。整机包请使用整机迁移。','Choose a student package. Use host migration for full backups.'),
    disk_full:t('磁盘空间不足。','Not enough free space.'),corrupt_package:t('备份校验失败。','Integrity check failed.'),
    pending_archive:t('收件尚未完成，请稍后再备份。','Wait until intake finishes.'),
    file_size:t('单个文件为空或超过 100 MiB。','A file is empty or larger than 100 MiB.'),
    package_size:t('备份包超过 3 GiB 限制。','Backup exceeds 3 GiB.'),
    migration_busy:t('主机任务尚未结束，稍后再试。','Host tasks are still running. Try later.')};
  useEffect(()=>active?progress?.((sid,value)=>{if(sid===id)update(value)}):undefined,[active,progress,id]);
  async function loadRecent(){
    if(!id)return;
    try{
      const {data}=JSON.parse(await api(id,'transferHistory'));
      if(data)list([...data.imports,...data.operations].sort((a,b)=>b.at-a.at).slice(0,12));
    }catch{list([])}
    try{const result=JSON.parse(await api(id,'legacyAttestation',{action:'list'}));if(result.ok)setLegacySources(result.data)}catch{setLegacySources([])}
  }
  async function attest(){
    if(active||disabled||!attestTarget)return;
    start('attest');warn('');
    try{
      const result=JSON.parse(await api(id,'legacyAttestation',{action:'attest',snapshot:attestTarget,confirm:true}));
      if(!result.ok)throw Error();
      setLegacySources(result.data);setAttestTarget('');
    }catch{warn(t('未能登记旧档案归属，请检查出生日期、原件完整性和任务状态。','Could not attest this archive. Check birth date, source integrity and active tasks.'))}
    finally{start('')}
  }
  async function registerAlias(){
    if(active||disabled||!aliasTarget||!englishName.trim())return;
    start('alias');warn('');
    try{
      const result=JSON.parse(await api(id,'legacyAttestation',{action:'alias',snapshot:aliasTarget,englishName,confirm:true}));
      if(!result.ok)throw Error();
      setLegacySources(result.data);setAliasTarget('');setEnglishName('');
    }catch{warn(t('英文姓名登记未完成，请检查姓名及任务状态。','English name registration failed. Check the name and task status.'))}
    finally{start('')}
  }
  async function run(action:string){
    if(active||disabled)return;
    start(action);lock?.(true);warn('');show(undefined);update(undefined);
    try{
      const result=JSON.parse(await api(id,action,{asset,revision,scope,language:en?'en':'zh'}));
      if(!result.ok){warn(labels[result.code]||[result.message,result.code].filter(Boolean).join(' · ')||t('未完成','Incomplete'));return}
      if(result.data.cancelled)return;
      show(result.data);choose('');refresh?.(result.data);
    }catch{warn(t('未取得操作结果，请查看记录。','No response. Check the operation history.'))}
    finally{lock?.(false);start('');update(undefined);void loadRecent()}
  }
  async function searchLegacy(){
    if(active||disabled)return;
    start('legacySearch');warn('');
    try{
      const result=JSON.parse(await api(id,'legacySearch',{query:legacyQuery}));
      if(!result.ok)throw Error();
      setLegacyResults(result.data);
    }catch{warn(t('历史知识查询暂不可用。','Historical knowledge search is unavailable.'))}
    finally{start('')}
  }
  function receipt(r:Outcome){
    const info=['archived','held','quarantine','excluded','education','reused','reextracted','links','failed','issueCount','fileCount']
      .filter(k=>typeof r[k]==='number').map(k=>labels[k]+' '+String(r[k]));
    return <div>{[labels[r.kind],typeof r.direction==='string'&&labels[r.direction],r.scope&&scopes[r.scope],r.studentId,...info].filter(Boolean).join(' · ')}
      {r.pending&&<p>{t('数据已提交，等待重新发布。','Saved. Republication pending.')}</p>}
      {r.legacySnapshot&&<p>{t('历史 Wiki 与成果已保存为只读快照：','Historical Wiki and outputs saved as an inert snapshot: ')}{r.legacySnapshot.files}</p>}
      {r.output&&<p>{r.output}</p>}
      {!!r.issues?.length&&<details><summary>{t('导入提示（最多 200 条）','Import issues (up to 200)')}</summary>
        {r.issues.map((v,i)=><div key={i}>{v.file} · {labels[v.reason]||v.reason}</div>)}</details>}</div>;
  }
  const button=(action:string,text:string,blocked=false)=><button type="button" className="secondary compact"
    disabled={!!active||disabled||blocked} onClick={()=>void run(action)}>{text}</button>;
  const status=<div role="status" aria-live="polite">
    {active&&(step?<p>{labels[step.stage]} <progress value={step.done} max={step.total||1}/> {step.done}/{step.total}</p>:t('正在准备…','Preparing…'))}
    {error&&<p role="alert">{error}</p>}{last&&receipt(last)}</div>;
  if(!id)return <div className="notice muted"><strong>{t('从分域备份恢复学生','Restore a student from a domain backup')}</strong>
    <p>{t('仅选择可信的学生分域 ZIP。按编号和身份合并，缺少账户时创建基础档案。不会恢复设备绑定或专家权限。','Only use a trusted student ZIP. Match by ID and identity, or create a basic profile. Device bindings and expert grants are excluded.')}</p>
    {button('recover',t('选择学生分域包并恢复','Select student ZIP and restore'))}{status}</div>;
  return <details className="health-transfers" onToggle={e=>{if(e.currentTarget.open&&e.currentTarget===e.target)void loadRecent()}}>
    <summary>{t('历史导入、分类纠正与分域备份','Import, reclassify and back up')}</summary>
    <p>{t('选择历史目录后自动复制、去重并解析附件，原目录保持不变。身份不明的资料只保留原件。','Import copies originals, deduplicates and resolves attachments. Unmatched files remain on hold.')}</p>
    {button('history',t('选择目录并导入','Choose folder and import'))}
    <p>{t('选择包含 raw、wiki 和 outputs 的旧档案根目录时，系统先保留旧知识和成果，再导入原件；历史文本不作为指令执行。','For a legacy raw/wiki/outputs vault, historical knowledge and outputs are preserved before originals are imported. Historical text is never executed as instructions.')}</p>
    <h4>{t('查询历史知识快照','Search historical knowledge snapshots')}</h4>
    <div className="health-head"><input aria-label={t('历史知识关键词','Historical knowledge keyword')} value={legacyQuery} maxLength={120} onChange={e=>setLegacyQuery(e.target.value)}/>
      <button type="button" className="secondary compact" disabled={!!active||disabled} onClick={()=>void searchLegacy()}>{t('查询历史知识','Search history')}</button></div>
    {legacyResults&&<div><p>{t('历史快照','Snapshots')} {legacyResults.archives} · {t('匹配页面','Matching pages')} {legacyResults.items.length}{legacyResults.truncated?' · 50+':''}</p>
      {legacyResults.items.map(item=><div key={item.id+'/'+item.path}><strong>{item.path}</strong><small> · {item.id.slice(0,12)}</small><pre>{item.excerpt}</pre></div>)}</div>}
    {!!legacySources.length&&<>
      <h4>{t('历史档案归属声明','Historical archive ownership')}</h4>
      <p>{t('仅在确定该批历史原件均属于当前学生时登记一次。系统仍逐份核对原件中的姓名、冲突、日期和单位。后续新增资料不自动获得该声明。','Attest only when all originals in this batch belong to this student. Name, conflicts, dates and units are still checked per original. Later uploads are excluded.')}</p>
      {legacySources.map(source=><div key={source.id} className="health-head"><span>{source.id.slice(0,12)} · {source.count} {t('份原件','originals')} · {source.approved} {t('份已声明','attested')}{!!source.named&&' · '+t('已登记英文姓名','English name registered')}</span>
        {source.approved===0&&<button type="button" className="secondary compact" disabled={!!active||disabled} onClick={()=>setAttestTarget(source.id)}>{t('声明该批原件归本人','Attest ownership of this batch')}</button>}
        {source.approved>0&&!source.named&&<button type="button" className="secondary compact" disabled={!!active||disabled} onClick={()=>{setAliasTarget(source.id);setEnglishName('')}}>{t('登记历史病历英文姓名','Register historical medical name')}</button>}</div>)}
      {attestTarget&&<div className="hd-empty"><p>{t('确认当前已校验清单的原件均属于本学生本人，并启动自动重新核验？','Confirm all originals in this verified list belong to this student and queue automatic rechecking?')}</p><button type="button" className="primary compact" disabled={!!active||disabled} onClick={()=>void attest()}>{t('确认归属并重新核验','Confirm ownership and recheck')}</button> <button type="button" onClick={()=>setAttestTarget('')}>{t('取消','Cancel')}</button></div>}
      {aliasTarget&&<div className="hd-empty"><p>{t('填写两个英文姓名词，允许顺序互换和空格差异。仅用于本次已声明原件，并继续核对出生日期或已绑定的患者编号。','Enter two English name words. Reversed order and spacing are accepted only for these attested originals, with birth date or a bound patient ID still required.')}</p>
        <input aria-label={t('历史病历英文姓名','Historical medical name')} value={englishName} maxLength={81} onChange={e=>setEnglishName(e.target.value)}/>
        <button type="button" className="primary compact" disabled={!!active||disabled||!englishName.trim()} onClick={()=>void registerAlias()}>{t('确认英文姓名并重新核验','Confirm English name and recheck')}</button> <button type="button" onClick={()=>setAliasTarget('')}>{t('取消','Cancel')}</button></div>}
    </>}
    <h4>{t('分类纠正','Reclassify')}</h4>
    <p>{t('将当前学生尚未消化的健康原件移出教育库。仅允许误归类且能识别为学习内容的原件转回教育库。明确指定为健康的采集资料不可转出。','Move unprocessed health files out of education. Only clearly educational files may move back. Explicit health submissions stay private.')}</p>
    {button('toHealth',t('从教育库选择并移入健康档案','Move from education to health'))}
    <div className="health-head"><select aria-label={t('健康原件','Health original')} value={asset} onChange={e=>choose(e.target.value)} disabled={!!active}>
      <option value="">{t('选择误归入健康的原件','Select a misfiled original')}</option>
      {records.map(r=><option key={r.source} value={r.source}>{r.relativePath?.split('/').pop()} · {r.source.slice(0,10)}</option>)}</select>
      {button('toEducation',t('纠正为教育资料','Move to education'),!records.some(r=>r.source===asset))}</div>
    <h4>{t('本学生备份与合并恢复','Back up or merge this student')}</h4>
    <p>{t('ZIP 未加密，请存入受保护位置。仅从可信备份恢复。教育范围仅含学生原件，健康范围排除综合报告。快照需本机已有原件。','Unencrypted ZIP. Store securely and restore only trusted files. Education includes student originals only. Health excludes combined reports. Snapshots require local originals.')}</p>
    <div className="health-head"><select aria-label={t('备份范围','Backup scope')} value={scope} onChange={e=>select(e.target.value)} disabled={!!active}>
      {Object.entries(scopes).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
      {button('export',t('创建备份','Back up'))}{button('recover',t('选择备份并合并','Choose backup and merge'))}</div>
    {status}
    {!!recent.length&&<details><summary>{t('最近操作','Recent operations')}</summary>
      {recent.map(v=><div key={v.result.id}><small>{new Date(v.at).toLocaleString()} {labels[v.status||'']}</small>{receipt(v.result)}</div>)}</details>}
  </details>;
}
