// HOST UI PRESENTATION
(async () => {
await window.hostUiLocalization?.ready();
const hut = value => window.hostUiLocalization?.text(value) ?? value;
const huf = (key, values) => window.hostUiLocalization?.format(key, values) ?? key.replace(/\{(\d+)\}/g, (_, i) => String(values[i] ?? ""));
(() => {
  'use strict';let scheduled=false,modal=null;
  const api=window.AndroidBridge;
  const call=async(action,input={})=>{const result=JSON.parse(await api.smartInboxAction(action,input));if(!result.ok)throw Error(result.message||'操作未完成');return result.data;};
  const text=(tag,value)=>{const e=document.createElement(tag);e.textContent=value;return e;};
  async function open(){
    if(modal)return;
    modal=document.createElement('dialog');modal.style.cssText='max-width:900px;width:90vw;border:1px solid #ddd;border-radius:16px;padding:24px;color:#2c1634;background:white;max-height:85vh';
    const title=text('h2',hut("资料技术恢复")),note=text('p',hut("核验投递登记和会话来源，每批最多20项。只恢复已核验状态和索引，不重新分类或投递。")),select=document.createElement('select'),output=text('div',hut("请选择学生后核验。"));output.style.cssText='max-height:45vh;overflow:auto;white-space:pre-wrap;line-height:1.7';
    const close=text('button',hut("关闭")),preview=text('button',hut("核验本批")),recover=text('button',hut("恢复可修复项")),next=text('button',hut("下一批"));recover.disabled=true;let latest,after='';
    select.setAttribute('aria-label',hut("恢复资料所属学生"));
    for(const button of [close,preview,recover,next])button.style.cssText='font:inherit;padding:8px 16px;border:1px solid #cbbde3;border-radius:10px;background:#f3edff;color:#502285;cursor:pointer';
    const controls=document.createElement('div');controls.style.cssText='display:flex;gap:12px;flex-wrap:wrap;margin:16px 0';controls.append(select,preview,recover,next,close);modal.append(title,note,controls,output);document.body.append(modal);modal.showModal();
    const dismiss=()=>{modal?.remove();modal=null;};close.onclick=dismiss;modal.addEventListener('cancel',dismiss);
    const students=JSON.parse(await api.getStudents());const list=Array.isArray(students)?students:students.students||students.data?.students||[];for(const s of list.filter(s=>!s.archived&&s.status!=='archived')){const option=text('option',s.name);option.value=String(s.id);select.append(option);}
    const summarize=r=>`${r.id.slice(0,12)}　${hut(({recovered:'已恢复',preview:'已核验',waiting:'技术等待',protected:'已保护',changed:'版本变化',disabled:'恢复已关闭',already_verified:'投递已核验'})[r.outcome]||r.outcome)}${r.actions?.includes('verify_delivery')?hut(' · 投递登记与副本已核验'):''}${r.status==='execution_unknown'?hut(' · 执行仍待核验'):''}\n${(r.blocked||[]).join('；')}`;
    const run=async(fn)=>{preview.disabled=true;recover.disabled=true;next.disabled=true;select.disabled=true;try{await fn();}catch(e){output.textContent=hut(e.message);}finally{preview.disabled=false;next.disabled=false;select.disabled=false;recover.disabled=!latest?.results?.some(r=>r.actions?.length);}};
    const check=()=>run(async()=>{latest=await call('recoveryPreview',{studentId:select.value,after});output.textContent=latest.results.length ? latest.results.map(summarize).join('\n\n') : hut("本轮没有更多记录。");});
    preview.onclick=check;select.onchange=()=>{after='';latest=null;recover.disabled=true;output.textContent=hut("学生范围已切换，请重新核验。");};
    next.onclick=()=>{after=latest?.results?.at(-1)?.id||'';latest=null;void check();};
    recover.onclick=()=>run(async()=>{const ids=latest.results.filter(r=>r.actions?.length).map(r=>r.id),result=await call('recoverSelected',{previewId:latest.previewId,itemIds:ids});output.textContent=result.results.map(summarize).join('\n\n');latest=null;});
  }
  const update=()=>{scheduled=false;let button=document.getElementById('inbox-technical-recovery-entry');const visible=[...document.querySelectorAll('h1,h2,h3')].some(e=>/资料收件箱|Materials Inbox/.test(e.textContent)&&e.getClientRects().length);
    if(!visible){button?.remove();return;}if(button||!api?.smartInboxAction)return;
    button=text('button',hut("资料技术恢复"));button.id='inbox-technical-recovery-entry';button.style.cssText='position:fixed;right:28px;bottom:24px;z-index:1000;padding:10px 18px;border:1px solid #b8a0de;border-radius:12px;background:#f3edff;color:#502285';button.onclick=()=>{void open().catch(e=>{if(modal)modal.append(text('p',hut(e.message)));});};document.body.append(button);
  };
  new MutationObserver(()=>{if(!scheduled){scheduled=true;setTimeout(update,250);}}).observe(document.body,{childList:true,subtree:true});update();
})();

})();
