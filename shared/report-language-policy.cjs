'use strict';
const {reportLocale} = require('./host-language.cjs');
const VERSION = 'report-language-v1';
function resolveReportLanguage(student = {}, capturedLocale) {
  const locale = reportLocale(capturedLocale ?? student.reportLocale);
  return {locale, fingerprint: VERSION + ':' + locale,
    instruction: locale === 'en'
      ? 'Write all newly generated report and research prose, headings and recommendations in English. Preserve original names, quoted source excerpts, URLs, IDs and code exactly. Keep evidence quotations separate from generated claims. Missing evidence must be stated in English; never invent facts.'
      : '新生成的报告和研究正文、标题与建议使用简体中文。姓名、引用原文、URL、标识和代码保持原样；引用与生成结论分别呈现，证据不足须明确说明，不能虚构。'};
}
module.exports = {VERSION, resolveReportLanguage};
