# build.ps1 — Đóng gói bản build sạch dist/ và gói phát hành release/MechaHub-v2.0.0.zip kèm SHA-256
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
Set-Location $PSScriptRoot

. .\setup-env.ps1

Write-Host "Building MechaHub v2.0.0 static PWA into dist/..." -ForegroundColor Cyan
npm.cmd run build:dist
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$releaseDir = Join-Path $PSScriptRoot "release"
New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null

$zipPath = Join-Path $releaseDir "MechaHub-v2.0.0.zip"
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }

Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory(
  (Join-Path $PSScriptRoot "dist"),
  $zipPath,
  [System.IO.Compression.CompressionLevel]::Optimal,
  $false
)
$hash = (Get-FileHash -Path $zipPath -Algorithm SHA256).Hash.ToLowerInvariant()
Set-Content -Path (Join-Path $releaseDir "MechaHub-v2.0.0.zip.sha256") -Value "$hash  MechaHub-v2.0.0.zip" -Encoding Ascii

Write-Host "`nRelease build complete:" -ForegroundColor Green
Write-Host "  Dist:    $PSScriptRoot\dist"
Write-Host "  Archive: $zipPath"
Write-Host "  SHA-256: $hash"
