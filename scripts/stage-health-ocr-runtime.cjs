'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
function stageHealthOcrRuntime(repoRoot, stageRoot) {
  const source = path.join(repoRoot, 'tools', 'health-ocr-runtime');
  const destination = path.join(stageRoot, 'health-ocr-runtime');
  const dependencies = path.join(stageRoot, 'health-ocr-build-dependencies');
  fs.mkdirSync(dependencies, { recursive: true });
  for (const file of ['package.json', 'package-lock.json']) fs.copyFileSync(path.join(source, file), path.join(dependencies, file));
  const install = spawnSync('cmd.exe', ['/d', '/s', '/c', 'npm ci --omit=dev --ignore-scripts --no-audit --no-fund'], { cwd: dependencies, stdio: 'inherit', windowsHide: true });
  if (install.status !== 0) throw install.error || Error('Health OCR dependency installation failed');
  const modules = path.join(dependencies, 'node_modules');
  fs.mkdirSync(path.join(destination, 'models'), { recursive: true });
  fs.cpSync(modules, path.join(destination, 'vendor', 'node_modules'), {
    recursive: true,
    filter: file => {
      if (file.split(path.sep).some(part => ['@tesseract.js-data', '.bin'].includes(part)) ||
          ['.package-lock.json', '.gitkeep'].includes(path.basename(file))) return false;
      const relative = path.relative(modules, file).replaceAll('\\', '/');
      // Tesseract 6 Node loader can select any of the four native WASM cores.
      // Preserve each JS/WASM pair; omit only browser-embedded WASM copies.
      if (relative.startsWith('tesseract.js-core/')) {
        const name = path.basename(file);
        if (/\.wasm\.js$/.test(name)) return false;
      }
      return true;
    }
  });
  for (const language of ['eng', 'chi_sim']) {
    const folder = path.join(modules, '@tesseract.js-data', language);
    const name = language + '.traineddata.gz';
    fs.copyFileSync(path.join(folder, '4.0.0_best_int', name), path.join(destination, 'models', name));
    for (const item of fs.readdirSync(folder).filter(item => /^(license|notice|readme|package\.json)/i.test(item))) {
      fs.copyFileSync(path.join(folder, item), path.join(destination, 'models', language + '-' + item));
    }
  }
  for (const file of ['package.json', 'package-lock.json']) fs.copyFileSync(path.join(source, file), path.join(destination, file));
}
function auditHealthOcrRuntime(packaged, staged) {
  const manifest = root => Object.fromEntries(fs.readdirSync(root, { recursive: true })
    .filter(name => fs.statSync(path.join(root, name)).isFile()).sort()
    .map(name => [name, crypto.createHash('sha256').update(fs.readFileSync(path.join(root, name))).digest('hex')]));
  const expected = manifest(staged), actual = manifest(packaged);
  for (const model of ['eng', 'chi_sim']) {
    if (!expected[path.join('models', model + '.traineddata.gz')]) throw Error('Missing health OCR language: ' + model);
  }
  for (const entry of ['vendor/node_modules/tesseract.js/package.json', 'vendor/node_modules/tesseract.js-core/tesseract-core.js', 'vendor/node_modules/tesseract.js-core/tesseract-core.wasm', 'vendor/node_modules/tesseract.js-core/tesseract-core-simd.js', 'vendor/node_modules/tesseract.js-core/tesseract-core-simd.wasm', 'vendor/node_modules/tesseract.js-core/tesseract-core-lstm.js', 'vendor/node_modules/tesseract.js-core/tesseract-core-lstm.wasm', 'vendor/node_modules/tesseract.js-core/tesseract-core-simd-lstm.js', 'vendor/node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm', 'package-lock.json']) {
    if (!expected[path.normalize(entry)]) throw Error('Missing health OCR resource: ' + entry);
  }
  if (JSON.stringify(expected) !== JSON.stringify(actual)) throw Error('Packaged health OCR resources differ from staged resources.');
  return { files: Object.keys(expected).length, manifestSha256: crypto.createHash('sha256').update(JSON.stringify(expected)).digest('hex') };
}
module.exports = { stageHealthOcrRuntime, auditHealthOcrRuntime };
