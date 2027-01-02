'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync, backup } = require('node:sqlite');

const STORE = 'student-health-v1';
const RESTORES = 'student-health-v1-restores';
const POINTER = 'health-active-storage.json';
const PREFIX = 'migration-health';
const SCHEMA = 'edu-manager.health-host-backup.v1';
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
const hasTable = (db, table) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table);
const rows = (db, table) => hasTable(db, table) ? db.prepare(`SELECT * FROM ${table}`).all() : [];
function contains(root, file) {
  const rel = path.relative(root, file);
  return !rel || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
}
function regularDirectory(dir) {
  if (!path.isAbsolute(dir) || !fs.lstatSync(dir).isDirectory() || fs.realpathSync.native(dir).toLowerCase() !== path.resolve(dir).toLowerCase()) {
    throw Error('健康备份目录不可访问或包含链接：' + dir);
  }
  return path.resolve(dir);
}
function activeHealthRoot(userData) {
  const pointer = path.join(userData, POINTER);
  if (!fs.existsSync(pointer)) return path.join(userData, STORE);
  if (fs.lstatSync(pointer).isSymbolicLink()) throw Error('健康档案存储记录不可信。');
  const value = JSON.parse(fs.readFileSync(pointer, 'utf8'));
  if (value.schema !== SCHEMA || !/^migration-[0-9]+-[a-f0-9]{8}$/.test(value.migrationId)) throw Error('健康档案存储记录不可信。');
  return path.join(userData, RESTORES, value.migrationId);
}
function insideRestoredLocation(root, dir) {
  return path.basename(path.dirname(root)) === RESTORES && /^migration-[0-9]+-[a-f0-9]{8}$/.test(path.basename(root)) && contains(path.join(root, 'restored-locations'), dir) && path.resolve(dir) !== path.join(root, 'restored-locations');
}
function pathsInDatabase(db) {
  const bindings = rows(db, 'health_bindings');
  const locations = rows(db, 'health_locations');
  const mounts = rows(db, 'health_vault_mounts');
  return [...new Set([...bindings.flatMap(row => [row.home, row.source]), ...locations.map(row => row.home),
    ...mounts.flatMap(row => [row.root, row.raw, row.wiki, row.outputs])].filter(Boolean))];
}
function planHealthBackup(root, database = path.join(root, 'health.sqlite')) {
  if (!fs.existsSync(database)) {
    if (fs.existsSync(root) && fs.readdirSync(root).length) throw Error('健康档案目录存在，但缺少健康数据库。');
    return { schema: SCHEMA, present: false, sources: [], roots: [] };
  }
  regularDirectory(root);
  const dbStat = fs.lstatSync(database);
  if (!dbStat.isFile() || dbStat.isSymbolicLink() || dbStat.nlink !== 1) throw Error('健康数据库不是独立普通文件。');
  const db = new DatabaseSync(database, { readOnly: true });
  try {
    const paths = pathsInDatabase(db).map(regularDirectory);
    for (const row of rows(db, 'health_bindings')) {
      if (row.home && fs.readFileSync(path.join(row.home, '.health-space'), 'utf8') !== row.token) throw Error('健康档案目录身份标记不一致。');
      if (row.source && directoryStamp(row.source) !== row.stamp) throw Error('健康自动导入目录身份已变化。');
    }
    for (const row of rows(db, 'health_vault_mounts')) if (directoryStamp(row.root) !== row.stamp) throw Error('挂载健康档案目录身份已变化。');
    const external = paths.filter(dir => !contains(root, dir))
      .filter(dir => !paths.some(parent => parent !== dir && !contains(root, parent) && contains(parent, dir)));
    const roots = external.map(dir => ({ sourceRoot: dir, id: 'health-' + digest(dir).slice(0, 24) }));
    const sources = [{ kind: 'state', id: 'health-store', label: '健康档案及历史成果', rootPath: root,
      destinationPrefix: PREFIX + '/store', required: true, strictSnapshot: true,
      excludeRelativePaths: ['health.sqlite', 'health.sqlite-wal', 'health.sqlite-shm', 'health.sqlite-journal'] },
    ...roots.map(item => ({ kind: 'state', id: item.id, label: '健康档案外部目录', rootPath: item.sourceRoot,
      destinationPrefix: PREFIX + '/external/' + item.id, required: true, strictSnapshot: true }))];
    return { schema: SCHEMA, present: true, sourceRoot: root, roots, directories: paths, sources };
  } finally { db.close(); }
}
async function snapshotHealthBackup(root, snapshot) {
  if (!fs.existsSync(path.join(root, 'health.sqlite'))) return planHealthBackup(root);
  regularDirectory(root);
  const sourceFile = path.join(root, 'health.sqlite'), stat = fs.lstatSync(sourceFile);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) throw Error('健康数据库不是独立普通文件。');
  const source = new DatabaseSync(sourceFile, { readOnly: true });
  try { await backup(source, snapshot); } finally { source.close(); }
  const db = new DatabaseSync(snapshot);
  try {
    if (db.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw Error('健康档案数据库完整性检查失败。');
    if (rows(db, 'health_install').length) throw Error('健康资料迁移或分类纠正事务尚未完成，请完成自动恢复后重试。');
    if (rows(db, 'health_receiving').length || db.prepare("SELECT 1 FROM ops WHERE json_extract(meta,'$.archiveStatus')='pending'").get()) {
      throw Error('健康资料仍有接收或归档事务未完成，请等待后台处理后重试。');
    }
    // The new machine must establish its own terminal and expert authorization.
    for (const table of ['grants', 'health_permission_epochs', 'consultations', 'education_media_scope']) {
      if (hasTable(db, table)) db.exec(`DELETE FROM ${table}`);
    }
    db.exec('PRAGMA journal_mode=DELETE; VACUUM;');
  } finally { db.close(); }
  return planHealthBackup(root, snapshot);
}
function healthManifest(plan) {
  if (!plan.present) return { schema: SCHEMA, present: false };
  return { schema: SCHEMA, present: true, sourceRoot: plan.sourceRoot, roots: plan.roots, directories: plan.directories };
}
function safeRelative(root, file) {
  if (!path.isAbsolute(file) || !contains(root, file)) throw Error('健康档案路径超出备份范围：' + file);
  return path.relative(root, file);
}
function fileHash(file) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) throw Error('健康原件不是独立普通文件：' + file);
  const hash = crypto.createHash('sha256'), buffer = Buffer.allocUnsafe(1024 * 1024);
  const fd = fs.openSync(file, 'r');
  try { for (;;) { const count = fs.readSync(fd, buffer, 0, buffer.length, null); if (!count) break; hash.update(buffer.subarray(0, count)); } }
  finally { fs.closeSync(fd); }
  return hash.digest('hex');
}
function directoryStamp(dir) {
  const stat = fs.statSync(regularDirectory(dir), { bigint: true });
  return digest([stat.dev, stat.ino, stat.birthtimeNs].join(':'));
}
// Validate original evidence from the private ledger without interpreting medical content.
function verifyEvidence(db, root, resolvePath = value => value) {
  const mounts = new Map(rows(db, 'health_vault_mounts').map(row => [row.sid, row]));
  const bindings = new Map(rows(db, 'health_bindings').map(row => [row.sid, row]));
  const registered = new Map(rows(db, 'health_vault_originals').map(row => [row.sid + ':' + row.sha, row.rel]));
  const quarantine = new Set(rows(db, 'health_quarantine').map(row => row.sid + ':' + row.id));
  const retired = new Set(rows(db, 'health_retired').map(row => row.sid + ':' + row.asset));
  let originals = 0;
  for (const asset of rows(db, 'assets')) {
    if (retired.has(asset.sid + ':' + asset.id)) continue;
    if (!/^[a-f0-9]{64}$/.test(asset.id) || asset.name !== path.basename(asset.name) || !asset.sid || ['.','..'].includes(asset.sid) || /[\\/:]/.test(asset.sid)) throw Error('健康原件登记路径不可信。');
    const mount = mounts.get(asset.sid);
    const home = bindings.get(asset.sid)?.home || path.join(root, 'students', asset.sid, '健康');
    const mapped = registered.get(asset.sid + ':' + asset.hash);
    const raw = mount?.raw || path.join(home, 'raw');
    const relative = mapped || path.join(asset.id, asset.name);
    const candidate = path.resolve(raw, relative);
    safeRelative(raw, candidate);
    const isolated = path.join(root, 'quarantine', asset.sid, asset.id, asset.name);
    const file = quarantine.has(asset.sid + ':' + asset.id) && fs.existsSync(resolvePath(isolated)) ? isolated : candidate;
    if (fileHash(resolvePath(file)) !== asset.hash) throw Error('健康原件校验失败：' + asset.name);
    originals++;
  }
  for (const row of rows(db, 'ops')) {
    const meta = JSON.parse(row.meta);
    if (meta.archiveStatus !== 'held') continue;
    if (!/^[a-f0-9]{64}$/.test(row.k) || (meta.stage && !/^[a-f0-9-]{36}\.[a-z0-9]{1,8}$/i.test(meta.stage))) throw Error('健康暂存原件登记不可信。');
    const file = path.join(root, 'controlled', meta.stage || row.k + '.input');
    const mount = mounts.get(row.sid), relative = registered.get(row.sid + ':' + row.hash);
    const held = mount && relative ? path.resolve(mount.raw, relative) : file;
    if (mount && relative) safeRelative(mount.raw, held);
    if (fileHash(resolvePath(held)) !== row.hash) throw Error('健康暂存原件校验失败：' + meta.name);
    originals++;
  }
  return originals;
}
function validateHealthSnapshot(manifest, snapshot) {
  if (!manifest?.present) return;
  const db = new DatabaseSync(snapshot, { readOnly: true });
  try { return verifyEvidence(db, manifest.sourceRoot); } finally { db.close(); }
}
function prepareHealthRestore({ manifest, stateStage, userDataDir, migrationId, dataGeneration }) {
  if (!manifest) return null; // Old package.
  if (manifest.schema !== SCHEMA || typeof manifest.present !== 'boolean') throw Error('健康档案迁移清单无效。');
  const newRelative = path.join(RESTORES, migrationId);
  const targetRoot = path.join(userDataDir, newRelative);
  if (fs.existsSync(targetRoot)) throw Error('健康档案恢复目标已存在。');
  const targetStage = path.join(stateStage, newRelative);
  fs.mkdirSync(path.dirname(targetStage), { recursive: true });
  const stagePackage = path.join(stateStage, PREFIX);
  if (!manifest.present) {
    if (fs.existsSync(stagePackage)) throw Error('健康档案迁移清单与载荷不一致。');
  } else {
    if (!path.isAbsolute(manifest.sourceRoot) || !Array.isArray(manifest.roots) || !Array.isArray(manifest.directories)) throw Error('健康档案目录清单无效。');
    const packageStore = path.join(stagePackage, 'store');
    fs.renameSync(packageStore, targetStage);
    const mapping = [{ source: manifest.sourceRoot, target: targetRoot }];
    for (const item of manifest.roots) {
      if (!/^health-[a-f0-9]{24}$/.test(item.id) || !path.isAbsolute(item.sourceRoot)) throw Error('健康外部目录清单无效。');
      const relative = path.join('restored-locations', item.id);
      const stage = path.join(targetStage, relative);
      const external = path.join(stagePackage, 'external', item.id);
      fs.mkdirSync(path.dirname(stage), { recursive: true });
      if (fs.existsSync(stage)) throw Error('健康目录恢复目标重复。');
      if (fs.existsSync(external)) fs.renameSync(external, stage); else fs.mkdirSync(stage);
      mapping.push({ source: item.sourceRoot, target: path.join(targetRoot, relative) });
    }
    const remap = file => {
      if (!file) return file;
      const item = mapping.find(item => path.isAbsolute(file) && contains(item.source, file));
      if (!item) throw Error('健康档案绑定路径未纳入备份：' + file);
      return path.join(item.target, safeRelative(item.source, file));
    };
    const stageOf = file => path.join(targetStage, safeRelative(targetRoot, file));
    // Establish the destination directories before the journal copies their
    // contents. Binding stamps use real destination directory identities.
    const createDir = file => {
      const target = remap(file);
      fs.mkdirSync(stageOf(target), { recursive: true });
      fs.mkdirSync(target, { recursive: true });
      return target;
    };
    const dbFile = path.join(targetStage, 'health.sqlite');
    const db = new DatabaseSync(dbFile);
    let originalCount = 0;
    try {
      if (db.prepare('PRAGMA quick_check').get().quick_check !== 'ok' || !hasTable(db, 'assets')) throw Error('健康档案数据库无效。');
      if (rows(db, 'health_install').length || rows(db, 'health_receiving').length || db.prepare("SELECT 1 FROM ops WHERE json_extract(meta,'$.archiveStatus')='pending'").get()) throw Error('健康档案迁移包包含未完成事务。');
      originalCount = verifyEvidence(db, manifest.sourceRoot, file => stageOf(remap(file)));
      for (const dir of pathsInDatabase(db)) createDir(dir);
      for (const dir of manifest.directories) createDir(dir);
      for (const row of rows(db, 'health_bindings')) {
        const home = row.home ? remap(row.home) : '';
        const source = row.source ? remap(row.source) : '';
        if (home && fs.readFileSync(path.join(stageOf(home), '.health-space'), 'utf8') !== row.token) throw Error('健康档案目录身份标记不一致。');
        db.prepare('UPDATE health_bindings SET home=?,source=?,stamp=?,signature=? WHERE sid=?')
          .run(home, source, source ? directoryStamp(source) : '', '', row.sid);
      }
      for (const row of rows(db, 'health_locations')) db.prepare('UPDATE health_locations SET home=? WHERE sid=? AND version=?').run(remap(row.home), row.sid, row.version);
      for (const row of rows(db, 'health_vault_mounts')) {
        const root = remap(row.root), raw = remap(row.raw), wiki = remap(row.wiki), outputs = remap(row.outputs);
        db.prepare('UPDATE health_vault_mounts SET root=?,raw=?,wiki=?,outputs=?,stamp=? WHERE sid=?').run(root, raw, wiki, outputs, directoryStamp(root), row.sid);
      }
      for (const row of rows(db, 'health_external_heads')) db.prepare('UPDATE health_external_heads SET root=? WHERE sid=?').run(remap(row.root), row.sid);
      for (const row of rows(db, 'ops')) {
        const meta = JSON.parse(row.meta);
        if (meta.archivedFolder) meta.archivedFolder = remap(meta.archivedFolder);
        let key = row.k;
        // Restore local held receipts with their new host generation, so the
        // existing identity/recognition recovery can work on the retained bytes.
        if (meta.local && meta.archiveStatus === 'held') {
          if (!dataGeneration || typeof meta.op !== 'string') throw Error('健康待处理回执身份无效。');
          key = digest(JSON.stringify([dataGeneration, row.sid, 'admin', '', '', meta.op]));
          const oldStage = path.join(targetStage, 'controlled', meta.stage || row.k + '.input');
          const neededCopy = !meta.stage || !fs.existsSync(oldStage);
          if (neededCopy) {
            let from = oldStage;
            if (!fs.existsSync(from)) {
              const mount = db.prepare('SELECT raw FROM health_vault_mounts WHERE sid=?').get(row.sid);
              const original = db.prepare('SELECT rel FROM health_vault_originals WHERE sid=? AND sha=?').get(row.sid, row.hash);
              if (!mount || !original) throw Error('健康待处理原件缺失。');
              from = stageOf(path.resolve(mount.raw, original.rel));
              safeRelative(stageOf(mount.raw), from);
            }
            if (fileHash(from) !== row.hash) throw Error('健康待处理原件校验失败。');
            meta.stage = crypto.randomUUID()+'.bin';
            const to = path.join(targetStage, 'controlled', meta.stage);
            fs.mkdirSync(path.dirname(to), { recursive: true });
            fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
          }
          meta.admissionGeneration = dataGeneration;
          meta.epoch = 0;
          meta.heldCopyChecked = false;
        }
        db.prepare('UPDATE ops SET k=?,meta=? WHERE k=?').run(key, JSON.stringify(meta), row.k);
      }
      for (const table of ['grants', 'health_permission_epochs', 'consultations', 'education_media_scope']) if (hasTable(db, table)) db.exec(`DELETE FROM ${table}`);
      if (hasTable(db, 'health_work')) db.exec("UPDATE health_work SET status='cancelled',reason='scope_changed',dirty=1 WHERE status IN ('queued','running','deferred'); UPDATE health_work SET status='unknown',reason='delivery_unknown',dirty=1 WHERE status='sent'");
      db.exec('PRAGMA journal_mode=DELETE; VACUUM;');
    } finally { db.close(); }
    // Only empty structural directories may remain under the portable prefix.
    const leftovers = dir => fs.existsSync(dir) && fs.readdirSync(dir, { withFileTypes: true }).some(entry => !entry.isDirectory() || leftovers(path.join(dir, entry.name)));
    if (leftovers(stagePackage)) throw Error('健康档案迁移包包含未使用的载荷。');
    fs.rmSync(stagePackage, { recursive: true });
    fs.writeFileSync(path.join(stateStage, POINTER), JSON.stringify({ schema: SCHEMA, migrationId }));
    return { restored: true, originalCount, root: targetRoot };
  }
  fs.writeFileSync(path.join(stateStage, POINTER), JSON.stringify({ schema: SCHEMA, migrationId }));
  return { restored: false, originalCount: 0, root: targetRoot };
}
module.exports = { activeHealthRoot, insideRestoredLocation, planHealthBackup, snapshotHealthBackup, healthManifest,
  validateHealthSnapshot, prepareHealthRestore, PREFIX };
