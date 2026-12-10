'use strict';
const fs=require('node:fs'),path=require('node:path');const root=path.resolve(__dirname,'..');
const files=['android-tablet-terminal/src/com/qxmatrix/eduterminal/MainActivity.java','android-teacher-terminal/src/com/qxmatrix/eduteacher/MainActivity.java',
  ...fs.readdirSync(path.join(root,'android-shared/src/com/qxmatrix/terminallearning')).filter(name=>name==='TerminalLearningDialog.java').map(name=>'android-shared/src/com/qxmatrix/terminallearning/'+name),
  'android-shared/src/com/qxmatrix/markdown/MarkdownReadOnlyDialog.java','android-shared/src/com/qxmatrix/projectmaterials/ProjectMaterialsDialog.java'];
const terms=new Set();let edits=0;
for(const file of files){let source=fs.readFileSync(path.join(root,file),'utf8');
  // Literal arguments only; concatenations and values obtained from files/models stay intact.
  source=source.replace(/(\b(?:setText|setHint|setTitle|setMessage|setContentDescription|setPositiveButton|setNegativeButton|setNeutralButton|button|label|text)\s*\(\s*)("(?:[^"\\]|\\.)*")(?=\s*[,\)])/g,(match,prefix,literal)=>{
    let value;try{value=JSON.parse(literal);}catch{return match;}if(!/[\u3400-\u9fff]/u.test(value))return match;terms.add(value);edits++;return prefix+'com.qxmatrix.terminallearning.TerminalUiLocale.t('+literal+')';
  });fs.writeFileSync(path.join(root,file),source);
}
fs.mkdirSync(path.join(root,'.tmp'),{recursive:true});fs.writeFileSync(path.join(root,'.tmp/native-fixed-ui-terms.json'),JSON.stringify([...terms],null,2));
console.log(JSON.stringify({files:files.length,edits,terms:terms.size}));
