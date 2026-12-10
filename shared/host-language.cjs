'use strict';
const labels = {
  '每周行动建议':'Weekly action plan','每周重点':'Weekly priorities','每日固定动作':'Daily routines','阶段性里程碑':'Stage milestones','给学生':'For students','给家长':'For parents','给老师':'For teachers','本周不建议做的事':'Avoid this week','观察点':'Observation points',
  '整体画像': 'Learning profile', '历史变化': 'Learning changes', '阶段总结': 'Stage summary',
  '一句话画像': 'Profile at a glance', '学习优势': 'Learning strengths', '当前短板': 'Areas to develop',
  '兴趣与动力': 'Interests and motivation', '学习习惯与执行力': 'Study habits and follow-through',
  '适合的学习方式': 'Suitable learning approaches', '家长沟通注意点': 'Communication with parents',
  '依据来源': 'Evidence sources', '最近 7 天变化': 'Changes over the past 7 days',
  '最近 30 天变化': 'Changes over the past 30 days', '能力变化': 'Changes in skills',
  '习惯变化': 'Changes in habits', '问题变化': 'Changes in challenges', '目标变化': 'Changes in goals',
  '本阶段核心进展': 'Key progress this stage', '主要问题': 'Main challenges', '关键证据': 'Key evidence',
  '下一阶段目标': 'Goals for the next stage', '建议行动': 'Suggested actions',
};
function reportLocale(value) {
  if (value == null || value === '' || value === 'zh-CN') return 'zh-CN';
  if (value === 'en' || value === 'en-US' || value === 'en-GB') return 'en';
  throw Object.assign(Error('Unsupported report language'), { code: 'REPORT_LOCALE_INVALID' });
}
function reportDefinition(student, definition) {
  if (!definition || reportLocale(student?.reportLocale) !== 'en') return definition;
  return { ...definition, title: labels[definition.title] || definition.title,
    summaryHeading: labels[definition.summaryHeading] || definition.summaryHeading,
    sections: definition.sections.map(label => labels[label] || label),
    fileName: `${definition.id}.md` };
}
function message(code, locale, params = {}) {
  const en = reportLocale(locale) === 'en';
  const dictionary = {
    WORKFLOW_READY: ['已就绪。', 'Ready.'], STUDENT_CREATED: ['学生档案已创建。', 'Student record created.'],
    IMPORT_COMPLETE: ['资料导入已完成。', 'Material import completed.'], IMPORT_CANCELLED: ['已取消导入。', 'Import cancelled.'],
    DIGEST_STARTED: ['已请求整理分析。', 'Processing requested.'], REPORTS_REQUESTED: ['已检查报告更新任务。', 'Report update tasks checked.'],
    IMPORT_PARTIAL: ['部分资料未能导入，请查看详情。', 'Some materials could not be imported. Open details for the original diagnostic.'],
    REPORTS_WAITING: ['报告已进入等待队列，将在资源和执行器就绪后继续。稍后刷新报告查看结果。', 'The report is queued until resources and the executor are ready. Refresh reports later to check the result.'],
    REPORT_LANGUAGE_SAVED: ['报告语言已保存。', 'Report language saved.'],
    WORKFLOW_FAILED: ['操作未完成，请查看详情。', 'The operation could not be completed. Open details for the original diagnostic.'],
    LICENSE_REQUIRED: ['请先激活许可证。', 'Activate your license to continue.'],
  };
  const values = dictionary[code] || dictionary.WORKFLOW_FAILED;
  return { messageCode: code, messageParams: params, message: values[en ? 1 : 0] };
}
module.exports = { reportLocale, reportDefinition, labels, message };
