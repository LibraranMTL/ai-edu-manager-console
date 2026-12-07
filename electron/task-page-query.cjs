'use strict';
// One read per query in flight. Timeout never retries an execution or queues a
// second Worker query; late reads may refresh the cache but never write a task.
function createTaskPageQuery({ request, timeoutMs = 2000, now = Date.now }) {
  const pending = new Map(), cache = new Map();
  async function read(query = {}, op = 'list') {
    const key = JSON.stringify([op, query]);
    let job = pending.get(key);
    if (!job) {
      job = Promise.resolve().then(() => request(query, op));
      pending.set(key, job);
      job.then(value => {
        if (value.ok && value.ready) {
          cache.delete(key); cache.set(key, { value, at: now() });
          if (cache.size > 32) cache.delete(cache.keys().next().value);
        }
      }, () => {}).finally(() => { if (pending.get(key) === job) pending.delete(key); });
    }
    let timer;
    try {
      return await Promise.race([job, new Promise(resolve => {
        timer = setTimeout(() => {
          const previous = cache.get(key);
          resolve(previous ? { ...previous.value, snapshotStale: true, snapshotAt: previous.at,
            readWarning: 'TASK_QUERY_TIMEOUT', message: '任务查询延迟，暂显示上次快照；未重新派发任务。' }
            : { ok: false, ready: false, retryable: true, code: 'TASK_QUERY_TIMEOUT',
              message: '任务查询延迟，原查询仍在进行；未重新派发任务。' });
        }, timeoutMs);
      })]);
    } finally { clearTimeout(timer); }
  }
  return { read };
}
module.exports = { createTaskPageQuery };
