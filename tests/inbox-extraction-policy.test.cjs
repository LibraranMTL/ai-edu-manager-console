const test=require('node:test'),assert=require('node:assert/strict');
const {normalizeExtraction}=require('../electron/inbox-extraction-policy.cjs');
const {assessContent}=require('../electron/smart-inbox-content.cjs');
const warnings=['PDF按页提取；扫描/混合页使用OCR，可能误识别，图表、版式和阅读顺序仍需结合原页复核。','页面OCR和嵌入正文分别标注；重叠内容不是两份独立证据。表单动作、脚本、附件和外部链接均未执行。'];
test('known PDF limitations repair only the derived block and preserve partial coverage',()=>{const source={text:'Verified page text',warnings,blocked:true,truncated:false};const value=normalizeExtraction(source);assert.equal(value.blocked,false);assert.equal(value.partial,true);assert.equal(value.text,source.text);assert.equal(source.blocked,true);assert.equal(normalizeExtraction({...source,blocked:false},false).blocked,false);});
test('hard failures, unknown warnings, empty text and truncation are not cleared',()=>{for(const change of [{hardBlocked:true},{failed:true},{error:'ocr_failed'},{warnings:[...warnings,'unknown extraction failure']},{text:''},{truncated:true}])assert.equal(normalizeExtraction({text:'text',warnings,blocked:true,...change}).blocked,true);assert.equal(normalizeExtraction({text:'text',warnings,blocked:true},false).blocked,true);});
test('standard partial coverage permits quoted-text classification but never recycling',()=>{
 const value={text:'Verified page text',name:'report.pdf',warnings,partial:true};assert.equal(assessContent(value).action,'classify');
 const internal=JSON.stringify({schema:'edu-manager.agent-conversation-submission.v1',sourceAgent:'codex',messages:[{role:'user',content:'Windows学生端会话采集验收测试：WINCAP-CODEX-DIRECT-20261218-1'}]});assert.equal(assessContent({...value,text:internal,sourceType:'session'}).action,'classify');
 for(const change of [{warnings:[]},{warnings:['OCR failed']},{name:'report.docx'},{name:'scan.png'},{text:''},{truncated:true},{blocked:true},{hardBlocked:true},{failed:true},{error:'ocr_failed'}])assert.equal(assessContent({...value,...change}).action,'recover');
});
