const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const{createSharedProjectDeliveryPolicy}=require('../electron/shared-project-delivery-policy.cjs'),{authorizeCapability}=require('../electron/agent-capability-contract.cjs');
const project={id:'p',studentIds:['s','other'],status:'active',workspacePath:'/workspace'},auth={type:'agent_grant',allowedStudentIds:['s'],allowedProjectIds:['p'],capabilities:['project:read','material:upload','knowledge:query','archive:read','conversation:submit']};
test('shared project defaults deny; explicit host policy only opens metadata and upload, never other students or shared knowledge',()=>{
 const input={studentId:'s',projectId:'p'},upload={...input,filename:'a.md',contentBase64:'YQ=='};
 assert.equal(authorizeCapability(auth,'project.overview',input,project).ok,false);
 assert.equal(authorizeCapability(auth,'project.overview',input,project,{sharedProjectDelivery:true}).ok,true);
 assert.equal(authorizeCapability(auth,'material.upload',upload,project,{sharedProjectDelivery:true}).ok,true);
 for(const[name,data]of [['knowledge.query',{...input,question:'q'}],['archive.list',input],['conversation.submit',{...input,messages:[{role:'user',content:'x'}]}]])assert.equal(authorizeCapability(auth,name,data,project,{sharedProjectDelivery:true}).ok,false);
 assert.equal(authorizeCapability(auth,'material.upload',{...upload,studentId:'other'},project,{sharedProjectDelivery:true}).ok,false);
 assert.equal(authorizeCapability({...auth,allowedProjectIds:[]},'material.upload',upload,project,{sharedProjectDelivery:true}).ok,false);
});
test('only host confirmation persists scope; membership, revocation and reapproval invalidate old intent revisions',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'shared-delivery-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));let p={...project};
 const policy=createSharedProjectDeliveryPolicy({file:path.join(dir,'policy.json'),project:()=>p,student:id=>({id,status:'active'})});
 assert.equal(policy.allowed('s','p'),false);assert.throws(()=>policy.update({studentId:'s',projectId:'p',enabled:true,expectedRevision:0},false));assert.equal(policy.read().revision,0);
 policy.update({studentId:'s',projectId:'p',enabled:true,expectedRevision:0},true);const rev=policy.entry('s','p').revision;assert.equal(policy.allowed('s','p',rev),true);
 p={...p,studentIds:['s','other','new']};assert.equal(policy.allowed('s','p',rev),false);p={...project};
 policy.update({studentId:'s',projectId:'p',enabled:false,expectedRevision:1},true);assert.equal(policy.allowed('s','p'),false);
 policy.update({studentId:'s',projectId:'p',enabled:true,expectedRevision:2},true);assert.equal(policy.allowed('s','p',rev),false);assert.equal(policy.allowed('s','p'),true);
 assert.throws(()=>policy.update({studentId:'s',projectId:'p',enabled:false,expectedRevision:0},true));p={...p,status:'archived'};assert.equal(policy.allowed('s','p'),false);
});
