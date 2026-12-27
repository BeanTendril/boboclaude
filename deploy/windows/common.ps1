# What the scripts here share (Dec 27, 2026). Windows PowerShell 5.1; plain ASCII, because 5.1 reads a file without a mark as an old code page.
$ErrorActionPreference = 'Stop'

function Get-HostSettings([string]$DataFolder) {
  $file = Join-Path $DataFolder 'mobile-host.json'
  if (-not (Test-Path -LiteralPath $file)) { return [pscustomobject]@{} }
  try { $s = [IO.File]::ReadAllText($file) | ConvertFrom-Json } catch { throw "$file is not readable as JSON. Repair or delete it first. $($_.Exception.Message)" }
  if ($s -isnot [Management.Automation.PSCustomObject]) { throw "$file does not hold settings. Repair or delete it first." }
  $s
}

# The app falls back to 7879 for anything that is no whole number; so do we
function Get-HostPort($Settings) { if ($Settings.port -is [int]) { $Settings.port } else { 7879 } }

function Test-Gateway([int]$Port) {
  try {
    $q = [Net.WebRequest]::Create("http://127.0.0.1:$Port/m/health"); $q.Proxy = $null; $q.Timeout = 3000
    $r = $q.GetResponse()
    try { $text = (New-Object IO.StreamReader($r.GetResponseStream())).ReadToEnd() } finally { $r.Close() }
    return ($text | ConvertFrom-Json).ok -eq $true
  } catch { return $false }
}
