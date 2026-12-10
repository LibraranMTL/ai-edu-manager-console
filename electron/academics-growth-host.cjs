'use strict';
const fs=require('node:fs');const path=require('node:path');
const {createAcademicsGrowthService}=require('./academics-growth-service.cjs');
const {runDocumentWorker,runImageOcr}=require('./project-material-extract.cjs');
function attachAcademicsGrowthHost(deps){
 const pending=new Map(),retries=new Map();let stopped=false;
 const runtime=createAcademicsGrowthService({...deps,extract:async material=>{
  const ext=path.extname(material.path).toLowerCase();
  if(['.txt','.md','.csv','.json'].includes(ext))return {text:fs.readFileSync(material.path,'utf8').slice(0,96000)};
  if(['.png','.jpg','.jpeg'].includes(ext)){let text='';try{text=(await runImageOcr(material)).text||'';}catch{}return {text,images:[{bytes:fs.readFileSync(material.path),extension:ext}]};}
  if(['.docx','.pptx','.xlsx'].includes(ext))return await runDocumentWorker(material,ext.slice(1));
  if(ext==='.pdf'){const {runPdfWorker}=require('./project-material-pdf.cjs');return await runPdfWorker(material,{imageRunner:runImageOcr});}
  // Audio/video are consumed via the original capture pipeline's cached transcript.
  if(!['.webm','.wav','.mp3','.m4a','.ogg','.mp4'].includes(ext))throw Error('此格式暂未接入自动分析，原件已保留。');
  const transcript=await deps.transcript?.(material);if(transcript)return {text:transcript};
  throw Error('此音视频尚无可用转写，原件已保留，待原有转写流程完成后重试。');
 }});
 async function action(input){if(!deps.ready())return {ok:false,message:'主机未就绪或授权未启用。'};try{return await (deps.track?deps.track(()=>runtime.action(input)):runtime.action(input));}catch(e){return {ok:false,code:e.code||'GROWTH_FAILED',message:e.message};}}
 function received(id){
  if(stopped||!deps.ready()||pending.has(id))return;
  pending.set(id,setTimeout(async()=>{
   pending.delete(id);if(!deps.allowed(id))return;
   try{
    await (deps.track?deps.track(()=>runtime.queue(id)):runtime.queue(id));await runtime.wait(id);
    const view=await runtime.overview(id);
    if(!stopped&&view.jobs.some(j=>j.status==='failed'&&j.retrySafe)){
     clearTimeout(retries.get(id));const retry=setTimeout(()=>{retries.delete(id);received(id);},3600000);retry.unref?.();retries.set(id,retry);
    }
   }catch{}
  },300000));pending.get(id).unref?.();
 }
 async function reconcile(){if(stopped||!deps.ready())return;for(const s of deps.students()){if(stopped)break;if(!deps.allowed(s.id))continue;await action({action:'reconcile',studentId:s.id});received(s.id);}}
 const timer=setInterval(()=>void reconcile(),24*60*60*1000);timer.unref?.();
 return {action,received,reconcile,runtime,close(){stopped=true;clearInterval(timer);for(const t of pending.values())clearTimeout(t);pending.clear();for(const t of retries.values())clearTimeout(t);retries.clear();}};
}
module.exports={attachAcademicsGrowthHost};
