'use strict';
const fs=require('node:fs'),path=require('node:path');
const {inside,hash}=require('./health-package.cjs');
const {topics}=require('./health-legacy-knowledge.cjs');
const marker='<!-- edu-health-output:vault-mirror -->';
function write(context,file,content){
  const {files,regular,check}=context;
  if(regular(file)){
    const before=fs.readFileSync(file,'utf8');
    check(before.startsWith(marker)||/^<!doctype html><!-- edu-health-output:(health_summary|combined_report|health_events|health_management_advice) -->/.test(before)||
      /^<!-- edu-health-output:(health_summary|combined_report|health_events|health_management_advice) -->/.test(before),409,'health_output_collision');
  }
  if(content===null){if(regular(file))files.remove(file)}
  else files.put(file,content);
}
function output(context,name,content){
  const v=context.spaces.mount(context.sid);
  write(context,inside(v.outputs,'edu-manager-'+name,true),content);
}
function link(name,rel){
  return '- ['+String(name).replace(/[\[\]\r\n]/g,' ')+']('+rel.split('/').map(encodeURIComponent).join('/')+')';
}
function wiki(context){
  const {sid,spaces,db,view,legacy}=context,v=spaces.mount(sid);
  const groups=new Map(topics.map(topic=>[topic,[]]));
  const next=new Set();
  function save(rel,body){
    const file=inside(v.wiki,rel,true);
    write(context,file,marker+'\n'+body);
    next.add(rel);
  }
  for(const p of view.wiki.pages){
    const [topic,id]=p.id.split('/');
    if(!groups.has(topic)||!/^[a-zA-Z0-9_.-]+$/.test(id))continue;
    const row=db.prepare('SELECT detail FROM health_wiki_pages WHERE sid=? AND id=?').get(sid,p.id);
    if(!row)continue;
    const detail=JSON.parse(row.detail);
    if(hash(detail.md)!==p.signature)continue;
    const name='edu-manager-'+id+'.md';
    save(topic+'/'+name,detail.md);
    groups.get(topic).push(link(p.title||id,name));
  }
  for(const p of legacy?.pages||[]){
    if(!groups.has(p.topic)||p.duplicate)continue;
    if(p.derived){
      const name=path.basename(p.path);
      save(p.topic+'/'+name,p.markdown);
      groups.get(p.topic).push(link(p.title+' · '+p.status,name));
    }else{
      const prefix=path.basename(v.wiki)+'/'+p.topic+'/';
      if(p.path.startsWith(prefix)){
        const name=p.path.slice(prefix.length);
        if(fs.existsSync(inside(v.wiki,p.topic+'/'+name)))groups.get(p.topic).push(link(p.title+' · '+p.status,name));
      }
    }
  }
  const index=['# 健康知识索引 / Health knowledge index','','原始 Wiki 与旧图册已保留。 / Existing Wiki and charts are preserved.','知识版本 / Revision: '+view.revision,''];
  for(const [topic,items] of groups){
    save(topic+'/edu-manager-index.md','# '+topic+'\n\n'+(items.join('\n')||'暂无记录 / No records yet')+'\n');
    index.push(link(topic+' ('+items.length+')',topic+'/edu-manager-index.md'));
  }
  if(fs.existsSync(path.join(v.wiki,'index.md')))index.push('','- [原始索引 / Original index](index.md)');
  save('edu-manager-index.md',index.join('\n')+'\n');
  const states=legacy?.sourceStates||[];
  const counts={};
  for(const s of states)counts[s.digestion]=(counts[s.digestion]||0)+1;
  save('edu-manager-log.md',['# 自动知识消化及归档日志 / Automatic digestion and archive log','',
    'Revision: '+view.revision,'Source count: '+states.length,...Object.entries(counts).map(([k,n])=>k+': '+n),'',
    ...states.map(s=>'- '+s.name+' · '+s.sha+' · '+s.ownership+' · '+s.digestion+' · '+s.verification),
    '',fs.existsSync(path.join(v.wiki,'log.md'))?'[原日志 / Original log](log.md)':''].join('\n')+'\n');
  // Retire generated pages only; never remove historical files or externally edited output.
  db.exec('CREATE TABLE IF NOT EXISTS health_vault_mirrors(sid TEXT,rel TEXT,PRIMARY KEY(sid,rel))');
  for(const {rel} of db.prepare('SELECT rel FROM health_vault_mirrors WHERE sid=?').all(sid)){
    if(!next.has(rel))write(context,inside(v.wiki,rel),null);
  }
  db.prepare('DELETE FROM health_vault_mirrors WHERE sid=?').run(sid);
  const insert=db.prepare('INSERT INTO health_vault_mirrors VALUES(?,?)');
  for(const rel of next)insert.run(sid,rel);
}
module.exports={wiki,output};
