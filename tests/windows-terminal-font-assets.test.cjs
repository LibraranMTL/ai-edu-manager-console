'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),test=require('node:test'),assert=require('node:assert/strict');
const {boundTerminalMathFonts}=require('../scripts/lib/terminal-font-assets.cjs');
test('terminal font optimization keeps all local WOFF2 faces and removes only unused fallbacks',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'edu-terminal-font-test-'));
 try{for(const folder of ['dist-terminal/assets','electron/practice-katex']){
   const dir=path.join(root,folder);fs.mkdirSync(dir,{recursive:true});
   for(const ext of ['woff2','woff','ttf'])fs.writeFileSync(path.join(dir,'KaTeX_Main-Regular.'+ext),'synthetic-'+ext);
   fs.writeFileSync(path.join(dir,'math.css'),'@font-face{font-family:KaTeX_Main;src:url(KaTeX_Main-Regular.woff2) format("woff2"),url(KaTeX_Main-Regular.woff) format("woff"),url(KaTeX_Main-Regular.ttf) format("truetype")}@font-face{font-family:KaTeX_Small;src:url(data:font/woff2;base64,d09GMnNhbXBsZQ==) format("woff2"),url(KaTeX_Main-Regular.woff) format("woff")}');
   if(folder.endsWith('practice-katex')){fs.mkdirSync(path.join(dir,'fonts'));for(const ext of ['woff','ttf'])fs.renameSync(path.join(dir,'KaTeX_Main-Regular.'+ext),path.join(dir,'fonts','KaTeX_Main-Regular.'+ext));}
  }
  const result=boundTerminalMathFonts(root);assert.equal(result.verifiedWoff2Faces,4);assert.equal(result.removedDuplicateFallbacks,4);
  assert.equal(fs.readFileSync(path.join(root,'dist-terminal/assets/KaTeX_Main-Regular.woff2'),'utf8'),'synthetic-woff2');
  const css=fs.readFileSync(path.join(root,'dist-terminal/assets/math.css'),'utf8');assert.match(css,/\.woff2/);assert.doesNotMatch(css,/\.ttf|\.woff["')]/);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test('terminal font optimization rejects a missing modern face before removing any fallback',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'edu-terminal-font-test-'));
 try{const dir=path.join(root,'dist-terminal/assets');fs.mkdirSync(dir,{recursive:true});fs.mkdirSync(path.join(root,'electron/practice-katex'),{recursive:true});
  fs.writeFileSync(path.join(dir,'math.css'),'@font-face{font-family:KaTeX_Main;src:url(KaTeX_Main-Regular.woff) format("woff")}');fs.writeFileSync(path.join(dir,'KaTeX_Main-Regular.woff'),'preserve');
  assert.throws(()=>boundTerminalMathFonts(root),/WOFF2 face missing/);assert.equal(fs.readFileSync(path.join(dir,'KaTeX_Main-Regular.woff'),'utf8'),'preserve');
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
