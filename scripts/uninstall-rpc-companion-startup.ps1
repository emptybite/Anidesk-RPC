$startupDir = [Environment]::GetFolderPath("Startup")
$startupVbs = Join-Path $startupDir "Anidesk RPC Companion.vbs"
$appDataDir = Join-Path $env:APPDATA "AnideskRpcCompanion"
$launcherCmd = Join-Path $appDataDir "launch-rpc-companion.cmd"

if (Test-Path $startupVbs) {
  Remove-Item $startupVbs -Force
}

if (Test-Path $launcherCmd) {
  Remove-Item $launcherCmd -Force
}

Write-Host "Anidesk RPC Companion startup entry removed." -ForegroundColor Yellow
Write-Host "Logs were kept in: $(Join-Path $appDataDir 'logs')"
