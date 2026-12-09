'use strict';
const { app } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const ts = require('typescript');

const resources = path.resolve(process.argv[2]);
const asar = path.join(resources, 'app.asar');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-doubao-package-'));
app.setPath('userData', root);
app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const load = name => require(path.join(asar, 'electron', name));
  const { createConnectorStore } = load('external-agent-connector.cjs');
  const { createExternalGateway } = load('external-agent-host.cjs');
  const students = [{ id: 'synthetic-a' }, { id: 'synthetic-b' }];
  const store = createConnectorStore(path.join(root, 'authorization.json'), { students: () => students });
  await store.action('savePolicy', { preset: 'read', revision: 0, confirmed: true });
  const audits = [];
  const source = 'edu://student/synthetic-a/pilot/evidence';
  const gateway = createExternalGateway({
    connectors: store, audit: proof => audits.push(proof),
    invoke: async () => ({ ok: true, freshness: 'local', result: { resources: [{ uri: source, excerpt: '合成验收资料' }] } }),
  });
  const server = http.createServer(async (req, res) => {
    try {
      let raw = '';
      for await (const bytes of req) raw += bytes;
      res.end(JSON.stringify(await gateway(req.headers.authorization?.slice(7), JSON.parse(raw))));
    } catch (error) {
      res.writeHead(403).end(JSON.stringify({ ok: false, code: error.code || 'PROBE_ERROR' }));
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const executable = path.join(resources, '..', 'AI Education Manager Console.exe');
    const context = vm.createContext({
      __dirname: path.join(asar, 'electron'), fs, path, require: load, hostServer: true,
      process: { platform: 'win32', env: { LOCALAPPDATA: root } },
      externalConnectorStore: () => store,
      externalMcpRuntime: () => ({ executable, useElectronNode: true }),
      externalConnectionDirectory: id => path.join(root, 'private', id),
      writeJsonAtomic: load('digest-batch.cjs').writeJsonAtomic,
      getHostServicePort: () => server.address().port,
    });
    const main = ts.createSourceFile('main.cjs', fs.readFileSync(path.join(asar, 'electron/main.cjs'), 'utf8'), ts.ScriptTarget.Latest);
    for (const name of ['doubaoPilotDirectory', 'writeDoubaoPilotBridge', 'doubaoPilotAction']) {
      const declaration = main.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
      assert.ok(declaration, name);
      vm.runInContext(declaration.getText(main), context);
    }
    const consent = { studentId: 'synthetic-a', confirmed: true };
    await context.doubaoPilotAction('createDoubaoConnection', consent);
    await context.doubaoPilotAction('createDoubaoConnection', consent);
    const connections = store.snapshot().connections;
    assert.equal(connections.length, 1);
    const launcher = path.join(context.doubaoPilotDirectory(), 'edu-doubao.cmd');
    const call = async (command, body, expectSuccess = true) => {
      const encoded = body ? Buffer.from(JSON.stringify(body)).toString('base64url') : '';
      const args = ['-NoProfile', '-NonInteractive', '-Command', `& '${launcher.replace(/'/g, "''")}' ${command} ${encoded}; exit $LASTEXITCODE`];
      let stdout;
      try {
        ({ stdout } = await promisify(execFile)('powershell.exe', args, { windowsHide: true, timeout: 25000 }));
        assert.ok(expectSuccess);
      } catch (error) {
        if (expectSuccess || error.code !== 1) throw error;
        stdout = error.stdout;
      }
      return JSON.parse(stdout);
    };
    assert.equal((await call('version')).version, '1.0.0');
    assert.equal((await call('health')).status, 'authorized');
    const session = await call('open', { sessionId: 'synthetic-pilot' });
    const scope = { sessionId: session.sessionId, contextRevision: session.contextRevision, targetStudentId: session.studentId };
    const query = await call('query', { ...scope, question: '合成资料是什么？' });
    assert.deepEqual(query.items, [{ source, excerpt: '合成验收资料' }]);
    assert.equal((await call('query', { ...scope, targetStudentId: 'synthetic-b', question: '合成资料是什么？' }, false)).code, 'STUDENT_SCOPE_DENIED');
    assert.ok(audits.some(proof => proof.operation === 'knowledge.query' && proof.studentId === 'synthetic-a'));
    await context.doubaoPilotAction('revokeDoubao', { connectionId: connections[0].connectionId, confirmed: true });
    assert.equal((await call('health', undefined, false)).code, 'NOT_CONFIGURED');
    const proof = { passed: true, data: 'synthetic', launcher: 'packaged Windows CMD via PowerShell', querySource: source, checks: ['create', 'repair without duplicate', 'version', 'real launcher health', 'scoped query', 'scope denial', 'audit', 'revoke'] };
    if (process.argv[3]) fs.writeFileSync(path.resolve(process.argv[3]), JSON.stringify(proof, null, 2));
    console.log(JSON.stringify(proof));
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
  app.exit(0);
}).catch(error => { console.error(error); app.exit(1); });
