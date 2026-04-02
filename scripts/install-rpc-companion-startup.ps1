$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$startupDir = [Environment]::GetFolderPath("Startup")
$appDataDir = Join-Path $env:APPDATA "AnideskRpcCompanion"
$logDir = Join-Path $appDataDir "logs"
$launcherCmd = Join-Path $appDataDir "launch-rpc-companion.cmd"
$startupVbs = Join-Path $startupDir "Anidesk RPC Companion.vbs"
$tsxCmd = Join-Path $repoRoot "node_modules\\.bin\\tsx.cmd"
$companionScript = Join-Path $repoRoot "companion\\discord-rpc-companion.ts"

if (-not (Test-Path $tsxCmd)) {
  Write-Error "tsx.cmd was not found at $tsxCmd. Run npm install first."
  exit 1
}

if (-not (Test-Path $companionScript)) {
  Write-Error "Companion script was not found at $companionScript."
  exit 1
}

New-Item -ItemType Directory -Force -Path $appDataDir | Out-Null
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

$cmdContent = @"
@echo off
setlocal
cd /d "$repoRoot"
if not exist "$logDir" mkdir "$logDir"
call "$tsxCmd" "$companionScript" >> "$logDir\\companion.log" 2>&1
endlocal
"@

Set-Content -Path $launcherCmd -Value $cmdContent -Encoding ASCII

$vbsContent = @"
Set WshShell = CreateObject("WScript.Shell")
WshShell.Run chr(34) & "$launcherCmd" & chr(34), 0, False
"@

Set-Content -Path $startupVbs -Value $vbsContent -Encoding ASCII

Start-Process -FilePath "wscript.exe" -ArgumentList "`"$startupVbs`"" -WindowStyle Hidden

Write-Host "Anidesk RPC Companion will now start with Windows." -ForegroundColor Green
Write-Host "Startup entry: $startupVbs"
Write-Host "Launcher: $launcherCmd"
Write-Host "Log file: $(Join-Path $logDir 'companion.log')"
