<#
.SYNOPSIS
Reach Tasmeer Multi on this PC from the phone app: host mode and the paired phones (docs/android-host.md).
.DESCRIPTION
on <-PublicHost name>   switch host mode on (writes mobile-host.json; asks for the name when it is not given)
off                     switch it off; what runs now goes on until "stop"
start                   start the app without a window
stop                    end the app, and with it any reply that is being written
signin-on, signin-off   start it by itself when you sign in to Windows, or not any more
pair                    a one-time code for a phone, then compare the six digits
devices                 the paired phones, and the ones that wait for you
confirm <id>            trust a waiting phone
remove <id>             remove a phone; it is cut off at once
status                  how it stands
Add -WhatIf to see what would change without changing it.
.EXAMPLE
powershell -NoProfile -ExecutionPolicy Bypass -File .\tasmeer-host.ps1 on -PublicHost tasmeer.example.com
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
  [Parameter(Mandatory = $true, Position = 0)][ValidateSet('on', 'off', 'start', 'stop', 'signin-on', 'signin-off', 'pair', 'devices', 'confirm', 'remove', 'status')][string]$Action,
  [Parameter(Position = 1)][ValidatePattern('^[A-Za-z0-9]*$')][string]$Id = '',
  [string]$PublicHost = '',
  [ValidateRange(1024, 65535)][int]$Port,
  [string]$AppFolder = (Join-Path $env:LOCALAPPDATA 'Programs\Tasmeer Multi'),
  [string]$DataFolder = $(if ($env:CLAUDE_MULTI_DATA) { $env:CLAUDE_MULTI_DATA } else { Join-Path $env:APPDATA 'Tasmeer Multi' }),
  [string]$StartupFolder = [Environment]::GetFolderPath('Startup', 'DoNotVerify')
)
trap { [Console]::Error.WriteLine($_.Exception.Message); exit 1 } # the words, not PowerShell's own report around them
. (Join-Path $PSScriptRoot 'common.ps1')

$exe = Join-Path $AppFolder 'Tasmeer Multi.exe'
$cli = Join-Path $AppFolder 'resources\app\server\mobile-cli.cmd'
$file = Join-Path $DataFolder 'mobile-host.json'
$link = Join-Path $StartupFolder 'Tasmeer Multi for the phone.lnk'

function Assert-App {
  if (-not (Test-Path -LiteralPath $exe)) { throw "Tasmeer Multi is not in $AppFolder. Give its folder with -AppFolder." }
  # An older app does not know --host and --stop-host: it would open its window instead
  if (-not (Test-Path -LiteralPath $cli)) { throw "The app in $AppFolder is too old for the phone. Install the new build first (install-app.ps1)." }
}

# As the app and its command see it: the same data folder, and never the exe as plain Node
function Invoke-WithAppEnv([scriptblock]$Do) {
  $was = $env:CLAUDE_MULTI_DATA, $env:ELECTRON_RUN_AS_NODE
  try { $env:CLAUDE_MULTI_DATA = $DataFolder; $env:ELECTRON_RUN_AS_NODE = $null; & $Do } finally { $env:CLAUDE_MULTI_DATA, $env:ELECTRON_RUN_AS_NODE = $was }
}
function Invoke-Cli { $a = $args; Invoke-WithAppEnv { & $cli @a }; $script:code = $LASTEXITCODE }
function Wait-Gateway([bool]$Up, [int]$Seconds, $Process) {
  for ($end = [DateTime]::UtcNow.AddSeconds($Seconds); [DateTime]::UtcNow -lt $end; Start-Sleep -Milliseconds 300) {
    if ((Test-Gateway $gatewayPort) -eq $Up) { return $true }
    if ($Process -and $Process.HasExited -and $Process.ExitCode -ne 0) { return $false }
  }
  $false
}
# Beside the file and then in its place, so the app never reads half of it; without a byte order mark, or the app cannot read it at all
function Save-Settings($s) {
  $tmp = "$file.tmp"; [IO.File]::WriteAllText($tmp, ($s | ConvertTo-Json), (New-Object Text.UTF8Encoding($false))); Move-Item -LiteralPath $tmp -Destination $file -Force
}

$code = 0
$settings = Get-HostSettings $DataFolder
$gatewayPort = Get-HostPort $settings

switch ($Action) {
  'on' {
    if (-not (Test-Path -LiteralPath $DataFolder)) { throw "There is no data folder $DataFolder. Start Tasmeer Multi once first." }
    if (-not $PublicHost) { $PublicHost = $settings.publicHost }
    if (-not $PublicHost) { $PublicHost = Read-Host 'The name the phone will use, for example tasmeer.example.com' }
    $name = $PublicHost.Trim().ToLowerInvariant()
    if ($name.Length -gt 253 -or $name -notmatch '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])$') { throw "'$PublicHost' is not a name like tasmeer.example.com (no https://, no port, no path)." }
    if ($PSBoundParameters.ContainsKey('Port') -and $Port -ne $gatewayPort) {
      if (Test-Gateway $gatewayPort) { throw "The app runs on port $gatewayPort now. Run first: stop" } # after the change nothing here would find it
      $gatewayPort = $Port
    }
    $settings | Add-Member -Force -NotePropertyMembers @{ enabled = $true; port = $gatewayPort; publicHost = $name }
    if ($PSCmdlet.ShouldProcess($file, "Switch host mode on for $name, port $gatewayPort")) {
      Save-Settings $settings
      "Host mode is on for https://$name. It counts from the next start of the app: close Tasmeer Multi, then run: start"
      if ($gatewayPort -ne 7879) { "The Caddyfile must send /m/* to 127.0.0.1:$gatewayPort." }
    }
  }
  'off' {
    if ($settings.enabled -ne $true) { 'Host mode is off already.' }
    elseif ($PSCmdlet.ShouldProcess($file, 'Switch host mode off')) {
      $settings.enabled = $false; Save-Settings $settings
      if (Test-Gateway $gatewayPort) { 'Host mode is off from the next start. The app still serves the phone now; to end that, run: stop' } else { 'Host mode is off.' }
    }
  }
  'start' {
    Assert-App
    if ($settings.enabled -ne $true) { throw 'Host mode is off. Run first: on' }
    if (Test-Gateway $gatewayPort) { "It runs already (127.0.0.1:$gatewayPort)."; break }
    if ($PSCmdlet.ShouldProcess($exe, 'Start without a window')) {
      $p = Invoke-WithAppEnv { Start-Process -FilePath $exe -ArgumentList '--host' -PassThru }
      $null = $p.Handle # or 5.1 forgets the exit code
      if (Wait-Gateway $true 40 $p) { "It runs, without a window (127.0.0.1:$gatewayPort)." }
      elseif ($p.HasExited -and $p.ExitCode -eq 0) { throw 'Tasmeer Multi is open already, but was started before host mode was switched on. Close it, then run: start' }
      else { throw "It did not start. The reason is in $(Join-Path $DataFolder 'mobile-host.log')" }
    }
  }
  'stop' {
    Assert-App
    if (-not (Test-Gateway $gatewayPort)) { "Nothing answers on 127.0.0.1:$gatewayPort, so there is nothing to stop."; break }
    if ($PSCmdlet.ShouldProcess($exe, 'End the app, its window and any reply that is being written')) {
      Invoke-WithAppEnv { Start-Process -FilePath $exe -ArgumentList '--stop-host' }
      if (Wait-Gateway $false 30) { 'Stopped.' } else { throw "It still answers on 127.0.0.1:$gatewayPort." }
    }
  }
  'signin-on' {
    Assert-App
    if ($settings.enabled -ne $true) { throw 'Host mode is off, so it would end at once. Run first: on' }
    if ($PSCmdlet.ShouldProcess($link, 'Start at sign-in, without a window')) {
      $s = (New-Object -ComObject WScript.Shell).CreateShortcut($link); $s.TargetPath = $exe; $s.Arguments = '--host'; $s.WorkingDirectory = $AppFolder; $s.Save()
      'It starts by itself when you sign in to Windows. To undo: signin-off'
    }
  }
  'signin-off' {
    if (-not (Test-Path -LiteralPath $link)) { 'It does not start by itself.' }
    elseif ($PSCmdlet.ShouldProcess($link, 'Remove')) { Remove-Item -LiteralPath $link; 'It does not start by itself any more.' }
  }
  'pair' { Assert-App; if ($PSCmdlet.ShouldProcess('a new phone', 'Make a one-time code')) { Invoke-Cli pair } }
  'devices' { Assert-App; Invoke-Cli devices }
  { $_ -in 'confirm', 'remove' } {
    Assert-App
    if (-not $Id) { throw "Which phone? Run: devices, then: $Action <id>" }
    if ($PSCmdlet.ShouldProcess("phone $Id", $Action)) { Invoke-Cli devices $Action $Id }
  }
  'status' {
    Assert-App; Invoke-Cli status
    "Starts at sign-in: $(if (Test-Path -LiteralPath $link) { 'yes' } else { 'no' })"
  }
}
exit $code
