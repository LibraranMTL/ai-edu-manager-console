"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { parentPort, workerData } = require("node:worker_threads");
const modules = path.join(workerData.runtime, "node_modules");
const bundled = fs.existsSync(path.join(workerData.runtime, "dist", "onnxruntime.cjs"));
const ort = require(bundled ? path.join(workerData.runtime, "dist", "onnxruntime.cjs") : path.join(modules, "onnxruntime-node"));
const { Tokenizer } = require(bundled ? path.join(workerData.runtime, "tokenizers.cjs") : path.join(modules, "@huggingface/tokenizers"));
const modelFile = (name) => path.join(workerData.directory, name);
const modelJson = (name) => JSON.parse(fs.readFileSync(modelFile(name), "utf8"));
const tokenizer = new Tokenizer(modelJson("tokenizer.json"), modelJson("tokenizer_config.json"));
const sessionReady = ort.InferenceSession.create(modelFile("model_int8.onnx"), { executionProviders: ["cpu"], intraOpNumThreads: 1, interOpNumThreads: 1 });
const profiles = /* @__PURE__ */ new Map();
async function encode(text) {
  const session = await sessionReady;
  const tokens = tokenizer.encode(text.slice(0, 1600), { add_special_tokens: true, return_token_type_ids: true });
  const ids = tokens.ids.length <= 384 ? tokens.ids : [...tokens.ids.slice(0, 383), tokens.ids.at(-1)];
  const tensor = (values) => new ort.Tensor("int64", BigInt64Array.from(values, BigInt), [1, ids.length]);
  const output = await session.run({ input_ids: tensor(ids), attention_mask: tensor(ids.map(() => 1)), token_type_ids: tensor(ids.map(() => 0)) });
  const { data, dims } = output.last_hidden_state;
  const vector = new Float32Array(dims[2]);
  for (let i = 0; i < ids.length; i++) for (let j = 0; j < vector.length; j++) vector[j] += data[i * vector.length + j];
  const norm = Math.hypot(...vector);
  if (!(norm > 0)) throw Error("本机模型输出无效");
  return vector.map((value) => value / norm);
}
async function rank(text, projects, studentId) {
  const query = await encode(`query: ${text}`);
  const candidates = [];
  for (const project of projects) {
    const label = [project.name, ...project.aliases || [], project.summary].filter(Boolean).join(" · ").slice(0, 800);
    const key = JSON.stringify([studentId, project.id, label]);
    if (!profiles.has(key)) {
      if (profiles.size >= 256) profiles.delete(profiles.keys().next().value);
      profiles.set(key, await encode(`passage: ${label}`));
    }
    const score = profiles.get(key).reduce((value, part, index) => value + part * query[index], 0);
    candidates.push({ id: project.id, score });
  }
  return candidates.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)).slice(0, 5);
}
let queue = Promise.resolve();
parentPort.on("message", ({ id, kind, text, projects, studentId }) => {
  queue = queue.then(async () => {
    try {
      const result = kind === "probe" ? (await encode("query: 离线模型自检")).length : await rank(text, projects, studentId);
      parentPort.postMessage({ id, result });
    } catch (error) {
      parentPort.postMessage({ id, error: error.message });
    }
  });
});
