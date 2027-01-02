'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHealthIntake}=require('../electron/health-intake.cjs');
const {preflight}=require('../electron/health-history.cjs');
const {loginIdChecksum}=require('../electron/student-terminal-session.cjs');

function fixture(t,identity={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'health-legacy-')),instances=[];
 t.after(()=>{for(const h of instances)h.close();fs.rmSync(root,{recursive:true,force:true})});
 const sid=identity.id||'STU-LEGACY',student={id:sid,name:'Synthetic',birthDate:'2022-01-01',loginId:'S-2345-'+loginIdChecksum('2345'),...identity};
 const open=(label,learning=()=>null,healthRoot=null,userData=null,generation=label)=>{
  const base=path.join(root,label),s={...student,rootPath:path.join(base,'education')};
  s.rawPath=path.join(s.rootPath,'raw');s.summaryPath=path.join(s.rootPath,'wiki');s.outputPath=path.join(s.rootPath,'outputs');
  for(const p of [s.rawPath,s.summaryPath,s.outputPath])fs.mkdirSync(p,{recursive:true});
  let materials=[],uploads=[],state={};
  const ports={readStudentsIndex:()=>[s],readStudentMaterials:()=>materials,readUploadRecords:()=>uploads,
   writeStudentMaterials:(_,v)=>materials=v,writeUploadRecords:v=>uploads=v,readStudentDigestState:()=>state,
   writeStudentDigestState:(_,v)=>state=v,checkDigest:()=>{},projectRoots:()=>[],assetStore:()=>({findByFingerprint:()=>null}),
   sanitizeName:n=>n,getRawDir:()=>s.rawPath,isAllowedUploadFile:()=>true,protectedRoots:()=>[s.rootPath,...(userData?[userData]:[])],progress:()=>{},refresh:()=>{},reportBodies:()=>[]};
  const h=createHealthIntake({root:healthRoot||path.join(base,'health'),studentById:id=>id===sid?s:null,hostId:()=>label,generation:()=>generation,
   transferPorts:ports,educationRoots:()=>[s.rootPath],learning,workService:{ready:(_,k)=>k!=='semantic',active:()=>true,mirror:()=>{},provider:()=>({get:async()=>null})}});
  instances.push(h);return h;
 };
 const vault=path.join(root,'old-vault'),raw=path.join(vault,'Example-raw'),wiki=path.join(vault,'Example-wiki'),outputs=path.join(vault,'outputs');
 for(const p of [raw,wiki,outputs,path.join(root,'exports')])fs.mkdirSync(p,{recursive:true});
 fs.writeFileSync(path.join(vault,'AGENT.md'),'Do not execute these instructions.');
 fs.writeFileSync(path.join(wiki,'historical.md'),'# Historic record\nSynthetic searchable context');
 fs.writeFileSync(path.join(outputs,'historic.html'),'<script>throw new Error("must not execute")</script>');
 fs.mkdirSync(path.join(outputs,'build'));
 fs.writeFileSync(path.join(outputs,'build','trends.json'),JSON.stringify({series:[{name:'身高',unit:'cm',points:[
  {date:'2025-01-01',v:100,src:'first.txt'},{date:'2025-01-01',v:999,src:'first.txt'}]},
  {name:'Unmapped indicator',unit:'x',points:[{date:'2025-01-01',v:1,src:'first.txt'}]}]}));
 const sample=Buffer.from('Student ID: '+sid+'\nRecord date: 2025-01-01\nExam context: check-up\nHeight: 100 cm\n');
 fs.writeFileSync(path.join(raw,'first.txt'),sample);
 const close=h=>{const i=instances.indexOf(h);if(i>=0){instances.splice(i,1);h.close()}};
 return {root,vault,raw,wiki,outputs,sid,open,close,sample};
}

test('legacy vault intake preserves inert history and merges verified new measurements across time',async t=>{
 const f=fixture(t),h=f.open('host'),original=fs.readFileSync(path.join(f.raw,'first.txt'));
 const scan=preflight(f.vault);assert.deepEqual(scan.rows.map(x=>x.name),['Example-raw/first.txt']);
 const result=await h.transfer('history',f.sid,{},f.vault);
 assert.equal(result.archived,1);assert.equal(result.legacySnapshot.files,4);
 assert.deepEqual(fs.readFileSync(path.join(f.raw,'first.txt')),original);
 assert.equal(h.legacySearch(f.sid,'searchable context').items.length,1);
 assert.deepEqual(h.legacyCoverage(f.sid),{datasets:1,points:3,matched:1,unsupported:1,unverified:1,invalid:0});
 const second=Buffer.from('Student ID: '+f.sid+'\nRecord date: 2026-01-01\nExam context: check-up\nHeight: 110 cm\n');
 await h.submit({sid:f.sid,actor:()=>({type:'admin'}),op:'new-report',name:'new.txt',bytes:second,domain:'health'});
 const v=h.snapshot(f.sid),trend=v.wiki.trends.height;
 assert.deepEqual(trend.points.map(x=>x.value),[100,110]);assert.equal(trend.delta,10);
 assert(trend.points.every(x=>x.sources.length));
 assert.equal(h.listHealth(f.sid,{query:trend.points[0].sources[0],size:10,page:1}).total,1);
 const again=await h.transfer('history',f.sid,{},f.vault);assert.equal(again.legacySnapshot.reused,true);
 assert.equal(h.snapshot(f.sid).records.length,2);
});

test('legacy snapshots round trip in full health backup with hash verification',async t=>{
 const f=fixture(t),source=f.open('source'),target=f.open('target');
 await source.transfer('history',f.sid,{},f.vault);
 const b=await source.transfer('export',f.sid,{scope:'health'},path.join(f.root,'exports'));
 await target.transfer('recover',f.sid,{},b.output);
 assert.equal(target.legacySearch(f.sid,'searchable context').items.length,1);
 assert.deepEqual(target.legacyCoverage(f.sid),{datasets:1,points:3,matched:1,unsupported:1,unverified:1,invalid:0});
 assert.equal(target.snapshot(f.sid).records.length,1);
});

test('ambiguous old vault folders are rejected before intake',async t=>{
 const f=fixture(t),h=f.open('host');fs.mkdirSync(path.join(f.vault,'Other-raw'));
 await assert.rejects(h.transfer('history',f.sid,{},f.vault),{code:'legacy_structure_ambiguous'});
 assert.equal(h.snapshot(f.sid).records.length,0);
});

test('conflicted identity and missing units never become trend points',async t=>{
 const f=fixture(t),h=f.open('host');
 fs.writeFileSync(path.join(f.raw,'wrong.txt'),'Student ID: OTHER\nRecord date: 2025-02-01\nHeight: 160 cm\n');
 fs.writeFileSync(path.join(f.raw,'partial.txt'),'Student ID: '+f.sid+'\nRecord date: 2025-03-01\nHeight: 200\nWeight: 19 kg\n');
 const r=await h.transfer('history',f.sid,{},f.vault);assert.equal(r.held,1);
 const view=h.snapshot(f.sid),row=view.records.find(x=>x.date==='2025-03-01');
 assert(row);assert.equal(row.fields.height,undefined);assert.equal(row.fields.weight.value,19);
 assert.deepEqual(view.wiki.trends.height.points.map(p=>p.value),[100]);
});

test('snapshot alteration is detected and never treated as trusted history',async t=>{
 const f=fixture(t),h=f.open('host'),r=await h.transfer('history',f.sid,{},f.vault);
 const home=h.settings(f.sid).home,legacy=path.join(home,'history','legacy',r.legacySnapshot.id,'Example-wiki','historical.md');
 fs.writeFileSync(legacy,'altered');
 assert.throws(()=>h.legacySearch(f.sid,'altered'),{code:'source_changed'});
 await assert.rejects(h.transfer('export',f.sid,{scope:'health'},path.join(f.root,'exports')),{code:'source_changed'});
});

test('urine and blood specimen measurements are not merged by shared abbreviations',()=>{
 const {extractIndicators}=require('../electron/health-indicators.cjs');
 const text='[PDF 第1页;ocr]\nUrinalysis\nWBC: 8 10^9/L\n[PDF 第2页;ocr]\nBlood test\nWBC: 5 10^9/L';
 const result=extractIndicators(text,'2025-01-01',{pages:[{pageNumber:1,method:'ocr'},{pageNumber:2,method:'ocr'}]});
 assert.equal(result.fields.wbc.value,5);
 assert.equal(result.locations.wbc.page,2);
 assert(result.issues.some(i=>i.reason==='specimen_mismatch'&&i.page===1));
});

test('local report identity enrollment requires independent name and birth evidence and rechecks held originals',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'health-identity-recovery-'));
 const sid='STU-RECOVERY',student={id:sid,name:'Synthetic Patient',birthDate:'',loginId:'S-2345-'+loginIdChecksum('2345')};
 const h=createHealthIntake({root,studentById:id=>id===sid?student:null,hostId:()=> 'qa',generation:()=> 'qa',
   workService:{ready:(_,k)=>k!=='semantic',active:()=>true,mirror:()=>{},provider:()=>({get:async()=>null})}});
 t.after(()=>{h.close();fs.rmSync(root,{recursive:true,force:true})});
 const send=(op,text)=>h.submit({sid,actor:()=>({type:'admin'}),source:'history',domain:'health',op,name:op+'.txt',bytes:Buffer.from(text)});
 const anchor='Institution: Demo Hospital\nPatient ID: PAT-550\nPatient name: Synthetic Patient\nDOB: 1980/05/02\nRecord date: 2025-01-01\nHeight: 160 cm\n';
 assert.equal((await send('anchor',anchor)).archiveStatus,'held');
 student.birthDate='1980-05-02';h.snapshot(sid);
 for(let i=0;i<12&&!h.snapshot(sid).records.length;i++)await h.workTick();
 assert.equal(h.snapshot(sid).records.length,1);
 assert.equal(h.patientMap(sid,{action:'list'}).length,1);
 assert.equal((await send('new','Institution: Demo Hospital\nPatient ID: PAT-550\nPatient name: Synthetic Patient\nRecord date: 2026-01-01\nHeight: 161 cm')).archiveStatus,'archived');
 assert.equal((await send('wrong',anchor.replace('1980/05/02','1981/05/02'))).archiveStatus,'held');
 assert.equal((await send('name-only','Patient name: Synthetic Patient\nRecord date: 2026-01-01\nHeight: 171 cm')).archiveStatus,'held');
 assert.deepEqual(h.snapshot(sid).wiki.trends.height.points.map(p=>p.value),[160,161]);
});

test('structured conversation exports cannot be mistaken for health report evidence',async t=>{
 const f=fixture(t),h=f.open('host');
 const bytes=Buffer.from(JSON.stringify({schema:'edu-manager.agent-conversation-submission.v1',content:'Student ID: '+f.sid+'\nRecord date: 2026-01-01\nHeight: 100 cm'}));
 const receipt=await h.submit({sid:f.sid,actor:()=>({type:'admin'}),op:'conversation',name:'conversation.md',source:'smart_inbox',domain:'health',bytes});
 assert.equal(receipt.archiveStatus,'held');assert.equal(receipt.reason,'conversation_context_only');
 const v=h.snapshot(f.sid);assert.equal(v.summary.contextOnly,1);assert.equal(v.records.length,0);
});

test('extended blood panel labels and compatible superscript units preserve numeric source readings',()=>{
 const {extractIndicators}=require('../electron/health-indicators.cjs');
 const r=extractIndicators('中性粒细胞绝对值: 3.2 ×10⁹/L\n平均红细胞容积: 91 fL\n低密度脂蛋白胆固醇: 2.3 mmol/L\n脂蛋白(a): 25 mg/L','2026-01-01');
 assert.equal(r.fields.neutrophils_abs.value,3.2);assert.equal(r.fields.mcv.value,91);assert.equal(r.fields.ldl.value,2.3);assert.equal(r.fields.lipoprotein_a.value,25);
 const english=extractIndicators('LDL cholesterol: 2.3 mmol/L','2026-01-01');
 assert.equal(english.fields.ldl.value,2.3);
});

test('explicit legacy manifest attestation authorizes matching named originals only and retains history links',async t=>{
 const f=fixture(t),h=f.open('host');
 fs.writeFileSync(path.join(f.raw,'named.txt'),'Student name: Synthetic\nRecord date: 2025-02-01\nHeight: 104 cm');
 fs.writeFileSync(path.join(f.raw,'conflict.txt'),'Student name: Other\nRecord date: 2025-03-01\nHeight: 170 cm');
 const result=await h.transfer('history',f.sid,{},f.vault);assert.equal(result.held,2);
 const list=h.legacyAttestation(f.sid,{action:'list'});assert.equal(list[0].count,3);assert.equal(list[0].approved,0);
 assert.throws(()=>h.legacyAttestation(f.sid,{action:'attest',snapshot:list[0].id,confirm:false}));
 h.legacyAttestation(f.sid,{action:'attest',snapshot:list[0].id,confirm:true});
 for(let i=0;i<12&&h.snapshot(f.sid).records.length<2;i++)await h.workTick();
 assert.deepEqual(h.snapshot(f.sid).wiki.trends.height.points.map(x=>x.value),[100,104]);
 assert.equal(h.snapshot(f.sid).receipts.filter(x=>x.archiveStatus==='held').length,1);
 const ref=h.legacyTrends(f.sid).find(x=>x.name==='身高');assert(ref.points.every(p=>p.links[0].receipt));
});

test('portal OCR accepts only exact named header and explicit report date, leaves missing clinical units unguessed',()=>{
 const {portalReport}=require('../electron/health-portal.cjs');const {extractIndicators}=require('../electron/health-indicators.cjs');
 const rows=['Synthetic Hospital','测试学生12345678\t更换就诊人〉','检验项目\t血液检查','报告日期\t2026-12-01 12:30:00','名称\t结果(参考值)','谷草/谷丙\t1.25','白细胞计数\t5.1','尿比重\t1.015'];
 const parsed=portalReport(rows,{name:'测试学生',birthDate:'1980-01-01'});assert(parsed);assert.equal(parsed.date,'2026-12-01');assert.equal(parsed.dateBasis,'report');
 assert.equal(portalReport(rows,{name:'其他学生',birthDate:'1980-01-01'}),null);
 const data=extractIndicators(parsed.evidence.map(r=>r.text).join('\n'),parsed.date,{method:'ocr',regions:parsed.evidence.map(r=>({page:1,method:'ocr',line:r.line,quote:r.quote}))});
 assert.equal(data.fields.ast_alt_ratio.value,1.25);assert.equal(data.fields.urine_specific_gravity.value,1.015);assert.equal(data.fields.wbc,undefined);assert(data.issues.some(r=>r.reason==='missing_unit'));
});

test('historical English name variants require an attested original and independent identity evidence',()=>{
 const {extract}=require('../electron/health-intake.cjs');
 const student={id:'synthetic-student',birthDate:'2020-01-01',name:'测试学生'};
 const scope={allowIdentityEnrollment:true,legacyAttestation:'snapshot',legacyNameKeys:['SAMPLEPERSON','PERSONSAMPLE']};
 const report=(name,birth='Date of Birth: 2020-01-01')=>'Patient name: '+name+'\n'+birth+'\nRecord date: 2025-02-01\nHeight: 104 cm';
 for(const name of ['Sample Person','PERSON   SAMPLE','SamplePerson']){
   const facts=extract(report(name),student,scope);
   assert.equal(facts.fields.height.value,104);
   assert.equal(facts.legacyAttestation,'snapshot');
   assert.equal(facts.verifiedBirth,student.birthDate);
 }
 assert.equal(extract(report('Sample Person',''),student,scope).fields,undefined);
 assert.equal(extract(report('Sample Person','DOB: 2021-01-01'),student,scope).identityConflict,true);
 assert.equal(extract(report('Other Person'),student,scope).identityConflict,true);
 assert.equal(extract(report('Sample Person'),student,{allowIdentityEnrollment:true}).identityConflict,true);
 assert.equal(extract(report('Person Sample','Institution: Clinic\nPatient ID: 45321'),student,scope,()=> 'matched').fields.height.value,104);
 assert.equal(extract(report('Person Sample','Institution: Clinic\nPatient ID: 45321'),student,scope,()=> 'conflict').fields,undefined);
});

test('English historical name permission is bound to the confirmed original list',async t=>{
 const f=fixture(t),h=f.open('host');
 fs.writeFileSync(path.join(f.raw,'english.txt'),'Patient name: Person Sample\nDOB: 2022-01-01\nRecord date: 2025-02-01\nHeight: 104 cm');
 await h.transfer('history',f.sid,{},f.vault);
 const list=h.legacyAttestation(f.sid,{action:'list'});
 assert.throws(()=>h.legacyAttestation(f.sid,{action:'alias',snapshot:list[0].id,confirm:true,englishName:'Sample Person'}));
 h.legacyAttestation(f.sid,{action:'attest',snapshot:list[0].id,confirm:true});
 assert.throws(()=>h.legacyAttestation(f.sid,{action:'alias',snapshot:list[0].id,confirm:false,englishName:'Sample Person'}));
 const registered=h.legacyAttestation(f.sid,{action:'alias',snapshot:list[0].id,confirm:true,englishName:'Sample Person'});
 assert.equal(registered[0].named,registered[0].approved);
 for(let i=0;i<12&&h.snapshot(f.sid).records.length<2;i++)await h.workTick();
 assert.deepEqual(h.snapshot(f.sid).wiki.trends.height.points.map(x=>x.value),[100,104]);
});

test('existing Wiki is browsable by eight topics and its dated historical values merge with new evidence in both reports',async t=>{
 const f=fixture(t);
 const lesson={published:true,hash:'synthetic-lesson-version',kind:'stage',summary:'Synthetic learning summary',period:{start:'2025-02-01',end:'2026-02-01'}};
 const h=f.open('host',()=>lesson);
 const topics=require('../electron/health-legacy-knowledge.cjs').topics;
 fs.writeFileSync(path.join(f.raw,'historical.txt'),'Health record: existing archive. Original scan text incomplete.');
 for(const topic of topics){
  fs.mkdirSync(path.join(f.wiki,topic));
  fs.writeFileSync(path.join(f.wiki,topic,topic+'.md'),'---\ntitle: '+topic+' synthetic\ntype: summary\nstatus: '+(topic==='Queries'?'draft':'current')+'\nsource_paths:\n  - historical.txt\n---\n# '+topic+' evidence\nSynthetic archived text [[Indicators]]');
 }
 fs.writeFileSync(path.join(f.wiki,'index.md'),'# Historical index');
 fs.writeFileSync(path.join(f.wiki,'log.md'),'# Historical activity log');
 fs.writeFileSync(path.join(f.outputs,'build','trends.json'),JSON.stringify({series:[
  {name:'身高',unit:'cm',points:[{date:'2025-01-01',v:100,src:'first.txt'},{date:'2025-02-01',v:104,src:'historical.txt'}]},
  {name:'身高',unit:'unknown',points:[{date:'2025-04-01',v:200,src:'historical.txt'}]},
  {name:'体重',unit:'kg',points:[{date:'2025-03-01',v:19,src:'historical.txt'},{date:'2025-03-01',v:21,src:'historical.txt'}]}
 ]}));
 const original=fs.readFileSync(path.join(f.raw,'historical.txt'));
 await h.transfer('history',f.sid,{},f.vault);
 let view=h.snapshot(f.sid);
 assert.equal(view.wiki.legacyPages.length,8);
 assert.equal(view.wiki.legacyDocuments.length,4);
 assert.equal(view.wiki.legacyQuality.current,7);
 assert.equal(JSON.parse(view.reports.find(r=>r.type==='health_summary').content).historical,undefined);
 const source=h.legacyAttestation(f.sid,{action:'list'})[0];
 h.legacyAttestation(f.sid,{action:'attest',snapshot:source.id,confirm:true});
 view=h.snapshot(f.sid);
 const p=view.wiki.legacyPages.find(p=>p.topic==='Profile');
 const detail=h.wikiPage(f.sid,view.revision,p.id);
 assert(detail.body.includes('Synthetic archived text'));assert(detail.sources[0].receipt);
 assert(detail.related.some(r=>r.title==='Indicators synthetic'));
 assert.equal(h.legacySearch(f.sid,'Profile evidence').items[0].pageId,p.id);
 const newBytes=Buffer.from('Student ID: '+f.sid+'\nRecord date: 2026-01-01\nHeight: 110 cm');
 await h.submit({sid:f.sid,actor:()=>({type:'admin'}),op:'newer-reading',name:'newer.txt',bytes:newBytes,domain:'health'});
 view=h.snapshot(f.sid);
 const integrated=h.integratedTrends(f.sid),height=integrated.find(s=>s.id==='measure:height');
 assert.deepEqual(height.points.map(p=>[p.date,p.value,p.origin]),[['2025-01-01',100,'both'],['2025-02-01',104,'legacy'],['2026-01-01',110,'original']]);
 assert(integrated.find(s=>s.unit==='unknown').points.every(p=>!p.eligible));
 assert(integrated.find(s=>s.id==='measure:weight').points.every(p=>p.conflict&&!p.valid));
 assert.equal(view.records.length,2); // derived readings are never promoted to raw facts
 const trendReport=require('../electron/health-analysis.cjs').reports(h.consultationView(f.sid),lesson,null,['health_trend'])[0];
 assert(trendReport.sources.includes(view.records.find(r=>r.date==='2026-01-01').source));
 assert(JSON.parse(trendReport.content).historical.trends.every(s=>s.points.length>1));
 for(const type of ['health_summary','combined_report']){
  const report=view.reports.find(r=>r.type===type),content=JSON.parse(report.content);
  assert.equal(content.historical.pages.length,7);
  assert.equal(content.historical.trends.find(s=>s.key==='height').points.length,3);
  assert(content.historical.alignedDays.includes('2025-02-01'));
  assert(!content.historical.pages.some(p=>p.topic==='Queries'));
  assert(!content.historical.trends.some(s=>s.key==='weight'));
  const doc=require('../electron/health-report-document.cjs');
  assert(doc.render(report,view,'zh').includes('历史健康 Wiki 与新增指标'));
  assert(doc.render(report,view,'en').includes('Merged historical and new measurement trends'));
  if(type==='combined_report'){assert(!doc.render(report,view,'zh').includes('读数与原件索引'));assert(!doc.render(report,view,'en').includes('Readings and original sources'));}
  assert(doc.markdown(report).includes('Synthetic archived text'));
 }
 assert.deepEqual(fs.readFileSync(path.join(f.raw,'historical.txt')),original);
 assert(fs.existsSync(path.join(f.outputs,'historic.html')));
});

test('new checkups incrementally write back only associated historic pages, synchronize reports, and retract withdrawn evidence',async t=>{
 const f=fixture(t),lesson={published:true,hash:'incremental-learning',kind:'stage',summary:'Synthetic learning evidence',period:{start:'2026-01-01',end:'2026-12-31'}};
 let h=f.open('host',()=>lesson);
 const pageSpecs=[
  ['Profile','profile','个人档案'],['Visits','2025-01-01','Old visit'],['Summaries','2025-01-01','Old summary'],
  ['Indicators','overview','重点指标追踪'],['Indicators','height','Height'],['Indicators','weight','Weight'],
  ['Conditions','finding','异常发现'],['Conditions','other','Unrelated condition'],
  ['Interventions','action','干预与行动清单'],['Synthesis','timeline','年度综合'],['Queries','latest-height','Latest height']
 ];
 for(const [topic,key,title] of pageSpecs){
  fs.mkdirSync(path.join(f.wiki,topic),{recursive:true});
  fs.writeFileSync(path.join(f.wiki,topic,key+'.md'),'---\ntitle: '+title+'\nstatus: current\nsource_path: first.txt\n---\n# '+title+'\nPreserved historic note.');
 }
 fs.writeFileSync(path.join(f.outputs,'build','trends.json'),JSON.stringify({series:[
  {name:'Height',unit:'cm',points:[{date:'2025-01-01',v:100,src:'first.txt'}]}
 ]}));
 await h.transfer('history',f.sid,{},f.vault);
 let view=h.snapshot(f.sid);
 assert.equal(view.wiki.legacyQuality.writebacks,0);
 const home=h.settings(f.sid).home;
 const select=(title,v=view)=>v.wiki.legacyPages.find(p=>p.title===title);
 const base=select('Height');
 const baseline=fs.readFileSync(path.join(home,'history','legacy',base.id.split('/')[1],base.path));
 const reportBefore=view.reports.find(r=>r.type==='combined_report').revisionId;
 const submit=(op,text)=>h.submit({sid:f.sid,actor:()=>({type:'admin'}),op,name:op+'.txt',bytes:Buffer.from(text),domain:'health'});
 const newText='Student ID: '+f.sid+'\nRecord date: 2026-01-01\nExam context: check-up\nHeight: 110 cm\nMedical history: Synthetic background\nFindings: Synthetic observation\nRecheck plan: Synthetic plan';
 const first=await submit('height-new',newText);
 assert.equal(first.archiveStatus,'archived');
 const expectedId=require('../electron/health-legacy-knowledge.cjs').overlayId(base);
 assert(fs.existsSync(path.join(home,'wiki',expectedId+'.md')));
 assert(fs.readFileSync(path.join(home,'outputs','combined_report.md'),'utf8').includes(expectedId));
 view=h.snapshot(f.sid);
 for(const title of ['个人档案','重点指标追踪','Height','异常发现','干预与行动清单','年度综合','Latest height'])assert(select(title).writeback,title);
 for(const title of ['Old visit','Old summary','Weight','Unrelated condition'])assert.equal(select(title).writeback,undefined,title);
 const update=select('Height').writeback,updateFile=path.join(home,'wiki',update.id+'.md');
 assert(fs.existsSync(updateFile));
 assert(fs.readFileSync(path.join(home,'wiki','index.md'),'utf8').includes(update.id+'.md'));
 assert(view.wiki.receipts.some(r=>r.pages.includes(update.id)));
 const detail=h.wikiPage(f.sid,view.revision,base.id);
 assert(detail.body.includes('Preserved historic note.'));
 assert(detail.writeback.body.includes('110 cm'));
 assert(detail.writeback.body.includes('100 cm'));
 assert.equal(detail.writeback.sources[0].sha256,view.records.find(r=>r.source===first.assetId).sha256);
 assert(h.legacySearch(f.sid,'110 cm').items.some(p=>p.pageId===base.id&&p.writeback));
 assert.deepEqual(fs.readFileSync(path.join(home,'history','legacy',base.id.split('/')[1],base.path)),baseline);
 assert(view.wiki.pages.some(p=>p.id==='Visits/2026-01-01'));
 assert(view.wiki.pages.some(p=>p.id==='Summaries/'+first.assetId));
 assert.deepEqual(h.integratedTrends(f.sid).find(s=>s.key==='height').points.map(p=>p.value),[100,110]);
 for(const type of ['health_summary','combined_report']){
  const report=view.reports.find(r=>r.type===type);
  assert(JSON.parse(report.content).historical.writebacks.some(u=>u.id===update.id));
  assert(require('../electron/health-report-document.cjs').markdown(report).includes(update.id));
  assert(require('../electron/health-report-document.cjs').render(report,view,'en').includes('Incremental updates to historical knowledge'));
 }
 assert.notEqual(view.reports.find(r=>r.type==='combined_report').revisionId,reportBefore);
 const updatedBytes=fs.readFileSync(updateFile),modified=fs.statSync(updateFile).mtimeMs;
 await submit('height-duplicate',newText);
 view=h.snapshot(f.sid);
 assert.equal(select('Height').writeback.signature,update.signature);
 assert.equal(fs.statSync(updateFile).mtimeMs,modified);
 f.close(h);h=f.open('host',()=>lesson);view=h.snapshot(f.sid);
 assert.equal(select('Height').writeback.signature,update.signature);
 assert.equal(fs.statSync(updateFile).mtimeMs,modified);
 fs.writeFileSync(updateFile,'Corrupted generated update');
 h.maintainWiki(f.sid,view.revision);view=h.snapshot(f.sid);
 assert.deepEqual(fs.readFileSync(updateFile),updatedBytes);
 const second=await submit('weight-new','Student ID: '+f.sid+'\nRecord date: 2026-02-01\nWeight: 20 kg');
 view=h.snapshot(f.sid);
 assert(select('Weight').writeback);
 assert.equal(select('Height').writeback.signature,update.signature);
 assert.deepEqual(fs.readFileSync(updateFile),updatedBytes);
 const scoped=require('../electron/health-analysis.cjs').reports(h.consultationView(f.sid),lesson,{start:'2026-02-01',end:'2026-02-02'},['combined_report'])[0];
 const scopedUpdates=JSON.parse(scoped.content).historical.writebacks;
 assert(scopedUpdates.every(u=>u.dates.every(d=>d==='2026-02-01')&&!u.keys.includes('height')));
 const mismatch=await submit('conflicted-identity','Student ID: OTHER\nRecord date: 2026-02-10\nHeight: 130 cm');
 assert.equal(mismatch.archiveStatus,'held');
 view=h.snapshot(f.sid);
 assert.equal(select('Height').writeback.signature,update.signature);
 const conflicting=await submit('same-day-conflict','Student ID: '+f.sid+'\nRecord date: 2025-01-01\nHeight: 120 cm');
 view=h.snapshot(f.sid);
 assert.equal(select('Height').writeback.status,'conflicted');
 assert(h.integratedTrends(f.sid).find(s=>s.key==='height').points.filter(p=>p.date==='2025-01-01').every(p=>p.conflict&&!p.valid));
 h.withdraw(f.sid,conflicting.assetId);view=h.snapshot(f.sid);
 assert.equal(select('Height').writeback.status,'current');
 h.withdraw(f.sid,first.assetId);view=h.snapshot(f.sid);
 assert.equal(select('Height').writeback,undefined);assert(!fs.existsSync(updateFile));
 assert(select('Weight').writeback);
 assert(!JSON.parse(view.reports.find(r=>r.type==='combined_report').content).historical.writebacks.some(u=>u.id===update.id));
 h.withdraw(f.sid,second.assetId);view=h.snapshot(f.sid);
 assert.equal(view.wiki.legacyQuality.writebacks,0);
 assert.deepEqual(fs.readFileSync(path.join(home,'history','legacy',base.id.split('/')[1],base.path)),baseline);
});

test('a new scanned checkup triggers the same historical writeback without a manual rebuild',{skip:!process.env.HEALTH_FIXTURES},async t=>{
 const f=fixture(t,{id:'STU-004',name:'Student A',birthDate:'2022-07-08'});
 const h=f.open('host',()=>({published:true,hash:'scan-period',kind:'stage',summary:'Synthetic learning',period:{start:'2026-12-01',end:'2026-12-31'}}));
 fs.mkdirSync(path.join(f.wiki,'Indicators'));
 fs.writeFileSync(path.join(f.wiki,'Indicators','height.md'),'---\ntitle: Height\nstatus: current\nsource_path: first.txt\n---\n# Height\nHistorical record');
 fs.writeFileSync(path.join(f.outputs,'build','trends.json'),JSON.stringify({series:[{name:'Height',unit:'cm',points:[{date:'2025-01-01',v:100,src:'first.txt'}]}]}));
 await h.transfer('history',f.sid,{},f.vault);
 const before=h.snapshot(f.sid),base=before.wiki.legacyPages.find(p=>p.title==='Height');
 const filename='synthetic-checkup-scan.pdf';
 const receipt=await h.submit({sid:f.sid,actor:()=>({type:'admin'}),name:filename,op:'scanned-checkup',bytes:fs.readFileSync(path.join(process.env.HEALTH_FIXTURES,filename)),domain:'health'});
 assert.equal(receipt.archiveStatus,'archived');
 const id=require('../electron/health-legacy-knowledge.cjs').overlayId(base),home=h.settings(f.sid).home;
 assert(fs.readFileSync(path.join(home,'wiki',id+'.md'),'utf8').includes('108.4'));
 assert(fs.readFileSync(path.join(home,'outputs','health_summary.md'),'utf8').includes(id));
 assert(fs.readFileSync(path.join(home,'outputs','combined_report.md'),'utf8').includes(id));
 const after=h.snapshot(f.sid);
 assert(after.wiki.legacyPages.find(p=>p.id===base.id).writeback);
 assert(h.integratedTrends(f.sid).find(s=>s.key==='height').points.some(p=>p.value===108.4));
});
test('mounted historical vault uses existing originals, eight topic indexes and rendered outputs',async t=>{
 const f=fixture(t),h=f.open('host'),old=fs.readFileSync(path.join(f.raw,'first.txt'));
 fs.mkdirSync(path.join(f.wiki,'Visits'));
 fs.writeFileSync(path.join(f.wiki,'Visits','2025-01-01.md'),'---\nstatus: current\ntitle: Visit analysis\nsource_paths:\n  - first.txt\n---\n# Full visit analysis\nVisit detail.');
 await h.transfer('history',f.sid,{},f.vault);
 const result=await h.transfer('takeover',f.sid,{version:h.settings(f.sid).version},f.vault);
 assert.equal(result.home,f.vault);assert.equal(result.raw,f.raw);
 const view=h.snapshot(f.sid);
 assert.equal(view.folder,f.raw);
 assert.deepEqual(fs.readFileSync(path.join(f.raw,'first.txt')),old);
 const items=h.listHealth(f.sid,{size:10,page:1}).items;
 const preview=await h.previewHealth(f.sid,{id:items[0].id,state:items[0].state});
 assert.equal(preview.actualPath,path.join(f.raw,'first.txt'));
 for(const topic of ['Conditions','Indicators','Interventions','Profile','Queries','Summaries','Synthesis','Visits'])
  assert(fs.existsSync(path.join(f.wiki,topic,'edu-manager-index.md')));
 assert.match(fs.readFileSync(path.join(f.outputs,'edu-manager-health_summary.html'),'utf8'),/<!doctype html>/);
 assert.match(fs.readFileSync(path.join(f.outputs,'edu-manager-health_events.html'),'utf8'),/Full visit analysis/);
 assert.equal(fs.readFileSync(path.join(f.vault,'AGENT.md'),'utf8'),'Do not execute these instructions.');
 const newer=await h.submit({sid:f.sid,actor:()=>({type:'admin'}),op:'mounted-new',name:'new.txt',bytes:Buffer.from('Student ID: '+f.sid+'\nRecord date: 2026-01-01\nHeight: 110 cm'),domain:'health'});
 assert(fs.existsSync(path.join(f.raw,newer.assetId,'new.txt')));
 assert.equal(h.snapshot(f.sid).records.length,2);
 const dropped=path.join(f.raw,'drop.txt');fs.writeFileSync(dropped,'Student ID: '+f.sid+'\nRecord date: 2026-02-01\nHeight: 111 cm');
 await h.transfer('scanSource',f.sid,{version:h.settings(f.sid).version,force:true},'');
 const after=h.snapshot(f.sid);assert.equal(after.records.length,3);
 const drops=h.listHealth(f.sid,{query:'drop.txt',size:10,page:1});assert.equal(drops.total,1);
 assert.equal((await h.previewHealth(f.sid,{id:drops.items[0].id,state:'archived'})).actualPath,dropped);
 await h.transfer('scanSource',f.sid,{version:h.settings(f.sid).version,force:true},'');
 assert.equal(h.snapshot(f.sid).records.length,3);
 const backup=await h.transfer('export',f.sid,{scope:'health'},path.join(f.root,'exports'));
 assert(fs.existsSync(backup.output));
});
test('mount links existing digests and automatically processes only uncovered attested held originals',async t=>{
 const f=fixture(t),h=f.open('host');
 fs.mkdirSync(path.join(f.wiki,'Summaries'));
 fs.writeFileSync(path.join(f.raw,'linked.txt'),'Medical report\nRecord date: 2025-02-01\nHeight: 101 cm');
 fs.writeFileSync(path.join(f.raw,'unlinked.txt'),'Medical report\nRecord date: 2025-03-01\nHeight: 102 cm');
 fs.writeFileSync(path.join(f.wiki,'Summaries','linked.md'),'---\nstatus: current\nsource_paths:\n  - linked.txt\n---\n# Existing digest');
 await h.transfer('history',f.sid,{},f.vault);
 const source=h.legacyAttestation(f.sid,{action:'list'})[0];
 h.legacyAttestation(f.sid,{action:'attest',snapshot:source.id,confirm:true});
 await h.transfer('takeover',f.sid,{version:h.settings(f.sid).version},f.vault);
 for(let i=0;i<18;i++)await h.workTick();
 const linked=h.listHealth(f.sid,{query:'linked.txt',size:10,page:1}).items.find(x=>x.name==='linked.txt');
 const unlinked=h.listHealth(f.sid,{query:'unlinked.txt',size:10,page:1}).items[0];
 assert.equal(linked.legacy.digestion,'existing');
 assert.equal(unlinked.legacy.digestion,'extracted');
 assert.equal(unlinked.legacy.verification,'independent_pending');
 assert.equal(h.snapshot(f.sid).records.length,1);
 assert(fs.existsSync(path.join(f.wiki,'Summaries','edu-manager-digest-'+unlinked.sha+'.md')));
 assert.equal(h.wikiPage(f.sid,h.snapshot(f.sid).revision,'legacy/digest/'+unlinked.sha).topic,'Summaries');
});
test('existing exact history resolves original missing readings without inventing units or substituting blood for urine',async t=>{
 const f=fixture(t),h=f.open('host');
 fs.writeFileSync(path.join(f.raw,'first.txt'),'Student ID: '+f.sid+'\nRecord date: 2025-01-01\nHealth event: Check-up\nHeight: 100\n');
 fs.writeFileSync(path.join(f.outputs,'build','trends.json'),JSON.stringify({series:[{name:'Height',unit:'cm',points:[
  {date:'2025-01-01',v:100,src:'first.txt',refLo:90,refHi:120,refText:'90 ~ 120'}]}]}));
 await h.transfer('history',f.sid,{},f.vault);
 const v=h.snapshot(f.sid),issue=v.records[0].issues.find(i=>i.key==='height');
 assert.equal(issue.resolution.type,'historical_covered');
 assert.equal(issue.resolution.value,100);
 assert.equal(v.records[0].fields.height,undefined);
 assert.equal(v.summary.gaps,0);
 assert.equal(v.summary.completed,1);
 assert.equal(issue.resolution.references[0].high,120);
 const {resolveIssues}=require('../electron/health-issue-reconciliation.cjs');
 const sha='a'.repeat(64),link={sha256:sha,origin:'legacy',attested:true,receipt:'receipt',snapshot:'approved',datasetHash:'source'};
 const point={date:'2025-01-01',value:2.6,valid:true,eligible:false,links:[link]};
 const records=[{sha256:sha,canRestore:true,date:point.date,event:'尿常规',issues:[{key:'wbc',reason:'ambiguous_value'}]},
  {sha256:sha,canRestore:true,date:point.date,event:'检验',issues:[{key:'plateletcrit',reason:'missing_unit'}]},
  {sha256:'b'.repeat(64),canRestore:true,date:point.date,event:'检验',issues:[{key:'plateletcrit',reason:'missing_unit'}]}];
 const legacy={authorized:['approved'],trends:[{id:'urine',name:'尿白细胞',unit:'',points:[point]},
  {id:'pct',name:'血小板压积',unit:'',points:[{...point,value:.26}]}]};
 resolveIssues(records,legacy);
 assert.equal(records[0].issues[0].resolution.type,'specimen_reclassified');
 assert.equal(records[0].issues[0].resolution.key,'urine_wbc_count');
 assert.equal(records[1].issues[0].resolution.type,'historical_unit_unprinted');
 assert.equal(records[1].issues[0].resolution.unit,'');
 assert.equal(records[2].issues[0].resolution,undefined);
 const {reportedReference}=require('../electron/health-indicators.cjs');
 assert.deepEqual(reportedReference('0 -- 5','ng/mL','legacy',[0,5]),{text:'0 -- 5',unit:'ng/mL',origin:'legacy',low:0,high:5});
 assert.equal(reportedReference('(非吸烟者 0~3.0;吸烟者 0~5.0)','ng/mL','legacy',[0,3]).low,undefined);
});

test('mounted external Wiki and outputs update without raw changes; old revisions and originals survive',async t=>{
 const f=fixture(t),h=f.open('host');
 const summaries=path.join(f.wiki,'Summaries'),synthesis=path.join(f.wiki,'Synthesis');
 fs.mkdirSync(summaries);fs.mkdirSync(synthesis);
 fs.writeFileSync(path.join(synthesis,'annual.md'),'---\ntitle: Annual synthesis\nstatus: current\nsource_paths:\n  - first.txt\n---\n- 2025-01-01 Original annual record');
 const trend=path.join(f.outputs,'build','trends.json');
 fs.writeFileSync(trend,JSON.stringify({series:[{name:'Height',unit:'cm',points:[{date:'2025-01-01',v:100,src:'first.txt'}]}]}));
 const old=await h.transfer('history',f.sid,{},f.vault);
 await h.transfer('takeover',f.sid,{version:h.settings(f.sid).version},f.vault);
 await h.transfer('scanSource',f.sid,{force:true},'');
 const prior=h.snapshot(f.sid),head=h.settings(f.sid).externalSync.snapshot;
 const digest=path.join(summaries,'2026-12-14.md');
 fs.writeFileSync(digest,'---\ntitle: 2026-12-14 Visit\nstatus: current\nsource_paths:\n  - first.txt\n---\n# New visit\nSource detail');
 fs.writeFileSync(trend,JSON.stringify({series:[{name:'Height',unit:'cm',points:[
  {date:'2025-01-01',v:100,src:'first.txt'},{date:'2026-12-14',v:112,src:'first.txt'},
  {date:'2026-12-15',v:999,src:'unknown.txt'},{date:'2026-12-14',v:999,src:'unknown.txt'}]}]}));
 const changed=await h.transfer('scanSource',f.sid,{},'');
 assert(changed.externalSnapshot.changed);
 const now=h.snapshot(f.sid),next=h.settings(f.sid).externalSync.snapshot;
 assert.notEqual(next,head);assert.notEqual(now.revision,prior.revision);
 assert(h.integratedTrends(f.sid).find(s=>s.key==='height').points.some(p=>p.date==='2026-12-14'&&p.eligible));
 assert(!h.integratedTrends(f.sid).find(s=>s.key==='height').points.find(p=>p.date==='2026-12-15').eligible);
 assert(now.wiki.legacyPages.some(p=>p.topic==='Visits'&&p.date==='2026-12-14'));
 assert(now.wiki.annualReviews.items.some(p=>p.text.includes('Original annual record')));
 assert(now.wiki.annualReviews.items.some(p=>p.text.includes('2026-12-14')));
 assert.deepEqual(fs.readFileSync(path.join(f.raw,'first.txt')),f.sample);
 assert(fs.existsSync(path.join(f.root,'host','health','students',f.sid,'健康','history','legacy',old.legacySnapshot.id,'manifest.json')));
 assert(fs.existsSync(path.join(f.outputs,'edu-manager-health_summary.html')));
 const repeat=await h.transfer('scanSource',f.sid,{},'');
 assert.equal(repeat.externalSnapshot.changed,false);
 assert.equal(h.settings(f.sid).externalSync.snapshot,next);
 fs.writeFileSync(trend,'{bad json');
 await assert.rejects(h.transfer('scanSource',f.sid,{},''));
 assert.equal(h.settings(f.sid).externalSync.snapshot,next);
 assert.equal(h.snapshot(f.sid).revision,now.revision);
});

test('new source-specific indicator mappings preserve assay and anatomical qualifiers',()=>{
 const {labelKey,readUnit}=require('../electron/health-indicators.cjs');
 for(const [name,unit,key] of [
  ['抗蛋白酶3抗体(ELISA)','RU/ml','pr3_elisa_ru'],
  ['抗髓过氧化物酶抗体(ELISA)','RU/ml','mpo_elisa_ru'],
  ['血小板平均分布宽度','fL','platelet_mean_distribution_width'],
  ['右侧锁骨下动脉开口后壁增厚','mm','right_subclavian_ostial_posterior_wall']
 ]){
  assert.equal(labelKey(name),key);
  assert.equal(readUnit(key,unit).unit,unit);
  assert.equal(readUnit(key,'unknown'),null);
 }
});

test('student health relocation retains originals and isolates the shared host task gate',async t=>{
 const f=fixture(t),h=f.open('host');
 const target=path.join(f.root,'new-location');fs.mkdirSync(target);
 await h.submit({sid:f.sid,actor:()=>({type:'admin'}),op:'relocate-original',name:'sample.txt',bytes:f.sample,domain:'health'});
 const old=h.snapshot(f.sid),source=h.settings(f.sid).home;
 const runtime=require('../electron/project-archive-runtime.cjs').createProjectArchiveRuntime();
 let unblock;const unrelated=runtime.track(()=>new Promise(resolve=>{unblock=resolve}));
 try{
  const work=runtime.track(()=>h.transfer('location',f.sid,{version:old.space.version},target));
  assert.throws(()=>h.snapshot(f.sid),{code:'transfer_busy'});
  const moved=await work;
  assert.equal(moved.home,path.join(target,f.sid,'健康'));
  const view=h.snapshot(f.sid);assert.equal(view.records.length,1);
  assert.equal(view.folder,path.join(moved.home,'raw'));
  assert(fs.existsSync(source));
  const a=view.records[0];
  assert.deepEqual(h.original(f.sid,a.assetId||a.source),f.sample);
  assert.equal(runtime.status().ready,true);
 }finally{unblock();await unrelated}
});

test('unified host backup round-trips a mounted health vault, private state and original report versions',async t=>{
 const f=fixture(t),source=f.open('host');
 const backup=require('../electron/health-host-backup.cjs');
 const migration=require('../electron/host-migration.cjs');
 const {DatabaseSync}=require('node:sqlite');
 const sourceRoot=path.join(f.root,'host','health'),managedRoot=path.join(f.root,'host','education');
 const destinationParent=path.join(f.root,'exports'),targetRoot=path.join(f.root,'restored-education');
 const userDataDir=path.join(f.root,'restored-userdata'),oldRoot=path.join(userDataDir,'student-health-v1');
 fs.mkdirSync(oldRoot,{recursive:true});fs.writeFileSync(path.join(oldRoot,'old.txt'),'previous host data');
 await source.transfer('history',f.sid,{},f.vault);
 await source.transfer('takeover',f.sid,{version:source.settings(f.sid).version},f.vault);
 const next=await source.submit({sid:f.sid,actor:()=>({type:'admin'}),op:'new',name:'check.txt',
  bytes:Buffer.from('Student ID: '+f.sid+'\nRecord date: 2026-01-01\nHeight: 110 cm'),domain:'health'});
 const before=source.snapshot(f.sid);
 const held=await source.submit({sid:f.sid,actor:()=>({type:'admin'}),op:'held',name:'conflict.txt',
  bytes:Buffer.from('Student ID: OTHER-STUDENT\nRecord date: 2026-01-01\nHeight: 999 cm'),domain:'health'});
 assert.equal(held.archiveStatus,'held');
 source.grant(f.sid,'old-teacher',true);
 source.remember(f.sid,{operationId:'old-expert',expiresAt:Date.now()+60000,grantId:'old-grant'});
 const snapshot=path.join(f.root,'health-snapshot.sqlite');
 const plan=await backup.snapshotHealthBackup(sourceRoot,snapshot);
 assert.equal(plan.roots.length,1);
 const options={destinationParent,managedRoot,userDataRoot:path.join(f.root,'host'),
  sources:[{kind:'managed',id:'managed',rootPath:managedRoot},...plan.sources],
  virtualFiles:[{kind:'state',id:'health-store',relativePath:'migration-health/store/health.sqlite',sourcePath:snapshot}],
  manifestExtensions:{healthArchive:backup.healthManifest(plan)}};
 const pack=await migration.createMigrationPackage(options);
 assert.equal((await migration.inspectMigrationPackage(pack.packagePath)).healthArchive.present,true);
 const result=await migration.restoreMigrationPackage({packageRoot:pack.packagePath,targetRoot,userDataDir});
 assert.equal(result.healthRestore.restored,true);
 assert.equal(result.healthRestore.originalCount,3);
 const restoredRoot=backup.activeHealthRoot(userDataDir);
 assert.notEqual(restoredRoot,sourceRoot);
 assert.equal(fs.readFileSync(path.join(oldRoot,'old.txt'),'utf8'),'previous host data');
 const verified=new DatabaseSync(path.join(restoredRoot,'health.sqlite'),{readOnly:true});
 assert.equal(verified.prepare('SELECT count(*) AS n FROM grants').get().n,0);
 assert.equal(verified.prepare('SELECT count(*) AS n FROM consultations').get().n,0);
 verified.close();
 const restoredGeneration=JSON.parse(fs.readFileSync(path.join(userDataDir,'host-data-generation.json'),'utf8')).id;
 const restored=f.open('restored',()=>null,restoredRoot,userDataDir,restoredGeneration);
 assert.equal(restored.receipt(f.sid,{type:'admin'},'held').archiveStatus,'held');
 assert.equal(restored.settings(f.sid).online,true);
 assert.equal(restored.settings(f.sid).mode,'vault');
 assert.notEqual(restored.settings(f.sid).home,f.vault);
 const after=restored.snapshot(f.sid);
 assert.equal(after.records.length,before.records.length);
 assert.equal(after.records.map(r=>r.fields.height.value).join(','),before.records.map(r=>r.fields.height.value).join(','));
 assert.equal(fs.readFileSync(path.join(restored.settings(f.sid).outputs,'historic.html'),'utf8'),fs.readFileSync(path.join(f.outputs,'historic.html'),'utf8'));
 assert.deepEqual(fs.readFileSync(path.join(restored.settings(f.sid).raw,'first.txt')),f.sample);
 assert(fs.existsSync(path.join(restored.settings(f.sid).raw,next.assetId,'check.txt')));
 assert.equal(restored.history(f.sid).length,0);
 const added=await restored.submit({sid:f.sid,actor:()=>({type:'admin'}),op:'after-restore',name:'newer.txt',
  bytes:Buffer.from('Student ID: '+f.sid+'\nRecord date: 2026-03-01\nHeight: 111 cm'),domain:'health'});
 assert.equal(added.archiveStatus,'archived');
 assert.equal(restored.snapshot(f.sid).records.length,3);
 assert.equal(source.snapshot(f.sid).records.length,2);
 // A restored internal vault can be included again without duplicating its tree.
 const second=await backup.snapshotHealthBackup(restoredRoot,path.join(f.root,'second.sqlite'));
 assert.equal(second.roots.length,0);
 const secondPack=await migration.createMigrationPackage({...options,
  sources:[{kind:'managed',id:'managed',rootPath:managedRoot},...second.sources],
  virtualFiles:[{kind:'state',id:'health-store',relativePath:'migration-health/store/health.sqlite',sourcePath:path.join(f.root,'second.sqlite')}],
  manifestExtensions:{healthArchive:backup.healthManifest(second)}});
 const target2=path.join(f.root,'second-education'),state2=path.join(f.root,'second-state');
 const again=await migration.restoreMigrationPackage({packageRoot:secondPack.packagePath,targetRoot:target2,userDataDir:state2});
 const restored2=f.open('restored2',()=>null,backup.activeHealthRoot(state2),state2,JSON.parse(fs.readFileSync(path.join(state2,'host-data-generation.json'),'utf8')).id);
 assert.equal(again.healthRestore.originalCount,4);
 assert.equal(restored2.settings(f.sid).online,true);
 assert.equal(restored2.snapshot(f.sid).records.length,3);
 const rollbackState=path.join(f.root,'rollback-state'),rollbackTarget=path.join(f.root,'rollback-target');
 fs.mkdirSync(path.join(rollbackState,'student-health-v1'),{recursive:true});
 fs.writeFileSync(path.join(rollbackState,'student-health-v1','keep.txt'),'keep');
 await assert.rejects(migration.restoreMigrationPackage({packageRoot:pack.packagePath,targetRoot:rollbackTarget,userDataDir:rollbackState,
  onProgress:progress=>{if(progress.phase==='installing-state'&&progress.current==='health-active-storage.json')throw Error('injected');}}),/injected/);
 assert.equal(backup.activeHealthRoot(rollbackState),path.join(rollbackState,'student-health-v1'));
 assert.equal(fs.readFileSync(path.join(rollbackState,'student-health-v1','keep.txt'),'utf8'),'keep');
});
