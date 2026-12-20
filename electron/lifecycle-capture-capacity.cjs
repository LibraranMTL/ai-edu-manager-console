'use strict';
const {MAX_CAPTURE_MESSAGES,MAX_CAPTURE_CHARS}=require('./agent-memory-v1.cjs');
function lifecycleCapacityDecision(session,message){
  const messages=session?.messages||[];
  if(message?.eventId&&messages.some(m=>m.eventId===message.eventId))return 'duplicate';
  const chars=Math.max(Number(session?.capturedChars)||0,messages.reduce((n,m)=>n+String(m.content||'').length,0));
  return messages.length>0&&(messages.length>=MAX_CAPTURE_MESSAGES||chars+String(message?.content||'').length>MAX_CAPTURE_CHARS)?'rollover':'append';
}
module.exports={lifecycleCapacityDecision};
