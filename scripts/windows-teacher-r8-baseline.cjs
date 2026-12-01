'use strict';

const path = require('node:path');
const fs = require('node:fs');

function verifyRuntimePatch(source) {
  const substitutions = [
    ['function authContext(request){', 'function authContext(request){const scopedTeacherAuth=windowsTeacherHost?.authContext(request);if(scopedTeacherAuth)return scopedTeacherAuth;'],
    ['const isTeacher=auth.type==="device"&&auth.deviceRole==="teacher";if(auth.type!=="student_session"&&!isTeacher)', 'const isTeacher=auth.type==="device"&&["teacher","windows_teacher"].includes(auth.deviceRole);if(auth.type!=="student_session"&&!isTeacher)'],
    ['const role=request.authContext?.type==="device"&&request.authContext.deviceRole==="teacher"?"teacher":"student";const report=await getProjectOverallReportForReader', 'const role=request.authContext?.type==="device"&&["teacher","windows_teacher"].includes(request.authContext.deviceRole)?"teacher":"student";const report=await getProjectOverallReportForReader'],
    ['label:"打开教育管家",click:showMainWindow}', 'label:"打开教育管家",click:showMainWindow},{label:"Windows 教师设备",click:()=>windowsTeacherHost.open()}'],
  ];
  for (const [anchor, replacement] of substitutions) {
    if (source.split(anchor).length !== 2) throw Error('无法定位唯一 r8 扩展入口：' + anchor);
    source = source.replace(anchor, replacement);
  }
  for (const name of ['readDevices', 'readStudentsIndex', 'invokeAgentCapability', 'handleUploadReceiptQuery',
    'handleMaterialUpload', 'handleProjectMaterialUpload', 'handleArchiveFiles', 'handleArchiveFile',
    'handleProjectArchiveFiles', 'handleProjectArchiveFile', 'handleStudentGrowthSummary',
    'handleTerminalProjectComprehensiveReport', 'handleTerminalKnowledgeGrowth', 'handleTerminalPlanning']) {
    if (!source.includes('function ' + name + '(')) throw Error('r8 接口缺失：' + name);
  }
  return source + '\n' + fs.readFileSync(path.join(__dirname, 'windows-teacher-r8-wiring.txt'), 'utf8');
}

function snapshot(asar, original, candidate) {
  const list = file => asar.listPackage(file).map(name => name.replace(/^[\\/]/, '').split(/[\\/]+/).join('/'))
    .filter(name => !asar.statFile(file, path.normalize(name)).files);
  const before = new Set(list(original));
  const after = new Set(list(candidate));
  const allowedChanged = new Set(['package.json', 'electron/main.cjs', 'electron/preload.cjs', 'dist/index.html']);
  const changed = [];
  for (const name of before) {
    if (!after.has(name)) throw Error('配套封包缺少 r8 文件：' + name);
    if (!asar.extractFile(original, path.normalize(name)).equals(asar.extractFile(candidate, path.normalize(name)))) {
      if (!allowedChanged.has(name)) throw Error('配套封包修改了无关文件：' + name);
      changed.push(name);
    }
  }
  const added = [...after].filter(name => !before.has(name));
  if (added.some(name => !/^electron\/windows-teacher-/.test(name) && !['dist/windows-teacher-connection.js', 'dist/windows-teacher-connection.css', 'dist/windows-teacher-host-ui.js'].includes(name))) throw Error('包含无关封包文件。');
  return { unchangedOriginalFiles: before.size - changed.length, changed, added };
}

module.exports = { verifyRuntimePatch, snapshot };
