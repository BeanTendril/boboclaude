# Makes the key the release APK is signed with, once, outside the repo: %USERPROFILE%\.tasmeer-android\ (Dec 26, 2026).
# Keep that folder safe: a phone takes an update only when it is signed with the same key. The password is made here,
# never shown, and handed to keytool in an environment variable, so it is not in the list of running programs either.
$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:USERPROFILE '.tasmeer-android'
$store = Join-Path $dir 'release.jks'
$props = Join-Path $dir 'signing.properties'
if ((Test-Path $store) -or (Test-Path $props)) { Write-Output "There is a key in $dir already. Nothing changed."; exit 0 }
New-Item -ItemType Directory -Force $dir | Out-Null
# only this Windows user may read the folder
icacls $dir /inheritance:r /grant:r "$($env:USERNAME):(OI)(CI)F" | Out-Null
$bytes = New-Object byte[] 32
[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$env:TM_KEY_PASS = -join ($bytes | ForEach-Object { $_.ToString('x2') })
try {
  $keytool = if ($env:JAVA_HOME) { Join-Path $env:JAVA_HOME 'bin\keytool.exe' } else { 'keytool' }
  # keytool writes its progress to stderr, which must not count as a failure
  $ErrorActionPreference = 'Continue'
  & $keytool -genkeypair -keystore $store -storetype PKCS12 -alias tasmeer -keyalg RSA -keysize 4096 -validity 36500 `
    -dname 'CN=Tasmeer Multi' -storepass:env TM_KEY_PASS -keypass:env TM_KEY_PASS 2>$null | Out-Null
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path $store)) { Write-Output 'keytool made no key.'; exit 1 }
  $ErrorActionPreference = 'Stop'
  $text = "storeFile=$($store -replace '\\','/')`nstorePassword=$($env:TM_KEY_PASS)`nkeyAlias=tasmeer`nkeyPassword=$($env:TM_KEY_PASS)`n"
  [System.IO.File]::WriteAllText($props, $text)
} finally { Remove-Item Env:TM_KEY_PASS -ErrorAction SilentlyContinue }
Write-Output "The key is in $dir. Copy that folder to a safe place."
