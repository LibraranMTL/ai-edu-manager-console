'use strict';
const fields=['englishName','formerNames','otherNames'];
function nameKey(value){
  const text=String(value||'').normalize('NFKC').trim().toUpperCase();
  return /^[A-Z\s,.'’\-]+$/.test(text)?text.replace(/[\s,.'’\-]/g,''):text.replace(/\s/g,'');
}
function normalizeNames(student,existing={}){
  return Object.fromEntries(fields.map(key=>{
    const value=student[key]??existing?.[key];
    const text=typeof value==='string'?value:Array.isArray(value)?value.join('；'):'';
    return [key,text.normalize('NFKC').replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,key==='englishName'?120:480)];
  }));
}
function keysFor(value){
  const result=new Set([nameKey(value)]);
  const words=String(value||'').normalize('NFKC').trim().split(/[\s,]+/).filter(Boolean);
  if(words.length>=2&&words.length<=5&&words.every(word=>/^[A-Za-z][A-Za-z.'’\-]*$/.test(word))){
    // Explicit registered name only; account for surname/given-name ordering.
    result.add(nameKey([...words.slice(1),words[0]].join(' ')));
    result.add(nameKey([words.at(-1),...words.slice(0,-1)].join(' ')));
  }
  return [...result].filter(Boolean);
}
function profileNameKeys(student){
  const names=normalizeNames(student);
  return [...new Set([names.englishName,...names.formerNames.split(/[;；、]/),...names.otherNames.split(/[;；、]/)].flatMap(keysFor))].sort();
}
function dateCandidates(value){
  const text=String(value||'').normalize('NFKC').trim().replace(/\s*([./年/月日-])\s*/g,'$1');
  function valid(y,m,d){
    const s=`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    return /^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s?s:null;
  }
  let match=text.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/);
  if(match)return [valid(match[1],match[2],match[3])].filter(Boolean);
  match=text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if(match)return [...new Set([valid(match[3],match[1],match[2]),valid(match[3],match[2],match[1])].filter(Boolean))];
  const months=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
  match=text.match(/^(\d{1,2})[\s-]+([A-Za-z]{3,9})[\s,-]+(\d{4})$/);
  if(match)return [valid(match[3],months.indexOf(match[2].slice(0,3).toLowerCase())+1,match[1])].filter(Boolean);
  match=text.match(/^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/);
  if(match)return [valid(match[3],months.indexOf(match[1].slice(0,3).toLowerCase())+1,match[2])].filter(Boolean);
  return [];
}
module.exports={nameKey,normalizeNames,profileNameKeys,dateCandidates};
