# Promote only the already verified bytes. File.Copy(overwrite:false) creates
# the destination exclusively, including when another writer wins the race.
function Get-VerifiedApkSha256 {
  param([Parameter(Mandatory = $true)][string]$Path)
  $stream = [IO.File]::OpenRead($Path)
  $algorithm = [Security.Cryptography.SHA256]::Create()
  try { return [BitConverter]::ToString($algorithm.ComputeHash($stream)).Replace('-', '') }
  finally { $algorithm.Dispose(); $stream.Dispose() }
}

function Publish-VerifiedAndroidApk {
  param(
    [Parameter(Mandatory = $true)][string]$StagedPath,
    [Parameter(Mandatory = $true)][string]$FinalPath,
    [Parameter(Mandatory = $true)][string]$ExpectedSha256
  )
  $stage = [IO.Path]::GetFullPath($StagedPath)
  $final = [IO.Path]::GetFullPath($FinalPath)
  if ($stage -eq $final -or [IO.Path]::GetDirectoryName($stage) -ne [IO.Path]::GetDirectoryName($final)) {
    throw 'APK promotion requires two different files in the same directory.'
  }
  if ($ExpectedSha256 -notmatch '^[A-Fa-f0-9]{64}$' -or (Get-VerifiedApkSha256 $stage) -ne $ExpectedSha256) {
    throw 'The staged delivery APK does not match the verified APK.'
  }
  for ($attempt = 1; $attempt -le 5; $attempt++) {
    if (-not (Test-Path -LiteralPath $final)) {
      try { [IO.File]::Copy($stage, $final, $false) }
      catch [IO.IOException] {
        if (-not (Test-Path -LiteralPath $final)) {
          if ($attempt -eq 5) { throw }
          Start-Sleep -Milliseconds (250 * $attempt)
          continue
        }
      }
    }
    if ((Get-VerifiedApkSha256 $final) -ne $ExpectedSha256) {
      throw 'A different APK exists at the delivery path; it was not overwritten.'
    }
    if ((Get-VerifiedApkSha256 $stage) -ne $ExpectedSha256) {
      throw 'The staging file changed after verification; it was retained.'
    }
    [IO.File]::Delete($stage)
    return
  }
}
