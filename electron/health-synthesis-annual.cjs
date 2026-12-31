'use strict';

// Read dated statements from Synthesis. Source paths and frontmatter dates
// describe files, not health events.
const yearPattern=/(?<!\d)(?:19|20)\d{2}(?!\d)/g;
const unique=values=>[...new Set(values)].sort();
function calendarYears(text){
  const stripped=String(text).replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g,(_,target,label)=>label||target.split('/').at(-1))
    .replace(/\[([^\]]*)\]\(([^)]+)\)/g,'$1').replace(/(?:[A-Za-z]:[\\/]|https?:\/\/)\S+/gi,'');
  return unique([...stripped.matchAll(yearPattern)].filter(m=>{
    const i=m.index,after=stripped.slice(i+4),before=stripped.slice(0,i);
    return /^(?:年|[-./]\d{1,2}(?!\d)|\s*(?:[、，,；;／/→–—-]\s*)?(?:19|20)\d{2})/.test(after)||
      /(?:^|[、，,；;／/→–—])\s*(?:[-*+]\s*)?$/.test(before)||
      /(?:19|20)\d{2}\s*[、，,；;／/→–—]\s*$/.test(before);
  }).map(m=>m[0]));
}
function excludedHeading(title){
  return /^(?:来源(?:文件|资料)?|参考(?:资料|来源)|与其他页面的关系|相关链接|source(?:s| references)?|references|related (?:pages|links))\s*$/i.test(title.trim());
}
function extractPage(page){
  const lines=String(page.body||'').replace(/^\uFEFF/,'').replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/,'').split(/\r?\n/);
  const titleYears=calendarYears(page.title||'');
  const headings=[];
  let parent=null,skipped=false;
  const items=[];
  for(let i=0;i<lines.length;i++){
    const line=lines[i],trim=line.trim();
    if(!trim||/^\x60{3}|^<!--|^\[\[.*\]\]$/.test(trim))continue;
    const heading=/^(#{1,6})\s+(.*)$/.exec(trim);
    if(heading){
      const level=heading[1].length;
      while(headings.length&&headings.at(-1).level>=level)headings.pop();
      headings.push({level,title:heading[2],years:calendarYears(heading[2]),skip:excludedHeading(heading[2])});
      skipped=headings.some(h=>h.skip);parent=null;continue;
    }
    if(skipped||/^(?:[-*+]\s+)?(?:[A-Za-z]:[\\/]|https?:\/\/)/i.test(trim))continue;
    const bullet=/^(\s*)(?:[-*+]\s+|\d+\.\s+)(.*)$/.exec(line);
    const indent=bullet?.[1].length??0;
    const text=(bullet?.[2]||trim).trim();
    if(parent&&indent<=parent.indent)parent=null;
    const next=lines.slice(i+1).find(v=>v.trim())||'';
    if(bullet&&/^\s+[-*+]\s+/.test(next)&&next.length-next.trimStart().length>indent){
      parent={indent,text,years:calendarYears(text)};
      continue;
    }
    const explicit=calendarYears(text);
    const headingYears=[...headings].reverse().find(h=>h.years.length)?.years||[];
    const inherited=parent?.years.length===1?parent.years:headingYears.length===1?headingYears:titleYears.length===1?titleYears:[];
    const years=explicit.length?explicit:inherited;
    if(!text)continue;
    items.push({sourceId:page.id,sourceTitle:page.title,sourcePath:page.path||'wiki/'+page.id+'.md',signature:page.signature,
      status:page.status,legacy:!!page.legacy,section:headings.map(h=>h.title).join(' / '),context:parent?.text||'',text,years,
      dated:explicit.length>0,comparison:years.length>1,sourceUncertain:!!page.links?.some(l=>l.blocked)});
  }
  return items;
}
function extractAnnualReviews(pages){
  const eligible=pages.filter(p=>p.topic==='Synthesis'&&p.authorized!==false&&p.status==='current'&&!p.duplicate&&!p.versionConflict&&!p.id.startsWith('Synthesis/annual-'));
  const historicalAnnual=eligible.filter(p=>p.legacy&&/年度|annual|yearly/i.test(p.title));
  // Existing annual synthesis is primary; new writebacks augment it.
  const primary=historicalAnnual.length?eligible.filter(p=>historicalAnnual.includes(p)||p.overlayOf&&historicalAnnual.some(h=>h.id===p.overlayOf)):eligible;
  const seen=new Set(),items=[];
  for(const page of primary)for(const item of extractPage(page)){
    const key=JSON.stringify([item.section,item.context,item.text,item.years]);
    if(seen.has(key))continue;seen.add(key);items.push(item);
  }
  return {years:unique(items.flatMap(item=>item.years)).reverse(),items,sourceCount:primary.length};
}
module.exports={extractAnnualReviews,calendarYears};
