# Dilly AI 2.0 — Spend Plan (Dillarium) one-click installer for Windows (PowerShell)
$ErrorActionPreference = "Stop"

$AppDir = if ($env:SPEND_PLAN_HOME) { $env:SPEND_PLAN_HOME } else { Join-Path $env:LOCALAPPDATA "DillyAI\SpendPlan" }
$RepoUrl = "https://github.com/the-real-dilly/spend-plan.git"
$BundleUrl = "https://dillion.dillonmay.com/dilly-ai/downloads/dilly-ai-2.0-spend-plan-v0.1.0.zip"
$WithAgent = if ($env:SPEND_PLAN_AGENT) { $env:SPEND_PLAN_AGENT } else { "0" }

Write-Host "=========================================================" -ForegroundColor Yellow
Write-Host "  DILLY AI 2.0 - SPEND PLAN (Dillarium v0.1.0) Installer" -ForegroundColor White
Write-Host "  100% Local Rust Spending Dashboard & AI Analytics" -ForegroundColor Gray
Write-Host "=========================================================" -ForegroundColor Yellow

New-Item -ItemType Directory -Force -Path $AppDir | Out-Null
$BinDir = Join-Path $AppDir "bin"
New-Item -ItemType Directory -Force -Path $BinDir | Out-Null

$ScriptDir = if ($MyInvocation.MyCommand.Path) { Split-Path -Parent $MyInvocation.MyCommand.Path } else { "" }
$LocalHtml = if ($ScriptDir) { Join-Path $ScriptDir "dillarium-standalone.html" } else { "" }

# Ensure standalone offline dashboard is always available in $AppDir
$StandaloneOut = Join-Path $AppDir "dillarium-standalone.html"
if ($LocalHtml -and (Test-Path $LocalHtml)) {
    Copy-Item $LocalHtml $StandaloneOut -Force
}

$GitCmd = Get-Command git -ErrorAction SilentlyContinue
$CargoCmd = Get-Command cargo -ErrorAction SilentlyContinue
$NpmCmd = Get-Command npm -ErrorAction SilentlyContinue

if (-not $GitCmd -or -not $CargoCmd) {
    Write-Host "[!] Rust (cargo) and Git are required to build the native Windows server binary." -ForegroundColor Yellow
    if (-not (Test-Path $StandaloneOut)) {
        Write-Host "[1/2] Downloading Dilly AI 2.0 Spend Plan bundle (includes standalone HTML + samples)..."
        $TmpZip = Join-Path $env:TEMP "dilly-spend-plan.zip"
        Invoke-WebRequest -Uri $BundleUrl -OutFile $TmpZip
        Expand-Archive -Path $TmpZip -DestinationPath $AppDir -Force
        Remove-Item $TmpZip -Force -ErrorAction SilentlyContinue
    }
    Write-Host ""
    Write-Host "Standalone offline dashboard saved to:" -ForegroundColor Green
    Write-Host "  $StandaloneOut"
    Write-Host ""
    Write-Host "To build the full native Rust server (dillarium.exe) with CSV/PDF/Excel uploads:" -ForegroundColor Cyan
    Write-Host "  winget install Git.Git Rustlang.Rustup OpenJS.NodeJS.LTS"
    Write-Host "  irm https://dillion.dillonmay.com/dilly-ai/downloads/install-spend-plan-windows.ps1 | iex"
    exit 0
}

$SrcDir = Join-Path $AppDir "src"
Write-Host "[1/4] Fetching Spend Plan (Dillarium) source..."
if (Test-Path (Join-Path $SrcDir ".git")) {
    & git -C $SrcDir pull --ff-only
} else {
    & git clone --depth 1 $RepoUrl $SrcDir
}

Write-Host "[2/4] Preparing embedded React dashboard..."
$DistDir = Join-Path $SrcDir "frontend\dist"
New-Item -ItemType Directory -Force -Path $DistDir | Out-Null
if (Test-Path $StandaloneOut) {
    Copy-Item $StandaloneOut (Join-Path $DistDir "index.html") -Force
} elseif ($NpmCmd) {
    Push-Location (Join-Path $SrcDir "frontend")
    try {
        & npm ci --no-audit --no-fund
        & npm run build
        Copy-Item (Join-Path $DistDir "index.html") $StandaloneOut -Force
    } finally {
        Pop-Location
    }
} else {
    Write-Error "Node.js (npm) is required to build the frontend when dillarium-standalone.html is not present."
    exit 1
}

Write-Host "[3/4] Compiling native Windows release binary (dillarium.exe)..."
Push-Location $SrcDir
try {
    & cargo build --release
} finally {
    Pop-Location
}

$BuiltExe = Join-Path $SrcDir "target\release\dillarium.exe"
$TargetExe = Join-Path $BinDir "dillarium.exe"
Copy-Item $BuiltExe $TargetExe -Force
Copy-Item (Join-Path $SrcDir "dillarium.properties") (Join-Path $BinDir "dillarium.properties") -Force
Copy-Item (Join-Path $SrcDir "categories.json") (Join-Path $BinDir "categories.json") -Force
Copy-Item (Join-Path $SrcDir "samples") (Join-Path $AppDir "samples") -Recurse -Force

if ($WithAgent -eq "1") {
    $PythonCmd = Get-Command python -ErrorAction SilentlyContinue
    if ($PythonCmd) {
        Write-Host "[+] Setting up optional AI Dashboard Builder Python sidecar..."
        $AgentDir = Join-Path $SrcDir "agent"
        & python -m venv (Join-Path $AgentDir ".venv")
        & (Join-Path $AgentDir ".venv\Scripts\pip.exe") install -r (Join-Path $AgentDir "requirements.txt")
    }
}

Write-Host "[4/4] Adding $BinDir to user PATH..."
$UserPath = [Environment]::GetEnvironmentVariable("Path", "User")
if (-not $UserPath -or ($UserPath.Split(";") -notcontains $BinDir)) {
    $NewPath = if ($UserPath) { "$UserPath;$BinDir" } else { $BinDir }
    [Environment]::SetEnvironmentVariable("Path", $NewPath, "User")
}

Write-Host ""
Write-Host "Installed Dilly AI 2.0 - Spend Plan (Dillarium)!" -ForegroundColor Green
Write-Host "Run with 6-month demo data:"
Write-Host "  & `"$TargetExe`" `"$AppDir\samples\amex_6mo_demo.csv`""
Write-Host "Start local dashboard (http://127.0.0.1:4317):"
Write-Host "  & `"$TargetExe`""
Write-Host "Offline single-file dashboard:"
Write-Host "  Start-Process `"$StandaloneOut`""
