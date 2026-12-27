<#
.SYNOPSIS
Put a newly built Tasmeer Multi in the place of the installed one, and keep the old one.
.DESCRIPTION
-Build is the folder that "npm run dist" leaves in dist\win-unpacked. The app must be closed: this script never closes it, it only says so and stops.
The old app stays next to the new one as "Tasmeer Multi.old-<date>"; -Undo puts the newest of these back.
Your data (%APPDATA%\Tasmeer Multi) is neither read nor changed. Add -WhatIf to have everything checked and nothing changed.
.EXAMPLE
powershell -NoProfile -ExecutionPolicy Bypass -File .\install-app.ps1 -Build C:\work\tasmeer-multi\dist\win-unpacked
.EXAMPLE
powershell -NoProfile -ExecutionPolicy Bypass -File .\install-app.ps1 -Undo
#>
[CmdletBinding(SupportsShouldProcess = $true, DefaultParameterSetName = 'Install')]
param(
  [Parameter(Mandatory = $true, ParameterSetName = 'Install')][string]$Build,
  [Parameter(Mandatory = $true, ParameterSetName = 'Undo')][switch]$Undo,
  [string]$AppFolder = (Join-Path $env:LOCALAPPDATA 'Programs\Tasmeer Multi')
)
trap { [Console]::Error.WriteLine($_.Exception.Message); exit 1 } # the words, not PowerShell's own report around them
$ErrorActionPreference = 'Stop'
$AppFolder = [IO.Path]::GetFullPath($AppFolder).TrimEnd('\')
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'

function Assert-Closed {
  # Every process of the app runs from this one file, and a running program cannot be opened for writing. Asked of the file, not of the list of
  # processes: there its path may stand in another form (NAME~1, a link), or not yet while it starts. Nothing is written
  $exe = Join-Path $AppFolder 'Tasmeer Multi.exe'
  if (Test-Path -LiteralPath $exe) {
    try { [IO.File]::Open($exe, 'Open', 'ReadWrite', 'None').Close() }
    catch { throw "Tasmeer Multi is open. Close it yourself first (in host mode with: tasmeer-host.ps1 stop) and run this again. Nothing was changed. $($_.Exception.InnerException.Message)" }
  }
}
function Measure-Folder([string]$Path) {
  $m = Get-ChildItem -LiteralPath $Path -Recurse -Force -File | Measure-Object Length -Sum; "$($m.Count) files, $($m.Sum) bytes"
}
# Two renames on one drive: at no moment is there half an app. When the second fails, the first is taken back
function Switch-App([string]$New, [string]$Keep) {
  $had = Test-Path -LiteralPath $AppFolder
  if ($had) { try { [IO.Directory]::Move($AppFolder, $Keep) } catch { throw "A program still uses a file in $AppFolder. Nothing was changed. $($_.Exception.Message)" } }
  try { [IO.Directory]::Move($New, $AppFolder) } catch { if ($had) { [IO.Directory]::Move($Keep, $AppFolder) }; throw "The app could not be put in its place; the one before is back. $($_.Exception.Message)" }
}

if ($Undo) {
  $old = Get-ChildItem -LiteralPath (Split-Path $AppFolder) -Filter "$(Split-Path $AppFolder -Leaf).old-*" -Directory | Sort-Object Name | Select-Object -Last 1
  if (-not $old) { throw "There is no kept app next to $AppFolder." }
  Assert-Closed
  if ($PSCmdlet.ShouldProcess($AppFolder, "Put back $($old.Name)")) {
    Switch-App $old.FullName "$AppFolder.undone-$stamp"
    "The app from before is back. The one it replaced is kept in $AppFolder.undone-$stamp"
  }
  return
}

$Build = [IO.Path]::GetFullPath($Build).TrimEnd('\')
if ("$Build\".StartsWith("$AppFolder\", 'OrdinalIgnoreCase') -or "$AppFolder\".StartsWith("$Build\", 'OrdinalIgnoreCase')) { throw 'The new build and the installed app are the same place.' }
foreach ($need in 'Tasmeer Multi.exe', 'resources\app\package.json', 'resources\app\src\main.js', 'resources\app\src\hub\index.js', 'resources\app\server\mobile-cli.cmd', 'resources\app\node_modules\ws\package.json') {
  if (-not (Test-Path -LiteralPath (Join-Path $Build $need) -PathType Leaf)) { throw "$Build is not a whole build with the phone part: $need is missing. Nothing was changed." }
}
# claude-preference.json in the data folder says which Claude account may run. A build that does not know the file would let any account run
if (-not (Select-String -LiteralPath (Join-Path $Build 'resources\app\src\hub\index.js') -SimpleMatch -CaseSensitive 'claudeAccountPolicy' -Quiet)) {
  throw 'This build does not know the lock on the Claude account (claudeAccountPolicy in src\hub\index.js), so any account could run. Nothing was changed.'
}
Assert-Closed

if ($PSCmdlet.ShouldProcess($AppFolder, "Install $Build and keep the present app as $AppFolder.old-$stamp")) {
  $new = "$AppFolder.new-$stamp"; $had = Test-Path -LiteralPath $AppFolder
  try {
    $null = New-Item -ItemType Directory -Path $new
    Copy-Item -Path (Join-Path ([Management.Automation.WildcardPattern]::Escape($Build)) '*') -Destination $new -Recurse -Force
    $want = Measure-Folder $Build; $got = Measure-Folder $new
    if ($want -ne $got) { throw "The copy is not whole ($got instead of $want)." }
    Assert-Closed # it may have been opened while the files were copied
    Switch-App $new "$AppFolder.old-$stamp"
  } catch { if (Test-Path -LiteralPath $new) { Remove-Item -LiteralPath $new -Recurse -Force }; throw }
  'Installed.'
  if ($had) { "The app from before is kept in $AppFolder.old-$stamp. To go back: install-app.ps1 -Undo. When the new one has proved itself, you can delete that folder." }
}
