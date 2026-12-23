# Dilly AI 2.0 — VAULT one-click installer for Windows (PowerShell)
$ErrorActionPreference = "Stop"

$AppDir = if ($env:VAULT_HOME) { $env:VAULT_HOME } else { Join-Path $env:LOCALAPPDATA "DillyAI\Vault" }
$WheelUrl = "https://dillion.dillonmay.com/dilly-ai/downloads/dilly_vault-0.1.0-py3-none-any.whl"
$WithPdf = if ($env:VAULT_PDF) { $env:VAULT_PDF } else { "1" }

Write-Host "==================================================" -ForegroundColor Magenta
Write-Host "  DILLY AI 2.0 - VAULT (v0.1.0) Installer" -ForegroundColor White
Write-Host "  Local-First Hybrid RAG Knowledge Vault" -ForegroundColor Gray
Write-Host "==================================================" -ForegroundColor Magenta

$PythonCmd = Get-Command python -ErrorAction SilentlyContinue
if (-not $PythonCmd) {
    Write-Error "Python 3.10+ is required. Install Python from https://python.org and re-run."
    exit 1
}

New-Item -ItemType Directory -Force -Path $AppDir | Out-Null
$VenvDir = Join-Path $AppDir ".venv"
$Pip = Join-Path $VenvDir "Scripts\pip.exe"
$VaultExe = Join-Path $VenvDir "Scripts\dilly-vault.exe"

Write-Host "[1/3] Creating virtual environment in $VenvDir ..."
& python -m venv $VenvDir
& $Pip install --upgrade pip | Out-Null

Write-Host "[2/3] Installing Dilly AI 2.0 - VAULT ..."
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$LocalWheel = Get-ChildItem -Path $ScriptDir -Filter "dilly_vault-*.whl" -ErrorAction SilentlyContinue | Select-Object -First 1

if ($LocalWheel) {
    if ($WithPdf -eq "1") {
        try {
            & $Pip install "$($LocalWheel.FullName)[pdf]"
        } catch {
            & $Pip install "$($LocalWheel.FullName)"
        }
    } else {
        & $Pip install "$($LocalWheel.FullName)"
    }
} else {
    if ($WithPdf -eq "1") {
        try {
            & $Pip install $WheelUrl pypdf
        } catch {
            & $Pip install $WheelUrl
        }
    } else {
        & $Pip install $WheelUrl
    }
}

Write-Host "[3/3] Verifying installation ..."
& $VaultExe --version

Write-Host ""
Write-Host "Installed Dilly AI 2.0 - VAULT!" -ForegroundColor Green
Write-Host "Index a folder: & `"$VaultExe`" index `"$HOME\Documents`""
Write-Host "Launch Web UI:  & `"$VaultExe`" ui"
Write-Host "Ask (Ollama):   & `"$VaultExe`" ask `"Summarize project notes`""
Write-Host "Ask (CLIs):     & `"$VaultExe`" ask `"Explain auth flow`" --provider codex | devin | gemini | claude"
