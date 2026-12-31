'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {need,hash,clean,rootOf,inside,read}=require('./health-package.cjs');
const {isValidStudentLoginId,normalizeStudentLoginId}=require('./student-terminal-session.cjs');
const {isSameOrInside}=require('./host-migration.cjs');
const same=(a,b)=>!!a&&!!b&&path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
const sha1=b=>crypto.createHash('sha1').update(b).digest('hex');
function createOwnership(p){
  function raw(s){return path.resolve(s.rawPath||p.getRawDir(s.name))}
  function profile(s){
    return {id:String(s.id),name:s.name,loginId:s.loginId||'',birthDate:s.birthDate||''};
  }
  function identity(s){return hash(JSON.stringify(profile(s)))}
  function resolve(meta,expected){
    const v=meta.student;
    need(v&&typeof v.id==='string'&&v.id.length<=150&&clean(v.id)&&typeof v.name==='string'&&clean(v.name)&&
      p.sanitizeName(v.name)===v.name&&typeof v.loginId==='string'&&isValidStudentLoginId(v.loginId)&&normalizeStudentLoginId(v.loginId)===v.loginId&&
      typeof v.birthDate==='string'&&(!v.birthDate||/^\d{4}-\d\d-\d\d$/.test(v.birthDate)),'identity_conflict');
    need(!expected||expected===v.id,'identity_conflict');
    const students=p.readStudentsIndex();
    const matches=students.filter(s=>String(s.id).toLowerCase()===v.id.toLowerCase());
    if(matches.length){
      const student=matches[0];
      need(matches.length===1&&identity(student)===identity(v)&&!student.archived&&student.status!=='archived','identity_conflict');
      return {student,create:false};
    }
    need(!expected&&!students.some(s=>s.name.toLowerCase()===v.name.toLowerCase()||v.loginId&&String(s.loginId||'').toLowerCase()===v.loginId.toLowerCase()),'identity_conflict');
    const student=p.toHostStudent({...profile(v),status:'ready',schemaVersion:1,storageMode:'app_private'});
    need(!fs.existsSync(student.rootPath)&&identity(student)===identity(v),'identity_conflict');
    p.assertStudentCapacity([...students,student],students);
    return {student,create:true};
  }
  function checkRoot(s){
    const base=raw(s);
    for(const other of p.readStudentsIndex()){
      if(String(other.id)===String(s.id))continue;
      need(!isSameOrInside(raw(other),base)&&!isSameOrInside(base,raw(other)),'shared_source');
    }
    for(const project of p.projectRoots().filter(Boolean)){
      need(!isSameOrInside(project,base)&&!isSameOrInside(base,project),'shared_source');
    }
    let ancestor=base;
    while(!fs.existsSync(ancestor)){
      const next=path.dirname(ancestor);
      need(next!==ancestor,'unsafe_path');ancestor=next;
    }
    rootOf(ancestor);
    return base;
  }
  function checkInput(s,file){
    const base=checkRoot(s),rel=path.relative(base,file).split(path.sep).join('/');
    need(same(inside(base,rel),file),'unsafe_path');
    return rel;
  }
  function candidate(s,file,bytes){
    const sid=String(s.id),rel=checkInput(s,file);
    const match=r=>same(r.absolutePath||path.resolve(raw(s),r.path||r.fileName||''),file);
    const materials=p.readStudentMaterials(s).filter(match);
    const uploads=p.readUploadRecords().filter(r=>same(r.path,file));
    const links=[...uploads,...materials];
    const published=links.some(r=>r.digestedAt||r.digestBatchId||r.status==='processed');
    const fingerprint=hash(bytes),legacy=sha1(bytes);
    need(links.every(r=>!r.projectId&&(!r.studentId||String(r.studentId)===sid)&&!r.captureSessionId&&
      ['pending_digest','pending','new','processed',''].includes(r.status||'')&&
      (!r.contentSha256||r.contentSha256===fingerprint)&&(!r.sha1||r.sha1===legacy)),'published_source');
    if(published){
      const digest=p.readStudentDigestState(s);
      need(!digest?.submittedCount&&!['running','submitted','digesting'].includes(digest?.status)&&
        links.every(r=>r.contentSha256===fingerprint||r.sha1===legacy)&&
        !p.readStudentMaterials(s).some(r=>['submitted','digesting'].includes(r.status)),'published_source');
    }
    const asset=p.assetStore().findByFingerprint({path:file,sha1:sha1(bytes),sha256:hash(bytes)});
    if(asset)need(same(asset.path,file)&&!asset.aliases.length&&!asset.linkedProjects?.length&&
      (!asset.ownerStudentId||String(asset.ownerStudentId)===sid)&&(!asset.sha256||asset.sha256===hash(bytes))&&
      (!asset.sha1||asset.sha1===sha1(bytes))&&asset.references.every(r=>
      r.spaceType==='student'&&String(r.spaceId)===sid&&same(r.path,file)&&!r.quarantineOperationId),'shared_source');
    return {rel,materials,uploads,asset,published};
  }
  function preflight(s,create){
    p.readUploadRecords();
    if(!create){p.readStudentMaterials(s);p.checkDigest(s)}
  }
  function installStudent(s){
    const students=p.readStudentsIndex();
    need(!students.some(x=>String(x.id)===String(s.id)||x.name===s.name||s.loginId&&x.loginId===s.loginId),'identity_conflict');
    p.assertStudentCapacity([...students,s],students);
    need(!fs.existsSync(s.rootPath),'identity_conflict');
    for(const dir of [s.rootPath,raw(s),s.summaryPath,s.outputPath]){
      fs.mkdirSync(dir,{recursive:true});rootOf(dir);
    }
    p.writeStudentsIndex([...students,s]);
    p.ensureStudentManagerFiles(s);
  }
  function apply(s,plan){
    const sid=String(s.id);
    if(plan.remove){
      const r=plan.remove,file=inside(raw(s),r.rel);
      const ids=new Set([...r.uploads,...r.materials].map(m=>m.id).filter(Boolean));
      if(r.asset)p.assetStore().detachStudentOriginal(r.asset.assetId,sid,file);
      p.writeUploadRecords(p.readUploadRecords().filter(x=>!same(x.path,file)));
      p.writeStudentMaterials(s,p.readStudentMaterials(s).filter(x=>!ids.has(x.id)&&!same(x.absolutePath||path.resolve(raw(s),x.path||x.fileName||''),file)));
      const patch={};
      if(r.published){
        patch.withdrawnReportBodies=[...new Set([...(plan.digest?.withdrawnReportBodies||[]),...p.reportBodies(s)])];
        patch.lastSourceWithdrawal=new Date().toISOString();
        patch.message='资料来源已撤回，关联报告须重新生成。';
        patch.status='pending';
      }
      p.writeStudentDigestState(s,patch);
    }
    if(plan.add.length){
      const entries=plan.add.map(a=>({
        id:a.id,studentId:sid,studentName:s.name,path:inside(raw(s),a.rel),filename:path.basename(a.rel),
        rawPath:raw(s),contentSha256:a.hash,sha1:a.sha1,size:a.size,sourceName:'本机资料导入',sourceType:'local_file',
        status:'pending_digest',uploadedAt:new Date().toISOString()
      }));
      p.writeUploadRecords([...entries,...p.readUploadRecords()]);
      need(p.registerAssetsFromUploadRecords(entries).length===entries.length,'shared_source');
      p.upsertStudentMaterialsFromUploads(s,entries);
    }
    if(plan.remove||plan.add.length)p.refresh(sid);
  }
  function rollback(s,plan){
    const sid=String(s.id),removed=plan.remove;
    const ids=new Set(plan.add.map(a=>a.id));
    if(!plan.create&&!removed&&!ids.size)return;
    const current=p.readStudentsIndex().find(x=>String(x.id)===sid);
    if(current){
      need(identity(current)===identity(s)&&same(raw(current),raw(s)),'identity_conflict');
      for(const item of plan.add){
        const target=path.join(raw(s),item.rel);
        const found=p.assetStore().findByFingerprint({path:target});
        if(found&&found.references.some(r=>r.referenceId===item.id||same(r.path,target)))
          p.assetStore().detachStudentOriginal(found.assetId,sid,target);
      }
      const merge=(all,old)=>[...old,...all.filter(r=>!ids.has(r.id)&&!old.some(m=>m.id===r.id))];
      p.writeUploadRecords(merge(p.readUploadRecords(),removed?.uploads||[]));
      if(!plan.create){
        p.writeStudentMaterials(current,merge(p.readStudentMaterials(current),removed?.materials||[]));
        p.writeStudentDigestState(current,{withdrawnReportBodies:[],lastSourceWithdrawal:null,...plan.digest});
      }
      const a=removed?.asset;
      if(a)p.assetStore().upsertAsset(a,a.references,a.aliases);
      if(plan.create)p.writeStudentsIndex(p.readStudentsIndex().filter(x=>String(x.id)!==sid));
      else p.refresh(sid);
    }
  }
  return {raw,profile,identity,resolve,preflight,digest:p.readStudentDigestState,checkRoot,checkInput,candidate,installStudent,apply,rollback,
    allowed:p.isAllowedUploadFile,asset:file=>p.assetStore().findByFingerprint(file)};
}
module.exports={createOwnership};
