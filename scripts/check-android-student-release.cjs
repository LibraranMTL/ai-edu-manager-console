const fs = require('node:fs');
const cp = require('node:child_process');
const read = file => fs.readFileSync(file, 'utf8');
const release = JSON.parse(read('release/android-student-release.json'));
const fail = message => { throw new Error(message); };
const candidatePath = 'android-tablet-terminal/candidate.json';
const candidate = fs.existsSync(candidatePath) ? JSON.parse(read(candidatePath)) : null;
const sourceVersion = candidate && candidate.status === 'candidate'
  ? {versionName: candidate.name, versionCode: candidate.code} : release;
if (candidate && candidate.status === 'candidate') {
  if (candidate.previousPublishedName !== release.versionName || candidate.previousPublishedCode !== release.versionCode) fail('Candidate baseline differs from the published release');
  if (!Number.isInteger(candidate.code) || candidate.code <= release.versionCode || candidate.code <= candidate.highestObservedDeviceCode) fail('Candidate must advance beyond both stable and the observed device');
  if (!candidate.tag || !candidate.name) fail('Candidate version and artifact tag are required');
}
if (!Number.isInteger(release.versionCode) || release.versionCode < 103) fail('Android student version code cannot fall below 103');
const url = `https://www.greatbg.com/download/${release.filename}`;
for (const file of ['release/edu-manager-version.json', 'release/windows/edu-manager-version.json', 'release/网站文件/edu-manager-version.json']) {
  const m = JSON.parse(read(file));
  for (const [key, value] of Object.entries({versionCode: release.versionCode, versionName: release.versionName, tabletTerminalVersionCode: release.versionCode, tabletTerminalVersionName: release.versionName, tabletTerminalApkUrl: url, terminalApkUrl: url, apkUrl: url, tabletTerminalSha256: release.sha256})) {
    if (m[key] !== value) fail(`${file}: ${key} differs from Android student release`);
  }
}
for (const [file, value] of [
  ['release/网站文件/download.html', `Android v${release.versionName}`],
  ['release/网站文件/download.html', `../download/${release.filename}`],
  ['android-tablet-terminal/AndroidManifest.xml', `android:versionCode="${sourceVersion.versionCode}"`],
  ['android-tablet-terminal/AndroidManifest.xml', `android:versionName="${sourceVersion.versionName}"`],
  ['android-tablet-terminal/src/com/qxmatrix/eduterminal/MainActivity.java', `static final String VERSION_NAME = "${sourceVersion.versionName}";`],
  ['android-tablet-terminal/src/com/qxmatrix/eduterminal/MainActivity.java', `static final int VERSION_CODE = ${sourceVersion.versionCode};`],
  ['android-tablet-terminal/build.ps1', `$versionName = '${sourceVersion.versionName}'`],
]) if (!read(file).includes(value)) fail(`${file}: missing ${value}`);
const base = process.env.RELEASE_BASE_REF;
if (base) {
  const previous = JSON.parse(cp.execFileSync('git', ['show', `${base}:release/android-student-release.json`], {encoding:'utf8'}));
  if (release.versionCode < previous.versionCode) fail('Android student release version rollback');
  if (release.versionCode === previous.versionCode && JSON.stringify(release) !== JSON.stringify(previous)) fail('Android student release was changed without a version increment');
  const previousManifest = JSON.parse(cp.execFileSync('git', ['show', `${base}:release/edu-manager-version.json`], {encoding:'utf8'}));
  const manifest = JSON.parse(read('release/edu-manager-version.json'));
  for (const key of ['windowsVersionCode', 'windowsTerminalVersionCode', 'tabletTerminalVersionCode', 'teacherTerminalVersionCode', 'standaloneVersionCode']) {
    if (!Number.isInteger(manifest[key]) || manifest[key] < previousManifest[key]) fail(`${key} release version rollback`);
  }
}
console.log(`Android student release ${release.versionName} (${release.versionCode}) is consistent${sourceVersion !== release ? `; separate candidate ${sourceVersion.versionName} (${sourceVersion.versionCode})` : ''}`);
