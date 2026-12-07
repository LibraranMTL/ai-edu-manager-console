'use strict';
const ts = require('typescript');
function businessProjection(text, file) {
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const comparisons = [], values = [];
  const compareKinds = new Set([ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken]);
  function scan(node) {
    if (ts.isBinaryExpression(node) && compareKinds.has(node.operatorToken.kind)) comparisons.push(node.getText(tree));
    if (ts.isJsxAttribute(node) && /^(value|defaultValue|checked|id|name|data-id)$/.test(node.name.getText(tree))) {
      if (!(node.name.getText(tree) === 'value' && node.parent.parent.tagName?.getText(tree) === 'InfoPanel')) values.push(node.getText(tree));
    }
    ts.forEachChild(node, scan);
  }
  scan(tree); return { comparisons, values };
}
module.exports = { businessProjection };
