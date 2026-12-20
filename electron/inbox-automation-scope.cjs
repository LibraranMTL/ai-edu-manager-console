'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {writeJsonAtomic}=require('./project-materials.cjs');
const validId=id=>typeof id==='string'&&/^[a-f0-9]{64}$/.test(id);
function validateRequest(input){
 if(!input||typeof input.sourceId!=='string'||!Number.isSafeInteger(input.sourceRevision)||!Array.isArray(input.items)||!input.items.length||input.items.length>20||!Number.isFinite(Date.parse(input.expiresAt)))throw Error('限定范围、来源版本或到期时间无效');
 const ids=new Set();for(const row of input.items){if(!validId(row.id)||ids.has(row.id)||!validId(row.sha256)||!Number.isSafeInteger(row.revision)||row.revision<0||typeof row.studentId!=='string'||!row.studentId)throw Error('限定资料的版本、学生或指纹无效');ids.add(row.id);}
 return structuredClone(input);
}
function createAutomationScope(root,now=Date.now){
 const file=path.join(root,'automation-scope.json');let state={schema:1,revision:0,mode:'normal',heldIds:[],request:null},lastRequest=null;
 async function load(){try{const stat=await fs.lstat(file);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>128*1024)throw Error('处理范围文件无效');const value=JSON.parse(await fs.readFile(file,'utf8'));validate(value);state=value;}catch(e){if(e.code!=='ENOENT')state={...state,mode:'paused',error:e.message};}}
 function validate(value){if(value.schema!==1||!Number.isSafeInteger(value.revision)||!['normal','limited','paused'].includes(value.mode)||!Array.isArray(value.heldIds)||value.heldIds.length>500||value.heldIds.some(id=>!validId(id))||new Set(value.heldIds).size!==value.heldIds.length)throw Error('自动处理范围无效');if(value.mode==='limited')validateRequest(value.request);}
 async function update(input){if(input.expectedRevision!==state.revision)throw Error('自动处理范围已变化，请刷新');const value={schema:1,revision:state.revision+1,mode:input.mode,heldIds:input.heldIds??state.heldIds,request:input.mode==='limited'?validateRequest(input.request):null,updatedAt:new Date(now()).toISOString()};validate(value);if(value.request?.items.some(r=>value.heldIds.includes(r.id)))throw Error('限定范围包含已保留资料');await writeJsonAtomic(file,value);state=value;return structuredClone(state);}
 const limited=()=>state.mode!=='normal'||process.env.EDU_SCOPED_WB_CHECK==='1';
 async function request(){if(state.mode==='paused')return null;if(state.mode==='limited')return state.request;if(process.env.EDU_SCOPED_WB_CHECK!=='1')return null;const target=process.env.EDU_TARGETED_PILOT;if(!target)return null;const stat=await fs.lstat(target);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>16*1024)throw Error('限定清单无效');return lastRequest=JSON.parse(await fs.readFile(target,'utf8').then(t=>t.replace(/^\uFEFF/,'')));}
 function permits(item){if(state.heldIds.includes(item.id)||state.mode==='paused')return false;if(!limited())return true;const value=state.mode==='limited'?state.request:lastRequest;if(!value||value.expiresAt&&Date.parse(value.expiresAt)<=now())return false;const row=value.items.find(r=>r.id===item.id);return !!row&&item.sourceId===value.sourceId&&row.studentId===item.studentId&&row.sha256===item.fingerprint?.sha256&&item.revision>=row.revision;}
 return {load,update,request,permits,held:id=>state.heldIds.includes(id),limited,status:()=>({mode:state.mode==='normal'&&process.env.EDU_SCOPED_WB_CHECK==='1'?'limited':state.mode,revision:state.revision,heldCount:state.heldIds.length,error:state.error||''})};
}
module.exports={createAutomationScope,validateRequest};
