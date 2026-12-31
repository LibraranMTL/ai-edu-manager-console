'use strict';
// Reconstruct horizontal rows only on the private extraction path. Keep every
// token, including possible competing identifiers. Do not fill empty cells.
function layout(words,fallback){
  if(!words?.length||words.length>80000)return fallback;
  if(words.some(w=>!w||typeof w.text!=='string'||![w.x,w.y,w.w,w.h].every(Number.isFinite)||w.h<=0||w.w<0))return fallback;
  const lines=[];
  const nativeLines=words.every(w=>Number.isSafeInteger(w.line)&&w.line>0);
  for(const word of words.filter(w=>w.text.trim()).sort((a,b)=>nativeLines?a.line-b.line||a.x-b.x:a.y-b.y||a.x-b.x)){
    const line=lines.at(-1);
    if(line&&(nativeLines?line.index===word.line:Math.abs(line.y-word.y)<=Math.min(line.h,word.h)*.38))line.words.push(word);
    else lines.push({index:word.line,y:word.y,h:word.h,words:[word]});
  }
  const rows=[];
  for(const line of lines){
    let previous,body='';
    for(const word of line.words.sort((a,b)=>a.x-b.x)){
      const text=word.text.trim();
      if(previous){
        const gap=word.x-previous.x-previous.w,height=Math.max(word.h,previous.h);
        const chinese=/[\u3400-\u9fff]$/.test(body)&&/^[\u3400-\u9fff]/.test(text);
        if(gap>height*.85)body+='\t';
        else if(!chinese&&gap>height*.13)body+=' ';
      }
      body+=text;previous=word;
    }
    rows.push(body);
  }
  const text=rows.join('\n');
  return text&&text.replace(/\s/g,'')===fallback.replace(/\s/g,'')?text:fallback;
}
// Native OCR can order an entire table by columns. Reconstruct rows using the
// actual coordinates for the hospital portal format; never drop any token.
function geometricRows(words){
  if(!Array.isArray(words)||!words.length||words.length>80000||words.some(w=>!w||typeof w.text!=='string'||![w.x,w.y,w.w,w.h].every(Number.isFinite)||w.h<=0||w.w<0))return [];
  const lines=[];
  for(const word of words.filter(w=>w.text.trim()).sort((a,b)=>a.y-b.y||a.x-b.x)){
    const previous=lines.at(-1);
    if(previous&&Math.abs(previous.y-word.y)<=Math.max(3,Math.min(previous.h,word.h)*.45)){
      previous.words.push(word);
      const centers=previous.words.map(w=>w.y).sort((a,b)=>a-b);
      previous.y=centers[Math.floor(centers.length/2)];
      const heights=previous.words.map(w=>w.h).sort((a,b)=>a-b);
      previous.h=heights[Math.floor(heights.length/2)];
    }
    else lines.push({y:word.y,h:word.h,words:[word]});
  }
  return lines.map(line=>{
    let previous,body='';
    for(const word of line.words.sort((a,b)=>a.x-b.x)){
      const text=word.text.trim();
      if(previous){
        const gap=word.x-previous.x-previous.w,height=Math.max(word.h,previous.h);
        if(gap>height*.85)body+='\t';
        else if(!/[\u3400-\u9fff]$/.test(body)&&gap>height*.13)body+=' ';
      }
      body+=text;previous=word;
    }
    return body;
  });
}
function embeddedLayout(items,fallback){
  const words=[];
  for(const item of items){
    if(!item.str?.trim())continue;
    const t=item.transform;
    if(!t||t[0]<=0||t[3]<=0||Math.abs(t[1])+Math.abs(t[2])>.1||item.dir!=='ltr')return fallback;
    words.push({text:item.str,x:t[4],y:-t[5],w:item.width,h:item.height});
  }
  return layout(words,fallback);
}
// Spreadsheet extraction emits address/value lines. Reconstruct rows only from
// explicit cell coordinates, retaining blanks between columns and sheet bounds.
function spreadsheetRows(text){
  const output=[];
  let row=null;
  function flush(){
    if(!row)return;
    const max=Math.max(...row.cells.keys());
    const cells=Array.from({length:max+1},(_,i)=>row.cells.get(i)||'');
    output.push(cells.join('\t'));
    row=null;
  }
  for(const line of String(text).split(/\r?\n/)){
    const match=line.match(/^([A-Z]{1,3})([1-9]\d*)\s*:\s?(.*)$/);
    if(!match){flush();output.push(line);continue}
    const index=[...match[1]].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1;
    const number=Number(match[2]);
    if(!Number.isSafeInteger(number)||index>255){flush();output.push(line);continue}
    if(row?.number!==number){flush();row={number,cells:new Map()}}
    if(row.cells.has(index)){flush();output.push(line);continue}
    // A single addressed cell may contain full text. Preserve it verbatim.
    // Embedded separators in multi-column data are ambiguous, so escape them.
    row.cells.set(index,match[3].replace(/\t/g,' '));
  }
  flush();
  return output.join('\n');
}
module.exports={layout,geometricRows,embeddedLayout,spreadsheetRows};
