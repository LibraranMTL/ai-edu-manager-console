import React,{useEffect,useState} from 'react';
import './knowledge-direct.css';

type Peer={node:string,map:string,target:string,label:string};
type Library={id:string,title:string};
type Rule={id:string,peer:Peer,title:string,count:number,paused:boolean,error:string,checked:string};
type Received={page:string,title:string,library:string,sender:string,count:number};
type Delivery={manifestId:string,displayName:string,status:string,channel:string,targetNodeId:string,error:string,nextAttemptAt:string};
type Version={seq:number,sent:string,hash:string,title:string,library:string,sender:string};
type Props={sid:string,name:string,en:boolean,enabled:boolean,request?:(data:unknown)=>Promise<string>,enable:()=>void,stopArchive:()=>Promise<void>,retry:(id:string)=>void};

export function KnowledgeDirect({sid,name,en,enabled,request,enable,stopArchive,retry}:Props){
  const t=(zh:string,english:string)=>en?english:zh;
  const [catalog,setCatalog]=useState<{peers:Peer[],libraries:Library[],archive:boolean}>({peers:[],libraries:[],archive:false});
  const [status,setStatus]=useState<{rules:Rule[],received:Received[],deliveries:Delivery[]}>({rules:[],received:[],deliveries:[]});
  const [map,setMap]=useState('');
  const [library,setLibrary]=useState('student');
  const [pages,setPages]=useState<(Library & {group:string})[]|null>(null);
  const [ids,setIds]=useState<string[]>([]);
  const [all,setAll]=useState(false);
  const [filter,setFilter]=useState('');
  const [preview,setPreview]=useState<{title:string,body:string}|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [view,setView]=useState<{page:string,versions:Version[],body:string,seq:number}|null>(null);
  const [tab,setTab]=useState(0);
  async function call(action:string,fields:object={}){
    const result=JSON.parse(await request!({action,student:sid,...fields}));
    if(!result.ok) throw Error(result.message);
    return result;
  }
  async function run(work:()=>Promise<void>){
    setBusy(true);setMessage('');
    try{await work()}catch(e){setMessage(String(e))}finally{setBusy(false)}
  }
  async function refresh(){
    setPreview(null);
    const c=await call('catalog');
    setCatalog(c);
    setMap(old=>c.peers.some((p:Peer)=>p.map===old)?old:c.peers.length===1?c.peers[0].map:'');
    setStatus(await call('status'));
  }
  useEffect(()=>{
    if(!sid || !request)return;
    void run(refresh);
    const timer=setInterval(()=>{if(!document.hidden)void call('status').then(setStatus).catch(()=>{})},15000);
    return ()=>clearInterval(timer);
  },[sid,enabled]);
  if(!request)return null;
  const peer=catalog.peers.find(p=>p.map===map);
  const label=(node:string)=>catalog.peers.find(p=>p.node===node)?.label||node;
  const lib=(title:string)=>title==='学生知识库'?t(title,'Student library'):title;
  const group:Record<string,string>={student:t('学生','Student'),concept:t('概念','Concept'),entity:t('实体','Entity'),summary:t('摘要','Summary'),qa:t('问答','Q&A'),synthesis:t('综合','Synthesis')};
  const titles=[t('分享知识','Share'),t('自动同步','Auto-sync'),t('收到的知识','Received'),t('发送记录','Sent')];
  const states:Record<string,string>={queued:t('已排队','Queued'),delivered:t('已入库','Imported'),paused:t('已暂停','Paused'),transferring:t('传输中','Sending'),retry_waiting:t('等待重试','Retry pending'),waiting_peer:t('等待对方上线','Waiting for peer'),invalid:t('已隔离','Blocked'),cancelled:t('已取消','Cancelled')};
  function submit(action:string,id?:string){
    void run(async()=>{
      const res=await call(action,{map,library,ids,all,id});
      if(res.count!==undefined)setMessage(res.count?t(res.count+' 页已排队，收到入库回执后显示已送达。',res.count+' pages queued. Delivery requires a receipt.'):t('已是最新版本。','Up to date.'));
      if(action==='share')setTab(3);
      if(action==='sync')setTab(1);
      setStatus(await call('status'));
    });
  }
  function read(page:string,seq?:number){
    void run(async()=>setView({page,...await call('read',{page,seq})}));
  }
  const ready=peer && pages?.length && (all||ids.length>0);
  return <section className="knowledge-direct">
    <header><strong>{t('知识直连','Direct knowledge sharing')} · {name||t('请先选择学生','Select a student')}</strong>
      {sid && <button className="secondary compact" disabled={busy} onClick={()=>void run(async()=>{setPages(null);setIds([]);setAll(false);await refresh()})}>{t('刷新','Refresh')}</button>}</header>
    <small>{t('同一局域网或同一 Tailscale 网络 · 双方需使用支持知识直连的主机版本。只传知识正文，不带原件、健康档案或附件。','Use compatible hosts on the same LAN or Tailscale network. Only knowledge text is sent. Originals, health files and attachments stay local.')}</small>
    {sid && <>
    <div className="kd-tabs">{titles.map((v,i)=><button key={i} aria-pressed={i===tab} onClick={()=>{setTab(i);setMessage('');setView(null)}}>{v}{i===1?' · '+status.rules.length:i===2?' · '+status.received.length:''}</button>)}</div>
    {!enabled && <div className="kd-line"><span>{t('协作已关闭，发送和同步暂停。','Collaboration is off. Sending and sync are paused.')}</span><button className="primary" onClick={enable}>{t('开启知识协作','Enable collaboration')}</button></div>}
    {tab===0 && enabled && <>
      {catalog.archive && catalog.peers.length>0 && <div className="kd-line kd-warn"><span>{t('该学生另有整档同步，分享范围可能更大。暂停不撤回已发送或排队的档案。','Full archive sync is also on and may share more. Pausing does not recall sent or queued archives.')}</span><button className="secondary compact" onClick={()=>void run(async()=>{await stopArchive();await refresh()})}>{t('暂停整档同步','Pause archive sync')}</button></div>}
      {!catalog.peers.length?<div className="kd-line"><span>{t('请先配对设备，并在双方主机上关联对应学生。完成后点击刷新。','Pair the hosts and map the student on both devices, then refresh.')}</span>
        <button className="secondary" onClick={()=>document.querySelector('.collaboration-pairing-wizard')?.scrollIntoView({block:'start'})}>{t('去配对与关联','Pair & map')}</button></div>:
        <fieldset disabled={busy}><div className="kd-fields">
          <label>{t('接收主机及目标学生','Destination host and student')}<select value={map} onChange={e=>setMap(e.target.value)}><option value="">{t('选择接收方','Choose recipient')}</option>{catalog.peers.map(p=><option key={p.map} value={p.map}>{p.label} → {p.target}</option>)}</select></label>
          <label>{t('来源知识库','Source library')}<select value={library} onChange={e=>{setLibrary(e.target.value);setPreview(null);setPages(null);setIds([]);setAll(false);setFilter('')}}>{catalog.libraries.map(l=><option key={l.id} value={l.id}>{lib(l.title)}</option>)}</select></label>
        </div>
        {!pages?<button className="secondary" onClick={()=>void run(async()=>setPages((await call('pages',{library})).pages))}>{t('选择知识页或整库','Choose pages or entire library')}</button>:<>
          <div className="kd-line"><label><input type="checkbox" checked={all} disabled={!pages.length} onChange={e=>setAll(e.target.checked)}/>{t('整个知识库','Entire library')} · {all?pages.length:ids.length}/{pages.length}</label><input type="search" placeholder={t('搜索知识页','Find pages')} value={filter} onChange={e=>setFilter(e.target.value)}/></div>
          <div className="kd-list">{pages.filter(p=>p.title.toLowerCase().includes(filter.toLowerCase())).map(p=><div className="kd-line" key={p.id}><label><input type="checkbox" disabled={all} checked={all||ids.includes(p.id)} onChange={e=>setIds(e.target.checked?[...ids,p.id]:ids.filter(x=>x!==p.id))}/>{p.title} <small>{group[p.group]}</small></label><button className="secondary compact" onClick={()=>void run(async()=>setPreview(await call('preview',{library,id:p.id})))}>{t('预览正文','Preview')}</button></div>)}</div>
          {preview&&<article><div className="kd-line"><strong>{preview.title}</strong><button className="secondary compact" onClick={()=>setPreview(null)}>{t('关闭预览','Close preview')}</button></div><pre>{preview.body}</pre></article>}
          <small>{!pages.length?t('没有符合条件的文本页。项目仅分享已核验或已发布且内容未变的知识。','No eligible pages. Project pages must be verified or published and unchanged.'):t('发送前请检查正文中的个人信息。自动同步每 5 分钟检查变化，整库包含将来新增的合格页。接收方保留只读版本，删除不传播。','Check text for personal details. Sync checks every 5 minutes. Entire libraries include new eligible pages. Recipients keep read-only versions. Deletions stay local.')}</small>
          <div className="kd-actions"><button className="primary" disabled={!ready} onClick={()=>submit('share')}>{t('分享一次','Share once')}</button><button className="secondary" disabled={!ready} onClick={()=>submit('sync')}>{t('开启自动同步','Start auto-sync')}</button></div>
        </>}
        </fieldset>}
    </>}
    {tab===1 && (status.rules.length?status.rules.map(r=><div className="kd-line" key={r.id}><div><strong>{lib(r.title)} → {label(r.peer.node)} · {r.peer.target}</strong>
      <small>{r.count?r.count+t(' 页',' pages'):t('整库','Entire library')} · {r.paused?t('已暂停','Paused'):t('每 5 分钟','Every 5 min')} · {new Date(r.checked).toLocaleString()} {r.error}</small></div>
      <div className="kd-actions"><button disabled={busy||!enabled} className="secondary compact" onClick={()=>submit(r.paused?'resume':'now',r.id)}>{r.paused?t('恢复','Resume'):t('立即同步','Sync now')}</button>
      {!r.paused&&<button disabled={busy} className="secondary compact" onClick={()=>submit('pause',r.id)}>{t('暂停','Pause')}</button>}
      {r.paused&&<button disabled={busy} className="secondary compact" onClick={()=>submit('remove',r.id)}>{t('删除规则','Remove rule')}</button>}</div></div>):<small>{t('暂无自动同步规则。','No sync rules yet.')}</small>)}
    {tab===2 && (view?<article><div className="kd-line"><button className="secondary" onClick={()=>setView(null)}>{t('返回列表','Back')}</button><select value={view.seq} onChange={e=>read(view.page,Number(e.target.value))}>{view.versions.map(v=><option value={v.seq} key={v.seq}>{new Date(v.sent).toLocaleString()} · {v.hash.slice(0,10)}</option>)}</select></div><strong>{view.versions[0].title} · {label(view.versions[0].sender)}</strong><pre>{view.body}</pre></article>:<div className="kd-list">{status.received.map(v=><button key={v.page} className="kd-line" onClick={()=>read(v.page)}><strong>{v.title}</strong><small>{label(v.sender)} · {lib(v.library)} · {v.count}{t(' 个版本',' versions')}</small></button>)}{!status.received.length&&t('暂无收到的知识页。','No pages received.')}</div>)}
    {tab===3 && <div className="kd-list">{status.deliveries.map(d=><div className="kd-line" key={d.manifestId}><div><strong>{en?d.displayName.replace(/^学生知识库 · /,'Student library · '):d.displayName} → {label(d.targetNodeId)}</strong><small>{states[d.status]||d.status} {d.channel} {d.error} {d.nextAttemptAt&&new Date(d.nextAttemptAt).toLocaleString()}</small></div>
      {['retry_waiting','waiting_peer'].includes(d.status)&&<button disabled={!enabled} className="secondary compact" onClick={()=>retry(d.manifestId)}>{t('立即重试','Retry now')}</button>}</div>)}{!status.deliveries.length&&t('暂无发送记录。','No deliveries yet.')}</div>}
    <div role="status">{busy?t('处理中…','Working…'):message}</div>
    </>}
  </section>;
}
