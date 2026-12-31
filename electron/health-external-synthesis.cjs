'use strict';
const {hash}=require('./health-package.cjs');

// Compile a dated source inventory for the annual view. Retain the author's
// annual synthesis and use explicit original-linked dates for the supplement.
function visits(pages,changed,archive){
  const existing=new Set(pages.filter(p=>p.topic==='Visits'&&p.authorized&&p.date).map(p=>p.date));
  return changed.filter(p=>p.topic==='Summaries'&&p.authorized&&p.status==='current'&&p.date&&!existing.has(p.date)&&p.links.some(l=>l.receipt&&l.attested)).map(p=>{
    const name='edu-manager-external-visit-'+hash(p.path)+'.md';
    const body='# '+p.title+'\n\nSource summary / \u539f\u4ef6\u6458\u8981: '+p.title+'\n\n'+p.body;
    return {...p,id:'legacy/'+archive+'/'+hash('Visits/'+name),signature:hash(body),topic:'Visits',
      path:'Visits/'+name,derived:true,externalSynthesis:true,body,markdown:body,related:[{id:p.id,title:p.title}]};
  });
}
function supplement(pages,trends,archive,changedDays){
  const dated=pages.filter(p=>p.authorized&&p.status==='current'&&['Visits','Summaries'].includes(p.topic)&&p.date&&p.links.some(l=>l.receipt&&l.attested));
  const days=new Map();
  for(const p of dated){
    if(!days.has(p.date))days.set(p.date,{pages:[],points:[],links:[]});
    const day=days.get(p.date);
    day.pages.push(p);day.links.push(...p.links.filter(l=>l.receipt&&l.attested));
  }
  for(const s of trends)for(const p of s.points){
    if(!p.valid||!p.eligible||p.origin==='original'||!changedDays.has(p.date)&&!days.has(p.date))continue;
    if(!days.has(p.date))days.set(p.date,{pages:[],points:[],links:[]});
    const day=days.get(p.date);
    day.points.push(s.name+' '+(p.op||'')+p.value+' '+s.unit);
    day.links.push(...p.links.filter(l=>l.receipt&&l.attested));
  }
  if(!days.size)return null;
  const lines=['# Annual health synthesis / \u5e74\u5ea6\u5065\u5eb7\u7efc\u8ff0',''];
  for(const [date,day] of [...days].sort(([a],[b])=>a.localeCompare(b))){
    const visits=[...new Set(day.pages.map(p=>p.title))];
    if(visits.length)lines.push('- '+date+' · '+visits.join(' / '));
    if(day.points.length)lines.push('- '+date+' · '+day.points.join('；'));
  }
  const body=lines.join('\n'),id='legacy/'+archive+'/'+hash('external-annual-synthesis-v1');
  return {id,signature:hash(body),archive,path:'Synthesis/edu-manager-external-annual.md',
    title:'\u5e74\u5ea6\u5065\u5eb7\u7efc\u8ff0 · \u5171\u4eab\u6863\u6848\u589e\u91cf / Annual shared archive synthesis',topic:'Synthesis',status:'current',legacy:true,
    authorized:true,derived:true,externalSynthesis:true,created:'',updated:'',date:null,
    links:[...new Map([...days.values()].flatMap(d=>d.links).map(l=>[l.sha256,l])).values()],
    related:dated.map(p=>({id:p.id,title:p.title})),body,markdown:body};
}
module.exports={supplement,visits};
