# run-dev.ps1 — Khởi chạy MechaHub v2.0.0 ở chế độ Local Development
param(
  [string]$BindHost = "127.0.0.1",
  [int]$Port = 5173
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$env:HOST = $BindHost
$env:PORT = "$Port"

Write-Host "Starting MechaHub v2.0.0 Local Server at http://${BindHost}:${Port} ..." -ForegroundColor Cyan
Write-Host "Press Ctrl+C to stop." -ForegroundColor DarkGray
python server.py
