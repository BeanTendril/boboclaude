# Starts or stops the test phone (virtual device "tasmeer-test2", made here the first time) without a window, always on port 5586, so
# nothing else that runs on this PC is touched. "tasmeer-test" on 5584 is kept as it is: no script may empty, change or stop it.   emulator.ps1 start | stop
# Two at once (Dec 27, 2026): $env:TM_PHONE = 'tasmeer-test3:5588' names another one, for this script and for e2e.cjs, smoke.cjs and gateway.cjs.
param([Parameter(Mandatory)][ValidateSet('start', 'stop')][string]$Do)
$name, $port = if ($env:TM_PHONE) { $env:TM_PHONE -split ':' } else { 'tasmeer-test2', '5586' }
if ($name -notmatch '^tasmeer-test\d+$' -or $port -notmatch '^55\d\d$' -or $port -eq '5584') { throw "TM_PHONE is not a test phone's name and port: $env:TM_PHONE" }
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$adb = Join-Path $sdk 'platform-tools\adb.exe'
$serial = "emulator-$port"
if ($Do -eq 'stop') { & $adb -s $serial emu kill; exit }
$avd = Join-Path $env:USERPROFILE ".android\avd\$name"
if (-not (Test-Path "$avd.ini")) {
  New-Item -ItemType Directory -Force "$avd.avd" | Out-Null
  Set-Content "$avd.ini" @('avd.ini.encoding=UTF-8', "path=$avd.avd", "path.rel=avd\$name.avd", 'target=android-36')
  Set-Content "$avd.avd\config.ini" @("AvdId=$name", 'avd.ini.encoding=UTF-8', 'abi.type=x86_64', 'hw.cpu.arch=x86_64', 'hw.cpu.ncore=4', 'hw.ramSize=2048',
    'image.sysdir.1=system-images\android-36\default\x86_64\', 'tag.id=default', 'hw.lcd.width=1080', 'hw.lcd.height=2400', 'hw.lcd.density=420', 'hw.keyboard=yes', 'disk.dataPartition.size=2G')
}
$cmd = "`"$(Join-Path $sdk 'emulator\emulator.exe')`" -avd $name -port $port -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect"
$hidden = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0 }
$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $cmd; ProcessStartupInformation = $hidden }
if ($r.ReturnValue -ne 0) { throw "The emulator did not start ($($r.ReturnValue))." }
for ($i = 0; $i -lt 120; $i++) {
  if ((& $adb -s $serial shell getprop sys.boot_completed 2>$null) -eq '1') { "ready: $serial"; exit }
  Start-Sleep 1
}
throw 'The emulator did not finish starting in 2 minutes.'
