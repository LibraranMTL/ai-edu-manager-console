'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { peersForStudentMappings } = require('./collaboration-device-binding.cjs');
const TYPE = 'knowledge_snapshot_v1';
const MAX_BATCH = 8 * 1024 * 1024;
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
const inside = (root, file) => {
  const rel = path.relative(root, file);
  return !rel || (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep));
};
const excluded = /^(?:\.|raw$|outputs?$|attachments?$|private$|drafts?$|pending$|health$|健康|医疗|原始|附件|草稿|待审核|个人档案|学生档案|隐私|模板|AGENTS?\.md$|index\.md$|log\.md$|README\.md$|SOUL\.md$|USER\.md$|MEMORY\.md$)/i;
function knowledgePages({library, roots, denied, checkRoot, reviews, localFiles}) {
  const files = [];
  const blocked = denied.filter(Boolean).map(dir => fs.existsSync(dir) ? fs.realpathSync.native(dir) : path.resolve(dir));
  for (const [kind, dir] of Object.entries(roots)) {
    if (!dir || !fs.existsSync(dir)) continue;
    const root = fs.realpathSync.native(dir);
    checkRoot([root]);
    function walk(folder) {
      if (blocked.some(d => inside(d, folder))) return;
      for (const entry of fs.readdirSync(folder,{withFileTypes:true})) {
        if (entry.isSymbolicLink() || excluded.test(entry.name)) continue;
        const p = path.join(folder, entry.name);
        if (entry.isDirectory()) { walk(p); continue; }
        if (!entry.isFile() || !/\.(md|txt|markdown)$/i.test(entry.name)) continue;
        const stat = fs.lstatSync(p);
        if (!stat.isFile() || stat.nlink !== 1 || !stat.size || stat.size > 1024*1024 || !inside(root,fs.realpathSync.native(p))) continue;
        const relativePath = path.relative(root,p).split(path.sep).join('/');
        const review = reviews?.get(kind + '/' + relativePath.toLowerCase());
        if (reviews && !review) continue;
        const bytes = fs.readFileSync(p);
        if (review && review.contentSha1 !== crypto.createHash('sha1').update(bytes).digest('hex')) continue;
        let body = bytes.toString('utf8').replace(/^\uFEFF/,'');
        if (/[\0\uFFFD]/.test(body)) continue;
        const status = /^status:[ \t]*['"]?([^'"\s]+)/im.exec(body.slice(0,8192))?.[1];
        if (status && !/^(confirmed|active|published|approved|current|updated|verified|ready|final|completed|已确认|已发布|已核验|有效)$/i.test(status)) continue;
        if (/^---\s*\r?\n/.test(body)) {
          const front = /^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(body);
          if (!front) continue;
          body = body.slice(front[0].length);
        }
        body = body.replace(/^.*(?:\b[a-z]:[\\/]|\\\\[^\\]+\\|file:\/\/|edu:\/\/|data:[\w/+.-]+;base64|api[_-]?key\s*[:=]|(?:^|[\/\\])raw[\/\\]).*$/gim,'')
          .replace(/!?\[\[([^\]]+)\]\]/g,'$1').replace(/!?\[([^\]]*)\]\([^)]*\)/g,'$1').trim();
        if (!body || /-----BEGIN .*PRIVATE KEY-----/.test(body)) continue;
        const title = path.parse(entry.name).name.slice(0,160);
        const id = digest(JSON.stringify([library,kind,relativePath.toLowerCase()]));
        files.push({kind:'confirmed_knowledge', relativePath, sha256:digest(bytes), sourcePath:p,
          page:{id,title,group:kind,body,hash:digest(body)}});
      }
    }
    walk(root);
  }
  return (localFiles ? localFiles(files) : files).map(f=>f.page).sort((a,b)=>a.title.localeCompare(b.title));
}

function peers(state,sid,secret) {
  const local = state.node.nodeId;
  return peersForStudentMappings(state,local,sid).flatMap(p=>{
    if (/^node-android-/i.test(p.peerNodeId)) return [];
    const binding = state.bindings.find(b=>b.bindingId===p.transportBindingId && b.status==='active' && !b.revokedAt);
    if (!binding || !secret(binding)) return [];
    for (const [node,id] of [[local,sid],[p.peerNodeId,p.targetStudentId]]) {
      if (!binding.participantNodeIds?.includes(node) || !binding.roleAssignments?.some(a=>!a.revokedAt && a.nodeId===node && a.studentId===id)) return [];
    }
    return [{map:p.studentMapId,node:p.peerNodeId,target:p.targetStudentId,binding:binding.bindingId}];
  });
}
function assertManifest(manifest, state, bindingId, secret, incoming) {
  const f = manifest.files[0];
  const sid = incoming ? f.studentId : f.sourceStudentId;
  const peer = peers(state,sid,secret).find(p=>p.binding===bindingId &&
    p.node===(incoming?manifest.sourceNodeId:manifest.targetNodeId) &&
    p.target===(incoming?f.sourceStudentId:f.studentId));
  if (!state.enabled || !peer || (incoming?manifest.targetNodeId:manifest.sourceNodeId)!==state.node.nodeId ||
    !/^knowledge-[a-f0-9-]{36}$/.test(manifest.manifestId) || manifest.files.length!==1 ||
    f.objectType!==TYPE || f.relativePath!=='knowledge.bin' || !Number.isSafeInteger(f.size) ||
    f.size<29 || f.size>MAX_BATCH || !/^[a-f0-9]{64}$/.test(f.sha256)) throw Error('知识分享超出有效学生映射或文件范围。');
  return peer;
}
function key(secret) {
  return crypto.hkdfSync('sha256',Buffer.from(secret),Buffer.alloc(0),Buffer.from(TYPE),32);
}
function context(manifest) {
  const f=manifest.files[0];
  return Buffer.from(JSON.stringify([manifest.manifestId,manifest.sourceNodeId,manifest.targetNodeId,f.sourceStudentId,f.studentId]));
}
function makePackage(root, node, sid, peer, secret, payload) {
  const manifestId='knowledge-'+crypto.randomUUID();
  const file={objectType:TYPE, objectId:manifestId, sourceStudentId:sid, studentId:peer.target, relativePath:'knowledge.bin'};
  const manifest={manifestId,sourceNodeId:node,targetNodeId:peer.node,createdAt:new Date().toISOString(),files:[file]};
  const iv=crypto.randomBytes(12);
  const cipher=crypto.createCipheriv('aes-256-gcm',key(secret),iv);
  cipher.setAAD(context(manifest));
  const bytes=Buffer.concat([iv,cipher.update(JSON.stringify(payload),'utf8'),cipher.final(),cipher.getAuthTag()]);
  if (bytes.length>MAX_BATCH) throw Error('知识包超出传输上限。');
  Object.assign(file,{size:bytes.length,sha256:digest(bytes)});
  const packageRoot=path.join(root,'outgoing',manifestId);
  fs.mkdirSync(path.join(packageRoot,'content'),{recursive:true});
  fs.writeFileSync(path.join(packageRoot,'content',file.relativePath),bytes);
  fs.writeFileSync(path.join(packageRoot,'manifest.json'),JSON.stringify(manifest));
  fs.writeFileSync(path.join(packageRoot,'READY'),manifestId);
  return {manifestId,targetNodeId:peer.node,bindingId:peer.binding,packageRoot,packageKind:'知识分享',
    displayName:payload.title+' · '+payload.pages.length,queuedAt:manifest.createdAt,packageCreatedAt:manifest.createdAt,
    fileCount:1,totalBytes:file.size,status:'queued',knowledgeStudent:sid};
}
function receiptFor(manifest,secret) {
  const proof=crypto.createHmac('sha256',secret).update('knowledge-imported-v1').update(context(manifest)).update(manifest.files[0].sha256).digest('hex');
  return {manifestId:manifest.manifestId,status:'imported',proof};
}
function openDb(root) {
  fs.mkdirSync(root,{recursive:true});
  const db=new DatabaseSync(path.join(root,'knowledge.sqlite'));
  db.exec('CREATE TABLE IF NOT EXISTS versions (student TEXT, page TEXT, seq INTEGER, sender TEXT, library TEXT, title TEXT, body TEXT, hash TEXT, sent TEXT, PRIMARY KEY(student,page,seq)); CREATE TABLE IF NOT EXISTS rules (id TEXT PRIMARY KEY, student TEXT, data TEXT); CREATE TABLE IF NOT EXISTS generation (id INTEGER PRIMARY KEY, seq INTEGER)');
  return db;
}
function receive(db,manifest,folder,secret) {
  const f=manifest.files[0];
  const bytes=fs.readFileSync(path.join(folder,'content','knowledge.bin'));
  if (bytes.length!==f.size || digest(bytes)!==f.sha256) throw Error('知识包校验失败。');
  const cipher=crypto.createDecipheriv('aes-256-gcm',key(secret),bytes.subarray(0,12));
  cipher.setAAD(context(manifest));
  cipher.setAuthTag(bytes.subarray(-16));
  const data=JSON.parse(Buffer.concat([cipher.update(bytes.subarray(12,-16)),cipher.final()]).toString('utf8'));
  if (!Array.isArray(data.pages) || !data.pages.length || data.pages.length>500 || !Number.isSafeInteger(data.seq) ||
      typeof data.library!=='string' || typeof data.title!=='string' || data.title.length>200) throw Error('知识包内容无效。');
  db.exec('BEGIN IMMEDIATE');
  try {
    const add=db.prepare('INSERT OR IGNORE INTO versions VALUES(?,?,?,?,?,?,?,?,?)');
    for (const p of data.pages) {
      if (!/^[a-f0-9]{64}$/.test(p.id) || typeof p.body!=='string' || !p.body || digest(p.body)!==p.hash ||
          typeof p.title!=='string' || p.title.length>160) throw Error('知识页校验失败。');
      const id=digest(JSON.stringify([manifest.sourceNodeId,f.sourceStudentId,data.library,p.id]));
      const args=[f.studentId,id,data.seq];
      const previous=db.prepare('SELECT hash FROM versions WHERE student=? AND page=? AND seq=?').get(...args);
      if (previous && previous.hash!==p.hash) throw Error('同一来源的版本冲突，已有版本已保留。');
      add.run(...args,manifest.sourceNodeId,data.title,p.title,p.body,p.hash,manifest.createdAt);
    }
    db.exec('COMMIT');
    return receiptFor(manifest,secret);
  } catch (err) { db.exec('ROLLBACK'); throw err; }
}

function service(root,ports) {
  const db=openDb(root);
  const rules=student=>db.prepare('SELECT data FROM rules WHERE student=?').all(student).map(x=>JSON.parse(x.data));
  const save=r=>db.prepare('INSERT OR REPLACE INTO rules VALUES(?,?,?)').run(r.id,r.student,JSON.stringify(r));
  function send(r,initial) {
    const state=ports.state();
    if (!state.enabled) throw Error('请先开启知识协作。');
    const peer=peers(state,r.student,ports.secret).find(p=>p.map===r.peer.map && p.node===r.peer.node && p.target===r.peer.target && p.binding===r.peer.binding);
    if (!peer) throw Error('学生映射已失效，已停止发送。');
    const pages=ports.pages(r.student,r.library);
    const selected=pages.filter(p=>r.ids===null || r.ids.includes(p.id));
    if (initial && (!selected.length || (r.ids && selected.length!==r.ids.length))) throw Error('请选择有效知识页，或刷新知识库。');
    const store=ports.deliveries();
    const changed=selected.filter(p=>{
      const last=r.last[p.id];
      return !last || last.hash!==p.hash || !store[last.manifest] || ['invalid','superseded'].includes(store[last.manifest].status);
    });
    let batch=[],size=0;
    function flush() {
      if (!batch.length) return;
      const {seq}=db.prepare('INSERT INTO generation VALUES(1,?) ON CONFLICT(id) DO UPDATE SET seq=max(seq+1,excluded.seq) RETURNING seq').get(Date.now());
      const record=makePackage(root,state.node.nodeId,r.student,peer,ports.secret(state.bindings.find(b=>b.bindingId===peer.binding)),
        {library:r.library,title:r.title,seq,pages:batch});
      if (r.id) record.knowledgeRule=r.id;
      ports.enqueue(record);
      for (const p of batch) r.last[p.id]={hash:p.hash,manifest:record.manifestId};
      batch=[];
      size=0;
    }
    for (const p of changed) {
      const n=Buffer.byteLength(JSON.stringify(p))+1;
      if (size+n>MAX_BATCH-4096 || batch.length>=500) flush();
      batch.push(p);
      size+=n;
    }
    flush();
    r.checked=new Date().toISOString();
    r.error=r.ids && selected.length<r.ids.length?'部分已选知识页已移除或不再符合条件，接收端保留历史版本。':'';
    if (r.id) save(r);
    return changed.length;
  }
  function tick() {
    for (const {data} of db.prepare('SELECT data FROM rules').all()) {
      const r=JSON.parse(data);
      if (r.paused) continue;
      try { send(r,false); } catch(e) { r.error=e.message; save(r); }
    }
  }
  function run(input) {
    const state=ports.state();
    const sid=String(input.student||'');
    const {action,library}=input;
    if (!sid || !ports.student(sid)) throw Error('请先选择有效学生。');
    if (action==='read') {
      const versions=db.prepare('SELECT title,sender,library,seq,sent,hash FROM versions WHERE student=? AND page=? ORDER BY seq DESC').all(sid,input.page);
      const item=db.prepare('SELECT body,seq FROM versions WHERE student=? AND page=? AND seq=?').get(sid,input.page,input.seq||versions[0]?.seq||0);
      if (!item) throw Error('知识页不存在。');
      return {versions,...item};
    }
    const list=rules(sid);
    if (action==='status') {
      const received=db.prepare('SELECT page,title,library,sender,count(*) AS count,max(seq) AS seq FROM versions WHERE student=? GROUP BY page ORDER BY seq DESC').all(sid);
      const deliveries=Object.values(ports.deliveries()).filter(d=>d.knowledgeStudent===sid).reverse().slice(0,30)
        .map(({manifestId,displayName,channel,status,error,targetNodeId,queuedAt,nextAttemptAt})=>({manifestId,displayName,channel,status,error,targetNodeId,queuedAt,nextAttemptAt}));
      return {received,deliveries,rules:list.map(({id,peer,title,ids,paused,error,checked})=>({id,peer,title,count:ids?.length||0,paused,error,checked}))};
    }
    if (action==='catalog') return {libraries:ports.libraries(sid),peers:peers(state,sid,ports.secret).map(p=>({...p,label:ports.label(p)})),archive:ports.archive(sid)};
    if (action==='preview') {
      const p=ports.pages(sid,library).find(p=>p.id===input.id);
      if (!p) throw Error('知识页已移除或不再符合条件。');
      return {title:p.title,body:p.body};
    }
    if (action==='pages') return {pages:ports.pages(sid,library).map(({id,title,group})=>({id,title,group}))};
    if (action==='share' || action==='sync') {
      const peer=peers(state,sid,ports.secret).find(p=>p.map===input.map);
      const source=ports.libraries(sid).find(s=>s.id===library);
      if (!peer || !source) throw Error('请选择已配对的主机和知识库。');
      const ids=input.all===true ? null : [...new Set(Array.isArray(input.ids)?input.ids:[])].sort();
      if (ids && !ids.length) throw Error('请选择知识页。');
      const id=action==='sync'?digest(JSON.stringify([sid,peer,library,ids])):'';
      if (id && list.some(r=>r.id===id)) throw Error('已存在相同同步规则，请查看下方自动同步。');
      const rule={student:sid,id,peer,library,title:source.title.slice(0,200),ids,paused:false,last:{}};
      const count=send(rule,true);
      return {count};
    }
    const rule=list.find(r=>r.id===input.id);
    if (!rule) throw Error('未找到同步规则。');
    if (action==='pause' || action==='remove') {
      rule.paused=true;
      save(rule);
      for (const d of Object.values(ports.deliveries())) {
        if (d.knowledgeRule===rule.id && !['delivered','cancelled','invalid'].includes(d.status)) {
          ports.cancel(d.manifestId);
          for (const [id,last] of Object.entries(rule.last)) if (last.manifest===d.manifestId) delete rule.last[id];
        }
      }
      save(rule);
      if (action==='remove') db.prepare('DELETE FROM rules WHERE id=?').run(rule.id);
      return {};
    }
    if (action==='resume' || action==='now') {
      rule.paused=false;
      return {count:send(rule,false)};
    }
    throw Error('未知操作。');
  }
  return {run,tick,active:id=>!!db.prepare('SELECT 1 FROM rules WHERE id=? AND json_extract(data,\'$.paused\')=0').get(id),close:()=>db.close()};
}
module.exports={TYPE,knowledgePages,peers,assertManifest,openDb,receive,receiptFor,service};
