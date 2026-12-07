'use strict';
// Legacy structural UI contracts inspect the original Chinese presentation.
// Decode only the explicit localization calls; leave all business code intact.
// Actual English rendering and catalogue completeness have separate gates.
const ts=require('typescript');
function hostPresentationSource(source){
 const tree=ts.createSourceFile('host.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const quote=text=>"'"+text.replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/\r/g,'\\r').replace(/\n/g,'\\n')+"'";
 const call=(node,name)=>node&&ts.isCallExpression(node)&&node.expression.getText(tree)===name;
 function render(node){
  if(ts.isJsxExpression(node)&&call(node.expression,'hs')&&ts.isStringLiteral(node.expression.arguments[0]))return node.expression.arguments[0].text;
  if(ts.isJsxAttribute(node)&&node.initializer&&ts.isJsxExpression(node.initializer)&&call(node.initializer.expression,'ht')&&ts.isStringLiteral(node.initializer.expression.arguments[0]))return node.name.getText(tree)+'='+JSON.stringify(node.initializer.expression.arguments[0].text);
  if(call(node,'ht'))return ts.isStringLiteral(node.arguments[0])?quote(node.arguments[0].text):render(node.arguments[0]);
  if(call(node,'hf')&&ts.isStringLiteral(node.arguments[0])&&ts.isArrayLiteralExpression(node.arguments[1])){
   const args=node.arguments[1].elements;return '`'+node.arguments[0].text.replace(/[`\\]/g,'\\$&').replace(/\{(\d+)\}/g,(_,i)=>'${'+render(args[i])+'}')+'`';
  }
  let result='',last=node.getStart(tree);for(const child of node.getChildren(tree)){const start=child.getStart(tree);if(start<last)continue;result+=source.slice(last,start)+render(child);last=child.end;}
  return node.getChildren(tree).length?result+source.slice(last,node.end):node.getText(tree);
 }
 return source.slice(0,tree.getStart(tree))+render(tree);
}
module.exports={hostPresentationSource};
