import React from 'react';
import {createRoot} from 'react-dom/client';
import {ExpertReceived} from '../../src/HealthRecords';
import '../../src/styles.css';

let valid=true,delay=0;
const grant={grantId:'synthetic-grant',studentId:'synthetic-student',expiresAt:Date.now()+60000,
  objects:[{type:'health_summary',objectId:'health_summary',revisionId:'synthetic-revision',sha256:'synthetic-revision'}]};
Object.assign(window,{revokeSynthetic:()=>{valid=false},restoreSynthetic:()=>{valid=true},delaySynthetic:(ms:number)=>{delay=ms}});
const api=async(action:string)=>{
  const allowed=valid;
  if(action==='preview'&&delay)await new Promise(resolve=>setTimeout(resolve,delay));
  if(action==='list')return JSON.stringify({ok:true,data:{grants:allowed?[grant]:[]}});
  return JSON.stringify(allowed?{ok:true,data:{text:'SYNTHETIC_REPORT_BODY'}}:{ok:false,message:'revoked'});
};
createRoot(document.getElementById('root')!).render(<main><ExpertReceived api={api}/></main>);
