// HOST UI PRESENTATION
(async () => {
await window.hostUiLocalization?.ready();
const hut = value => window.hostUiLocalization?.text(value) ?? value;
const huf = (key, values) => window.hostUiLocalization?.format(key, values) ?? key.replace(/\{(\d+)\}/g, (_, i) => String(values[i] ?? ""));
(()=>{'use strict';let dialog=null,scheduled=false;const api=window.AndroidBridge;
const el=(tag,value)=>{const e=document.createElement(tag);if(value)e.textContent=value;return e};
async function open(){if(dialog)return;dialog=el('dialog');dialog.style.cssText='max-width:720px;width:90vw;border:1px solid #cabce5;border-radius:16px;padding:24px;max-height:85vh;overflow:auto;background:white;color:#30203b';
 const heading=el('h2',hut("共享项目投递授权")),note=el('p',hut("由主机用户按学生和项目单独启用。仅允许项目基本信息及资料上传；其他学生档案、共享知识检索和整段会话归档仍受保护。项目成员变化后须重新确认。"));
 const student=el('select'),project=el('select'),state=el('p',hut("正在读取设置…")),enable=el('button',hut("启用所选范围")),disable=el('button',hut("停用所选范围")),refreshButton=el('button',hut("刷新设置")),close=el('button',hut("关闭"));enable.disabled=disable.disabled=student.disabled=project.disabled=true;
 student.setAttribute('aria-label',hut("共享投递所属学生"));project.setAttribute('aria-label',hut("共享投递目标项目"));
 for(const s of [student,project])s.style.cssText='font:inherit;padding:8px;margin:8px;max-width:95%';
 for(const b of [enable,disable,refreshButton,close])b.style.cssText='font:inherit;padding:8px 16px;margin:8px;border:1px solid #bca6d6;border-radius:10px;background:#f3edff;color:#502285';
 dialog.append(heading,note,student,project,state,enable,disable,refreshButton,close);document.body.append(dialog);dialog.showModal();let settings;
 const dismiss=()=>{dialog?.remove();dialog=null};close.onclick=dismiss;dialog.oncancel=dismiss;
 function refresh(){const previous=project.value;project.replaceChildren();const option=el('option',hut("请选择共享项目"));option.value='';project.append(option);
  for(const p of settings.projects.filter(p=>p.studentIds.includes(student.value))){const o=el('option',p.name);o.value=p.id;project.append(o)}project.value=previous;status();}
 function status(){const entry=settings.entries.find(e=>e.studentId===student.value&&e.projectId===project.value);state.textContent=!student.value||!project.value ? hut("请选择明确的学生与项目。") : entry?.active ? hut("已有主机授权；执行时仍会核对成员、来源、指纹及原Agent授权。") : entry?.enabled ? hut("项目范围已变化，旧授权不再生效，请重新确认。") : hut("当前未启用。点击启用后须在主机确认窗口中确认。");enable.disabled=!student.value||!project.value;disable.disabled=!entry?.enabled;}
 async function load(){const r=JSON.parse(await api.getSharedProjectDeliverySettings());if(!r.ok)throw Error(r.message||'读取失败');settings=r.data;
  const value=student.value;student.replaceChildren();const o=el('option',hut("请选择学生"));o.value='';student.append(o);for(const s of settings.students){const o=el('option',s.name);o.value=s.id;student.append(o)}student.value=value;student.disabled=project.disabled=false;refresh();}
 async function reload(){refreshButton.disabled=true;try{await load();}catch(e){state.textContent=hut("暂时无法读取授权设置，请稍后点“刷新设置”。");}finally{refreshButton.disabled=false;}}
 async function change(enabled){enable.disabled=disable.disabled=true;try{const result=JSON.parse(await api.setSharedProjectDeliverySettings({studentId:student.value,projectId:project.value,enabled,expectedRevision:settings.revision}));if(result.cancelled){state.textContent=hut("已取消，授权未变化。");return}await load();}catch(e){state.textContent=hut(e.message);}finally{enable.disabled=!student.value||!project.value;}}
 student.onchange=refresh;project.onchange=status;enable.onclick=()=>void change(true);disable.onclick=()=>void change(false);refreshButton.onclick=()=>void reload();await reload();}
 function update(){scheduled=false;const visible=[...document.querySelectorAll('h1,h2,h3')].some(e=>/资料收件箱|Materials Inbox/.test(e.textContent)&&e.getClientRects().length);let button=document.getElementById('shared-project-delivery-entry');if(!visible){button?.remove();return}if(button||!api?.getSharedProjectDeliverySettings)return;button=el('button',hut("共享项目投递授权"));button.id='shared-project-delivery-entry';button.style.cssText='position:fixed;right:28px;bottom:72px;z-index:1000;padding:10px 18px;border:1px solid #b8a0de;border-radius:12px;background:#f3edff;color:#502285';button.onclick=()=>void open().catch(e=>{if(dialog)dialog.append(el('p',hut(e.message)))});document.body.append(button);}
 new MutationObserver(()=>{if(!scheduled){scheduled=true;setTimeout(update,250)}}).observe(document.body,{childList:true,subtree:true});update();})();

})();
