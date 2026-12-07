"use strict";
const fs = require("node:fs/promises");
const { createReadStream, createWriteStream } = require("node:fs");
const { createHash } = require("node:crypto");
const https = require("node:https");
const path = require("node:path");
const { Transform } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const { Worker } = require("node:worker_threads");
const MODEL_VERSION = "multilingual-e5-small-int8-761b726";
const PRODUCT_ORIGIN = `https://www.greatbg.com/download/models/${MODEL_VERSION}/`;
const DOWNLOAD_SEGMENT_BYTES = 2 * 1024 * 1024;
const DOWNLOAD_IDLE_MS = 25e3;
const FILES = [{ name: "model_int8.onnx", bytes: 118054593, sha: "4d24e2bc01a447951524466ef533e52944bf48509e6552810bcee1a2711cb02c" }, { name: "tokenizer.json", bytes: 17082730, sha: "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39" }, { name: "tokenizer_config.json", bytes: 443, sha: "a1d6bc8734a6f635dc158508bef000f8e2e5a759c7d92f984b2c86e5ff53425b" }];
async function regularSize(file) {
  const stat = await fs.lstat(file).catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (stat && !stat.isFile()) throw Error("本机模型目录中存在非普通文件");
  return stat?.size ?? 0;
}
async function verifyFile(file, entry) {
  if (await regularSize(file) !== entry.bytes) return false;
  const digest = createHash("sha256");
  for await (const chunk of createReadStream(file)) digest.update(chunk);
  return digest.digest("hex") === entry.sha;
}
function requestModelFile(url, { signal, headers }, get = https.get) {
  return new Promise((resolve, reject) => {
    const request = get(url, { signal, headers: { ...headers, "Accept-Encoding": "identity" } }, resolve);
    request.once("error", reject);
  });
}
async function downloadSegment({ partial, entry, fetchFile, signal, start, end, onProgress, idleMs }) {
  const idle = new AbortController();
  const transferSignal = AbortSignal.any([signal, idle.signal]);
  let timer;
  function armIdleTimer() {
    clearTimeout(timer);
    timer = setTimeout(() => idle.abort(Error("模型下载连接停顿，已保留断点")), idleMs);
  }
  armIdleTimer();
  try {
    const range = start !== 0 || end + 1 !== entry.bytes ? { Range: `bytes=${start}-${end}` } : {};
    const response = await fetchFile(entry, { signal: transferSignal, headers: range });
    let bytes = start, limit = end + 1;
    if (response.headers["content-encoding"] && response.headers["content-encoding"] !== "identity") {
      response.destroy();
      throw Error("模型下载服务返回了不支持的内容编码");
    }
    if (response.statusCode === 206) {
      if (response.headers["content-range"] !== `bytes ${start}-${end}/${entry.bytes}`) {
        response.destroy();
        throw Error("服务器续传范围不匹配");
      }
    } else if (response.statusCode === 200) {
      bytes = 0;
      limit = entry.bytes;
    } else {
      response.destroy();
      throw Error(`模型下载服务 HTTP ${response.statusCode}`);
    }
    armIdleTimer();
    await pipeline(response, new Transform({ transform(chunk, _encoding, done) {
      bytes += chunk.length;
      if (bytes > limit) return done(Error("模型下载超过声明的字节范围"));
      armIdleTimer();
      onProgress(bytes);
      done(null, chunk);
    } }), createWriteStream(partial, { flags: bytes ? "a" : "w" }), { signal: transferSignal });
    if (bytes < limit) throw Error("模型下载尚未完成，可续传");
    return bytes;
  } catch (error) {
    if (idle.signal.aborted) throw idle.signal.reason;
    if (["ECONNRESET", "ERR_STREAM_PREMATURE_CLOSE"].includes(error.code)) {
      throw Error("模型下载连接中断，已保留断点", { cause: error });
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
async function downloadFile(directory, entry, fetchFile, signal, onProgress, { segmentBytes = DOWNLOAD_SEGMENT_BYTES, idleMs = DOWNLOAD_IDLE_MS } = {}) {
  const final = path.join(directory, entry.name), partial = final + ".part";
  if (await verifyFile(final, entry)) {
    onProgress(entry.bytes);
    return;
  }
  let offset = await regularSize(partial);
  if (offset === entry.bytes && await verifyFile(partial, entry)) {
    await fs.rename(partial, final);
    onProgress(entry.bytes);
    return;
  }
  if (offset >= entry.bytes) {
    await fs.rm(partial, { force: true });
    offset = 0;
  }
  onProgress(offset);
  while (offset < entry.bytes) {
    signal.throwIfAborted();
    const end = Math.min(offset + segmentBytes, entry.bytes) - 1;
    offset = await downloadSegment({ partial, entry, fetchFile, signal, start: offset, end, onProgress, idleMs });
  }
  if (!await verifyFile(partial, entry)) {
    await fs.rm(partial, { force: true });
    throw Error("模型文件校验失败，已丢弃损坏副本");
  }
  await fs.rename(partial, final);
}
const fetchModelFile = (entry, request) => requestModelFile(PRODUCT_ORIGIN + entry.name, request);
function createLocalModel({ root, runtime, readPolicy, changed = () => {
}, fetchFile = fetchModelFile }) {
  const directory = path.join(root, MODEL_VERSION);
  const expectedBytes = FILES.reduce((total, entry) => total + entry.bytes, 0);
  const progress = /* @__PURE__ */ new Map();
  const requests = /* @__PURE__ */ new Map();
  let worker, preparing, cancellation, retryTimer, sequence = 0, retryAt = 0, failure = "";
  let phase = "waiting";
  function status() {
    const policy = readPolicy();
    return { ...policy, version: MODEL_VERSION, phase: policy.enabled ? phase : "disabled", expectedBytes, downloadedBytes: [...progress.values()].reduce((a, b) => a + b, 0), failure };
  }
  function stop() {
    clearTimeout(retryTimer);
    cancellation?.abort();
    const active = worker;
    worker = null;
    for (const request of requests.values()) {
      clearTimeout(request.timer);
      request.reject(Error("本机模型已停止"));
    }
    requests.clear();
    void active?.terminate();
    phase = "waiting";
  }
  function rpc(input) {
    if (!worker) return Promise.reject(Error("本机模型未加载"));
    return new Promise((resolve, reject) => {
      const id = ++sequence, timer = setTimeout(() => {
        requests.delete(id);
        stop();
        reject(Error("本机推理超时"));
      }, 45e3);
      requests.set(id, { resolve, reject, timer });
      worker.postMessage({ id, ...input });
    });
  }
  function startWorker() {
    const active = worker = new Worker(path.join(__dirname, "inbox-local-model-worker.cjs"), { workerData: { directory, runtime } });
    function failed(error) {
      if (worker && worker !== active) return;
      if (worker === active) {
        worker = null;
        phase = "waiting";
      }
      for (const request of requests.values()) {
        clearTimeout(request.timer);
        request.reject(error);
      }
      requests.clear();
      if (!preparing && readPolicy().enabled) {
        failure = error.message;
        changed();
        retryTimer = setTimeout(() => {
          void ensure();
        }, 6e4).unref();
      }
    }
    active.on("error", failed);
    active.on("exit", () => failed(Error("本机模型后台进程已退出")));
    active.on("message", ({ id, result, error }) => {
      const request = requests.get(id);
      if (!request) return;
      requests.delete(id);
      clearTimeout(request.timer);
      if (error) request.reject(Error(error));
      else request.resolve(result);
    });
  }
  function ensure() {
    if (!readPolicy().enabled || phase === "ready" || Date.now() < retryAt) return Promise.resolve(status());
    if (preparing) return preparing;
    const controller = cancellation = new AbortController();
    preparing = (async () => {
      try {
        await fs.mkdir(directory, { recursive: true });
        if (await fs.realpath(directory) !== path.resolve(directory)) throw Error("本机模型目录不能使用链接");
        phase = "downloading";
        failure = "";
        changed();
        for (const entry of FILES) {
          await downloadFile(directory, entry, fetchFile, controller.signal, (bytes) => progress.set(entry.name, bytes));
        }
        if (controller.signal.aborted || !readPolicy().enabled) return status();
        phase = "checking";
        changed();
        startWorker();
        await rpc({ kind: "probe" });
        if (!controller.signal.aborted && readPolicy().enabled) {
          phase = "ready";
          changed();
        }
      } catch (error) {
        stop();
        if (readPolicy().enabled) {
          phase = "waiting";
          failure = error.message;
          retryAt = Date.now() + 6e4;
          changed();
          retryTimer = setTimeout(() => {
            void ensure();
          }, 6e4).unref();
        }
      } finally {
        preparing = null;
        cancellation = null;
      }
      return status();
    })();
    return preparing;
  }
  return { status, ensure, stop, retry() {
    retryAt = 0;
    return ensure();
  }, async rank(text, context) {
    if (phase !== "ready" || !readPolicy().enabled) return null;
    return rpc({ kind: "rank", text, projects: context.projects, studentId: context.studentId });
  } };
}
module.exports = { MODEL_VERSION, FILES, downloadFile, verifyFile, createLocalModel, requestModelFile };
