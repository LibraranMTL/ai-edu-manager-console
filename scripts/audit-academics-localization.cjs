'use strict';
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const files = ['src/CareerNavigationPanel.tsx', 'src/AcademicsGrowthPanel.tsx', 'src/PlanningResearchPanels.tsx', 'src/LearningStatePanel.tsx', 'src/LearningWorkbenchPanel.tsx', 'src/LearningCompanionPanel.tsx', 'src/academics-navigation.ts', 'src/host-ui-locale.ts', 'electron/academics-growth-service.cjs', 'electron/academics-growth-host.cjs'];
function academicsUiTerms() {
  const terms = new Set();
  for (const file of files) {
    const tree = ts.createSourceFile(file, fs.readFileSync(path.join(root, file), 'utf8'), 99, true, ts.ScriptKind.TSX);
    function scan(node) {
      // Extraction instructions are model input; the material excerpts remain source data.
      const instruction = node.parent && ts.isPropertyAssignment(node.parent) && node.parent.name.getText(tree) === 'instruction';
      if (!instruction && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isJsxText(node)) && /[\u3400-\u9fff]/u.test(node.text)) terms.add(node.text.trim());
      ts.forEachChild(node, scan);
    }
    scan(tree);
  }
  const nav = require('../electron/career-navigation.cjs');
  for (const values of [nav.STAGES, ...Object.values(nav.COLUMNS), nav.MILESTONES, nav.GROUPS, nav.REQUIREMENTS, nav.GRADES]) for (const value of values) terms.add(value);
  return {files, terms};
}
module.exports = {academicsUiTerms};
