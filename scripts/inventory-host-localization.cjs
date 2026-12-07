'use strict';
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const han = /[\u3400-\u9fff]/u;
const uiAttributes = new Set(['title', 'placeholder', 'aria-label', 'alt', 'label', 'description', 'emptyText', 'subtitle', 'heading', 'message']);
const files = new Set();
function source(file) { return ts.createSourceFile(file, fs.readFileSync(path.join(root, file), 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.JS); }
function visitImports(file) {
  if (files.has(file)) return;
  files.add(file);
  const tree = source(file);
  function scan(node) {
    if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && node.text.startsWith('.')) {
      if (ts.isImportDeclaration(node.parent) || ts.isCallExpression(node.parent) && node.parent.expression.kind === ts.SyntaxKind.ImportKeyword) {
        const base = path.posix.normalize(path.posix.join(path.posix.dirname(file), node.text));
        const next = [base, base + '.tsx', base + '.ts', base + '/index.tsx', base + '/index.ts'].find(name => /\.[jt]sx?$/.test(name) && fs.existsSync(path.join(root, name)));
        if (next) visitImports(next);
      }
    }
    ts.forEachChild(node, scan);
  }
  scan(tree);
}
visitImports('src/main.tsx');
const entries = new Map();
function add(text, file, tree, node, kind) {
  if (!han.test(text)) return;
  const key = text.trim(); if (!key) return;
  const entry = entries.get(key) || { source: key, occurrences: [] };
  const pos = tree.getLineAndCharacterOfPosition(node.getStart(tree));
  entry.occurrences.push({ file, line: pos.line + 1, kind }); entries.set(key, entry);
}
for (const file of [...files].sort()) {
  const tree = source(file);
  function scan(node) {
    if (ts.isJsxText(node)) add(node.text.replace(/\s+/g, ' '), file, tree, node, 'jsx-text');
    else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      let kind = 'source-literal';
      if (ts.isJsxAttribute(node.parent) && uiAttributes.has(node.parent.name.getText(tree))) kind = 'jsx-attribute';
      else if (ts.isConditionalExpression(node.parent) && node.parent.condition !== node) kind = 'conditional-label';
      else if (ts.isPropertyAssignment(node.parent) && /^(label|description|message|reason|detail|hint|tooltip|title)$/.test(node.parent.name.getText(tree).replace(/['"]/g, ''))) kind = 'display-property';
      else if (ts.isCallExpression(node.parent) && /^set\w*(Message|Notice|Error|Hint|Status|Title)$/.test(node.parent.expression.getText(tree))) kind = 'ui-feedback';
      add(node.text, file, tree, node, kind);
    } else if (ts.isTemplateExpression(node)) {
      const key = node.head.text + node.templateSpans.map((span, index) => `{${index}}${span.literal.text}`).join('');
      add(key, file, tree, node, 'template');
    }
    ts.forEachChild(node, scan);
  }
  scan(tree);
}
const output = { schema: 1, boundary: 'Source candidates, not a missing-translation count. Internal codes, paths, prompts and user data require classification.', files: [...files].sort(), entries: [...entries.values()] };
const target = process.argv[process.argv.indexOf('--output') + 1];
if (process.argv.includes('--output')) fs.writeFileSync(path.resolve(target), JSON.stringify(output, null, 2));
const kinds = {};
for (const entry of output.entries) for (const kind of new Set(entry.occurrences.map(value => value.kind))) kinds[kind] = (kinds[kind] || 0) + 1;
console.log(JSON.stringify({ hostSourceFiles: output.files.length, uniqueCandidates: output.entries.length, kinds }));
module.exports = { uiAttributes };
