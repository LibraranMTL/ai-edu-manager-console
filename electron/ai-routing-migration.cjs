'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { writeJsonAtomic } = require('./project-materials.cjs');
const SCHEMA = 'edu-manager.ai-routing-migration.v1';

// All writes use the host's existing stores; this journal owns routing metadata only.
async function migrateAiRouting({ directory, list, get, patch, now = () => new Date().toISOString(), afterWrite = () => {} }) {
  const file = path.join(directory, 'journal.json');
  let journal;
  try { journal = JSON.parse(await fs.promises.readFile(file, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (journal && journal.schema !== SCHEMA) throw Error('AI routing migration journal is invalid');
  if (journal?.status === 'completed') return journal;
  if (!journal) {
    try { journal = JSON.parse(await fs.promises.readFile(path.join(directory, 'before.json'), 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (journal && journal.schema !== SCHEMA) throw Error('AI routing migration backup is invalid');
  }
  if (!journal) {
    const entries = [];
    for (const kind of ['student', 'project']) {
      for (const record of await list(kind)) entries.push({ kind, id: String(record.id),
        before: { agentTool: record.agentTool, aiRouting: record.aiRouting ?? null }, state: 'pending' });
    }
    journal = { schema: SCHEMA, startedAt: now(), status: 'running', entries };
    await fs.promises.mkdir(directory, { recursive: true });
    // Immutable before-image is saved before any record changes.
    await writeJsonAtomic(path.join(directory, 'before.json'), journal);
    await writeJsonAtomic(file, journal);
  }
  for (const entry of journal.entries) {
    if (entry.state === 'done' || entry.state === 'removed' || entry.state === 'preserved') continue;
    try {
      const record = await get(entry.kind, entry.id);
      if (!record) entry.state = 'removed';
      else if (record.aiRouting) entry.state = !entry.before.aiRouting && record.aiRouting.mode === 'follow_center' ? 'done' : 'preserved';
      else {
        await patch(entry.kind, entry.id, { aiRouting: { mode: 'follow_center' } }, record);
        await afterWrite(entry);
        entry.state = 'done';
      }
      delete entry.error;
    } catch (error) { entry.state = 'retry'; entry.error = error.code || error.message; }
    await writeJsonAtomic(file, journal);
    await new Promise(resolve => setImmediate(resolve));
  }
  journal.status = journal.entries.some(entry => entry.state === 'retry' || entry.state === 'pending') ? 'waiting' : 'completed';
  if (journal.status === 'completed') journal.completedAt = now();
  await writeJsonAtomic(file, journal);
  return journal;
}

async function restoreAiRouting({ directory, get, patch }) {
  const backup = JSON.parse(await fs.promises.readFile(path.join(directory, 'before.json'), 'utf8'));
  if (backup.schema !== SCHEMA) throw Error('AI routing migration backup is invalid');
  const results = [];
  for (const entry of backup.entries) {
    const record = await get(entry.kind, entry.id);
    // Later explicit choices must survive a routing-only rollback.
    if (!record || record.aiRouting?.mode !== 'follow_center' || entry.before.aiRouting) {
      results.push({ id: entry.id, kind: entry.kind, state: 'preserved' }); continue;
    }
    await patch(entry.kind, entry.id, { aiRouting: null }, record);
    results.push({ id: entry.id, kind: entry.kind, state: 'restored' });
  }
  await writeJsonAtomic(path.join(directory, 'rollback.json'), { schema: SCHEMA, results });
  return results;
}
function completedForScope(journal, ids) {
  return journal?.schema === SCHEMA && journal.status === 'completed' && Array.isArray(journal.entries)
    && journal.entries.every(e => !['pending', 'retry'].includes(e.state))
    && ids.every(id => journal.entries.some(e => e.kind === 'student' && String(e.id) === String(id) && ['done', 'preserved'].includes(e.state)));
}
module.exports = { SCHEMA, migrateAiRouting, restoreAiRouting, completedForScope };
