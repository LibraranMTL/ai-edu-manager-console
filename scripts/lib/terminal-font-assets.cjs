'use strict';
const fs=require('node:fs'),path=require('node:path');
// Electron's supported Chromium reads WOFF2. Keep every KaTeX family/style;
// remove only redundant WOFF/TTF fallbacks from the isolated terminal stage.
function boundTerminalMathFonts(stageRoot){
 const root=path.resolve(stageRoot);
 if(root===path.parse(root).root)throw Error('A non-root terminal stage is required');
 const directories=[path.join(root,'dist-terminal','assets'),path.join(root,'electron','practice-katex')];
 const rewrites=[],removals=[];let faces=0,savedBytes=0;
 for(const directory of directories){
  if(!fs.existsSync(directory))throw Error('Missing terminal font directory: '+directory);
  const cssFiles=fs.readdirSync(directory).filter(name=>name.endsWith('.css')).map(name=>path.join(directory,name));
  let combined='';
  for(const file of cssFiles){const original=fs.readFileSync(file,'utf8');
   const next=original.replace(/@font-face\s*\{[^}]+\}/g,block=>{
    if(!/font-family:\s*["']?KaTeX_/.test(block))return block;
    // Vite inlines small WOFF2 faces as data URLs containing commas/semicolons.
    const src=/src:\s*(?:url\([^)]*\)\s*format\([^)]*\)\s*,?\s*)+/.exec(block);if(!src)throw Error('KaTeX face lacks a source');
    const woff2=[...src[0].matchAll(/url\([^)]*\)\s*format\(["']woff2["']\)/g)][0]?.[0];
    const url=woff2&&/url\(["']?([^"')]+)["']?\)/.exec(woff2)?.[1];
    const present=url&&(url.startsWith('data:') ? /^data:font\/woff2;base64,/.test(url)&&Buffer.from(url.split(',')[1],'base64').subarray(0,4).toString()==='wOF2' : fs.existsSync(path.resolve(path.dirname(file),url)));
    if(!present)throw Error('KaTeX WOFF2 face missing in '+file);
    faces++;return block.replace(src[0],'src:'+woff2.trim());
   });rewrites.push({file,original,next});combined+=next;
  }
  const fontDirectory=directory.endsWith('practice-katex')?path.join(directory,'fonts'):directory;
  const references=new Set([...combined.matchAll(/url\(["']?([^"')]+)["']?\)/g)].map(match=>path.basename(match[1].split(/[?#]/)[0])));
  for(const name of fs.readdirSync(fontDirectory).filter(name=>/^KaTeX_.+\.(woff|ttf)$/.test(name))){
   if(references.has(name))throw Error('A retained style still references '+name);
   const file=path.join(fontDirectory,name);savedBytes+=fs.statSync(file).size;removals.push(file);
  }
 }
 if(faces<1)throw Error('No terminal math faces verified');
 for(const {file,next}of rewrites)fs.writeFileSync(file,next);
 for(const file of removals)fs.unlinkSync(file);
 return {verifiedWoff2Faces:faces,removedDuplicateFallbacks:removals.length,savedBytes};
}
module.exports={boundTerminalMathFonts};
