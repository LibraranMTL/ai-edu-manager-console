const test=require('node:test'),assert=require('node:assert/strict');
const {assessContent}=require('../electron/smart-inbox-content.cjs');
const memory='## Memory Writing Agent: Phase 2 (Consolidation)\n\nYou are a Memory Writing Agent.\n\nYour job: consolidate raw memories and rollout summaries';
const submission=messages=>JSON.stringify({schema:'edu-manager.agent-conversation-submission.v1',sourceAgent:'codex',workspacePath:'C:\\Users\\tester\\.codex\\memories',messages:messages.map(content=>({role:'user',content}))});
const check=text=>assessContent({text,name:'conversation.md',sourceType:'session'});
test('complete known host template recycles; quoted keywords, mixed user requests and ordinary documents do not',()=>{
 assert.equal(check(submission([memory])).action,'recycle');
 assert.equal(check(submission([memory,'请整理我的学习报告'])).action,'classify');
 assert.equal(check(submission(['讨论 Memory Writing Agent 的设计'])).action,'classify');
 assert.equal(assessContent({text:submission([memory]),name:'doc.md',sourceType:'folder'}).action,'classify');
 assert.equal(check(submission([memory]).replace('"codex"','"other"')).action,'classify');
});
test('legacy message cap and explicit partial capture never authorize ignoring',()=>{
 const result=check(submission([memory.padEnd(20000,'x')]));assert.equal(result.action,'recover');assert.equal(result.reason,'capture_incomplete');
 for(const field of ['partial','blocked','truncated'])assert.equal(assessContent({text:submission([memory]),name:'doc.md',sourceType:'session',[field]:true}).action,'recover');
});
