'use strict';
// The frozen Electron envelope can also contain acceptance screenshots and logs.
// Only runtime files belong in a distributable application or installer payload.
function isWindowsRuntimeMember(relative) {
  const name = String(relative).replaceAll('\\', '/');
  if (!name || name === 'locales' || name === 'resources' || name.startsWith('locales/') || name.startsWith('resources/')) return true;
  if (name.includes('/')) return false;
  return name === 'AI Education Manager Console.exe'
    || /\.(dll|pak|bin|dat)$/i.test(name)
    || ['LICENSE.electron.txt', 'LICENSES.chromium.html', 'vk_swiftshader_icd.json'].includes(name);
}
module.exports = { isWindowsRuntimeMember };
