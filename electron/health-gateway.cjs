'use strict';
const {Readable}=require('node:stream');
const {randomUUID,createHash}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
async function stageStream(stream,root,name,maximum=100*1024*1024){
  const ext=path.extname(name).toLowerCase();
  const file=path.join(root,randomUUID()+(/^\.[a-z0-9]{1,8}$/.test(ext)?ext:'.bin'));
  const fd=await fs.promises.open(file,'wx+',0o600);
  const sha=createHash('sha256'),legacy=createHash('sha1');
  let size=0;
  try{
    for await(const chunk of stream){
      size+=chunk.length;
      if(size>maximum)throw Object.assign(Error('limit'),{status:413,code:'upload_too_large'});
      sha.update(chunk);legacy.update(chunk);
      await fd.writeFile(chunk);
    }
    if(!size)throw Error('empty');
    await fd.sync();
    // PDF/image workers consume the file directly. Keep only a bounded header/text window.
    const cap=/^\.(docx|xlsx|pptx|ofd)$/.test(ext)?16*1024*1024:4*1024*1024+1;
    const bytes=Buffer.alloc(Math.min(size,cap));
    for(let pos=0;pos<bytes.length;){
      const {bytesRead}=await fd.read(bytes,pos,bytes.length-pos,pos);
      if(!bytesRead)throw Error('short_read');
      pos+=bytesRead;
    }
    await fd.close();
    return {file,size,bytes,hash:sha.digest('hex'),sha1:legacy.digest('hex'),retained:false};
  }catch(e){await fd.close().catch(()=>{});await fs.promises.rm(file,{force:true});throw e}
}
const {digest}=require('./health-intake.cjs');
function createUploadGateway(h) {
  function error(res,e) {
    const status=e.status||400;
    return h.send(res,status,{ok:false,code:e.status?e.code:'invalid_upload',message:status===403?'当前设备没有该学生的资料权限。':'资料未完成接收，请检查提交范围。'});
  }
  async function upload(req,res,id,url,project=false){
    if(!h.authorize(req,res,id,project)||!h.generation(req,res))return;
    let spool;
    try{
      const sid=project?String(url.searchParams.get('studentId')||req.authContext.studentId||''):id;
      const op=String(url.searchParams.get('uploadId')||req.headers['x-upload-id']||randomUUID()).trim();
      const scope=req.authContext;
      const gen=h.currentGeneration();
      const frozen=project?null:h.service().freeze?.(sid,scope);
      const actor=()=>{
        const live=h.auth(req);
        return live&&h.currentGeneration()===gen&&live.type===scope.type&&live.deviceId===scope.deviceId&&
          live.sessionId===scope.sessionId&&live.deviceRole===scope.deviceRole?live:null;
      };
      const domain=url.searchParams.get('domainIntent')||'auto';
      if(!['auto','unclassified','education','health'].includes(domain)||url.searchParams.getAll('domainIntent').length>1)throw Error('domain');
      if(domain==='health'){
        if(project)throw Object.assign(Error('scope'),{status:422,code:'health_requires_student_target'});
        h.service().canUpload(sid,scope);
      }
      const type=String(req.headers['content-type']||''),multi=/multipart\/form-data/i.test(type);
      const filename=url.searchParams.get('filename')||'upload.bin';
      if(!multi&&h.service().controlled){
        if(req.headers['content-length'])h.allowed(filename,Number(req.headers['content-length']));
        spool=await stageStream(req,h.service().controlled(),filename);
      }
      const bytes=spool?.bytes||await h.read(req);
      if(req.headers['content-length']&&Number(req.headers['content-length'])!==(spool?.size||bytes.length))throw Error('length');
      const files=multi?h.multipart(bytes,type):[{filename,content:bytes}];
      if(!files.length||files.length>20||!actor())throw Error('scope');
      const declared=req.headers['x-edu-content-sha256'];
      if(declared&&(files.length!==1||(spool?.hash||digest(files[0].content))!==String(declared).toLowerCase()))throw Error('checksum');
      for(const f of files){
        h.allowed(f.filename,spool?.size||f.content.length);
        if(!project&&h.existing?.(sid,scope,op,f.content,spool)===false)
          return h.send(res,409,{ok:false,code:'upload_id_content_conflict'});
        const receipt=await h.service().submit({sid,op,name:f.filename,bytes:f.content,actor,
          source:scope.deviceRole||scope.type,health:domain==='health',domain,spool,frozen,
          project:project||files.length!==1});
        if(receipt)return h.send(res,200,receipt);
      }
      if(!actor())throw Error('scope');
      // Preserve the original request's authentication and routing for the education handler.
      const replay=spool?fs.createReadStream(spool.file):Readable.from([bytes]);
      Object.assign(replay,{headers:req.headers,method:req.method,url:req.url,socket:req.socket});
      h.link(replay,req);
      try{return await h.education(replay,res,id,url,project)}
      finally{if(spool)replay.destroy()}
    }catch(e){return error(res,e)}
    finally{if(spool&&!spool.retained)await fs.promises.rm(spool.file,{force:true}).catch(()=>{})}
  }
  async function receipt(req,res,url){
    if(url.searchParams.get('targetType')==='student'){
      const sid=url.searchParams.get('targetId'),op=url.searchParams.get('uploadId');
      if(!h.authorize(req,res,sid,false))return;
      if(url.searchParams.get('studentId')&&sid!==url.searchParams.get('studentId'))return h.send(res,403,{ok:false});
      try{
        if(url.searchParams.get('intakeProbe')==='2'){
          if(url.searchParams.get('domainIntent')==='health')h.service().canUpload(sid,req.authContext);
          return h.send(res,200,{ok:true,intakeContract:2,studentId:sid,dataGeneration:h.currentGeneration()});
        }
        const service=h.service();
        const r=service.recoverReceipt?await service.recoverReceipt(sid,()=>h.auth(req),op):service.receipt(sid,req.authContext,op);
        if(r)return h.send(res,200,r);
      }catch(e){return error(res,e)}
    }
    return h.queryEducation(req,res,url);
  }
  return {upload,receipt};
}
module.exports={createUploadGateway,stageStream};
