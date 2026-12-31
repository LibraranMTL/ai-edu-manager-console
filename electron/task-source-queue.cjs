'use strict';
function createTaskSourceQueue({ persist=async()=>{}, processSource, onError=()=>{}, now=Date.now,
  setTimer=setTimeout, clearTimer=clearTimeout, yieldTurn=()=>new Promise(setImmediate), debounceMs=2000 }={}) {
  const pending=new Map();
  let timer=null, scheduledAt=Infinity, running=false, closed=false, serial=0;
  function cancelTimer(){
    if(timer!==null)clearTimer(timer);
    timer=null;
    scheduledAt=Infinity;
  }
  function schedule(at){
    if(closed||running||!pending.size||at>=scheduledAt)return;
    cancelTimer();
    scheduledAt=at;
    timer=setTimer(()=>{timer=null;scheduledAt=Infinity;void drain();},Math.max(0,at-now()));
    timer?.unref?.();
  }
  function mark(sourceType,sourceId,reason,sourceRevision){
    if(closed||!sourceId)return;
    const key=sourceType+':'+sourceId, previous=pending.get(key), at=now();
    // Replace the revision, never the source's backoff. A different source can
    // wake the queue earlier without making a blocked source runnable.
    const entry={sourceType,sourceId:String(sourceId),reason:String(reason||''),
      sourceRevision:String(sourceRevision||at+':'+(++serial)),firstAt:previous?.firstAt??at,
      readyAt:previous?.readyAt??0, failures:previous?.failures??0};
    pending.set(key,entry);
    schedule(Math.max(entry.readyAt,at+debounceMs));
    return key;
  }
  async function drain(){
    if(running||closed)return;
    cancelTimer();
    running=true;
    const start=now();
    let count=0;
    try{
      for(const [key,entry] of pending){
        if(closed||count>=20||now()-start>=500)break;
        if(entry.readyAt>now())continue;
        try{
          await persist(entry);
          if(closed)break;
          await processSource(entry);
          const latest=pending.get(key);
          if(latest===entry)pending.delete(key);
          else if(latest){latest.failures=0;latest.readyAt=0;}
        }catch(error){
          // The watcher can have replaced entry during either await.
          const latest=pending.get(key);
          latest.failures=Math.min(entry.failures+1,5);
          latest.readyAt=now()+Math.min(300000,30000*2**(latest.failures-1));
          onError(error,latest);
        }
        count++;
        await yieldTurn();
      }
    }finally{
      running=false;
      let next=Infinity;
      for(const entry of pending.values())next=Math.min(next,entry.readyAt);
      schedule(next);
    }
  }
  return {mark,drain,has:(type,id)=>pending.has(type+':'+id),size:()=>pending.size,
    close(){closed=true;cancelTimer();},pending:()=>[...pending.values()]};
}
module.exports={createTaskSourceQueue};
