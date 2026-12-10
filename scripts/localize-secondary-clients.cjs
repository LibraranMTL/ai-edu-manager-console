'use strict';
// Explicit source edits only: never walk or translate rendered user/report content.
const fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const root=path.resolve(__dirname,'..'),han=/[\u3400-\u9fff]/u;
const files=['src/windows-teacher.tsx','src/WindowsTeacherDocuments.tsx','src/WindowsTeacherUpload.tsx',
  'cloud-report-web/src/main.tsx','cloud-report-web/src/PublicContentPanel.tsx'];
const required=new Set();
for(const file of files){
  const target=path.join(root,file);let source=fs.readFileSync(target,'utf8');
  const tree=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),edits=[];
  const add=(node,value)=>edits.push({start:node.getStart(tree),end:node.end,value});
  const localized=node=>ts.isCallExpression(node.parent)&&/^(ht|hf|hs)$/.test(node.parent.expression.getText(tree));
  function visit(node){
    if(ts.isJsxText(node)&&han.test(node.text)){
      const text=node.text.replace(/\s+/g,' ').trim();required.add(text);add(node,'{ht('+JSON.stringify(text)+')}');return;
    }
    if(ts.isStringLiteral(node)&&han.test(node.text)){
      required.add(node.text);
      if(!localized(node)&&ts.isJsxAttribute(node.parent)&&/^(title|placeholder|aria-label|alt|label)$/.test(node.parent.name.getText(tree))){add(node,'{ht('+node.getText(tree)+')}');return;}
      if(!localized(node)&&(ts.isJsxExpression(node.parent)||ts.isConditionalExpression(node.parent)&&node.parent.condition!==node)){add(node,'ht('+node.getText(tree)+')');return;}
    }
    if(ts.isJsxExpression(node)&&node.expression){
      const value=node.expression.getText(tree);
      if(/^(label|message|notice|error|fieldLabel|tab\.name|item\.hint|auditNames\[[\s\S]*\]|names\[[\s\S]*\])$/.test(value)){add(node.expression,'ht('+value+')');return;}
      if(ts.isTemplateExpression(node.expression)&&han.test(value)){
        const template=node.expression,key=template.head.text+template.templateSpans.map((span,index)=>'{'+index+'}'+span.literal.text).join('');required.add(key);
        add(template,'hf('+JSON.stringify(key)+',['+template.templateSpans.map(span=>span.expression.getText(tree)).join(',')+'])');return;
      }
    }
    ts.forEachChild(node,visit);
  }
  visit(tree);
  for(const edit of edits.sort((a,b)=>b.start-a.start))source=source.slice(0,edit.start)+edit.value+source.slice(edit.end);
  if(!source.includes("import {ht,hf"))source="import {ht,hf,useUiLocale,LanguageControl} from '"+(file.startsWith('src/')?'./secondary-ui-locale':'../../src/secondary-ui-locale')+"';\n"+source;
  fs.writeFileSync(target,source);
}
fs.mkdirSync(path.join(root,'.tmp'),{recursive:true});
fs.writeFileSync(path.join(root,'.tmp/secondary-client-terms.json'),JSON.stringify([...required],null,2));
console.log(JSON.stringify({files:files.length,terms:required.size}));
