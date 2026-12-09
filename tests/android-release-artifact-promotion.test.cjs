'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');

test('verified APK promotion rejects corrupt bytes and preserves existing deliveries', {skip:process.platform!=='win32'}, t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'edu-apk-promotion-test-'));
  t.after(()=>{
    assert.equal(path.dirname(fs.realpathSync(root)),fs.realpathSync(os.tmpdir()));
    assert.ok(path.basename(root).startsWith('edu-apk-promotion-test-'));
    fs.rmSync(root,{recursive:true,force:true});
  });
  const script=path.join(root,'verify.ps1');
  fs.writeFileSync(script,`
param([string]$Library,[string]$Root,[string]$ApprovedHash)
$ErrorActionPreference='Stop'
. $Library
function Check([bool]$Value,[string]$Message){if(-not $Value){throw $Message}}
$stage=Join-Path $Root 'good.new';$final=Join-Path $Root 'good.apk'
[IO.File]::WriteAllText($stage,'approved bytes')
$hash=$ApprovedHash
Check ((Get-VerifiedApkSha256 $stage) -eq $ApprovedHash) 'SHA-256 differs from independent Node digest'
Publish-VerifiedAndroidApk -StagedPath $stage -FinalPath $final -ExpectedSha256 $hash
Check ((Get-VerifiedApkSha256 $final) -eq $hash) 'Final hash mismatch'
Check (-not(Test-Path -LiteralPath $stage)) 'Verified stage not removed'

$collision=Join-Path $Root 'collision.new';$existing=Join-Path $Root 'existing.apk'
[IO.File]::WriteAllText($collision,'new version');[IO.File]::WriteAllText($existing,'old approved version')
$oldHash=(Get-VerifiedApkSha256 $existing)
$newHash=(Get-VerifiedApkSha256 $collision)
$rejected=$false;try {Publish-VerifiedAndroidApk $collision $existing $newHash}catch{$rejected=$true}
Check $rejected 'Existing different artifact was accepted'
Check ((Get-VerifiedApkSha256 $existing) -eq $oldHash) 'Existing artifact changed'
Check (Test-Path -LiteralPath $collision) 'Rejected staging artifact was deleted'

$bad=Join-Path $Root 'bad.new';$missing=Join-Path $Root 'bad.apk'
[IO.File]::WriteAllText($bad,'unverified bytes')
$rejected=$false;try {Publish-VerifiedAndroidApk $bad $missing $hash}catch{$rejected=$true}
Check $rejected 'Corrupt stage was accepted'
Check (-not(Test-Path -LiteralPath $missing)) 'Corrupt bytes reached final destination'

$retry=Join-Path $Root 'retry.new';[IO.File]::WriteAllText($retry,'approved bytes')
Publish-VerifiedAndroidApk $retry $final $hash
Check (-not(Test-Path -LiteralPath $retry)) 'Matching retry did not finish'
Check ((Get-VerifiedApkSha256 $final) -eq $hash) 'Matching retry changed final bytes'
Write-Output 'APK_PROMOTION_CHECKS_PASSED'
`,'utf8');
  const result=spawnSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',script,
    '-Library',path.resolve(__dirname,'../android-standalone-manager/release-artifact-promotion.ps1'),'-Root',root,'-ApprovedHash',crypto.createHash('sha256').update('approved bytes').digest('hex')],
    {encoding:'utf8',windowsHide:true,timeout:30000});
  assert.equal(result.status,0,result.stderr||result.stdout);
  assert.match(result.stdout,/APK_PROMOTION_CHECKS_PASSED/);
});
