# Starts or stops the test phone (virtual device "tasmeer-test") without a window, always on port 5584, so nothing
# else that runs on this PC is touched.   emulator.ps1 start | stop
param([Parameter(Mandatory)][ValidateSet('start', 'stop')][string]$Do)
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$adb = Join-Path $sdk 'platform-tools\adb.exe'
$serial = 'emulator-5584'
if ($Do -eq 'stop') { & $adb -s $serial emu kill; exit }
$cmd = "`"$(Join-Path $sdk 'emulator\emulator.exe')`" -avd tasmeer-test -port 5584 -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect"
$hidden = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0 }
$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $cmd; ProcessStartupInformation = $hidden }
if ($r.ReturnValue -ne 0) { throw "The emulator did not start ($($r.ReturnValue))." }
for ($i = 0; $i -lt 120; $i++) {
  if ((& $adb -s $serial shell getprop sys.boot_completed 2>$null) -eq '1') { "ready: $serial"; exit }
  Start-Sleep 1
}
throw 'The emulator did not finish starting in 2 minutes.'
