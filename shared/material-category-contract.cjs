'use strict';
const contract = require('./material-category-contract.json');
const MATERIAL_CATEGORIES = Object.freeze(contract.categories.map(row => row.id));
const ADDED_REPORT_CATEGORIES = Object.freeze(['planning_overview','preschool_stage_report']);
function categoryName(id, locale = 'zh-CN') {
  const row = contract.categories.find(row => row.id === id);
  return row?.[/^en(?:-|$)/i.test(locale) ? 'en' : 'zh'] || id;
}
function categoryPurposeAllowed(id, purpose) {
  const row = contract.categories.find(row => row.id === id);
  return Boolean(row && (!row.purposes || row.purposes.includes(purpose)));
}
module.exports = {contract, MATERIAL_CATEGORIES, ADDED_REPORT_CATEGORIES, categoryName, categoryPurposeAllowed};
