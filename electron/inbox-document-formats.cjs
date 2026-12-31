'use strict';
const path = require('node:path').posix;
const { invariant } = require('./project-material-contract.cjs');
const htmlNotice = '网页仅提取静态正文和图中文字，动态内容与图形关系需查看原件。';
const ofdNotice = 'OFD仅提取页面文字层，图片、版式与电子签章需查看原件。';

function htmlText(markup, output) {
  const { parse } = require('parse5');
  const skip = new Set(['script', 'style', 'template', 'noscript', 'iframe', 'defs', 'object']);
  const blocks = new Set(['p', 'div', 'section', 'li', 'br', 'tr', 'td', 'text', 'title', 'desc', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
  function visit(node, depth) {
    invariant(depth <= 128, 'extraction_limit', '网页嵌套过深。');
    if (skip.has(node.tagName) || node.attrs?.some(a => a.name === 'hidden')) return;
    if (node.nodeName === '#text') output.add(node.value);
    if (blocks.has(node.tagName)) output.add('\n');
    for (const child of node.childNodes || []) visit(child, depth + 1);
    if (blocks.has(node.tagName)) output.add('\n');
  }
  visit(parse(markup), 0);
  return { text: output.value().replace(/\n\s*\n/g, '\n'), coverage: 'partial', warnings: [htmlNotice] };
}

function ofdText(files, parseXml, output) {
  const ns = 'http://www.ofdspec.org/2016';
  const read = (file, handlers) => parseXml(files.get(file), handlers);
  function resolve(owner, ref) {
    invariant(ref && !/[\\:#?\0]/.test(ref), 'invalid_document', 'OFD内部引用无效。');
    const name = path.normalize(ref.startsWith('/') ? ref.slice(1) : path.join(path.dirname(owner), ref));
    invariant(!name.startsWith('../') && files.get(name), 'invalid_document', 'OFD引用的文档或页面缺失。');
    return name;
  }
  const roots = [];
  let ref = null;
  read('OFD.xml', {
    open(tag) { if (tag.uri === ns && tag.local === 'DocRoot') ref = ''; },
    text(value) { if (ref !== null) ref += value; },
    close(tag) {
      if (tag.uri === ns && tag.local === 'DocRoot') { roots.push(resolve('OFD.xml', ref.trim())); ref = null; }
    }
  });
  invariant(roots.length && roots.length <= 100, 'invalid_document', 'OFD文档索引无效。');
  const pages = new Set();
  for (const root of roots) {
    let inPages = false;
    read(root, {
      open(tag) {
        if (tag.uri !== ns) return;
        if (tag.local === 'Pages') inPages = true;
        if (inPages && tag.local === 'Page') {
          const page = resolve(root, tag.attributes.BaseLoc?.value);
          invariant(!pages.has(page) && pages.size < 1000, 'invalid_document', 'OFD页索引重复或过长。');
          pages.add(page);
        }
      },
      close(tag) { if (tag.uri === ns && tag.local === 'Pages') inPages = false; }
    });
  }
  invariant(pages.size, 'invalid_document', 'OFD缺少页面索引。');
  for (const page of pages) {
    let inText = false, hasText = false;
    read(page, {
      open(tag) { if (tag.uri === ns && tag.local === 'TextCode') inText = true; },
      text(value) { if (inText) { output.add(value); if (value.trim()) hasText = true; } },
      close(tag) {
        if (tag.uri !== ns) return;
        if (tag.local === 'TextCode') inText = false;
        if (tag.local === 'TextObject') output.add('\n');
      }
    });
    invariant(hasText, 'empty_source', 'OFD页面未提取到文字，需复核原件或补做OCR。');
    output.add('\n');
  }
  return { text: output.value(), coverage: 'partial', warnings: [ofdNotice] };
}
module.exports = { htmlText, ofdText, htmlNotice, ofdNotice };
