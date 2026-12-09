'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createHttpServer } = require('../cloud-report-service/http.cjs');
const { createCloudReportRuntime, DEFAULT_MATERIAL_CATEGORIES, DEFAULT_PROFILE_FIELDS } = require('../electron/cloud-report-runtime.cjs');

const ADMIN = 'cloud-v2-test-admin-token-private-123456';

test('v2 profile authorization syncs default contact fields and creates one stable local binding without health access', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-v2-sync-'));
  const app = createHttpServer({ dataDir: path.join(root, 'service'), adminToken: ADMIN, allowLegacyTestCredentials: true });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const reportDir = path.join(root, 'reports'); fs.mkdirSync(reportDir);
  const localProfile = { name: '合成学生甲', grade: '八年级', school: '合成学校', goal: '准备项目展示',
    currentRegion: '上海', phone: '13800000000', email: 'student@example.test', birthDate: '2012-03-04',
    address: '合成路 1 号', guardian: { name: '合成监护人', phone: '13900000000' } };
  const source = createCloudReportRuntime({ dataDir: path.join(root, 'source'), protect: value => value, unprotect: value => value,
    resolveReportDir: id => id === 'local-source' ? reportDir : '', resolveStudentProfile: id => id === 'local-source' ? localProfile : null });
  let createCalls = 0;
  const receiver = createCloudReportRuntime({ dataDir: path.join(root, 'receiver'), protect: value => value, unprotect: value => value,
    resolveReportDir: () => '', ensureLocalStudentFromCloudProfile: async profile => {
      createCalls += 1;
      assert.equal(profile.profile.phone, localProfile.phone);
      assert.equal(profile.profile.email, undefined);
      assert.equal(profile.profile.address, undefined);
      assert.equal(profile.profile.guardian, undefined);
      return { localStudentId: 'local-created-once', status: createCalls === 1 ? 'created' : 'updated' };
    } });
  async function post(route, body) {
    const response = await fetch(base + route, { method: 'POST', headers: { authorization: `Bearer ${ADMIN}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal(response.status < 300, true, `${route}: ${response.status}`);
    return response.json();
  }
  try {
    await source.load(); await receiver.load();
    const authorization = { authorizationPurpose: 'document_sync', authorizationExpiresAt: Date.now() + 90 * 24 * 60 * 60 * 1000 };
    const student = await post('/v1/students', { displayName: localProfile.name });
    const enrollment = await post('/v1/source-enrollments', { cloudStudentId: student.id });
    const enrolled = await source.enrollSource({ serverUrl: base, enrollmentCode: enrollment.enrollmentCode, localStudentId: 'local-source', ...authorization });
    assert.equal(enrolled.cloudStudentId, student.id);
    const sourceGrants = app.service.listV2Grants(ADMIN, student.id);
    assert.deepEqual(sourceGrants.find(item => item.scope === 'student_profile.write').fields, DEFAULT_PROFILE_FIELDS);
    assert.deepEqual(sourceGrants.filter(item => item.scope === 'material.write').map(item => item.category).sort(), [...DEFAULT_MATERIAL_CATEGORIES].sort());
    assert.equal(sourceGrants.some(item => item.scope.startsWith('health_record.')), false);
    const narrowed = await source.setUploadScope('local-source', {
      profileFields: ['displayName', 'phone'], materialCategories: ['topic_suggestion'],
      ...authorization,
    });
    assert.deepEqual(narrowed.profileFields, ['displayName', 'phone']);
    assert.deepEqual(narrowed.materialCategories, ['topic_suggestion']);
    const activeSourceGrants = app.service.listV2Grants(ADMIN, student.id).filter(item => item.deviceId === app.service.db
      .prepare("SELECT id FROM devices WHERE kind='source' AND id<>'admin_local'").get().id && !item.revokedAt);
    assert.deepEqual(activeSourceGrants.find(item => item.scope === 'student_profile.write').fields, ['displayName', 'phone']);
    assert.deepEqual(activeSourceGrants.filter(item => item.scope === 'material.write').map(item => item.category), ['topic_suggestion']);
    assert.equal(activeSourceGrants.some(item => item.scope.startsWith('health_record.')), false);

    const pairing = await receiver.createPairing(base);
    await source.approvePairing(pairing.pairingCode, ['local-source']);
    const first = await receiver.listCloudStudents();
    assert.equal(first[0].localBinding.localStudentId, 'local-created-once');
    assert.equal(createCalls, 1);
    await receiver.listCloudStudents();
    assert.equal(createCalls, 1, 'unchanged profile revision must reuse the binding');
    const readGrants = app.service.listV2Grants(ADMIN, student.id).filter(item => item.deviceId === pairing.deviceId);
    assert.equal(readGrants.some(item => item.scope === 'student_profile.read'), true);
    assert.deepEqual(readGrants.find(item => item.scope === 'student_profile.read' && !item.revokedAt).fields, ['displayName', 'phone']);
    assert.deepEqual(readGrants.filter(item => item.scope === 'material.read' && !item.revokedAt).map(item => item.category), ['topic_suggestion']);
    assert.equal(readGrants.some(item => item.scope.startsWith('health_record.')), false);
    const material = { category: 'topic_suggestion', materialId: 'topic:synthetic:001', idempotencyKey: 'topic:synthetic:001:v1',
      displayName: '合成选题建议.md', contentType: 'text/markdown', content: '# 合成选题建议\n\n仅用于协议测试。\n' };
    const uploaded = await source.uploadCloudMaterial('local-source', material);
    assert.match(uploaded.revisionId, /^material_rev_[a-f0-9]{48}$/);
    const duplicate = await source.uploadCloudMaterial('local-source', material);
    assert.equal(duplicate.duplicate, true);
    const listed = await receiver.listCloudMaterials(student.id, { category: 'topic_suggestion' });
    assert.equal(listed.materials.length, 1);
    const downloaded = await receiver.downloadCloudMaterial(student.id, uploaded.revisionId);
    assert.equal(downloaded.content, material.content);
    assert.equal(fs.readFileSync(downloaded.path, 'utf8'), material.content);
    assert.equal(app.service.db.prepare('SELECT COUNT(*) AS count FROM device_student_bindings WHERE device_id=? AND student_id=?')
      .get(pairing.deviceId, student.id).count, 1);
    assert.equal(app.service.db.prepare('SELECT COUNT(*) AS count FROM transfer_receipts WHERE device_id=? AND student_id=?')
      .get(pairing.deviceId, student.id).count, 1);
  } finally {
    source.close(); receiver.close(); await app.close(); fs.rmSync(root, { recursive: true, force: true });
  }
});

test('upload scope selection persists locally across restart without upgrading a legacy grant', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-upload-scope-local-'));
  const app = createHttpServer({ dataDir: path.join(root, 'service'), adminToken: ADMIN, allowLegacyTestCredentials: true });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const reportDir = path.join(root, 'reports'); fs.mkdirSync(reportDir);
  const runtimeDir = path.join(root, 'source');
  const options = { dataDir: runtimeDir, protect: value => value, unprotect: value => value,
    resolveReportDir: id => id === 'legacy-local' ? reportDir : '' };
  const source = createCloudReportRuntime(options);
  let restored;
  async function post(route, body) {
    const response = await fetch(base + route, { method: 'POST', headers: { authorization: `Bearer ${ADMIN}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal(response.status < 300, true, `${route}: ${response.status}`);
    return response.json();
  }
  try {
    await source.load();
    const student = await post('/v1/students', { displayName: '旧许可合成学生' });
    const enrollment = await post('/v1/source-enrollments', { cloudStudentId: student.id });
    await source.enrollSource({ serverUrl: base, enrollmentCode: enrollment.enrollmentCode, localStudentId: 'legacy-local' });
    assert.equal(app.service.listV2Grants(ADMIN, student.id).length, 0);
    const saved = await source.setUploadScope('legacy-local', {
      profileFields: ['displayName', 'phone'], materialCategories: ['learning_material'],
    });
    assert.equal(saved.uploadScopePersistence, 'local_requires_upgrade');
    assert.deepEqual(saved.savedUploadScope, { profileFields: ['displayName', 'phone'], materialCategories: ['learning_material'] });
    assert.equal(app.service.listV2Grants(ADMIN, student.id).length, 0, 'saving a local choice must not upgrade the server grant');
    source.close();
    restored = createCloudReportRuntime(options); await restored.load();
    assert.deepEqual(restored.status('legacy-local').savedUploadScope, saved.savedUploadScope);
  } finally {
    source.close(); restored?.close(); await app.close(); fs.rmSync(root, { recursive: true, force: true });
  }
});

test('health grants require explicit object scope and are not inferred from profile or document access', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-v2-health-'));
  const service = require('../cloud-report-service/service.cjs').createService({ dataDir: root, adminToken: ADMIN, allowLegacyTestCredentials: true });
  try {
    const student = service.createStudent(ADMIN, '合成学生乙');
    const viewer = service.createPairing('', require('node:crypto').generateKeyPairSync('ec', { namedCurve: 'prime256v1',
      publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } }).publicKey);
    assert.throws(() => service.issueV2Grant(ADMIN, { deviceId: viewer.deviceId, cloudStudentId: student.id,
      scope: 'health_record.read', objectScope: [] }), /必须明确指定资料范围/);
    const issued = service.issueV2Grant(ADMIN, { deviceId: viewer.deviceId, cloudStudentId: student.id,
      scope: 'health_record.read', objectScope: ['health_record_001'] });
    assert.deepEqual(issued.objectScope, ['health_record_001']);
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('health records require independent upload and read object scopes end to end', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-v2-health-record-'));
  const service = require('../cloud-report-service/service.cjs').createService({ dataDir: root, adminToken: ADMIN, allowLegacyTestCredentials: true });
  try {
    const key = require('node:crypto').generateKeyPairSync('ec', { namedCurve: 'prime256v1',
      publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } }).publicKey;
    const student = service.createStudent(ADMIN, '合成健康资料学生');
    const source = service.registerSource(ADMIN, key); service.allowWrite(ADMIN, source.deviceId, student.id);
    const viewer = service.createPairing('', key);
    service.setOwnHealthScope(source.deviceToken, { cloudStudentId: student.id, objectScope: ['health:record:001'] });
    service.issueV2Grant(ADMIN, { deviceId: viewer.deviceId, cloudStudentId: student.id,
      scope: 'health_record.read', objectScope: ['health:record:001'] });
    assert.throws(() => service.prepareHealthRecord(source.deviceToken, student.id, { healthRecordId: 'health:record:002',
      idempotencyKey: 'health:record:002:v1', displayName: '未授权.md', contentType: 'text/markdown' }), /单独授权范围/);
    const prepared = service.prepareHealthRecord(source.deviceToken, student.id, { healthRecordId: 'health:record:001',
      idempotencyKey: 'health:record:001:v1', displayName: '健康资料.md', contentType: 'text/markdown' });
    const bytes = Buffer.from('# 合成健康资料\n'); fs.writeFileSync(prepared.tempPath, bytes);
    const sha = require('node:crypto').createHash('sha256').update(bytes).digest('hex');
    const uploaded = prepared.commit({ sha, size: bytes.length, head: bytes.subarray(0, 16) });
    assert.match(uploaded.revisionId, /^health_rev_[a-f0-9]{48}$/);
    assert.equal(service.listHealthRecords(viewer.deviceToken, student.id).records.length, 1);
    assert.equal(service.getHealthRecord(viewer.deviceToken, uploaded.revisionId).content.toString('utf8'), bytes.toString('utf8'));
    service.revokeV2Grant(ADMIN, { deviceId: viewer.deviceId, cloudStudentId: student.id, scope: 'health_record.read' });
    assert.throws(() => service.getHealthRecord(viewer.deviceToken, uploaded.revisionId), /单独的健康资料许可/);
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('legacy report write permission cannot self-upgrade into v2 profile or material scope', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-v2-legacy-scope-'));
  const service = require('../cloud-report-service/service.cjs').createService({ dataDir: root, adminToken: ADMIN, allowLegacyTestCredentials: true });
  try {
    const student = service.createStudent(ADMIN, '合成旧版学生');
    const source = service.registerSource(ADMIN, require('node:crypto').generateKeyPairSync('ec', { namedCurve: 'prime256v1',
      publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } }).publicKey);
    service.allowWrite(ADMIN, source.deviceId, student.id);
    assert.throws(() => service.setOwnUploadScope(source.deviceToken, { cloudStudentId: student.id,
      profileFields: DEFAULT_PROFILE_FIELDS, materialCategories: DEFAULT_MATERIAL_CATEGORIES }), /旧版上传许可不能直接扩大/);
    assert.equal(service.listV2Grants(ADMIN, student.id).length, 0);
  } finally { service.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('career report requires its own opted-in category and live expert authorization', async t => {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'career-cloud-scope-'));
  const app=createHttpServer({dataDir:path.join(root,'service'),adminToken:ADMIN,allowLegacyTestCredentials:true});
  await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+app.server.address().port;
  const localStudentId='local-career-student';
  const devices=['source','viewer'].map(name=>createCloudReportRuntime({dataDir:path.join(root,name),
    protect:value=>value,unprotect:value=>value,resolveReportDir:()=>root,resolveStudentProfile:()=>({name:'合成学生',displayName:'合成学生'})}));
  const [source,viewer]=devices;
  t.after(async()=>{for(const device of devices)await device.close();await new Promise(resolve=>app.server.close(resolve));await app.service.close();fs.rmSync(root,{recursive:true,force:true});});
  async function post(route,body){
    const res=await fetch(base+route,{method:'POST',headers:{authorization:'Bearer '+ADMIN,'content-type':'application/json'},body:JSON.stringify(body)});
    assert.ok(res.ok,route+' '+res.status);return res.json();
  }
  const student=await post('/v1/students',{displayName:'合成学生'});
  const reg=await post('/v1/source-enrollments',{cloudStudentId:student.id});
  const auth={authorizationPurpose:'expert_interpretation',authorizationExpiresAt:Date.now()+86400000};
  await source.load();await viewer.load();
  await source.enrollSource({serverUrl:base,enrollmentCode:reg.enrollmentCode,localStudentId,...auth});
  const material={category:'academic_navigation_report',materialId:'career-report:sample-001',idempotencyKey:'career-report:sample-001',displayName:'诊断报告.md',contentType:'text/markdown',content:'# 合成导航报告'};
  await assert.rejects(()=>source.uploadCloudMaterial(localStudentId,material),/未授权上传/);
  await source.setUploadScope(localStudentId,{...auth,materialCategories:['learning_report','academic_navigation_report']});
  let pair=await viewer.createPairing(base);
  await source.approvePairing(pair.pairingCode,[localStudentId],{materialCategories:['learning_report']});
  const uploaded=await source.uploadCloudMaterial(localStudentId,material);
  assert.equal((await source.uploadCloudMaterial(localStudentId,material)).duplicate,true);
  await assert.rejects(()=>viewer.downloadCloudMaterial(student.id,uploaded.revisionId),/HTTP 403/);
  pair=await viewer.createPairing(base);
  await source.approvePairing(pair.pairingCode,[localStudentId],{materialCategories:['academic_navigation_report']});
  assert.equal((await viewer.downloadCloudMaterial(student.id,uploaded.revisionId)).content,material.content);
  await source.setUploadScope(localStudentId,{...auth,materialCategories:['learning_report']});
  await assert.rejects(()=>viewer.downloadCloudMaterial(student.id,uploaded.revisionId),/HTTP 403/);
});

for(const purpose of ['document_sync','expert_interpretation'])test('new report categories are opt-in and revocation invalidates cached reads: '+purpose,async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'new-report-categories-'));
 const app=createHttpServer({dataDir:path.join(root,'service'),adminToken:ADMIN,allowLegacyTestCredentials:true});
 await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+app.server.address().port;
 const localStudentId='local-stage-student';const devices=['source','viewer'].map(name=>createCloudReportRuntime({dataDir:path.join(root,name),protect:v=>v,unprotect:v=>v,resolveReportDir:()=>root,resolveStudentProfile:()=>({displayName:'Synthetic student'})}));
 const [source,viewer]=devices;t.after(async()=>{for(const device of devices)await device.close();await new Promise(resolve=>app.server.close(resolve));await app.service.close();fs.rmSync(root,{recursive:true,force:true});});
 async function post(route,body){const response=await fetch(base+route,{method:'POST',headers:{authorization:'Bearer '+ADMIN,'content-type':'application/json'},body:JSON.stringify(body)});assert.ok(response.ok,route);return response.json();}
 const student=await post('/v1/students',{displayName:'Synthetic student'});const reg=await post('/v1/source-enrollments',{cloudStudentId:student.id});
 const auth={authorizationPurpose:purpose,authorizationExpiresAt:Date.now()+86400000};await source.load();await viewer.load();
 await source.enrollSource({serverUrl:base,enrollmentCode:reg.enrollmentCode,localStudentId,...auth});
 for(const category of ['planning_overview','preschool_stage_report']){
   const material={category,materialId:category+':version-001',idempotencyKey:category+':version-001',displayName:category+'.md',contentType:'text/markdown',content:'# Synthetic frozen report'};
   await assert.rejects(()=>source.uploadCloudMaterial(localStudentId,material),/未授权上传/);
   await source.setUploadScope(localStudentId,{...auth,materialCategories:['learning_report',category]});
   const pair=await viewer.createPairing(base);await source.approvePairing(pair.pairingCode,[localStudentId],{materialCategories:[category]});
   const uploaded=await source.uploadCloudMaterial(localStudentId,material);assert.equal((await source.uploadCloudMaterial(localStudentId,material)).duplicate,true);
   assert.equal((await viewer.downloadCloudMaterial(student.id,uploaded.revisionId)).content,material.content);
   await source.setUploadScope(localStudentId,{...auth,materialCategories:['learning_report']});
   await assert.rejects(()=>viewer.downloadCloudMaterial(student.id,uploaded.revisionId),/HTTP 403/);
 }
});
