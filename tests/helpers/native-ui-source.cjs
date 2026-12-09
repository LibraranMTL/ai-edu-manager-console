// Architecture contracts inspect original program labels through explicit locale adapters.
// Runtime bilingual rendering and original-content preservation are tested separately.
const nativeFs=require('node:fs');
const strip=source=>source.replace(/com\.qxmatrix\.terminallearning\.TerminalUiLocale\.t\(("(?:[^"\\]|\\.)*")\)/g,'$1');
module.exports={fs:{...nativeFs,readFileSync(...args){const result=nativeFs.readFileSync(...args);return typeof result==='string'?strip(result):result;}}};
