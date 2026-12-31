const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { validateWindowsVersion } = require('./version-policy.cjs');
const { compileLifecycleHook } = require('./compile-lifecycle-hook.cjs');
const { resolvePnpmVirtualStore } = require('./pnpm-virtual-store.cjs');
const { createSourceControlAudit } = require('./source-control-audit.cjs');

const repoRoot = path.resolve(__dirname, '..');
const terminalVersion = JSON.parse(fs.readFileSync(path.join(repoRoot, 'windows-terminal-version.json'), 'utf8'));
const version = String(terminalVersion.versionName);
validateWindowsVersion(version);
const candidateTag = String(process.env.EDU_WINDOWS_CANDIDATE_TAG || '').trim().replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
const unpackedOnly = process.env.EDU_WINDOWS_TERMINAL_UNPACKED_ONLY === '1';
if (unpackedOnly && !candidateTag) throw Error('Unpacked-only builds require an isolated candidate tag.');
const candidateUiLocale = process.env.EDU_WINDOWS_TERMINAL_UI_LOCALE === 'en' ? 'en' : 'zh-CN';
if (candidateUiLocale === 'en' && !candidateTag) throw Error('An English-default candidate requires a candidate tag; existing installations retain their saved UI language.');
const artifactBase = `AI-edu-manager-student-terminal-Windows-${version}${candidateTag && candidateTag !== version ? `-${candidateTag}` : ''}`;
const installerName = `${artifactBase}-Setup.exe`;
const learningModeFiles = [
  'electron/learning-mode.cjs',
  'electron/learning-mode-mcp.cjs',
  'electron/learning-mode-rules.cjs',
  'electron/learning-mode-windows.cjs',
  'electron/learning-mode-worker.cjs',
  'electron/learning-mode-processes.ps1',
  'electron/learning-mode-native-host.cs',
  'electron/learning-mode-folder-assist.cs',
  'electron/learning-mode-ui.html',
  'electron/learning-mode-ui.js',
  'electron/learning-mode-ui-preload.cjs',
  'electron/learning-mode-browser-setup.html',
  'electron/learning-mode-browser-setup.js',
  'electron/learning-mode-extension/manifest.json',
  'electron/learning-mode-extension/background.js',
  'electron/learning-mode-extension/blocked.html',
  'electron/learning-mode-extension/popup.html',
  'electron/learning-mode-extension/popup.js',
  'electron/structured-generation.cjs',
];
const artifactName = `${artifactBase}.exe`;
const stageBase = process.env.EDU_WINDOWS_TERMINAL_STAGE_BASE
  ? path.resolve(process.env.EDU_WINDOWS_TERMINAL_STAGE_BASE)
  : path.resolve(process.env.LOCALAPPDATA || os.tmpdir(), 'AI-Education-Manager', 'terminal-release-stage');
const stageRoot = path.resolve(stageBase, candidateTag ? `${version}-${candidateTag}` : version);
const stageOutput = path.join(stageRoot, 'out');
const candidateOutputDirectory = String(process.env.EDU_WINDOWS_TERMINAL_CANDIDATE_OUTPUT_DIR || '').trim();
const defaultReleaseDir = candidateTag
  ? path.join(repoRoot, 'release', 'windows-terminal', 'candidates', candidateTag)
  : path.join(repoRoot, 'release', 'windows-terminal');
const releaseDir = candidateOutputDirectory ? path.resolve(candidateOutputDirectory)
  : process.env.EDU_WINDOWS_TERMINAL_RELEASE_OUTPUT_DIR ? path.resolve(process.env.EDU_WINDOWS_TERMINAL_RELEASE_OUTPUT_DIR)
  : defaultReleaseDir;
const electronLanguages = ['zh-CN', 'en-US'];
// Keep the student terminal bounded and without runtime node_modules.
// The learning workbench uses a 64 KiB allowance and the local MCP installer
// with its bundled TOML parser uses a further 32 KiB.
const terminalAsarBudgetBytes = 5 * 1024 * 1024 + 96 * 1024;

function assertInside(target, parent) {
  const resolvedTarget = path.resolve(target);
  const resolvedParent = path.resolve(parent);
  if (resolvedTarget !== resolvedParent && !resolvedTarget.startsWith(`${resolvedParent}${path.sep}`)) {
    throw new Error(`Terminal stage escaped its expected directory: ${resolvedTarget}`);
  }
}

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: repoRoot,
    env: process.env,
    encoding: 'utf8',
    stdio: 'inherit',
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} exited with code ${result.status}`);
}

function resolvePackageBin(packageName, binName = packageName) {
  const manifestPath = require.resolve(`${packageName}/package.json`);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const relativeBin = typeof manifest.bin === 'string' ? manifest.bin : manifest.bin?.[binName];
  if (!relativeBin) throw new Error(`Unable to resolve ${binName} from ${packageName}.`);
  return path.resolve(path.dirname(manifestPath), relativeBin);
}

function runPackageBin(packageName, binName, args) {
  run(process.execPath, [resolvePackageBin(packageName, binName), ...args]);
}

function copyFile(relativePath) {
  const source = path.join(repoRoot, relativePath);
  const destination = path.join(stageRoot, relativePath);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(source, destination);
}

function auditStagedRelativeDependencies(stageDirectory) {
  const electronRoot = path.join(stageDirectory, 'electron');
  const extensions = ['', '.cjs', '.js', '.mjs', '.json', '.node'];
  const importPattern = /\brequire\s*\(\s*(['"])(\.\.?\/[^'"]+)\1\s*\)|\bimport\s*\(\s*(['"])(\.\.?\/[^'"]+)\3\s*\)|\bfrom\s+(['"])(\.\.?\/[^'"]+)\5/g;
  const missing = [];
  let filesScanned = 0;
  let relativeImports = 0;

  function walk(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const filePath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(filePath);
        continue;
      }
      if (!/\.(?:cjs|js|mjs)$/.test(entry.name)) continue;
      filesScanned += 1;
      const source = fs.readFileSync(filePath, 'utf8');
      for (const match of source.matchAll(importPattern)) {
        const specifier = match[2] || match[4] || match[6];
        const target = path.resolve(path.dirname(filePath), specifier);
        const candidates = extensions.map((extension) => `${target}${extension}`);
        for (const indexFile of ['index.cjs', 'index.js', 'index.mjs', 'index.json']) {
          candidates.push(path.join(target, indexFile));
        }
        relativeImports += 1;
        if (!candidates.some((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile())) {
          missing.push(`${path.relative(stageDirectory, filePath)} -> ${specifier}`);
        }
      }
    }
  }

  walk(electronRoot);
  if (missing.length) {
    throw new Error(`Terminal staging has unresolved relative runtime dependencies:\n${missing.map((item) => `- ${item}`).join('\n')}`);
  }
  return { filesScanned, relativeImports };
}

function minifyStagedMainProcess() {
  const esbuild = require('node:module').createRequire(require.resolve('vite/package.json'))('esbuild');
  // Bound the added local UI resources without raising the student ASAR limit.
  for (const file of fs.readdirSync(path.join(stageRoot, 'electron')).filter(name=>/\.(cjs|js)$/.test(name))) {
  const target = path.join(stageRoot, 'electron', file);
  const source = fs.readFileSync(target, 'utf8');
  const transformed = esbuild.transformSync(source, {
    loader: 'js',
    minify: true,
    target: 'node20',
    legalComments: 'none',
  });
  fs.writeFileSync(target, transformed.code, 'utf8');
  }
}

function locateAsarModule() {
  const pnpmRoot = resolvePnpmVirtualStore(repoRoot);
  const packageDir = fs.readdirSync(pnpmRoot).find((name) => name.startsWith('@electron+asar@'));
  if (!packageDir) throw new Error('Unable to locate @electron/asar in the pnpm store.');
  return require(path.join(pnpmRoot, packageDir, 'node_modules', '@electron', 'asar'));
}

function sha256(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex').toUpperCase();
}

const publishCleanupWait = new Int32Array(new SharedArrayBuffer(4));

function removeTemporaryPublishFile(temporary) {
  let lastError = null;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
      if (!fs.existsSync(temporary)) return;
    } catch (error) {
      lastError = error;
    }
    Atomics.wait(publishCleanupWait, 0, 0, 200);
  }
  throw new Error(`Unable to remove temporary terminal release artifact: ${temporary}${lastError ? ` (${lastError.message})` : ''}`);
}

function publishFile(source, destination) {
  const temporary = `${destination}.new`;
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  removeTemporaryPublishFile(temporary);
  try {
    fs.copyFileSync(source, temporary);
    if (sha256(source) !== sha256(temporary)) throw new Error('Terminal artifact copy verification failed.');
    fs.copyFileSync(temporary, destination);
  } finally {
    removeTemporaryPublishFile(temporary);
  }
}

function writeRuntimePackage() {
  const electronVersion = JSON.parse(fs.readFileSync(require.resolve('electron/package.json'), 'utf8')).version;
  const runtimePackage = {
    name: 'edu-manager-student-terminal',
    version,
    // Present only in non-production candidates.  The main process consumes
    // this before acquiring Electron's single-instance lock, isolating each
    // candidate from installed and earlier candidate user-data directories.
    ...(candidateTag ? { eduCandidateTag: candidateTag } : {}),
    ...(candidateTag ? { eduCandidateUiLocale: candidateUiLocale } : {}),
    private: true,
    description: 'AI Education Manager Windows student terminal',
    author: 'Robogala',
    main: 'electron/terminal-main.cjs',
    build: {
      appId: 'com.qxmatrix.edumanager.studentterminal',
      productName: 'AI Education Student Terminal',
      electronVersion,
      compression: 'normal',
      electronLanguages,
      directories: { output: 'out' },
      files: ['dist-terminal/**/*', 'electron/**/*', 'shared/host-ui-localization.cjs', 'shared/terminal-ui-en.json', 'shared/desktop-connector-tools.json', 'public/course-catalog/trusted-course-issuers.json', 'package.json'],
      asarUnpack: [...learningModeFiles, 'electron/agent-lifecycle-hook.exe', 'electron/agent-lifecycle-hook.ps1'],
      win: {
        artifactName: `${artifactBase}.\${ext}`,
        icon: 'public/brand/robogala.ico',
        target: ['portable', 'nsis'],
      },
      nsis: { artifactName: installerName, oneClick: false, perMachine: false, allowToChangeInstallationDirectory: true },
    },
  };
  fs.writeFileSync(path.join(stageRoot, 'package.json'), `${JSON.stringify(runtimePackage, null, 2)}\n`, 'utf8');
}

function build() {
  const sourceControl = createSourceControlAudit(repoRoot);
  if (sourceControl.dirty) {
    throw new Error(`Windows student candidate requires a clean source commit; found ${sourceControl.changedPathCount} changed paths.`);
  }
  assertInside(stageRoot, stageBase);
  if (candidateOutputDirectory && !candidateTag) throw new Error('EDU_WINDOWS_TERMINAL_CANDIDATE_OUTPUT_DIR requires EDU_WINDOWS_CANDIDATE_TAG.');
  const releaseArtifactPath = path.join(releaseDir, artifactName);
  if (releaseArtifactPath.length > 240) throw new Error(`Windows student candidate output path is too long (${releaseArtifactPath.length}); set EDU_WINDOWS_TERMINAL_CANDIDATE_OUTPUT_DIR to a short absolute directory.`);
  fs.mkdirSync(stageBase, { recursive: true });
  fs.rmSync(stageRoot, { recursive: true, force: true });
  fs.mkdirSync(stageRoot, { recursive: true });

  process.stdout.write('[windows-terminal-release] build-renderer\n');
  runPackageBin('vite', 'vite', ['build', '--config', path.join(repoRoot, 'vite.terminal.config.ts'), '--outDir', path.join(stageRoot, 'dist-terminal'), '--emptyOutDir']);

  process.stdout.write('[windows-terminal-release] copy-minimal-runtime\n');
  for (const relative of [
    'electron/terminal-main.cjs',
    'electron/ui-locale-shell.cjs',
    'electron/host-ui-native.js',
    'shared/host-ui-localization.cjs',
    'shared/terminal-ui-en.json',
    'shared/desktop-connector-tools.json',
    'electron/terminal-preload.cjs',
    'electron/terminal-companion.html',
    'electron/terminal-companion-preload.cjs',
    'electron/terminal-companion-renderer.js',
    'electron/companion-popover.html',
    'electron/companion-popover-preload.cjs',
    'electron/companion-popover-renderer.js',
    'electron/companion-toolbar.cjs',
    'electron/project-mentor-actions.cjs',
    'electron/terminal-agent-bridge.cjs',
    'electron/terminal-agent-mcp.cjs',
    'electron/terminal-practice-drafts.cjs',
    'electron/practice-card-export.cjs',
    'electron/practice-language-labels.json',
    'electron/practice-print-window.cjs',
    'electron/practice-print-preload.cjs',
    'electron/capture-control-window.cjs',
    'electron/student-agent-lifecycle.cjs',
    'electron/agent-adapter-registry.cjs',
    'electron/capture-protocol.cjs',
    'electron/agent-lifecycle-hook.ps1',
    'electron/agent-lifecycle-hook.cs',
    'electron/terminal-upload.cjs',
    'electron/windows-update-check.cjs',
    'electron/growth-markdown-summary.cjs',
    'electron/pairing-protocol.cjs',
    'electron/lan-discovery.cjs',
    'electron/terminal-lan-pairing.cjs',
    'electron/terminal-connection.cjs',
    'electron/windows-tailscale.cjs',
    'electron/course-browser.cjs',
    'electron/course-catalog.cjs',
    'electron/course-trust-policy.cjs',
    'electron/student-course-trust.cjs',
    'public/course-catalog/trusted-course-issuers.json',
    'public/brand/robogala.ico',
    ...learningModeFiles,
  ]) copyFile(relative);
  fs.mkdirSync(path.join(stageRoot, 'dist-terminal', 'brand'), {recursive:true});
  for (const file of ['robogala-wordmark.png','robogala-wordmark-en.png']) fs.copyFileSync(path.join(repoRoot,'public','brand',file),path.join(stageRoot,'dist-terminal','brand',file));
  minifyStagedMainProcess();
  const esbuild = require('node:module').createRequire(require.resolve('vite/package.json'))('esbuild');
  esbuild.buildSync({
    entryPoints: [path.join(repoRoot, 'electron', 'terminal-agent-install.cjs')],
    outfile: path.join(stageRoot, 'electron', 'terminal-agent-install.cjs'),
    bundle: true, minify: true, platform: 'node', format: 'cjs', target: 'node20', legalComments: 'inline',
  });
  compileLifecycleHook(path.join(stageRoot, 'electron', 'agent-lifecycle-hook.cs'), path.join(stageRoot, 'electron', 'agent-lifecycle-hook.exe'));
  require('./build-practice-runtime.cjs').bundlePracticeRuntime(stageRoot, esbuild, {minify:true});
  const fontAssetAudit=require('./lib/terminal-font-assets.cjs').boundTerminalMathFonts(stageRoot);
  const runtimeDependencyAudit = auditStagedRelativeDependencies(stageRoot);
  writeRuntimePackage();

  process.stdout.write('[windows-terminal-release] package-electron\n');
  const electronBuilderArgs = unpackedOnly ? ['--projectDir', stageRoot, '--win', '--x64', '--dir'] : ['--projectDir', stageRoot, '--win', 'portable', 'nsis', '--x64'];
  const configuredElectronDist = String(process.env.EDU_ELECTRON_DIST || '').trim();
  if (configuredElectronDist) {
    const electronDist = path.resolve(configuredElectronDist);
    if (!fs.existsSync(electronDist) || !fs.statSync(electronDist).isFile()) {
      throw new Error(`EDU_ELECTRON_DIST does not point to a local Electron zip: ${electronDist}`);
    }
    const expectedElectronZip = `electron-v${JSON.parse(fs.readFileSync(require.resolve('electron/package.json'), 'utf8')).version}-win32-x64.zip`;
    if (path.basename(electronDist) !== expectedElectronZip) {
      throw new Error(`EDU_ELECTRON_DIST must reference ${expectedElectronZip}.`);
    }
    electronBuilderArgs.push(`--config.electronDist=${electronDist}`);
  }
  runPackageBin('electron-builder', 'electron-builder', electronBuilderArgs);

  const stagedArtifact = path.join(stageOutput, artifactName);
  const asarPath = path.join(stageOutput, 'win-unpacked', 'resources', 'app.asar');
  if ((!unpackedOnly && !fs.existsSync(stagedArtifact)) || !fs.existsSync(asarPath)) throw new Error('Terminal package did not produce the expected files.');
  const asar = locateAsarModule();
  const asarFiles = asar.listPackage(asarPath);
  const nodeModuleFiles = asarFiles.filter((name) => /^\\node_modules(?:\\|$)/.test(name));
  if (nodeModuleFiles.length) throw new Error(`Terminal package unexpectedly contains node_modules (${nodeModuleFiles.length}).`);
  for (const expected of [
    '\\electron\\terminal-main.cjs',
    '\\electron\\terminal-preload.cjs',
    '\\electron\\terminal-companion.html',
    '\\electron\\terminal-companion-preload.cjs',
    '\\electron\\terminal-companion-renderer.js',
    '\\electron\\companion-popover.html',
    '\\electron\\companion-popover-preload.cjs',
    '\\electron\\companion-popover-renderer.js',
    '\\electron\\companion-toolbar.cjs',
    '\\electron\\project-mentor-actions.cjs',
    '\\electron\\terminal-agent-bridge.cjs',
    '\\electron\\terminal-agent-mcp.cjs',
    '\\electron\\terminal-agent-install.cjs',
    '\\electron\\terminal-practice-drafts.cjs',
    '\\electron\\practice-card-export.cjs',
    '\\electron\\practice-print-window.cjs',
    '\\electron\\practice-print-preload.cjs',
    '\\electron\\practice-rich-text.mjs',
    '\\electron\\capture-control-window.cjs',
    '\\electron\\student-agent-lifecycle.cjs',
    '\\electron\\agent-adapter-registry.cjs',
    '\\electron\\capture-protocol.cjs',
    '\\electron\\agent-lifecycle-hook.ps1',
    '\\electron\\agent-lifecycle-hook.exe',
    '\\electron\\terminal-upload.cjs',
    '\\electron\\windows-update-check.cjs',
    '\\electron\\growth-markdown-summary.cjs',
    '\\electron\\pairing-protocol.cjs',
    '\\electron\\lan-discovery.cjs',
    '\\electron\\terminal-lan-pairing.cjs',
    '\\electron\\terminal-connection.cjs',
    '\\electron\\windows-tailscale.cjs',
    '\\electron\\course-browser.cjs',
    '\\electron\\course-catalog.cjs',
    '\\electron\\course-trust-policy.cjs',
    '\\electron\\student-course-trust.cjs',
    '\\public\\course-catalog\\trusted-course-issuers.json',
    '\\dist-terminal\\terminal.html',
    ...learningModeFiles.map(file => '\\' + file.replaceAll('/', '\\')),
  ]) {
    if (!asarFiles.includes(expected)) throw new Error(`Terminal package is missing ${expected}.`);
  }
  const asarBytes = fs.statSync(asarPath).size;
  // Publication reader adds lazy PDF.js (~1.7 MiB) and bundled offline math fonts.
  // The independently enforced no-node_modules check above remains the dependency boundary.
  if (asarBytes > terminalAsarBudgetBytes) throw new Error(`Terminal app.asar exceeds ${(terminalAsarBudgetBytes / 1024 / 1024).toFixed(4)} MiB: ${asarBytes}`);
  for (const pattern of [/StudentPublishedCards-.*\.js$/, /pdf\.worker.*\.mjs$/, /KaTeX_Main-Regular.*\.woff2$/]) {
    if (!asarFiles.some(name=>pattern.test(name))) throw new Error(`Terminal publication reader asset missing: ${pattern}`);
  }

  for(const file of ['shared/desktop-connector-tools.json','shared/terminal-ui-en.json','shared/host-ui-localization.cjs','electron/ui-locale-shell.cjs','electron/host-ui-native.js','dist-terminal/brand/robogala-wordmark.png','dist-terminal/brand/robogala-wordmark-en.png']) {
    const entry='\\'+file.replaceAll('/','\\');
    if(!asarFiles.includes(entry)) throw Error('Terminal locale asset missing: '+file);
    const expected=fs.readFileSync(path.join(repoRoot,file.startsWith('dist-terminal/brand/')?file.replace('dist-terminal/','public/'):file));
    // JS is minified in staging; immutable catalogues and supplied logos match byte for byte.
    if(!/\.(cjs|js)$/.test(file) && !asar.extractFile(asarPath,file.replaceAll('/',path.sep)).equals(expected))throw Error('Terminal locale asset differs: '+file);
  }
  if(asarFiles.some(file=>/\\host-ui-en\.json$/.test(file)))throw Error('Full host catalogue leaked into the student package.');
  if(unpackedOnly){
    fs.mkdirSync(releaseDir,{recursive:true});
    const runtimeSource=path.join(stageOutput,'win-unpacked'),runtime=path.join(releaseDir,'runtime');
    if(fs.existsSync(runtime))throw Error('Candidate runtime output already exists; use a fresh candidate output directory.');
    fs.cpSync(runtimeSource,runtime,{recursive:true,errorOnExist:true,force:false});
    const runtimeFiles=[];
    function verifyRuntimeCopy(relative=''){
      for(const entry of fs.readdirSync(path.join(runtimeSource,relative),{withFileTypes:true})){
        const name=path.join(relative,entry.name);
        if(entry.isDirectory())verifyRuntimeCopy(name);
        else if(entry.isFile()){
          const expected=sha256(path.join(runtimeSource,name)),actual=sha256(path.join(runtime,name));
          if(expected!==actual)throw Error('Candidate runtime copy differs: '+name);
          runtimeFiles.push({file:name.replaceAll(path.sep,'/'),sha256:actual,bytes:fs.statSync(path.join(runtime,name)).size});
        }else throw Error('Unexpected non-file in candidate runtime: '+name);
      }
    }
    verifyRuntimeCopy();
    const audit={version,candidateTag,candidateUiLocale,unpackedOnly,builtAt:new Date().toISOString(),sourceControl,stagingRoot:stageRoot,runtime,package:{asarPath:path.join(runtime,'resources','app.asar'),asarBytes,asarSha256:sha256(asarPath),asarFiles:asarFiles.length,nodeModuleFiles:nodeModuleFiles.length,budgetBytes:terminalAsarBudgetBytes},runtimeDependencyAudit,fontAssetAudit,runtimeFiles};
    fs.writeFileSync(path.join(releaseDir,'build-audit.json'),JSON.stringify(audit,null,2)+'\n');
    process.stdout.write(JSON.stringify(audit,null,2)+'\n');
    return;
  }

  const releaseArtifact = path.join(releaseDir, artifactName);
  publishFile(stagedArtifact, releaseArtifact);
  const installer = path.join(releaseDir, installerName);
  publishFile(path.join(stageOutput, installerName), installer);
  const zipArtifact=path.join(releaseDir, `${artifactBase}.zip`);
  run('powershell.exe',['-NoProfile','-NonInteractive','-Command',`Compress-Archive -LiteralPath '${releaseArtifact.replaceAll("'","''")}' -DestinationPath '${zipArtifact.replaceAll("'","''")}' -Force`]);
  const audit = {
    version,
    candidateTag,
    builtAt: new Date().toISOString(),
    sourceControl,
    baseline: {
      version: '0.18.10',
      versionCode: 240,
      candidateTag: '',
      exeSha256: 'F6B9133149F65F0B56FADF5E8C1A31CF43127DC7EA006A02955D62FD0CAF56B1',
    },
    publicCourseContract: {
      manifest: 'edu-manager.public-course-manifest.v1',
      projection: 'student-course-projection.v2',
      trustPolicyRevision: 'course-trust-transition-2026-11-06-v1',
    },
    stagingRoot: stageRoot,
    electronLanguages,
    package: { asarBytes, asarFiles: asarFiles.length, nodeModuleFiles: nodeModuleFiles.length },
    runtimeDependencyAudit,
    fontAssetAudit,
    artifact: { path: releaseArtifact, bytes: fs.statSync(releaseArtifact).size, sha256: sha256(releaseArtifact) },
    installer: { path: installer, bytes: fs.statSync(installer).size, sha256: sha256(installer) },
    zip: { path: zipArtifact, bytes: fs.statSync(zipArtifact).size, sha256: sha256(zipArtifact) },
  };
  fs.writeFileSync(path.join(releaseDir, `${artifactName.replace(/\.exe$/, '')}-build-audit.json`), `${JSON.stringify(audit, null, 2)}\n`, 'utf8');
  for (const artifact of [releaseArtifact, zipArtifact]) {
    removeTemporaryPublishFile(`${artifact}.new`);
  }
  process.stdout.write(`[windows-terminal-release] complete\n${JSON.stringify(audit, null, 2)}\n`);
}

try {
  build();
} catch (error) {
  process.stderr.write(`Windows terminal staging build failed: ${error.stack || error.message}\n`);
  process.exitCode = 1;
}
