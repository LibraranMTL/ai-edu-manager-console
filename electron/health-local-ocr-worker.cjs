'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { parentPort, workerData } = require('node:worker_threads');

(async () => {
  let worker;
  try {
    const root = workerData.runtimeRoot;
    const langPath = workerData.langPath;
    const modules = fs.existsSync(path.join(root, 'vendor', 'node_modules')) ? path.join(root, 'vendor', 'node_modules') : path.join(root, 'node_modules');
    const { createWorker } = require(path.join(modules, 'tesseract.js'));
    worker = await createWorker(['eng', 'chi_sim'], 1, { langPath, cacheMethod: 'none', gzip: true });
    await worker.setParameters({ tessedit_pageseg_mode: '6' });
    const { data } = await worker.recognize(workerData.file, {}, { blocks: true });
    const words = [];
    let lineNumber = 0;
    const rows = [];
    for (const block of data.blocks || []) {
      for (const paragraph of block.paragraphs || []) {
        for (const line of paragraph.lines || []) {
          lineNumber++;
          const row = [];
          for (const word of line.words || []) {
            const box = word.bbox;
            if (!box || !word.text.trim()) continue;
            const text = word.confidence >= 55 ? word.text : '?';
            row.push(text);
            words.push({ text, line: lineNumber, x: box.x0, y: box.y0, w: box.x1-box.x0, h: box.y1-box.y0 });
          }
          rows.push(row.join(' '));
        }
      }
    }
    const text = rows.join('\n');
    await worker.terminate(); worker = null;
    parentPort.postMessage({ ok: true, text, words });
  } catch (error) {
    parentPort.postMessage({ ok: false, error: String(error.message || error) });
  } finally {
    if (worker) await worker.terminate();
  }
})().catch(error => parentPort.postMessage({ ok: false, error: String(error.message || error) }));
