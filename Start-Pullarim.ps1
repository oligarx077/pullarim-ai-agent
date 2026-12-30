$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (-not $env:PULLARIM_OWNER -and -not (Test-Path -LiteralPath 'private/worker.json')) {
    $env:PULLARIM_OWNER = Read-Host 'Telegram user ID'
}
node worker/run.mjs --check
if ($LASTEXITCODE -ne 0) { throw 'Telegram Serverless check failed' }
# Ключ передаётся через анонимный канал только процессу обработки.
$secret = Read-Host 'OpenAI project API key (hidden)' -AsSecureString
try {
    [System.Net.NetworkCredential]::new('', $secret).Password | node worker/run.mjs --stdin
    if ($LASTEXITCODE -ne 0) { throw 'Worker stopped' }
} finally {
    $secret.Dispose()
    Remove-Variable secret
}
