# test-all.ps1 — Chạy toàn bộ bộ kiểm thử MechaHub v2.0.0 (Unit, Lint, Format, Build, E2E)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

. .\setup-env.ps1

Write-Host "`n[1/5] Running ESLint..." -ForegroundColor Cyan
npm.cmd run qa:lint
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "`n[2/5] Running Unit, Regression & Stress Tests (Vitest)..." -ForegroundColor Cyan
npm.cmd run qa:unit
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "`n[3/5] Checking clean static dist/ build..." -ForegroundColor Cyan
npm.cmd run build:dist
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "`n[4/5] Starting local server on 127.0.0.1:8765 for Playwright E2E..." -ForegroundColor Cyan
$env:HOST = "127.0.0.1"
$env:PORT = "8765"
$srv = Start-Process -FilePath python -ArgumentList "server.py" -PassThru -NoNewWindow
Start-Sleep -Seconds 2
try {
  Write-Host "[5/5] Running Playwright E2E, Security & Accessibility Tests..." -ForegroundColor Cyan
  npm.cmd run qa:e2e
  $e2eCode = $LASTEXITCODE
} finally {
  Stop-Process -Id $srv.Id -Force -ErrorAction SilentlyContinue
}
exit $e2eCode
