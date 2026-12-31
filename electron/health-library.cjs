'use strict';
const path=require('node:path');
const {hash,need,read}=require('./health-package.cjs');
const {catalog}=require('./health-indicators.cjs');
const media={'.mp3':'audio/mpeg','.wav':'audio/wav','.m4a':'audio/mp4','.ogg':'audio/ogg','.aac':'audio/aac','.flac':'audio/flac',
  '.mp4':'video/mp4','.webm':'video/webm','.mov':'video/quicktime','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.bmp':'image/bmp'};
const documents=['.docx','.xlsx','.pptx','.ofd'],plain=['.md','.markdown','.txt','.csv'];
function format(name){
  const ext=path.extname(name||'').toLowerCase();
  return media[ext]?.split('/')[0]||(ext==='.pdf'?'pdf':documents.includes(ext)?'document':plain.includes(ext)?'text':'other');
}
function createLibrary({db,active,spaces,fileFor,stagedPath,inspect,runtimeRoot,work}){
  db.exec("CREATE INDEX IF NOT EXISTS health_ops_owner ON ops(sid,json_extract(meta,'$.assetId'));"+
    "CREATE INDEX IF NOT EXISTS health_inbox_owner ON health_receiving(sid);"+
    "CREATE TABLE IF NOT EXISTS health_gaps(sid TEXT,k TEXT,source TEXT,detail TEXT,revision TEXT,PRIMARY KEY(sid,k));"+
    "CREATE TABLE IF NOT EXISTS health_gap_events(sid TEXT,k TEXT,at INTEGER,revision TEXT,detail TEXT);"+
    "CREATE INDEX IF NOT EXISTS health_gap_audit ON health_gap_events(sid,at)");
  db.exec('CREATE TABLE IF NOT EXISTS health_exam_lookup(sid TEXT,source TEXT,asset TEXT,exam TEXT,fields TEXT,PRIMARY KEY(sid,source));'+
    'CREATE INDEX IF NOT EXISTS health_exam_file ON health_exam_lookup(sid,asset)');
  const one=(sql,...args)=>db.prepare(sql).get(...args);
  const rows=(sql,...args)=>db.prepare(sql).all(...args);
  // All decisions are made against the same active, sealed records as the published Wiki.
  // A removed source is not evidence of a completed request.
  function reconcile(view){
    const {studentId:sid,revision,records}=view;
    if(one('SELECT revision FROM heads WHERE sid=?',sid)?.revision===revision&&
       one('SELECT revision FROM health_gap_heads WHERE sid=?',sid)?.revision===revision&&
       one('SELECT count(*) n FROM health_exam_lookup WHERE sid=?',sid).n===records.length)return;
    db.prepare('DELETE FROM health_exam_lookup WHERE sid=?').run(sid);
    const index=db.prepare('INSERT INTO health_exam_lookup VALUES(?,?,?,?,?)');
    for(const r of records)index.run(sid,r.source,r.assetId||r.source,r.date,Object.keys(r.fields).join(' '));
    const byId=new Map(records.map(r=>[r.source,r])),byDate=new Map();
    for(const r of records)if(r.date){
      if(!byDate.has(r.date))byDate.set(r.date,[]);
      byDate.get(r.date).push(r);
    }
    const byRef=new Map();
    for(const r of records)if(r.reportRef&&r.canRestore){
      if(!byRef.has(r.reportRef))byRef.set(r.reportRef,[]);
      byRef.get(r.reportRef).push(r);
    }
    const old=new Map(rows('SELECT * FROM health_gaps WHERE sid=?',sid).map(r=>[r.k,JSON.parse(r.detail)]));
    const pending=new Map();
    const satisfied=g=>{
      const r=byId.get(g.source);
      if(!r||!r.canRestore)return;
      if(g.reason==='date_unresolved'||g.reason==='ocr_failed'){
        const related=r.reportRef?byRef.get(r.reportRef)||[]:[r];
        const dated=related.filter(x=>x.date);
        if(new Set(dated.map(x=>x.date)).size!==1)return;
        return dated.find(x=>{
          if(g.reason==='date_unresolved')return true;
          const page=x.pages?.find(p=>p.pageNumber===g.page);
          return page&&page.method!=='ocr_failed'&&(Object.keys(x.fields).length||x.event||x.notes?.length);
        });
      }
      if(!g.field||!r.date)return;
      const matching=(r.issues||[]).filter(i=>i.key===g.field&&i.reason===g.reason&&(i.page||0)===g.page);
      if(matching.length&&matching.every(i=>i.resolution)){
        return {source:r.source,date:r.date,resolution:matching[0].resolution};
      }
      const keys=g.field==='bp'?['sbp','dbp']:[g.field];
      return (byDate.get(r.date)||[]).find(candidate=>candidate.canRestore&&
        (!r.reportRef||!candidate.reportRef||r.reportRef===candidate.reportRef)&&
        keys.every(k=>candidate.fields[k]&&!candidate.fields[k].conflict)&&
        !candidate.issues?.some(i=>i.key===g.field||keys.includes(i.key)));
    };
    for(const r of records){
      const add=(reason,field='',page=0)=>{
        const g={source:r.source,date:r.date,reason,field,page};
        const k=hash(JSON.stringify([g.source,reason,field,page]));
        if(!satisfied(g))pending.set(k,g);
      };
      if(!r.date)add('date_unresolved');
      for(const x of r.issues||[]){
        if(x.reason==='date_unresolved'||x.reason==='specimen_mismatch'&&!x.resolution)continue;
        if(x.reason==='ocr_failed'||x.key)add(x.reason,x.key||'',x.page||0);
      }
      for(const [field,value] of Object.entries(r.fields))if(value.conflict)add('conflict',field);
    }
    const remove=db.prepare('DELETE FROM health_gaps WHERE sid=? AND k=?');
    const event=db.prepare('INSERT INTO health_gap_events VALUES(?,?,?,?,?)');
    let finished=0;
    for(const [k,g] of old){
      if(pending.has(k))continue;
      remove.run(sid,k);
      const evidence=satisfied(g);
      if(!evidence)continue;
      event.run(sid,k,Date.now(),revision,JSON.stringify({...g,evidence:evidence.source,evidenceDate:evidence.date,...(evidence.resolution?{resolution:evidence.resolution}:{})}));
      finished++;
    }
    const save=db.prepare('INSERT OR REPLACE INTO health_gaps VALUES(?,?,?,?,?)');
    for(const [k,g] of pending)save.run(sid,k,g.source,JSON.stringify(g),revision);
    db.prepare('INSERT OR REPLACE INTO health_gap_heads VALUES(?,?)').run(sid,revision);
    if(finished)work.complete(work.schedule(sid,'evidence',revision));
  }
  db.exec('CREATE TABLE IF NOT EXISTS health_gap_heads(sid TEXT PRIMARY KEY,revision TEXT)');
  const oid="json_extract(meta,'$.assetId')",status="json_extract(meta,'$.archiveStatus')";
  const source="json_extract(meta,'$.source')",name="json_extract(meta,'$.name')",at="json_extract(meta,'$.receivedAt')";
  function access(sid){
    active(sid);
    need(spaces.available(sid),'health_paused');
  }
  function overview(sid){
    const count=(sql,...args)=>one('SELECT count(*) AS n FROM '+sql,sid,...args).n;
    const assets=count('assets a WHERE a.sid=? AND NOT EXISTS (SELECT 1 FROM health_retired t WHERE t.asset=a.id AND t.sid=a.sid)');
    const included=count("assets WHERE sid=? AND active=1 AND coalesce(json_extract(facts,'$.archiveOnly'),0)=0");
    const awaitingDigest=count("assets WHERE sid=? AND active=1 AND json_extract(facts,'$.archiveOnly')=1");
    const held=count("ops WHERE sid=? AND "+status+"='held'");
    const contextOnly=count("ops WHERE sid=? AND "+status+"='held' AND json_extract(meta,'$.reason')='conversation_context_only'");
    const pending=count('health_receiving WHERE sid=?')+count("ops WHERE sid=? AND "+status+"='pending'");
    const jobs=count("health_work WHERE sid=? AND status IN ('running','queued','sent','deferred')");
    const retries=count("health_work WHERE sid=? AND status IN ('queued','deferred') AND attempt>0");
    const history=rows("SELECT json_extract(detail,'$.digestion') AS status,count(*) AS n FROM health_legacy_source_status WHERE sid=? AND json_extract(detail,'$.verification')<>'original_evidence' GROUP BY status",sid);
    const historical=Object.fromEntries(history.map(r=>[r.status,r.n]));
    return {assets,included,awaitingDigest,held,contextOnly,pending,jobs,retries,historical,gaps:count('health_gaps WHERE sid=?'),completed:count('health_gap_events WHERE sid=?')};
  }
  function suggestions(sid,{done,page}){
    access(sid);
    const table=done===true?'health_gap_events':'health_gaps';
    const total=one('SELECT count(*) n FROM '+table+' WHERE sid=?',sid).n;
    const current=Math.max(1,Math.min(Math.ceil(total/8),Number.isSafeInteger(page)?page:1));
    const items=rows('SELECT rowid,detail,revision'+(done===true?',at':'')+' FROM '+table+' WHERE sid=? ORDER BY rowid DESC LIMIT 8 OFFSET ?',sid,(current-1)*8)
      .map(({detail,...item})=>{
        const g=JSON.parse(detail);
        const lookup=id=>one('SELECT a.name FROM assets a JOIN health_exam_lookup l ON a.id=l.asset AND a.sid=l.sid WHERE l.sid=? AND l.source=? AND active=1',sid,id)?.name;
        return {...item,...g,name:lookup(g.source),evidenceName:g.evidence?lookup(g.evidence):null};
      });
    return {total,page:current,items};
  }
  const base="WITH receipts AS (SELECT "+oid+" AS asset,max(rowid) AS seq,max("+at+") AS received,"+
    "group_concat("+name+"||' '||coalesce("+source+",'')||' '||coalesce(json_extract(meta,'$.op'),''),' ') AS aliases FROM ops WHERE sid=? AND "+status+" IN ('archived','reused') GROUP BY "+oid+"),"+
    "library AS (SELECT a.id AS id,a.name AS name,a.hash AS sha,r.received AS received,coalesce(r.seq,0) AS seq,"+
    "coalesce((SELECT group_concat(exam,', ') FROM health_exam_lookup WHERE sid=a.sid AND asset=a.id),json_extract(a.facts,'$.date')) AS exam,"+
    "json_extract(a.facts,'$.reason') AS reason,"+
    "CASE WHEN q.id IS NOT NULL THEN 'quarantine' WHEN a.active=0 THEN 'excluded' ELSE 'archived' END AS state,"+
    "coalesce(r.aliases,'')||' '||coalesce((SELECT group_concat(source,' ') FROM health_exam_lookup WHERE sid=a.sid AND asset=a.id),'') AS aliases,coalesce((SELECT group_concat(fields,' ') FROM health_exam_lookup WHERE sid=a.sid AND asset=a.id),(SELECT group_concat(key,' ') FROM json_each(a.facts,'$.fields')),'') AS fields "+
    "FROM assets a LEFT JOIN receipts r ON r.asset=a.id LEFT JOIN health_quarantine q ON q.sid=a.sid AND q.id=a.id "+
    "WHERE a.sid=? AND NOT EXISTS (SELECT 1 FROM health_retired t WHERE t.asset=a.id AND t.sid=a.sid) "+
    "UNION ALL SELECT k,"+name+",hash,"+at+",rowid,NULL,json_extract(meta,'$.reason'),"+status+","+source+"||' '||json_extract(meta,'$.op'),'' FROM ops WHERE sid=? AND "+status+" IN ('pending','held') "+
    "UNION ALL SELECT k,"+name+",hash,"+at+",rowid,NULL,NULL,'receiving',"+source+",'' FROM health_receiving WHERE sid=?) ";
  db.function('health_file_kind',{deterministic:true},format);
  function list(sid,input){
    access(sid);
    const where=['1=1'],args=[sid,sid,sid,sid];
    const q=String(input.query||'').trim().toLowerCase().slice(0,120);
    if(q){
      const match=Object.entries(catalog).filter(([,v])=>v.join(' ').toLowerCase().includes(q)).map(([k])=>k);
      where.push("(instr(lower(name||' '||id||' '||sha||' '||coalesce(aliases,'')||' '||fields||' '||coalesce(exam,'')),?)>0"+
        match.map(()=>" OR instr(' '||fields||' ',?)>0").join('')+")");
      args.push(q,...match.map(k=>' '+k+' '));
    }
    if(input.kind){where.push('health_file_kind(name)=?');args.push(String(input.kind))}
    if(input.state==='inactive')where.push("state IN ('excluded','quarantine')");
    else if(input.state){where.push('state=?');args.push(String(input.state))}
    const dates=[];
    for(const [value,op] of [[input.start,'>='],[input.end,'<=']])if(value){
      need(/^\d{4}-\d\d-\d\d$/.test(value));
      dates.push((input.by==='received'?"date(received/1000,'unixepoch','localtime')":'trim(d.value)')+op+'?');args.push(value);
    }
    if(dates.length)where.push(input.by==='received'?dates.join(' AND '):
      "EXISTS (SELECT 1 FROM json_each('['||replace(json_quote(exam),', ',char(34)||','||char(34))||']') d WHERE "+dates.join(' AND ')+")");
    const from=' FROM library WHERE '+where.join(' AND ');
    const size=[10,20,50].includes(input.size)?input.size:10;
    const total=one(base+'SELECT count(*) n'+from,...args).n;
    const page=Math.max(1,Math.min(Math.ceil(total/size),Number.isSafeInteger(input.page)?input.page:1));
    const items=rows(base+'SELECT id,name,sha,received,exam,state,reason,fields'+from+
      ' ORDER BY received DESC,seq DESC,id LIMIT ? OFFSET ?',...args,size,size*(page-1));
    return {total,page,size,items:items.map(item=>{
      const asset=one('SELECT facts FROM assets WHERE sid=? AND id=?',sid,item.id),facts=asset&&JSON.parse(asset.facts);
      const processing=facts?.archiveOnly&&one("SELECT 1 FROM health_work WHERE sid=? AND target LIKE ? AND status IN ('queued','running','deferred')",sid,'archived-'+item.id+'-%');
      const digestionStatus=item.state==='quarantine'||item.reason==='identity_conflict'?'identity_conflict':facts?.archiveOnly?processing?'pending':facts.digestionStatus:
        item.state==='archived'?(item.reason==='partial'?'partial':'completed'):undefined;
      return {...item,digestionStatus,fields:[...new Set(item.fields.split(' ').filter(Boolean))].join(' '),kind:format(item.name),legacy:legacyState(sid,item.sha)};
    })};
  }
  function legacyState(sid,sha){
    const hit=one('SELECT detail FROM health_legacy_source_status WHERE sid=? AND sha=?',sid,sha);
    return hit?JSON.parse(hit.detail):undefined;
  }
  function resolve(sid,id){
    access(sid);
    need(typeof id==='string'&&/^[0-9a-f]{64}$/.test(id),'source_changed');
    const a=one("SELECT * FROM assets a WHERE sid=? AND id=? AND NOT EXISTS(SELECT 1 FROM health_retired t WHERE t.sid=a.sid AND t.asset=a.id)",sid,id);
    if(a){
      const state=one('SELECT 1 FROM health_quarantine WHERE sid=? AND id=?',sid,id)?'quarantine':a.active?'archived':'excluded';
      return {state,file:fileFor(a),name:a.name,sha:a.hash};
    }
    const op=one("SELECT * FROM ops WHERE sid=? AND k=? AND "+status+"='held'",sid,id);
    need(op,'source_changed');
    const m=JSON.parse(op.meta);
    const original=spaces.original(sid,null,op.hash)||stagedPath(op.k,m);
    if(m.declaredHealth&&m.heldCopyChecked){
      try{const copy=path.join(spaces.folder(sid,m.heldFolderKind==='身份冲突原件'?'身份冲突原件':'待归属原件',op.k),m.name);read(copy,op.hash);return {state:'held',file:copy,name:m.name,sha:op.hash}}catch{/* Use verified private staging if the visible copy moved. */}
    }
    return {state:'held',file:original,name:m.name,sha:op.hash};
  }
  async function preview(sid,{id,state}){
    const item=resolve(sid,id);
    need(item.state===state,'source_changed');
    const bytes=read(item.file,item.sha),ext=path.extname(item.name).toLowerCase();
    const history=rows("SELECT "+name+" AS name,"+source+" AS source,"+at+" AS received,"+status+" AS status,json_extract(meta,'$.archivedFolder') AS folder,json_extract(meta,'$.op') AS op FROM ops WHERE sid=? AND "+
      (state==='held'?'k=?':oid+'=?')+' ORDER BY rowid DESC',sid,id);
    const data={history,name:item.name,size:bytes.length,sha:item.sha,actualPath:item.file,legacy:legacyState(sid,item.sha),
      currentFolder:state==='held'||state==='quarantine'?undefined:spaces.folder(sid,'raw')};
    if(documents.includes(ext)){
      try{
        const out=await inspect(item.file,item.name,bytes,item.sha,runtimeRoot);
        const now=resolve(sid,id);
        need(now.sha===item.sha&&now.state===state&&now.file===item.file,'source_changed');
        if(out.text)return {...data,text:out.text.slice(0,200000),limited:out.opaque||out.text.length>200000};
      }catch(e){if(e.code==='source_changed')throw e}
      need(resolve(sid,id).state===state,'source_changed');return data;
    }
    if(plain.includes(ext)&&!bytes.includes(0))return {...data,text:bytes.subarray(0,200000).toString('utf8'),limited:bytes.length>200000};
    const mime=bytes.subarray(0,5).toString()==='%PDF-'?'application/pdf':media[ext];
    return mime?{...data,mime,bytes}:data;
  }
  return {overview,list,suggestions,reconcile,preview};
}
module.exports={createLibrary};
