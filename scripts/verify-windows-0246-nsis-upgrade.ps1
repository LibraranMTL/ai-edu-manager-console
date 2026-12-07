param(
  [Parameter(Mandatory=$true)][string]$OldInstaller,
  [Parameter(Mandatory=$true)][string]$NewInstaller,
  [Parameter(Mandatory=$true)][string]$AcceptanceRoot
)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath($AcceptanceRoot)
$install = Join-Path $root 'nsis-test-install'
$backup = Join-Path $root 'nsis-test-backup'
$registryKey = 'HKCU\Software\517274b8-854c-59f9-8b88-3c005a697edf'
$uninstallKey = 'HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\517274b8-854c-59f9-8b88-3c005a697edf'
$installedKey = 'HKCU:\Software\517274b8-854c-59f9-8b88-3c005a697edf'
$installedUninstallKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\517274b8-854c-59f9-8b88-3c005a697edf'
$processes = @(Get-Process -Name 'AI Education Manager Console' -ErrorAction SilentlyContinue)
if ($processes.Count -gt 0) { throw "The live host is running; NSIS would close it. Exit from the tray first." }
if (-not (Test-Path -LiteralPath $OldInstaller) -or -not (Test-Path -LiteralPath $NewInstaller)) { throw 'Installer missing' }
if ((Test-Path -LiteralPath $install) -or (Test-Path -LiteralPath $backup)) { throw 'Use a fresh acceptance root for the NSIS test' }
$currentInstall = (Get-ItemProperty -LiteralPath $installedKey).InstallLocation
$currentInstall = [IO.Path]::GetFullPath($currentInstall)
$expectedCurrent = [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'Programs\AI Education Manager Console'))
if ($currentInstall -ne $expectedCurrent) { throw 'Unexpected existing installation path' }
$currentAsar = Join-Path $currentInstall 'resources\app.asar'
$currentHash = (Get-FileHash -LiteralPath $currentAsar -Algorithm SHA256).Hash.ToLower()
$newHash = 'db2931deaf87f6231d12cf1c36f9837275e1ec6f41c9cb84b355b4def93e47c1'
$shortcuts = @(
  (Join-Path $env:USERPROFILE 'Desktop\AI Education Manager.lnk'),
  (Join-Path $env:USERPROFILE 'Desktop\AI教育管家 Windows主机版.lnk'),
  (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\AI Education Manager.lnk'),
  (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\AI教育管家 Windows主机版.lnk')
)
$shortcutCopies = @{}
foreach ($file in $shortcuts) { if (Test-Path -LiteralPath $file) { $shortcutCopies[$file] = [IO.File]::ReadAllBytes($file) } }
New-Item -ItemType Directory -Path $backup | Out-Null
& reg.exe export $registryKey (Join-Path $backup 'app.reg') /y | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not back up install registry' }
& reg.exe export $uninstallKey (Join-Path $backup 'uninstall.reg') /y | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not back up uninstall registry' }
$oldHash = (Get-FileHash -LiteralPath $OldInstaller -Algorithm SHA256).Hash.ToLower()
$newInstallerHash = (Get-FileHash -LiteralPath $NewInstaller -Algorithm SHA256).Hash.ToLower()
$report = @{schema='edu.windows.0246.installer-test.v1'; installerSha256=$newInstallerHash; oldInstallerSha256=$oldHash; runtimeAsarSha256=$newHash; installed=$false; upgraded=$false; existingInstallationPreserved=$false; oldVersion=''; newVersion=''; testInstall=$install; originalInstall=$currentInstall; originalAsarSha256=$currentHash; cleanup='pending'}
$restoreRequired = $false
try {
  & reg.exe delete $registryKey /f | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Could not isolate install registry' }
  $restoreRequired = $true
  & reg.exe delete $uninstallKey /f | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Could not isolate uninstall registry' }
  $old = Start-Process -FilePath $OldInstaller -ArgumentList @('/S', "/D=$install") -Wait -PassThru -WindowStyle Hidden
  if ($old.ExitCode -ne 0) { throw "Old installer exit code $($old.ExitCode)" }
  if ((Get-ItemProperty -LiteralPath $installedKey).InstallLocation -ne $install) { throw 'Old installer did not honor isolated /D path' }
  $report.oldVersion = (Get-ItemProperty -LiteralPath $installedUninstallKey).DisplayVersion
  if ($report.oldVersion -ne '0.24.5') { throw 'Old installed version is not 0.24.5' }
  $new = Start-Process -FilePath $NewInstaller -ArgumentList @('/S', "/D=$install") -Wait -PassThru -WindowStyle Hidden
  if ($new.ExitCode -ne 0) { throw "New installer exit code $($new.ExitCode)" }
  if ((Get-ItemProperty -LiteralPath $installedKey).InstallLocation -ne $install) { throw 'New installer left isolated /D path' }
  $report.newVersion = (Get-ItemProperty -LiteralPath $installedUninstallKey).DisplayVersion
  if ($report.newVersion -ne '0.24.6') { throw 'New installed version is not 0.24.6' }
  if ((Get-FileHash -LiteralPath (Join-Path $install 'resources\app.asar') -Algorithm SHA256).Hash.ToLower() -ne $newHash) { throw 'Installed ASAR differs from accepted runtime' }
  $report.installed = $true
  $report.upgraded = $true
}
finally {
  if ($restoreRequired) {
    $testUninstaller = Join-Path $install 'Uninstall AI Education Manager Console.exe'
    if (Test-Path -LiteralPath $testUninstaller) {
      $uninstall = Start-Process -FilePath $testUninstaller -ArgumentList @('/currentuser','/S') -Wait -PassThru -WindowStyle Hidden
      $report.uninstallExitCode = $uninstall.ExitCode
    }
    & reg.exe delete $registryKey /f 2>$null | Out-Null
    & reg.exe delete $uninstallKey /f 2>$null | Out-Null
    & reg.exe import (Join-Path $backup 'app.reg') | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Could not restore install registry' }
    & reg.exe import (Join-Path $backup 'uninstall.reg') | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Could not restore uninstall registry' }
    foreach ($file in $shortcuts) {
      if ($shortcutCopies.ContainsKey($file)) { [IO.File]::WriteAllBytes($file, $shortcutCopies[$file]) }
      elseif (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force }
    }
    $report.cleanup = 'registry-and-shortcuts-restored'
  }
  $report.existingInstallationPreserved = (Get-FileHash -LiteralPath $currentAsar -Algorithm SHA256).Hash.ToLower() -eq $currentHash
  $report | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $root 'installer-test.json') -Encoding utf8
}
if (-not $report.installed -or -not $report.upgraded -or -not $report.existingInstallationPreserved) { throw 'NSIS upgrade validation failed' }
Write-Output "NSIS upgrade verified: 0.24.5 -> 0.24.6 in $install; existing install preserved"
