// Run with node. The browser window is hidden and uses a synthetic bridge and isolated profile.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
async function main(){
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'edu-knowledge-ui-'));
  try{
    const vite=await import('vite');
    
    const entry='import React from "react";import {createRoot} from "react-dom/client";import "./src/styles.css";import {KnowledgeDirect} from "./src/KnowledgeDirect.tsx";'+
      'const request=async x=>{ window.calls.push(x);return JSON.stringify({ok:true,peers:[{node:"B",label:"Desk B",target:"B1",map:"m1"}],libraries:[{id:"student",title:"学生知识库"}],pages:[{id:"k1",group:"student",title:"Optics"},{id:"k2",group:"student",title:"Physics"}],rules:[],deliveries:[],received:[{page:"p1",sender:"B",count:1,title:"Gravity",library:"学生知识库"}],versions:[{title:"Gravity",hash:"0000012345",seq:1,sender:"B",sent:new Date().toISOString()}],count:2,body:"Example body",seq:1,title:"Optics"})};'+
      'window.calls=[];createRoot(document.getElementById("root")).render(React.createElement(KnowledgeDirect,{request,sid:"A1",name:"Demo",enabled:true,en:location.hash==="#en"}))';
    const id=path.resolve('knowledge-ui-entry.js').split(path.sep).join('/');
    await vite.build({configFile:false,logLevel:'error',plugins:[{name:'mock-entry',resolveId:x=>x.endsWith('knowledge-ui-entry.js')?id:null,load:x=>x.endsWith('knowledge-ui-entry.js')?entry:null}],
      build:{outDir:tmp,emptyOutDir:false,cssCodeSplit:false,lib:{entry:id,name:'knowledge',formats:['iife'],fileName:()=> 'ui.js'},assetsInlineLimit:Infinity},
      define:{'process.env.NODE_ENV':JSON.stringify('production')}});
    const css=fs.readdirSync(tmp).find(p=>p.endsWith('.css'));
    fs.writeFileSync(path.join(tmp,'test.html'),'<meta charset="UTF-8"><link rel="stylesheet" href="'+css+'"><div class="notice" id="root"></div><script src="./ui.js"></script>');
    fs.writeFileSync(path.join(tmp,'main.cjs'),electron.toString()+'\nelectron()');
    const child=require('node:child_process').spawnSync(require('electron'),[path.join(tmp,'main.cjs')],{env:{...process.env,ELECTRON_RUN_AS_NODE:undefined,NODE_OPTIONS:undefined},timeout:35000,windowsHide:true,encoding:'utf8'});
    console.log(child.stdout);
    if(child.status!==0 || !child.stdout.includes('English OK'))throw Error(child.stderr||String(child.error));
  }finally{fs.rmSync(tmp,{force:true,recursive:true,maxRetries:3,retryDelay:200})}
}
async function electron(){
  const {app,BrowserWindow}=require('electron');
  const path=require('node:path');
  app.setPath('userData',path.join(__dirname,'profile'));
  app.on('window-all-closed',()=>{});
  await app.whenReady();
  try{
    for(const en of [false,true]){
      const win=new BrowserWindow({width:en?680:1080,height:840,show:false,webPreferences:{backgroundThrottling:false}});
      await win.loadFile(path.join(__dirname,'test.html'),{hash:en?'en':'zh'});
      await win.webContents.executeJavaScript('('+check.toString()+')('+en+')');
      win.destroy();
      console.log(en?'English OK':'Chinese OK');
    }
    app.exit(0);
  }catch(err){console.error(err);app.exit(1)}
  async function check(en){
    const wait=()=>new Promise(resolve=>setTimeout(resolve,100));
    async function click(text){
      await wait();
      const b=[...document.querySelectorAll('button')].find(b=>b.textContent.startsWith(text));
      if(!b || b.disabled)throw Error('Missing '+text+' '+document.body.innerText);
      b.click();
    }
    await click(en?'Choose pages':'选择知识页');
    await click(en?'Preview':'预览正文');
    await wait();
    if(document.querySelector('pre')?.innerText!=='Example body')throw Error('preview');
    document.querySelectorAll('input[type=checkbox]')[1].click();
    await wait();
    document.querySelectorAll('input[type=checkbox]')[2].click();
    await click(en?'Share once':'分享一次');
    await wait();
    if(!window.calls.some(c=>c.action==='share'&&c.ids.length===2&&c.map==='m1'&&!c.all))throw Error('scope');
    await click(en?'Share':'分享知识');
    await wait();
    document.querySelector('input[type=checkbox]').click();
    await click(en?'Start auto-sync':'开启自动同步');
    await wait();
    if(!window.calls.some(c=>c.action==='sync'&&c.all))throw Error('sync');
    await click(en?'Received':'收到的知识');
    await click('Gravity');
    await wait();
    if(document.querySelector('pre')?.innerText!=='Example body')throw Error('read');
  }
}
main().catch(err=>{console.error(err);process.exitCode=1});
