'use strict';
const fs=require('node:fs'),path=require('node:path');const root=path.resolve(__dirname,'..'),base=path.join(root,'android-standalone-manager/app/src/main/java/com/qxmatrix/edumanager/standalone');
const terms=new Set();let count=0;
function quoted(source,start){
  if(source.startsWith('"""',start)){const end=source.indexOf('"""',start+3);return {end:end<0?source.length:end+3,parts:[]};}
  const parts=[];let text='',i=start+1;
  for(;i<source.length;i++){
    if(source[i]==='\\'){text+=source[i]+source[++i];continue;}
    if(source[i]==='"'){parts.push({text});return {end:i+1,parts};}
    if(source[i]==='$'&&source[i+1]==='{'){
      parts.push({text});text='';const begin=i+2;let depth=1;i+=2;
      while(i<source.length&&depth){if(source[i]==='"'){i=quoted(source,i).end;continue;}if(source[i]==='{')depth++;if(source[i]==='}')depth--;if(depth)i++;}
      parts.push({expression:source.slice(begin,i)});continue;
    }
    if(source[i]==='$'&&/[A-Za-z_]/.test(source[i+1]||'')){
      const name=/^\$([A-Za-z_]\w*)/.exec(source.slice(i));parts.push({text});text='';parts.push({expression:name[1]});i+=name[0].length-1;continue;
    }
    text+=source[i];
  }
  return {end:i,parts:[]};
}
for(const file of fs.readdirSync(base).filter(name=>name.endsWith('Activity.kt'))){
  const target=path.join(base,file),source=fs.readFileSync(target,'utf8'),edits=[];
  for(let i=0;i<source.length;i++){
    if(source.startsWith('//',i)){i=source.indexOf('\n',i);if(i<0)break;continue;}
    if(source.startsWith('/*',i)){i=source.indexOf('*/',i+2);if(i<0)break;i++;continue;}
    if(source[i]!=='"')continue;
    const token=quoted(source,i),prefix=source.slice(Math.max(0,i-100),i);
    const ui=/(?:\b(?:button|text|sectionNote|sectionHeading|setTitle|setMessage|setText|setHint|setContentDescription|showMessage|addFold)\(\s*|\b(?:text|hint|contentDescription)\s*=\s*)$/.test(prefix);
    if(ui&&token.parts.some(p=>p.expression)&&token.parts.some(p=>/[\u3400-\u9fff]/u.test(p.text||''))){
      let key='',values=[];for(const part of token.parts){if(part.expression){values.push(part.expression);key+='{'+(values.length-1)+'}';}else key+=JSON.parse('"'+part.text.replace(/\\\$/g,'$')+'"');}
      terms.add(key);count++;edits.push({start:i,end:token.end,value:'com.qxmatrix.terminallearning.TerminalUiLocale.f('+JSON.stringify(key)+', '+values.join(', ')+')'});
    }
    i=token.end-1;
  }
  let next=source;for(const edit of edits.reverse())next=next.slice(0,edit.start)+edit.value+next.slice(edit.end);fs.writeFileSync(target,next);
}
fs.mkdirSync(path.join(root,'.tmp'),{recursive:true});fs.writeFileSync(path.join(root,'.tmp/native-template-terms.json'),JSON.stringify([...terms],null,2));
console.log(JSON.stringify({templateSites:count,terms:terms.size}));
