# deploy-cloudflare.ps1 — Hướng dẫn & kiểm tra triển khai Cloudflare Worker + Pages (chỉ chạy khi người dùng xác nhận)
param(
  [switch]$DryRun = $true
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
. .\setup-env.ps1

Write-Host "=== MechaHub v2.0.0 — Cloudflare Deployment Script ===" -ForegroundColor Cyan
Write-Host "1. Building clean static PWA into dist/..."
npm.cmd run build:dist
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

if ($DryRun) {
  Write-Host "`n[DRY RUN] Không tự động deploy lên production khi chưa có cờ -DryRun:`$false." -ForegroundColor Yellow
  Write-Host "Các lệnh triển khai thực tế sau khi đã đăng nhập 'npx wrangler login' và cấu hình KV Namespace SYNC_KV:"
  Write-Host "  Worker: npx wrangler deploy --config cloudflare/wrangler.jsonc"
  Write-Host "  Pages:  npx wrangler pages deploy dist --project-name mechahub"
  exit 0
}

Write-Host "Deploying Cloudflare Worker (cloudflare/wrangler.jsonc)..." -ForegroundColor Green
npx wrangler deploy --config cloudflare/wrangler.jsonc
