$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
. .\setup-env.ps1
$chrome = Get-ChildItem '.browsers' -Recurse -File -Filter chrome.exe | Where-Object { $_.FullName -match 'chromium-\d+' } | Select-Object -First 1
if (!$chrome) { throw 'Chromium missing' }
$env:CHROME_PATH = $chrome.FullName
New-Item -ItemType Directory -Force reports | Out-Null
& .\node_modules\.bin\lighthouse.cmd http://127.0.0.1:8765 --output=html --output-path=reports/lighthouse.html --chrome-flags='--headless' --no-enable-error-reporting
exit $LASTEXITCODE