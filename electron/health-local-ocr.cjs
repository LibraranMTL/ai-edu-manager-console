'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { Worker } = require('node:worker_threads');
const { MaterialError } = require('./project-material-contract.cjs');
const { layout } = require('./health-layout.cjs');

function runtimeRoot() {
  const root = process.resourcesPath && __dirname.includes('app.asar')
    ? path.join(process.resourcesPath, 'health-ocr-runtime')
    : path.join(__dirname, '..', 'tools', 'health-ocr-runtime');
  const modules = path.join(root, ...(root === path.join(process.resourcesPath || '', 'health-ocr-runtime') ? ['vendor', 'node_modules'] : ['node_modules']));
  return fs.existsSync(path.join(modules, 'tesseract.js', 'package.json')) ? root : null;
}

function recognize(input, { signal, timeoutMs }) {
  const root = runtimeRoot();
  if (!root) throw new MaterialError('ocr_failed', '健康资料双语 OCR 运行库缺失。');
  if (signal?.aborted) throw new MaterialError('cancelled', '资料提取已取消。');
  let langPath = path.join(root, 'models'), temporary;
  if (!fs.existsSync(langPath)) {
    temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-health-ocr-models-'));
    try {
      langPath = temporary;
      for (const language of ['eng', 'chi_sim']) {
        const name = language + '.traineddata.gz';
        fs.copyFileSync(path.join(root, 'node_modules', '@tesseract.js-data', language, '4.0.0_best_int', name), path.join(langPath, name));
      }
    } catch (error) {
      fs.rmSync(temporary, { recursive: true, force: true });
      throw new MaterialError('ocr_failed', '本机健康 OCR 语言模型不可用。');
    }
  }
  return new Promise((resolve, reject) => {
    const workerPath = path.join(__dirname, 'health-local-ocr-worker.cjs').replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
    const worker = new Worker(workerPath, { workerData: { runtimeRoot: root, langPath, file: input.path }, resourceLimits: { maxOldGenerationSizeMb: 256 } });
    let done = false;
    const finish = async (error, result) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      await worker.terminate().catch(() => {});
      if (temporary) fs.rmSync(temporary, { recursive: true, force: true });
      if (error) reject(error);
      else resolve(result);
    };
    const abort = () => void finish(new MaterialError('cancelled', '资料提取已取消。'));
    const timer = setTimeout(() => void finish(new MaterialError('ocr_failed', '本机双语 OCR 超时，原件保留。')), timeoutMs);
    worker.once('message', result => {
      if (!result.ok) return void finish(new MaterialError('ocr_failed', '本机双语 OCR 未成功完成。'));
      void finish(null, { text: layout(result.words, result.text), warnings: ['本机双语 OCR，低置信文字已隔离。'], language: 'eng+chi_sim', languageFallback: false });
    });
    worker.once('error', () => void finish(new MaterialError('ocr_failed', '本机双语 OCR 进程异常。')));
    worker.once('exit', () => void finish(new MaterialError('ocr_failed', '本机双语 OCR 未返回结果。')));
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
  });
}
module.exports = { runtimeRoot, recognize };
