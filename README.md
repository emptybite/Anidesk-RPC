# Anidesk RPC Companion

Local Discord Rich Presence companion for Anidesk.

Open PowerShell and paste:

`Set-ExecutionPolicy Bypass -Scope Process -Force; irm https://raw.githubusercontent.com/emptybite/Anidesk-RPC/main/scripts/bootstrap-rpc-companion.ps1 | iex`

This keeps Discord activity on each user's own machine instead of sending presence updates through a shared backend.

The one-line install command will:

- download this repo
- install Node.js with winget if needed
- install dependencies
- register the companion to start with Windows
- launch it in the background

## Manual setup

`git clone https://github.com/emptybite/Anidesk-RPC`

`cd Anidesk-RPC`

`npm install`

`npm run rpc:install-startup`

Run it immediately with:

`npm run rpc:companion`

## Local API

The Anidesk frontend talks to:

`http://127.0.0.1:37891/api/rpc/update`

Routes:

- `GET /api/rpc/health`
- `POST /api/rpc/update`
- `POST /api/rpc/clear`

## Windows startup

Install startup:

`npm run rpc:install-startup`

Remove startup:

`npm run rpc:uninstall-startup`

Logs:

`%APPDATA%\AnideskRpcCompanion\logs\companion.log`
