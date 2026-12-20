'use strict';
const fs = require('node:fs');
const path = require('node:path');
function compactRuntimeSource(source, esbuild) {
  return esbuild.transformSync(source, { loader: 'js', minifyWhitespace: true,
    minifyIdentifiers: false, minifySyntax: false, legalComments: 'inline', charset: 'utf8' }).code;
}
function compactWindowsRuntime(stageRoot, esbuild) {
  const audit = { files: 0, beforeBytes: 0, afterBytes: 0, identifiersPreserved: true, syntaxOptimizations: false };
  for (const folder of ['electron', 'cloud-report-service']) {
    const root = path.join(stageRoot, folder);
    if (!fs.existsSync(root)) continue;
    for (const name of fs.readdirSync(root, { recursive: true })) {
      const target = path.join(root, name);
      if (!(name.endsWith('.cjs') || folder === 'electron' && name.endsWith('.js')) || !fs.statSync(target).isFile()) continue;
      // Keep trust policy source literal for the independent license-closure audit.
      if (path.basename(name) === 'license-trust-store.cjs') continue;
      const source = fs.readFileSync(target, 'utf8'), result = compactRuntimeSource(source, esbuild);
      audit.files++; audit.beforeBytes += Buffer.byteLength(source); audit.afterBytes += Buffer.byteLength(result);
      fs.writeFileSync(target, result);
    }
  }
  // Root-level native UI bridges bypass Vite's chunk minifier. Apply the same
  // whitespace-only transform, preserving identifiers and syntax, before asar.
  const dist = path.join(stageRoot, 'dist');
  if (fs.existsSync(dist)) for (const name of fs.readdirSync(dist)) {
    const target = path.join(dist, name);
    if (!name.endsWith('.js') || !fs.statSync(target).isFile()) continue;
    const source = fs.readFileSync(target, 'utf8'), result = compactRuntimeSource(source, esbuild);
    audit.files++; audit.beforeBytes += Buffer.byteLength(source); audit.afterBytes += Buffer.byteLength(result);
    fs.writeFileSync(target, result);
  }
  return audit;
}
module.exports = { compactRuntimeSource, compactWindowsRuntime };
