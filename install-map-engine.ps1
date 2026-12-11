$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ('dubai-leaflet-' + [guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
  npm.cmd pack leaflet@1.9.4 --pack-destination $tmp --silent
  if ($LASTEXITCODE -ne 0) { throw 'npm pack failed' }
  tar.exe -xzf (Join-Path $tmp 'leaflet-1.9.4.tgz') -C $tmp
  if ($LASTEXITCODE -ne 0) { throw 'tar failed' }
  $dist = Join-Path $tmp 'package/dist'
  $expected = @{ 'leaflet.js'='20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo='; 'leaflet.css'='p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=' }
  foreach ($file in $expected.Keys) {
    $hash = (Get-FileHash (Join-Path $dist $file) -Algorithm SHA256).Hash
    $bytes = [byte[]]@(for ($i=0; $i -lt $hash.Length; $i+=2) { [Convert]::ToByte($hash.Substring($i,2),16) })
    if ([Convert]::ToBase64String($bytes) -ne $expected[$file]) { throw "Integrity check failed: $file" }
  }
  $license = Get-ChildItem (Join-Path $tmp 'package') -File | Where-Object { $_.Name -match '^LICENSE(\..*)?$' } | Select-Object -First 1
  if (!$license) { throw 'Leaflet license not found' }
  foreach ($target in @('vendor','public/vendor')) {
    New-Item -ItemType Directory -Force $target | Out-Null
    foreach ($file in $expected.Keys) { Copy-Item (Join-Path $dist $file) $target -Force }
    Copy-Item (Join-Path $dist 'images') $target -Recurse -Force
    Copy-Item $license.FullName (Join-Path $target 'LEAFLET-LICENSE.txt') -Force
  }
  Write-Host 'Leaflet 1.9.4 verified and installed in vendor and public/vendor.'
} finally { Remove-Item $tmp -Recurse -Force }
