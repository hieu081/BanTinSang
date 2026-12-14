# run-production.ps1 — Chạy bản build production dist/ cục bộ (chỉ phục vụ tệp tĩnh sạch)
param(
  [string]$BindHost = "127.0.0.1",
  [int]$Port = 8080
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$distDir = Join-Path $PSScriptRoot "dist"
if (-not (Test-Path $distDir)) {
  Write-Host "dist/ chưa tồn tại — đang chạy build.ps1..." -ForegroundColor Yellow
  & .\build.ps1
}

Write-Host "Serving MechaHub v2.0.0 production dist/ at http://${BindHost}:${Port}" -ForegroundColor Green
python -m http.server $Port --bind $BindHost --directory $distDir
