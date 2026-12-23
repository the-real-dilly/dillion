# Dilly AI 2.0 — ECHO (v0.1.0) one-click installer for Windows (PowerShell)
$ErrorActionPreference = "Stop"

$AppDir = if ($env:ECHO_HOME) { $env:ECHO_HOME } else { Join-Path $env:LOCALAPPDATA "DillyAI\Echo" }
$WheelUrl = "https://dillion.dillonmay.com/dilly-ai/downloads/dilly_echo-0.1.0-py3-none-any.whl"
$WithVoice = if ($env:ECHO_VOICE) { $env:ECHO_VOICE } else { "1" }

Write-Host "==================================================" -ForegroundColor Cyan
Write-Host "  DILLY AI 2.0 - ECHO (v0.1.0) Installer" -ForegroundColor White
Write-Host "  Offline Voice Recorder, Transcriber & Studio" -ForegroundColor Gray
Write-Host "==================================================" -ForegroundColor Cyan

$PythonCmd = Get-Command python -ErrorAction SilentlyContinue
if (-not $PythonCmd) {
    Write-Error "Python 3.10+ is required. Install Python from https://python.org and re-run."
    exit 1
}

New-Item -ItemType Directory -Force -Path $AppDir | Out-Null
$VenvDir = Join-Path $AppDir ".venv"
$Pip = Join-Path $VenvDir "Scripts\pip.exe"
$EchoExe = Join-Path $VenvDir "Scripts\dilly-echo.exe"

Write-Host "[1/3] Creating virtual environment in $VenvDir ..."
& python -m venv $VenvDir
& $Pip install --upgrade pip | Out-Null

Write-Host "[2/3] Installing Dilly AI 2.0 - ECHO ..."
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$LocalWheel = Get-ChildItem -Path $ScriptDir -Filter "dilly_echo-*.whl" -ErrorAction SilentlyContinue | Select-Object -First 1

if ($LocalWheel) {
    if ($WithVoice -eq "1") {
        try {
            & $Pip install "$($LocalWheel.FullName)[voice]"
        } catch {
            & $Pip install "$($LocalWheel.FullName)"
        }
    } else {
        & $Pip install "$($LocalWheel.FullName)"
    }
} else {
    if ($WithVoice -eq "1") {
        try {
            & $Pip install $WheelUrl faster-whisper sounddevice numpy
        } catch {
            & $Pip install $WheelUrl
        }
    } else {
        & $Pip install $WheelUrl
    }
}

Write-Host "[3/3] Verifying installation ..."
& $EchoExe --version

Write-Host ""
Write-Host "Installed Dilly AI 2.0 - ECHO!" -ForegroundColor Green
Write-Host "Launch Studio UI:  & `"$EchoExe`" ui --open"
Write-Host "Run with Ollama:   & `"$EchoExe`" import meeting.txt --summarize"
Write-Host "Run with Codex:    & `"$EchoExe`" import meeting.txt --summarize --provider codex"
Write-Host "Run with Devin:    & `"$EchoExe`" import meeting.txt --summarize --provider devin"
Write-Host "Run with Gemini:   & `"$EchoExe`" import meeting.txt --summarize --provider gemini"
Write-Host "Run with Claude:   & `"$EchoExe`" import meeting.txt --summarize --provider claude"
