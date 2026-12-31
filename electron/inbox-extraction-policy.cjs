'use strict';
const { htmlNotice, ofdNotice } = require('./inbox-document-formats.cjs');
const docxScopeNotices = new Set([
 '仅提取文档可读正文；图片、图表、嵌入对象和版式不作为已完整识别的证据。',
 '修订删除内容不计入正文；批注与脚注单独标注，不能推断为最终定稿。'
]);
const scopeNotices=new Set([
 htmlNotice, ofdNotice, ...docxScopeNotices,
 '公式不执行，缓存结果可能过期；隐藏表已明确标注，超链接不抓取外部内容。',
 '图片文字由OCR识别，可能存在漏字或误识别；图示和版式未被完整理解。',
 'PDF按页提取；扫描/混合页使用OCR，可能误识别，图表、版式和阅读顺序仍需结合原页复核。',
 '页面OCR和嵌入正文分别标注；重叠内容不是两份独立证据。表单动作、脚本、附件和外部链接均未执行。'
]);
function normalizeExtraction(result,cached=true){
 const warnings=Array.isArray(result.warnings)?result.warnings:[];
 const scopeOnly=warnings.length>0&&warnings.every(w=>scopeNotices.has(w));
 const blocked=!!(result.hardBlocked||result.failed||result.error)||!!result.blocked&&!(cached&&scopeOnly&&typeof result.text==='string'&&result.text.trim()&&!result.truncated)
   ||warnings.some(w=>!scopeNotices.has(w));
 return {...result,warnings,blocked:Boolean(blocked),partial:!!result.partial||warnings.length>0};
}
function readableScopedText(result) {
 const { name = '', warnings, text } = result;
 if (typeof text !== 'string' || !text.trim() || result.blocked || result.hardBlocked || result.failed || result.error || result.truncated || !Array.isArray(warnings) || !warnings.length) return false;
 if (/\.html?$/i.test(name)) return warnings.every(w => w === htmlNotice);
 if (/\.ofd$/i.test(name)) return warnings.every(w => w === ofdNotice);
 if (/\.docx$/i.test(name)) return warnings.every(warning => docxScopeNotices.has(warning));
 return /\.pdf$/i.test(name) && warnings.every(w => scopeNotices.has(w) && /^(?:PDF按页提取；|页面OCR和嵌入正文分别标注；)/.test(w));
}
module.exports={normalizeExtraction,readableScopedText};
