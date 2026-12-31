$ErrorActionPreference = 'Stop'

$realScriptRoot = $PSScriptRoot
$realProjectRoot = Split-Path -Parent $realScriptRoot
$studentKeystore = [Environment]::GetEnvironmentVariable('EDU_ANDROID_STUDENT_KEYSTORE', 'Process')
$studentKeystorePassword = [Environment]::GetEnvironmentVariable('EDU_ANDROID_STUDENT_KEYSTORE_PASSWORD', 'Process')
$studentKeyAlias = [Environment]::GetEnvironmentVariable('EDU_ANDROID_STUDENT_KEY_ALIAS', 'Process')
$studentKeyPassword = [Environment]::GetEnvironmentVariable('EDU_ANDROID_STUDENT_KEY_PASSWORD', 'Process')
$expectedCertificateSha256 = '42FF27472C21FD214C17A9DFB153DA0454489D4E2AD70CE823F3369118A5F1CB'
$versionName = '0.6.42'
$candidateTag = [Environment]::GetEnvironmentVariable('EDU_ANDROID_STUDENT_CANDIDATE_TAG', 'Process')
if (-not [string]::IsNullOrWhiteSpace($candidateTag)) {
  $candidateTag = ($candidateTag.Trim() -replace '[^A-Za-z0-9._-]+', '-').Trim('-')
  if ([string]::IsNullOrWhiteSpace($candidateTag)) { throw 'EDU_ANDROID_STUDENT_CANDIDATE_TAG is invalid.' }
}

$missingSigningEnvironment = @(
  'EDU_ANDROID_STUDENT_KEYSTORE',
  'EDU_ANDROID_STUDENT_KEYSTORE_PASSWORD',
  'EDU_ANDROID_STUDENT_KEY_ALIAS',
  'EDU_ANDROID_STUDENT_KEY_PASSWORD'
) | Where-Object { [string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($_, 'Process')) }
if ($missingSigningEnvironment.Count -gt 0) {
  throw "Android student signing environment is incomplete: $($missingSigningEnvironment -join ', '). Refusing to create a non-upgradeable APK."
}
$studentKeystore = [IO.Path]::GetFullPath($studentKeystore)
if (-not (Test-Path -LiteralPath $studentKeystore -PathType Leaf)) {
  throw "Android student upgrade keystore does not exist: $studentKeystore"
}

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
  $scriptRoot = Join-Path $projectRoot 'android-tablet-terminal'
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

  $buildDir = Join-Path $scriptRoot 'build'
  $genDir = Join-Path $buildDir 'gen'
  $classesDir = Join-Path $buildDir 'classes'
  $dexDir = Join-Path $buildDir 'dex'
  $classesJar = Join-Path $buildDir 'classes.jar'
  $zxingJar = Join-Path $scriptRoot 'libs\zxing-core-3.5.3.jar'
  $releaseDir = if ($candidateTag) {
    Join-Path $projectRoot "release\tablet-terminal\candidates\$candidateTag"
  } else {
    Join-Path $projectRoot 'release\tablet-terminal'
  }
  $unsignedApk = Join-Path $buildDir 'tablet-terminal-unsigned.apk'
  $alignedApk = Join-Path $buildDir 'tablet-terminal-aligned.apk'
  $signedCandidateApk = Join-Path $buildDir 'tablet-terminal-signed.apk'
  $artifactName = if ($candidateTag) {
    "AI-edu-manager-tablet-terminal-$versionName-$candidateTag.apk"
  } else {
    "AI-edu-manager-tablet-terminal-$versionName.apk"
  }
  $finalApk = Join-Path $releaseDir $artifactName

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
    (Join-Path $scriptRoot 'src\com\qxmatrix\eduterminal\MainActivity.java'),
    (Join-Path $scriptRoot 'src\com\qxmatrix\eduterminal\MentorTemplates.java'),
    (Join-Path $scriptRoot 'src\com\qxmatrix\eduterminal\ConversationDraftStore.java'),
    (Join-Path $projectRoot 'android-shared\src\com\qxmatrix\projectmaterials\ProjectMaterialsDialog.java'),
    (Join-Path $projectRoot 'android-shared\src\com\qxmatrix\terminallearning\TerminalLearningDialog.java'),
    (Join-Path $projectRoot 'android-shared\src\com\qxmatrix\terminallearning\AcademicsGrowthDialog.java'),
    (Join-Path $projectRoot 'android-shared\src\com\qxmatrix\terminallearning\TerminalUiLocale.java'),
    (Join-Path $projectRoot 'android-shared\src\com\qxmatrix\terminallearning\HealthIntake.java'),
    (Join-Path $projectRoot 'android-shared\src\com\qxmatrix\terminallearning\UiSystemMessageTranslator.java'),
    (Join-Path $projectRoot 'android-shared\src\com\qxmatrix\markdown\MarkdownReadOnlyDialog.java'),
    (Join-Path $scriptRoot 'src\com\qxmatrix\eduterminal\ProjectMaterialUploadQueue.java'),
    (Join-Path $scriptRoot 'src\com\qxmatrix\eduterminal\StudentCollectionInbox.java'),
    (Join-Path $scriptRoot 'src\com\qxmatrix\eduterminal\ProjectMaterialUploadJobService.java'),
    (Join-Path $scriptRoot 'src\com\qxmatrix\eduterminal\ApkFileProvider.java'),
    (Join-Path $scriptRoot 'src\com\qxmatrix\eduterminal\CaptureProjectionService.java'),
    (Join-Path $scriptRoot 'src\com\qxmatrix\eduterminal\CaptureStorage.java'),
    (Join-Path $scriptRoot 'src\com\qxmatrix\eduterminal\AutoDeliveryJobService.java'),
    (Join-Path $scriptRoot 'src\com\qxmatrix\eduterminal\CaptureAutoDeliveryJobService.java'),
    (Join-Path $scriptRoot 'src\com\qxmatrix\eduterminal\CaptureTileService.java'),
    (Join-Path $genDir 'com\qxmatrix\eduterminal\R.java')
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

  & $apksigner sign `
    --ks $studentKeystore `
    --ks-key-alias $studentKeyAlias `
    --ks-pass 'env:EDU_ANDROID_STUDENT_KEYSTORE_PASSWORD' `
    --key-pass 'env:EDU_ANDROID_STUDENT_KEY_PASSWORD' `
    --out $signedCandidateApk `
    $alignedApk
  Assert-LastExitCode 'apksigner sign'

  $signatureOutput = (& $apksigner verify --verbose --print-certs $signedCandidateApk 2>&1 | Out-String)
  Assert-LastExitCode 'apksigner verify'
  if ($signatureOutput -notmatch 'Verified using v1 scheme \(JAR signing\): true' -or
      $signatureOutput -notmatch 'Verified using v2 scheme \(APK Signature Scheme v2\): true' -or
      $signatureOutput -notmatch 'Verified using v3 scheme \(APK Signature Scheme v3\): true') {
    throw 'Android student APK is missing a required v1/v2/v3 signature.'
  }
  $certificateSha256 = [regex]::Match($signatureOutput, 'Signer #1 certificate SHA-256 digest:\s*([a-fA-F0-9]{64})').Groups[1].Value.ToUpperInvariant()
  if ($certificateSha256 -ne $expectedCertificateSha256) {
    throw "Android student certificate continuity check failed: $certificateSha256"
  }
  Copy-Item -LiteralPath $signedCandidateApk -Destination $finalApk -Force

  $realReleaseDir = if ($candidateTag) {
    Join-Path $realProjectRoot "release\tablet-terminal\candidates\$candidateTag"
  } else {
    Join-Path $realProjectRoot 'release\tablet-terminal'
  }
  New-Item -ItemType Directory -Force -Path $realReleaseDir | Out-Null
  $realFinalApk = Join-Path $realReleaseDir $artifactName
  Get-Item -LiteralPath $realFinalApk | Format-List FullName,Length,LastWriteTime
} finally {
  cmd /c "subst $drive /d" | Out-Null
}

