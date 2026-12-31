$ErrorActionPreference = 'Stop'

$realScriptRoot = $PSScriptRoot
$realProjectRoot = Split-Path -Parent $realScriptRoot
$candidateTag = [Environment]::GetEnvironmentVariable('EDU_ANDROID_TEACHER_CANDIDATE_TAG','Process')
if ($candidateTag -and $candidateTag -notmatch '^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$') { throw 'Invalid candidate tag' }
$artifactName = "AI-edu-manager-teacher-terminal-0.1.10$(if($candidateTag){'-'+$candidateTag}).apk"

function Assert-LastExitCode {
  param([string]$Step)
  if ($LASTEXITCODE -ne 0) {
    throw "$Step failed with exit code $LASTEXITCODE"
  }
}
$drive = $null
$letters = @('T:', 'U:', 'V:', 'W:', 'X:')
foreach ($candidate in $letters) {
  if (-not (Test-Path -LiteralPath ($candidate + '\'))) {
    $drive = $candidate
    break
  }
}
if (-not $drive) { throw 'No free subst drive letter found for Android build.' }

cmd /c "subst $drive `"$realProjectRoot`""

try {
  $projectRoot = $drive + '\'
  $scriptRoot = Join-Path $projectRoot 'android-teacher-terminal'
  $toolRoot = Join-Path $projectRoot '.android-tools'
  $androidJar = Join-Path $toolRoot 'sdk\platforms\android-34\android.jar'
  $buildTools = Join-Path $toolRoot 'sdk\build-tools\34.0.0'
  $jdkHome = Join-Path $toolRoot 'jdk\jdk-21.0.11+10'
  $jdkBin = Join-Path $jdkHome 'bin'

  $env:JAVA_HOME = $jdkHome
  $env:PATH = "$jdkBin;$env:PATH"

  $aapt = Join-Path $buildTools 'aapt.exe'
  $d8 = Join-Path $buildTools 'd8.bat'
  $zipalign = Join-Path $buildTools 'zipalign.exe'
  $apksigner = Join-Path $buildTools 'apksigner.bat'
  $javac = Join-Path $jdkBin 'javac.exe'
  $jar = Join-Path $jdkBin 'jar.exe'
  $keytool = Join-Path $jdkBin 'keytool.exe'

  $buildDir = Join-Path $scriptRoot 'build'
  $genDir = Join-Path $buildDir 'gen'
  $classesDir = Join-Path $buildDir 'classes'
  $dexDir = Join-Path $buildDir 'dex'
  $classesJar = Join-Path $buildDir 'classes.jar'
  $zxingJar = Join-Path $scriptRoot 'libs\zxing-core-3.5.3.jar'
  $releaseDir = Join-Path $projectRoot $(if($candidateTag){"release\teacher-terminal\candidates\$candidateTag"}else{'release\teacher-terminal'})
  $unsignedApk = Join-Path $buildDir 'teacher-terminal-unsigned.apk'
  $alignedApk = Join-Path $buildDir 'teacher-terminal-aligned.apk'
  $finalApk = Join-Path $releaseDir $artifactName
  $keystore = Join-Path $scriptRoot 'teacher-debug.keystore'

  $expectedBuildDir = [IO.Path]::GetFullPath((Join-Path $realScriptRoot 'build'))
  $resolvedScriptRoot = (Resolve-Path -LiteralPath $realScriptRoot).Path.TrimEnd('\')
  if ([IO.Path]::GetDirectoryName($expectedBuildDir) -ne $resolvedScriptRoot -or [IO.Path]::GetFileName($expectedBuildDir) -ne 'build') { throw 'Unsafe Android build directory' }
  Remove-Item -LiteralPath $expectedBuildDir -Recurse -Force -ErrorAction SilentlyContinue
  New-Item -ItemType Directory -Force -Path $genDir, $classesDir, $dexDir, $releaseDir | Out-Null

  & $aapt package -f -m `
    -J $genDir `
    -M (Join-Path $scriptRoot 'AndroidManifest.xml') `
    -S (Join-Path $scriptRoot 'res') `
    -A (Join-Path $projectRoot 'android-shared\assets') `
    -I $androidJar
  Assert-LastExitCode 'aapt generate R.java'

  $javaFiles = @(
    (Join-Path $scriptRoot 'src\com\qxmatrix\eduteacher\MainActivity.java'),
    (Join-Path $scriptRoot 'src\com\qxmatrix\eduteacher\ConversationDraftStore.java'),
    (Join-Path $projectRoot 'android-shared\src\com\qxmatrix\projectmaterials\ProjectMaterialsDialog.java'),
    (Join-Path $projectRoot 'android-shared\src\com\qxmatrix\terminallearning\TerminalLearningDialog.java'),
    (Join-Path $projectRoot 'android-shared\src\com\qxmatrix\terminallearning\AcademicsGrowthDialog.java'),
    (Join-Path $projectRoot 'android-shared\src\com\qxmatrix\terminallearning\TerminalUiLocale.java'),
    (Join-Path $projectRoot 'android-shared\src\com\qxmatrix\terminallearning\HealthIntake.java'),
    (Join-Path $projectRoot 'android-shared\src\com\qxmatrix\terminallearning\UiSystemMessageTranslator.java'),
    (Join-Path $projectRoot 'android-shared\src\com\qxmatrix\markdown\MarkdownReadOnlyDialog.java'),
    (Join-Path $scriptRoot 'src\com\qxmatrix\eduteacher\ProjectMaterialUploadQueue.java'),
    (Join-Path $scriptRoot 'src\com\qxmatrix\eduteacher\ApkFileProvider.java'),
    (Join-Path $scriptRoot 'src\com\qxmatrix\eduteacher\CaptureProjectionService.java'),
    (Join-Path $scriptRoot 'src\com\qxmatrix\eduteacher\CaptureStorage.java'),
    (Join-Path $scriptRoot 'src\com\qxmatrix\eduteacher\AutoDeliveryJobService.java'),
    (Join-Path $scriptRoot 'src\com\qxmatrix\eduteacher\CaptureAutoDeliveryJobService.java'),
    (Join-Path $scriptRoot 'src\com\qxmatrix\eduteacher\CaptureTileService.java'),
    (Join-Path $genDir 'com\qxmatrix\eduteacher\R.java')
  )

  & $javac -encoding UTF-8 -g:none -parameters --release 8 `
    -classpath "$androidJar;$zxingJar" `
    -d $classesDir `
    $javaFiles
  Assert-LastExitCode 'javac'

  Push-Location $classesDir
  try {
    & $jar cf $classesJar .
    Assert-LastExitCode 'jar classes'
  } finally {
    Pop-Location
  }

  & $d8 --lib $androidJar --min-api 23 --output $dexDir $classesJar $zxingJar
  Assert-LastExitCode 'd8'

  & $aapt package -f `
    -M (Join-Path $scriptRoot 'AndroidManifest.xml') `
    -S (Join-Path $scriptRoot 'res') `
    -A (Join-Path $projectRoot 'android-shared\assets') `
    -I $androidJar `
    -F $unsignedApk
  Assert-LastExitCode 'aapt package APK resources'

  Push-Location $dexDir
  try {
    & $aapt add $unsignedApk 'classes.dex'
    Assert-LastExitCode 'aapt add classes.dex'
  } finally {
    Pop-Location
  }

  & $zipalign -f 4 $unsignedApk $alignedApk
  Assert-LastExitCode 'zipalign'

  if (-not (Test-Path -LiteralPath $keystore -PathType Leaf)) { throw 'Original teacher signing key is unavailable; refusing to generate a replacement key.' }

  & $apksigner sign `
    --ks $keystore `
    --ks-pass pass:android `
    --key-pass pass:android `
    --out $finalApk `
    $alignedApk
  Assert-LastExitCode 'apksigner sign'

  & $apksigner verify --verbose $finalApk
  Assert-LastExitCode 'apksigner verify'

  $realReleaseDir = Join-Path $realProjectRoot $(if($candidateTag){"release\teacher-terminal\candidates\$candidateTag"}else{'release\teacher-terminal'})
  New-Item -ItemType Directory -Force -Path $realReleaseDir | Out-Null
  $realFinalApk = Join-Path $realReleaseDir $artifactName
  Get-Item -LiteralPath $realFinalApk | Format-List FullName,Length,LastWriteTime
} finally {
  cmd /c "subst $drive /d" | Out-Null
}
