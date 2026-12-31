'use strict';
const {createHttpServer}=require(process.env.G2_CLOUD_MODULE||'../../cloud-report-service/http.cjs');
let app;
process.on('message',async message=>{
  const {id,action}=message;
  try{
    let result;
    if(action==='start'){
      app=createHttpServer({dataDir:message.dataDir,adminToken:message.credential,materialIndexer:false});
      await new Promise((resolve,reject)=>{app.server.once('error',reject);app.server.listen(0,'127.0.0.1',resolve)});
      result={port:app.server.address().port};
      if(message.publicKey){
        const svc=app.service,admin=svc.loginAdmin(message.credential).sessionToken;
        const source=svc.registerSource(admin,message.publicKey);
        const studentId=svc.createStudent(admin,'Synthetic G2 student').id;
        svc.allowWrite(admin,source.deviceId,studentId);
        result={...result,source,studentId};
      }
    }else if(action==='counts'){
      const db=app.service.db;
      result={snapshots:db.prepare('SELECT count(*) n FROM expert_snapshots').get().n,
        live:db.prepare('SELECT count(*) n FROM expert_snapshots WHERE revoked IS NULL AND payload IS NOT NULL').get().n,
        cancellations:db.prepare('SELECT count(*) n FROM expert_cancellations').get().n};
    }else if(action==='stop'){
      await app.close();app=null;result={stopped:true};
    }else throw Error('Unknown test command');
    process.send({id,result},()=>{if(action==='stop')process.disconnect()});
  }catch(error){process.send({id,error:String(error.message)})}
});
process.on('disconnect',async()=>{await app?.close().catch(()=>{});process.exit(0)});
