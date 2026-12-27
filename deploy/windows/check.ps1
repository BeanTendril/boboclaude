<#
.SYNOPSIS
Look at the whole way from the internet to Tasmeer Multi on this PC. It only reads, and changes nothing.
.DESCRIPTION
OK: good. BAD: to be repaired. ?: cannot be told from here. The exit code is 1 when something is BAD.
Outside services: your DNS server is asked for the name, as any program would. For the public address of this connection https://api.ipify.org is asked;
it gets a plain request and sees the address it comes from, as every web page does. -NoPublicAddress leaves that out.
.EXAMPLE
powershell -NoProfile -ExecutionPolicy Bypass -File .\check.ps1
#>
[CmdletBinding()]
param(
  [string]$PublicHost = '',
  [switch]$NoPublicAddress,
  [ValidateRange(1, 65535)][int]$ProxyPort = 443,
  [string]$DataFolder = $(if ($env:CLAUDE_MULTI_DATA) { $env:CLAUDE_MULTI_DATA } else { Join-Path $env:APPDATA 'Tasmeer Multi' })
)
trap { [Console]::Error.WriteLine($_.Exception.Message); exit 1 } # the words, not PowerShell's own report around them
. (Join-Path $PSScriptRoot 'common.ps1')
$script:bad = $false
function Say([string]$How, [string]$What) { if ($How -eq 'BAD') { $script:bad = $true }; '{0,-4} {1}' -f $How, $What }

# One HTTPS request to $Address, asking for $Name, with Windows' own check of the certificate. It goes on after a bad certificate, to tell what else is wrong
function Request-Proxy([string]$Address, [string]$Name, [string]$Path) {
  $script:certError = $null; $tcp = New-Object Net.Sockets.TcpClient
  try {
    if (-not $tcp.ConnectAsync($Address, $ProxyPort).Wait(5000)) { throw 'no answer in 5 seconds' }
    $tcp.ReceiveTimeout = 10000; $tcp.SendTimeout = 10000
    $tls = New-Object Net.Security.SslStream($tcp.GetStream(), $false, { param($s, $c, $chain, $e) if ($e -ne 'None') { $script:certError = "$e $(($chain.ChainStatus | ForEach-Object { $_.Status }) -join ', ')".Trim() }; $true })
    $tls.AuthenticateAsClient($Name, $null, [Security.Authentication.SslProtocols]::Tls12, $false)
    $until = (New-Object Security.Cryptography.X509Certificates.X509Certificate2($tls.RemoteCertificate)).NotAfter
    $hostHeader = if ($ProxyPort -eq 443) { $Name } else { "${Name}:$ProxyPort" }
    $ask = [Text.Encoding]::ASCII.GetBytes("GET $Path HTTP/1.1`r`nHost: $hostHeader`r`nConnection: close`r`n`r`n"); $tls.Write($ask, 0, $ask.Length)
    $text = (New-Object IO.StreamReader($tls)).ReadToEnd()
    [pscustomobject]@{ Status = [int]($text -split ' ', 3)[1]; Health = $text -match '"ok"\s*:\s*true'; Until = $until; CertError = $script:certError }
  } finally { $tcp.Close() }
}
function Get-Reason($e) { $x = $e.Exception; while ($x.InnerException) { $x = $x.InnerException }; $x.Message }

$settings = Get-HostSettings $DataFolder; $port = Get-HostPort $settings
if (-not $PublicHost) { $PublicHost = $settings.publicHost }

'--- The app on this PC'
if ($settings.enabled -eq $true) { Say OK 'Host mode is on.' } else { Say BAD 'Host mode is off (tasmeer-host.ps1 on).' }
if (Test-Gateway $port) { Say OK "It answers on 127.0.0.1:$port." } else { Say BAD "Nothing answers on 127.0.0.1:$port (tasmeer-host.ps1 start)." }
$at = @([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners())
$here = @($at | Where-Object Port -eq $port); $open = @($here | Where-Object { -not [Net.IPAddress]::IsLoopback($_.Address) })
if ($open) { Say BAD "Port $port is open to the network, on $(($open | ForEach-Object { $_.Address }) -join ', '). It must be on 127.0.0.1 only." }
elseif ($here) { Say OK "Port $port is on this PC only." }

if (-not $PublicHost) { Say BAD 'No public name is set (tasmeer-host.ps1 on -PublicHost <name>), so the rest cannot be looked at.'; exit 1 }

"--- The proxy on this PC, as $PublicHost"
try {
  $r = Request-Proxy '127.0.0.1' $PublicHost '/m/health'
  if ($r.CertError) { Say BAD "The certificate is not good: $($r.CertError)." }
  elseif ($r.Until -lt (Get-Date).AddDays(10)) { Say BAD "The certificate ends on $($r.Until.ToString('yyyy-MM-dd')) and was not renewed." }
  else { Say OK "The certificate is good until $($r.Until.ToString('yyyy-MM-dd'))." }
  if ($r.Status -eq 200 -and $r.Health) { Say OK '/m/health answers through the proxy.' } else { Say BAD "/m/health answers $($r.Status) through the proxy." }
  $r = Request-Proxy '127.0.0.1' $PublicHost '/'
  if ($r.Status -eq 404) { Say OK 'A path outside /m/ answers 404.' } else { Say BAD "A path outside /m/ answers $($r.Status), not 404." }
} catch { Say BAD "The proxy does not answer on port ${ProxyPort}, or has no certificate for this name: $(Get-Reason $_)" }

'--- The name'
$ips = @(); try { $ips = @([Net.Dns]::GetHostAddresses($PublicHost)) } catch { Say BAD "$PublicHost is not in DNS: $(Get-Reason $_)" }
$v4 = @($ips | Where-Object AddressFamily -eq 'InterNetwork' | ForEach-Object { "$_" }); $v6 = @($ips | Where-Object AddressFamily -eq 'InterNetworkV6' | ForEach-Object { "$_" })
if ($v4 -and $NoPublicAddress) { Say '?' "The name points to $($v4 -join ', '). Compare it with the address your router shows." }
elseif ($v4) {
  'Asking https://api.ipify.org for the public address of this connection (-NoPublicAddress leaves this out).'
  try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $q = [Net.WebRequest]::Create('https://api.ipify.org'); $q.Timeout = 10000; $a = $q.GetResponse(); try { $mine = (New-Object IO.StreamReader($a.GetResponseStream())).ReadToEnd().Trim() } finally { $a.Close() }
    if (($v4 -join ' ') -eq $mine) { Say OK "The name points to this connection ($mine)." } else { Say BAD "The name points to $($v4 -join ', '), but this connection is $mine." }
  } catch { Say '?' "api.ipify.org did not answer: $(Get-Reason $_)" }
}
# An IPv6 address belongs to the PC itself, so nobody has to be asked. A wrong one stops phones that prefer IPv6
if ($v6) {
  $own = @([Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | ForEach-Object { $_.GetIPProperties().UnicastAddresses } | ForEach-Object { ($_.Address.ToString() -split '%')[0] })
  $wrong = @($v6 | Where-Object { $_ -notin $own })
  if ($wrong) { Say BAD "The name also has the IPv6 address $($wrong -join ', '), which is not this PC's. Correct or delete that AAAA record." } else { Say OK "The name points to this PC over IPv6 ($($v6 -join ', '))." }
}
if ($ips) {
  '--- The way through the router'
  try { $r = Request-Proxy $PublicHost $PublicHost '/m/health'; if ($r.Status -eq 200 -and $r.Health) { Say OK 'The public name answers from this network.' } else { Say BAD "The public name answers $($r.Status): something else may be on port $ProxyPort." } }
  catch { Say '?' "The public name does not answer from inside ($(Get-Reason $_)). Many routers cannot do this." }
  Say '?' "Whether it can be reached from outside: open https://$PublicHost/m/health on a phone with Wi-Fi off."
}
exit [int]$script:bad
