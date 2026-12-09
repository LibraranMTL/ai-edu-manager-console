'use strict';

const { createHostUiLocalizer } = require('../shared/host-ui-localization.cjs');
const { markdownToHtml } = require('./report-export.cjs');
const {
  displayChanges, displayDisclaimer, displayGap, displayNextAction, displayStatement, displayStatus,
  friendlyMaterialTitle, reportTypeLabel,
} = require('./project-report-presentation.cjs');

function text(value) { return String(value ?? '').trim(); }
function line(value) { return text(value).replace(/[\r\n]+/g, ' '); }
function html(value) { return String(value || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }

function projectReportMarkdown(report = {}, options = {}) {
  const ui = createHostUiLocalizer(require('../shared/host-ui-en.json'), { locale:report.reportLocale||options.locale||'zh-CN' });
  const t = value => ui.text(value), f = (key, values) => ui.format(key, values);
  const sections = Array.isArray(report.sections) ? report.sections : [];
  const typeLabel = t(text(report.reportTypeLabel) || reportTypeLabel(report.reportType));
  const output = [
    `# ${line(report.project?.name) || t("项目进展与成果")}`,
    '',
    f("- 报告类型：{0}", [typeLabel]),
    f("- 当前阶段：{0}", [line(report.summary?.currentStage) || t("待核对")]),
    f("- 资料截止：{0}", [line(report.asOf) || t("待核对")]),
    f("- 项目目标：{0}", [line(report.project?.objective) || t("还没有填写")]),
    '',
    t("## 项目摘要"),
    '',
    f("- 最近更新：{0}", [line(report.summary?.displayChanges || displayChanges(report.summary?.changes)) || t("无")]),
    f("- 建议下一步：{0}", [line(report.summary?.displayNextAction || displayNextAction(report.summary?.nextAction)) || t("无")]),
  ];
  const results = Array.isArray(report.summary?.representativeResults) ? report.summary.representativeResults : [];
  output.push('', t("## 主要成果"), '');
  if (!results.length) output.push(t("- 当前可见范围内暂无主要成果。"));
  for (const item of results) output.push(`- **${line(item.displayTitle || friendlyMaterialTitle(item.title)) || t("未命名成果")}**：${line(item.displayStatement || displayStatement(item.statement))}`);
  for (const section of sections) {
    output.push('', `## ${line(section.title) || t("报告栏目")}`, '');
    const items = Array.isArray(section.items) ? section.items : [];
    if (!items.length) output.push(t("- 当前可见范围内暂无内容。"));
    for (const item of items) output.push(`- [${t(line(item.displayStatus || displayStatus(item.status))) || t("待确认")}] ${line(item.displayStatement || displayStatement(item.statement))}`);
  }
  const goalEvaluations = Array.isArray(report.goalEvaluations) ? report.goalEvaluations : [];
  output.push('', t("## 目标与成功标准矩阵"), '');
  if (!goalEvaluations.length) output.push(t("- 尚未设置结构化成功标准。"));
  const statusNames = { achieved: t("数值验证 · 已达到"), partially_achieved: t("数值验证 · 部分达到"), not_achieved: t("数值验证 · 未达到"),
    pending_validation: t("证据不足"), inferred_achieved: t("AI推定 · 达到"), inferred_partially_achieved: t("AI推定 · 部分达到"),
    inferred_not_achieved: t("AI推定 · 未达到"), insufficient_evidence: t("证据不足"), conflicted: t("资料矛盾") };
  for (const item of goalEvaluations) {
    const confidence = item.basis === 'ai_inference' ? f(" · {0}置信", [item.confidence === 'high' ? t("高") : item.confidence === 'medium' ? t("中") : t("低")]) : '';
    output.push(`- **${line(item.criterion?.title) || t("成功标准")}**：[${statusNames[item.status] || item.status}${confidence}] ${line(item.reasoning || '')}`);
  }
  const timeline = Array.isArray(report.iterationEvents) ? report.iterationEvents : [];
  output.push('', t("## 探究与迭代时间线"), '');
  if (!timeline.length) output.push(t("- 暂无带证据的迭代节点。"));
  for (const item of timeline) output.push(`- ${line(item.occurredAt) || t("时间待补充")} · ${line(item.title) || line(item.type)}：${line(item.description)}${item.reasonStatus === 'recorded' ? f("（修改原因：{0}）", [line(item.reason)]) : t("（修改原因待补充）")}`);
  if (report.nextActionDraft) output.push('', t("## 下一行动"), '', `- ${line(report.nextActionDraft.title)}`, f("- 原因：{0}", [line(report.nextActionDraft.reason)]),
    f("- 建议负责人：{0}", [line(report.nextActionDraft.suggestedOwner)]), f("- 建议时间：{0}", [line(report.nextActionDraft.suggestedTiming)]),
    f("- 完成证据：{0}", [line(report.nextActionDraft.completionEvidence)]), report.nextActionDraft.source === 'ai_inference' ? t("- 来源：AI推定") : t("- 来源：主机规则"));
  const contributions = Array.isArray(report.personalContributions) ? report.personalContributions : [];
  if (contributions.length) {
    output.push('', t("## 已确认个人贡献"), '');
    for (const item of contributions) output.push(`- ${line(item.ability)}：${line(item.observation)}`);
  }
  output.push('', t("## 待确认事项"), '');
  const gaps = Array.isArray(report.gaps) ? report.gaps : [];
  if (!gaps.length) output.push(t("- 当前没有待确认事项。"));
  const displayGaps = Array.isArray(report.displayGaps) ? report.displayGaps : gaps.map(displayGap);
  for (const gap of displayGaps) output.push(`- ${line(gap)}`);
  output.push('', '> ' + (line(report.displayDisclaimer || displayDisclaimer(report.disclaimer, report.reportType)) || t("本报告根据当前项目资料整理。")), '');
  return output.join('\n');
}

function projectReportHtml(report = {}, options = {}) {
  const ui = createHostUiLocalizer(require('../shared/host-ui-en.json'), { locale:report.reportLocale||options.locale||'zh-CN' });
  const t = value => ui.text(value);
  const markdown = projectReportMarkdown(report, options);
  const title = `${line(report.project?.name) || t('项目')} · ${t(text(report.reportTypeLabel) || reportTypeLabel(report.reportType))}`;
  return `<!doctype html><html lang="${ui.english() ? 'en' : 'zh-CN'}"><head><meta charset="utf-8"><title>${html(title)}</title><style>
@page{size:A4;margin:18mm}*{box-sizing:border-box}body{margin:0;color:#172033;font-family:"Microsoft YaHei","PingFang SC",sans-serif;line-height:1.75;font-size:11pt}
header{padding:0 0 10mm;border-bottom:2px solid #7546e8;margin-bottom:8mm}header span{color:#7546e8;font-weight:700}h1{margin:2mm 0;font-size:24pt}main h1{display:none}h2{margin:7mm 0 2mm;padding-left:3mm;border-left:3px solid #7546e8;font-size:15pt}p,li{overflow-wrap:anywhere}blockquote{margin:4mm 0;padding:3mm 4mm;background:#f5f1ff;border-left:3px solid #9d7af0;color:#4c566b}
</style></head><body><header><span>${t('AI教育管家 · 项目报告')}</span><h1>${html(title)}</h1><small>${t('内容按当前可见范围生成，不包含内部路径和系统标识。')}</small></header><main>${markdownToHtml(markdown)}</main></body></html>`;
}

module.exports = { projectReportMarkdown, projectReportHtml };
