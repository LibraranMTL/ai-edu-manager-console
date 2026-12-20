'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const hash = (bytes, algorithm = 'sha256') => crypto.createHash(algorithm).update(bytes).digest('hex');
const inside = (root, target) => target !== root && target.startsWith(`${root}${path.sep}`);
const safeFile = (root, target, maxBytes) => {
  const base = path.resolve(root), file = path.resolve(target);
  if (!inside(base, file) || fs.lstatSync(base, { throwIfNoEntry: false })?.isSymbolicLink()) return null;
  for (let cursor = file; cursor !== base; cursor = path.dirname(cursor)) {
    const stat = fs.lstatSync(cursor, { throwIfNoEntry: false });
    if (!stat || stat.isSymbolicLink()) return null;
  }
  const stat = fs.statSync(file, { throwIfNoEntry: false });
  return stat?.isFile() && stat.size > 0 && stat.size <= maxBytes ? stat : null;
};

function metadata(content) {
  const match = String(content).match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/u);
  if (!match) return null;
  const fields = {};
  let list = '';
  for (const line of match[1].split(/\r?\n/u)) {
    const key = line.match(/^([a-z_][a-z0-9_]*):\s*(.*)$/u);
    if (key) {
      list = key[1];
      fields[list] = key[2].replace(/^['"]|['"]$/gu, '').trim() || [];
    } else if (/^\s+-\s+/u.test(line) && Array.isArray(fields[list])) {
      fields[list].push(line.replace(/^\s+-\s+/u, '').replace(/^['"]|['"]$/gu, '').trim());
    }
  }
  return { fields, body: content.slice(match[0].length) };
}

function summaryEvidence({ studentId, studentRoot, summaryPath, file, today, verifyOriginals = true }) {
  const stat = safeFile(path.join(summaryPath, '摘要库'), file, 128 * 1024);
  if (!stat) return null;
  const bytes = fs.readFileSync(file), parsed = metadata(bytes.toString('utf8'));
  if (!parsed) return null;
  const m = parsed.fields;
  const activationDateValid = typeof m.available_from === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(m.available_from);
  const active = m.status === 'current' || m.status === 'scheduled' && activationDateValid;
  if (m.student_id !== studentId || m.type !== 'summary' || !active
    || !/^\d{4}-\d{2}-\d{2}$/u.test(m.updated) || m.updated > today
    || m.available_from && (!activationDateValid || m.available_from > today)
    || Date.parse(`${today}T00:00:00Z`) - Date.parse(`${m.updated}T00:00:00Z`) > 45 * 86400_000) return null;
  const sources = m.source_path, sourceHashes = m.source_sha1;
  if (!Array.isArray(sources) || !Array.isArray(sourceHashes) || !sources.length
    || sources.length !== sourceHashes.length || sources.length > 12) return null;
  let totalBytes = 0;
  const originals = [];
  for (let i = 0; i < sources.length; i++) {
    if (!/^[a-f0-9]{40}$/iu.test(sourceHashes[i]) || path.isAbsolute(sources[i])) return null;
    const original = path.resolve(studentRoot, sources[i]);
    const originalStat = safeFile(studentRoot, original, 12 * 1024 * 1024);
    if (!originalStat || (totalBytes += originalStat.size) > 80 * 1024 * 1024) return null;
    if (verifyOriginals && hash(fs.readFileSync(original), 'sha1') !== sourceHashes[i].toLowerCase()) return null;
    originals.push({ relativePath: sources[i], sha1: sourceHashes[i].toLowerCase() });
  }
  const intro = parsed.body.match(/## TL;DR\s*\r?\n([\s\S]*?)(?=\r?\n## |$)/u)?.[1]
    ?.split(/\r?\n\s*\r?\n/u)[0]?.replace(/\s+/gu, ' ').trim() || '';
  if (!intro || intro.length < 24) return null;
  const digest = hash(bytes);
  return { id: `weekly-knowledge-${hash(path.relative(summaryPath, file)).slice(0, 20)}`,
    status: 'watching', title: String(m.title || path.basename(file, '.md')).slice(0, 160),
    observation: intro.slice(0, 900), recordedDate: m.updated,
    sourcePath: file, sourceSha256: digest, originals };
}

function collectWeeklyKnowledgeEvidence({ studentId, studentRoot, summaryPath, today, limit = 6 }) {
  const dir = path.join(summaryPath, '摘要库');
  if (!studentId || !studentRoot || !summaryPath || !safeDirectory(studentRoot, dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).filter(entry => entry.isFile() && entry.name.endsWith('.md'))
    .map(entry => path.join(dir, entry.name)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
    .slice(0, 24).map(file => summaryEvidence({ studentId, studentRoot, summaryPath, file, today }))
    .filter(Boolean).slice(0, limit);
}

function safeDirectory(root, dir) {
  const base = path.resolve(root), target = path.resolve(dir);
  if (!inside(base, target) || fs.lstatSync(base, { throwIfNoEntry: false })?.isSymbolicLink()) return false;
  for (let cursor = target; cursor !== base; cursor = path.dirname(cursor)) {
    const stat = fs.lstatSync(cursor, { throwIfNoEntry: false });
    if (!stat?.isDirectory() || stat.isSymbolicLink()) return false;
  }
  return true;
}

function weeklyKnowledgeFingerprint(rows) {
  return hash(JSON.stringify((rows || []).map(row => [row.id, row.sourceSha256, row.originals])));
}

function verifyWeeklyKnowledgeEvidence({ rows, studentId, studentRoot, summaryPath, today }) {
  return Array.isArray(rows) && rows.every(row => {
    const current = summaryEvidence({ studentId, studentRoot, summaryPath, file: row.sourcePath, today });
    return current && JSON.stringify(current) === JSON.stringify(row);
  });
}

module.exports = { collectWeeklyKnowledgeEvidence, weeklyKnowledgeFingerprint, verifyWeeklyKnowledgeEvidence };
