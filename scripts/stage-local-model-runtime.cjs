'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const REQUIRED = ['dist/onnxruntime.cjs', 'tokenizers.cjs', 'bin/napi-v3/win32/x64/onnxruntime_binding.node', 'bin/napi-v3/win32/x64/onnxruntime.dll', 'ORT-LICENSE.txt', 'ORT-ThirdPartyNotices.txt', 'TOKENIZERS-LICENSE.txt'];
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
function stageLocalModelRuntime(stage, esbuild) {
  const source = path.join(__dirname, 'local-model-runtime');
  const dependencies = path.join(stage, 'local-model-build-dependencies');
  fs.mkdirSync(dependencies, { recursive: true });
  for (const file of ['package.json', 'package-lock.json']) fs.copyFileSync(path.join(source, file), path.join(dependencies, file));
  const install = spawnSync('cmd.exe', ['/d', '/s', '/c', 'npm ci --ignore-scripts --no-audit --no-fund'], { cwd: dependencies, stdio: 'inherit', windowsHide: true });
  if (install.status !== 0) throw install.error || Error('Local model dependency installation failed');
  const modules = path.join(dependencies, 'node_modules');
  const root = path.join(stage, 'inbox-model-runtime');
  const copy = (from, to) => { const file = path.join(root, to); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.copyFileSync(from, file); };
  for (const name of ['onnxruntime_binding.node', 'onnxruntime.dll']) {
    const relative = path.join('bin', 'napi-v3', 'win32', 'x64', name);
    copy(path.join(modules, 'onnxruntime-node', relative), relative);
  }
  esbuild.buildSync({ entryPoints: [path.join(modules, 'onnxruntime-node/dist/index.js')], bundle: true,
    outfile: path.join(root, 'dist/onnxruntime.cjs'), platform: 'node', format: 'cjs', target: 'node22',
    external: ['*.node'], minifyWhitespace: true, legalComments: 'inline' });
  copy(path.join(modules, '@huggingface/tokenizers/dist/tokenizers.cjs'), 'tokenizers.cjs');
  copy(path.join(modules, '@huggingface/tokenizers/LICENSE'), 'TOKENIZERS-LICENSE.txt');
  for (const name of ['ORT-LICENSE.txt', 'ORT-ThirdPartyNotices.txt']) copy(path.join(source, name), name);
  const entries = REQUIRED.map(name => { const data = fs.readFileSync(path.join(root, name)); return { path: name, bytes: data.length, sha256: hash(data) }; });
  const manifest = { schema: 'edu-manager.inbox-model-runtime.v1', platform: 'win32-x64-cpu', onnxruntime: '1.21.1', tokenizers: '0.2.0', entries };
  fs.writeFileSync(path.join(root, 'manifest.json'), JSON.stringify(manifest));
  return auditLocalModelRuntime(root, root);
}
function auditLocalModelRuntime(root, expectedRoot) {
  const bytes = fs.readFileSync(path.join(expectedRoot, 'manifest.json'));
  const manifest = JSON.parse(bytes);
  if (manifest.schema !== 'edu-manager.inbox-model-runtime.v1' || !REQUIRED.every(name => manifest.entries.some(row => row.path === name))) throw Error('Incomplete local model runtime manifest');
  if (!fs.readFileSync(path.join(root, 'manifest.json')).equals(bytes)) throw Error('Local model runtime manifest mismatch');
  const allowed = new Set(['manifest.json', ...REQUIRED]);
  function walk(directory) { for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) throw Error('Local model runtime link is forbidden');
    if (entry.isDirectory()) walk(file);
    else if (!allowed.has(path.relative(root, file).replaceAll('\\', '/'))) throw Error('Unexpected local model runtime file');
  } }
  walk(root);
  for (const entry of manifest.entries) {
    if (!REQUIRED.includes(entry.path)) throw Error('Invalid local model runtime manifest path');
    const data = fs.readFileSync(path.join(root, entry.path));
    if (data.length !== entry.bytes || hash(data) !== entry.sha256) throw Error(`Local model runtime mismatch: ${entry.path}`);
  }
  return { onnxruntime: manifest.onnxruntime, tokenizers: manifest.tokenizers, files: manifest.entries.length, bytes: manifest.entries.reduce((sum, row) => sum + row.bytes, 0) };
}
async function nativeProbe(root) {
  const path = require('node:path');
  const ort = require(path.join(root, 'dist/onnxruntime.cjs'));
  if (typeof require(path.join(root, 'tokenizers.cjs')).Tokenizer !== 'function') throw Error('Tokenizer did not load');
  // A tiny ONNX Identity graph proves native CPU inference, without downloading
  // weights or reading student data. Protobuf fields follow the ONNX schema.
  const v = n => { const a = []; do { a.push((n & 127) | (n > 127 ? 128 : 0)); n >>>= 7; } while(n); return a; };
  const int = (k, n) => [...v(k * 8), ...v(n)];
  const msg = (k, a) => [...v(k * 8 + 2), ...v(a.length), ...a];
  const str = (k, s) => msg(k, [...Buffer.from(s)]);
  const shape = [...msg(1, int(1, 1)), ...msg(1, int(1, 2))];
  const type = msg(1, [...int(1, 1), ...msg(2, shape)]);
  const value = s => [...str(1, s), ...msg(2, type)];
  const node = [...str(1, 'X'), ...str(2, 'Y'), ...str(4, 'Identity')];
  const graph = [...msg(1, node), ...str(2, 'native-cpu-probe'), ...msg(11, value('X')), ...msg(12, value('Y'))];
  const model = Uint8Array.from([...int(1, 8), ...msg(7, graph), ...msg(8, int(2, 13))]);
  const session = await ort.InferenceSession.create(model, { executionProviders: ['cpu'], intraOpNumThreads: 1, interOpNumThreads: 1 });
  try {
    const result = await session.run({ X: new ort.Tensor('float32', Float32Array.from([3, 4]), [1, 2]) });
    if (Array.from(result.Y.data).join(',') !== '3,4') throw Error('Native CPU inference result mismatch');
    return { nativeInference: true, tokenizerLoaded: true, model: 'synthetic-identity', studentData: false };
  } finally { await session.release(); }
}
function verifyLocalModelRuntime(root, executable = process.execPath) {
  const code = `(${nativeProbe.toString()})(process.argv[1]).then(r=>console.log(JSON.stringify(r))).catch(e=>{console.error(e);process.exitCode=1})`;
  const result = spawnSync(executable, ['-e', code, path.resolve(root)], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8', windowsHide: true, timeout: 30000 });
  if (result.status !== 0) throw result.error || Error(`Local model native probe failed: ${result.stderr}`);
  return JSON.parse(result.stdout.trim().split(/\r?\n/).at(-1));
}
module.exports = { REQUIRED, stageLocalModelRuntime, auditLocalModelRuntime, verifyLocalModelRuntime, nativeProbe };
