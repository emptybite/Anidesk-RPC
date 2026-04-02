$ErrorActionPreference = "Stop"

$repoZipUrl = "https://github.com/emptybite/Anidesk-RPC/archive/refs/heads/main.zip"
$installDir = Join-Path $env:LOCALAPPDATA "Anidesk-RPC"
$tempRoot = Join-Path $env:TEMP ("anidesk-rpc-bootstrap-" + [guid]::NewGuid().ToString("N"))
$zipPath = Join-Path $tempRoot "rpc.zip"
$extractDir = Join-Path $tempRoot "extract"

function Get-CommandPath {
  param([string]$Name)

  $command = Get-Command $Name -ErrorAction SilentlyContinue
  if ($command) {
    return $command.Source
  }
  return $null
}

function Get-NodePaths {
  $nodePath = Get-CommandPath "node"
  $npmPath = Get-CommandPath "npm"

  if (-not $nodePath -and (Test-Path "C:\Program Files\nodejs\node.exe")) {
    $nodePath = "C:\Program Files\nodejs\node.exe"
  }

  if (-not $npmPath -and (Test-Path "C:\Program Files\nodejs\npm.cmd")) {
    $npmPath = "C:\Program Files\nodejs\npm.cmd"
  }

  return @{
    node = $nodePath
    npm = $npmPath
  }
}

function Ensure-NodeInstalled {
  $paths = Get-NodePaths
  if ($paths.node -and $paths.npm) {
    return $paths
  }

  $wingetPath = Get-CommandPath "winget"
  if (-not $wingetPath) {
    throw "Node.js is not installed and winget is unavailable. Install Node.js LTS first, then run the command again."
  }

  Write-Host "Node.js not found. Installing Node.js LTS with winget..." -ForegroundColor Yellow
  & $wingetPath install OpenJS.NodeJS.LTS -e --accept-package-agreements --accept-source-agreements

  $paths = Get-NodePaths
  if (-not $paths.node -or -not $paths.npm) {
    throw "Node.js installation completed, but this terminal cannot see node/npm yet. Open a new terminal and run the install command again."
  }

  return $paths
}

New-Item -ItemType Directory -Force -Path $tempRoot | Out-Null
New-Item -ItemType Directory -Force -Path $extractDir | Out-Null

try {
  $nodeTools = Ensure-NodeInstalled

  Write-Host "Downloading Anidesk RPC Companion..." -ForegroundColor Cyan
  Invoke-WebRequest -Uri $repoZipUrl -OutFile $zipPath

  Write-Host "Extracting files..." -ForegroundColor Cyan
  Expand-Archive -Path $zipPath -DestinationPath $extractDir -Force

  $sourceDir = Get-ChildItem $extractDir -Directory | Select-Object -First 1
  if (-not $sourceDir) {
    throw "Could not locate extracted repository contents."
  }

  if (Test-Path $installDir) {
    Remove-Item $installDir -Recurse -Force
  }
  New-Item -ItemType Directory -Force -Path $installDir | Out-Null

  Write-Host "Installing companion files to $installDir" -ForegroundColor Cyan
  Copy-Item -Path (Join-Path $sourceDir.FullName "*") -Destination $installDir -Recurse -Force

  Write-Host "Installing dependencies..." -ForegroundColor Cyan
  Push-Location $installDir
  try {
    & $nodeTools.npm install
    & $nodeTools.npm run rpc:install-startup
  } finally {
    Pop-Location
  }

  Write-Host ""
  Write-Host "Anidesk RPC Companion is installed." -ForegroundColor Green
  Write-Host "It will now start with Windows automatically." -ForegroundColor Green
  Write-Host "Install location: $installDir"
} finally {
  if (Test-Path $tempRoot) {
    Remove-Item $tempRoot -Recurse -Force
  }
}
