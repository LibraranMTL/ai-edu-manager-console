import React from 'react';
import {createRoot} from 'react-dom/client';
import {HealthWorkspace} from '../../src/HealthWorkspace';
import {HealthReports,ReportHighlights} from '../../src/HealthReports';
import {HealthTransfers} from '../../src/HealthTransfers';
import {setHostUiLocale} from '../../src/host-ui-locale';
const en=new URLSearchParams(location.search).get('lang')==='en';
setHostUiLocale(en?'en':'zh-CN',true);
const points=[{date:'2025-01-01',value:100,unit:'cm',sources:['a'.repeat(64)]},{date:'2026-01-01',value:110,unit:'cm',sources:['b'.repeat(64)]}];
const wiki:any={revision:'a'.repeat(64),version:'b'.repeat(64),topics:['Visits'],pages:[{id:'synthetic-page',signature:'sig',topic:'Visits',title:'SYNTHETIC_PAGE',status:'current',sources:[]}],receipts:[],quality:{},trends:{height:{points,latest:points[1],delta:10}}};
const api=async (_id:string,action:string)=>JSON.stringify({ok:true,data:action==='wikiPage'?{id:'synthetic-page',signature:'sig',title:'SYNTHETIC_PAGE',status:'current',body:'SYNTHETIC_DETAIL',sources:[]}:action==='wikiExport'?{output:'synthetic.md'}:action==='legacyCoverage'?{datasets:1,points:3,matched:1,unsupported:1,unverified:1,invalid:0}:action==='legacySearch'?{archives:1,items:[{id:'c'.repeat(64),path:'Example-wiki/history.md',excerpt:'SYNTHETIC_LEGACY_EVIDENCE'}],truncated:false}:{found:false,reason:'no_match'}});
function ReportFixture(){
  const [ready,setReady]=React.useState(false),[selected,setSelected]=React.useState('');
  const learning={type:'learning_report',revisionId:'learning',display:{learning:{kind:'summary',summary:'Learning evidence'}}};
  const combined={type:'combined_report',revisionId:'combined',display:{analysis:{matched:['2026-01-01'],advisory:true}}};
  const advice={type:'health_management_advice',revisionId:'advice',display:{}};
  const reports=ready?[learning,combined,advice]:[learning];
  const label=(type:string)=>type==='combined_report'?(en?'Learning and health report':'学业与健康综合报告'):type==='health_management_advice'?(en?'Health management recommendations':'健康管理建议'):(en?'Learning report summary':'学情报告摘要');
  const reportApi=async (_id:string,action:string,input?:Record<string,unknown>)=>{
    if(action==='reportDocument')return JSON.stringify({ok:true,data:`<p>${input?.type} synthetic report</p>`});
    return JSON.stringify({ok:true,data:[]});
  };
  return <><button onClick={()=>setReady(true)}>ADD_TEST_EVIDENCE</button>
    {!selected?<ReportHighlights reports={reports} en={en} label={label} expert={()=>{}} show={setSelected}/>:<HealthReports id="SYNTHETIC" revision={ready?'ready':'pending'} reports={reports} en={en} initial={selected} label={label} expert={()=>{}} open={()=>{}} records={[]} api={reportApi}/>}
  </>;
}
const transferApi=async (_id:string,action:string,input?:Record<string,unknown>)=>{
  if(action==='legacyAttestation'){
    if(input?.action==='alias')(window as any).aliasRequest=input;
    return JSON.stringify({ok:true,data:[{id:'c'.repeat(64),count:3,approved:2,named:input?.action==='alias'?2:0}]});
  }
  return JSON.stringify({ok:true,data:{imports:[],operations:[]}});
};
const query=new URLSearchParams(location.search);
const update={id:'Visits/legacy-synthetic',signature:'d'.repeat(64),status:'current',dates:['2026-01-01'],count:1};
const oldPage={id:'legacy/synthetic',signature:'c'.repeat(64),topic:'Visits',title:'IMPORTED_WIKI_PAGE',status:'current',legacy:true,authorized:true,sources:['old-receipt'],path:'Example-wiki/Visits/synthetic.md',writeback:update};
const integratedWiki={...wiki,annualReviews:{years:['2026','2025'],sourceCount:1,items:[{sourceId:oldPage.id,sourceTitle:'SYNTHETIC_SYNTHESIS',sourcePath:'Synthesis/annual.md',status:'current',legacy:true,section:'Core',context:'Topic',text:'SYNTHETIC_ANNUAL_2026',years:['2026'],comparison:false},{sourceId:oldPage.id,sourceTitle:'SYNTHETIC_SYNTHESIS',sourcePath:'Synthesis/annual.md',status:'current',legacy:true,section:'Core',context:'Topic',text:'SYNTHETIC_ANNUAL_2025',years:['2025'],comparison:false}]},pages:[...wiki.pages,{...update,title:'MANAGED_UPDATE_PAGE',topic:'Visits',sources:['new-receipt'],overlayOf:oldPage.id}],legacyPages:[oldPage],legacyDocuments:[],legacyQuality:{pages:1,current:1,needsReview:0,unresolvedLinks:0,conflicts:0,versionConflicts:0,writebacks:1}};
const integratedApi=async (_id:string,action:string,input?:Record<string,unknown>)=>{
  if(action==='integratedTrends')return JSON.stringify({ok:true,data:[{id:'measure:height',name:'身高',key:'height',unit:'cm',archive:'synthetic',sourceSha256:'c'.repeat(64),points:[
    {date:'2025-01-01',value:100,valid:true,eligible:true,origin:'legacy',referenceStatus:'low',references:[{low:105,high:115,unit:'cm',text:'105~115'}],links:[{name:'history.txt',receipt:'old-receipt'}]},
    {date:'2026-01-01',value:110,valid:true,eligible:true,origin:'original',referenceStatus:'within',references:[{low:105,high:115,unit:'cm',text:'105~115'}],links:[{name:'new.txt',receipt:'new-receipt'}]}]}]});
  if(action==='wikiPage'&&input?.id===oldPage.id)return JSON.stringify({ok:true,data:{...oldPage,body:'# Imported heading\nSYNTHETIC_FULL_WIKI',sources:[{source:'old-receipt',receipt:'old-receipt',path:'history.txt',sha256:'c'.repeat(64)}],
    writeback:{...update,title:'MANAGED_UPDATE_PAGE',body:'SYNTHETIC_NEW_WRITEBACK',updateDates:update.dates,updated:'2026-01-01T00:00:00Z',sources:[{source:'new-receipt',date:'2026-01-01',path:'raw/new.txt',sha256:'d'.repeat(64)}]}}});
  if(action==='wikiExport')(window as any).exportedPage=input?.page;
  if(action==='legacySearch')return JSON.stringify({ok:true,data:{archives:1,items:[{id:'c'.repeat(64),path:oldPage.path,excerpt:'SYNTHETIC_LEGACY_EVIDENCE',pageId:oldPage.id}],truncated:false}});
  if(action==='query')(window as any).wikiFirst=input?.wikiFirst;
  return api(_id,action);
};
createRoot(document.getElementById('root')!).render(query.has('reports')?<ReportFixture/>:query.has('transfers')?<HealthTransfers id="SYNTHETIC" api={transferApi}/>:<HealthWorkspace id="SYNTHETIC" api={query.has('integrated')?integratedApi:api} wiki={query.has('integrated')?integratedWiki:wiki} update={()=>{}} onSource={s=>{(window as any).source=s}}/>);
