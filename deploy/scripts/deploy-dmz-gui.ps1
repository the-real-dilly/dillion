# Dilly DMZ Deploy: a Windows control panel for the DMZ Pi (README section 13.3).
#   Deploy      pick services, then Deploy / Restart / Status / Logs (runs deploy-dmz.sh)
#   Containers  live list (state, uptime, CPU, memory); Start / Stop / Restart / Logs
#   Pi & tools  database backup (copied to this PC), Docker clean-up, admin + data viewers
#               through the SSH tunnel, reboot, run a command on the Pi
# The header shows the Pi's temperature, load, memory, disk and power state.
# Launch: powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File deploy-dmz-gui.ps1
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$Script    = Join-Path $PSScriptRoot 'deploy-dmz.sh'
$GitBash   = 'C:\Program Files\Git\bin\bash.exe'
# Git's OpenSSH (10.x): the Pi only accepts post-quantum key exchange (harden-ssh-pq.sh), which
# the Windows built-in ssh (9.5: no sntrup761 / ML-KEM) can't do.
$Ssh       = 'C:\Program Files\Git\usr\bin\ssh.exe'
if (-not (Test-Path $Ssh)) { $Ssh = Join-Path $env:WINDIR 'System32\OpenSSH\ssh.exe' }
$PiHost    = if ($env:DMZ_HOST) { $env:DMZ_HOST } else { 'dmzpi' }
$BackupDir = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Dilly Backups'
$Services  = @('dillyverse','dilly-strike','dilly-gone-mad','dilly-hub','rome-royale',
               'empire-tycoon','dilly-exchange','dilly-auth','dilly-admin-auth','viewers')
# Stopping these takes every game's saves offline: ask first.
$CoreContainers = @('dilly-postgres-1','dilly-redis-1')

function Rgb($r, $g, $b) { [System.Drawing.Color]::FromArgb($r, $g, $b) }
$C = @{
  Bg = (Rgb 11 18 34); Panel = (Rgb 16 25 46); Deep = (Rgb 4 7 15); Text = (Rgb 241 245 249); Dim = (Rgb 148 163 184)
  Ok = (Rgb 110 231 183); Bad = (Rgb 253 164 175); Warn = (Rgb 252 211 77); Body = (Rgb 203 213 225)
}

$form = New-Object System.Windows.Forms.Form
$form.Text = 'Dilly DMZ Deploy'
$form.Size = New-Object System.Drawing.Size(1180, 800)
$form.MinimumSize = New-Object System.Drawing.Size(980, 640)
$form.StartPosition = 'CenterScreen'
$form.BackColor = $C.Bg; $form.ForeColor = $C.Text
$form.Font = New-Object System.Drawing.Font('Segoe UI', 10)

function New-Btn($parent, $text, $x, $y, $color, $w = 200) {
  $btn = New-Object System.Windows.Forms.Button
  $btn.Text = $text; $btn.Location = "$x,$y"; $btn.Size = "$w,34"
  $btn.FlatStyle = 'Flat'; $btn.FlatAppearance.BorderSize = 0
  $btn.BackColor = $color; $btn.ForeColor = (Rgb 6 9 17)
  $btn.Font = New-Object System.Drawing.Font('Segoe UI', 9.5, [System.Drawing.FontStyle]::Bold)
  $parent.Controls.Add($btn); return $btn
}
function New-Label($parent, $text, $x, $y, $bold = $false) {
  $l = New-Object System.Windows.Forms.Label
  $l.Text = $text; $l.Location = "$x,$y"; $l.AutoSize = $true
  if ($bold) { $l.Font = New-Object System.Drawing.Font('Segoe UI', 11, [System.Drawing.FontStyle]::Bold) } else { $l.ForeColor = $C.Dim }
  $parent.Controls.Add($l); return $l
}
function Confirm($text) {
  [System.Windows.Forms.MessageBox]::Show($text, 'Dilly DMZ Deploy', 'YesNo', 'Warning') -eq 'Yes'
}

# ---------------------------------------------------------------- output + status bar
$out = New-Object System.Windows.Forms.RichTextBox
$out.Dock = 'Fill'; $out.ReadOnly = $true; $out.WordWrap = $false
$out.BackColor = $C.Deep; $out.ForeColor = $C.Body
$out.Font = New-Object System.Drawing.Font('Consolas', 9.5); $out.BorderStyle = 'None'
$form.Controls.Add($out)

$statusBar = New-Object System.Windows.Forms.Label
$statusBar.Dock = 'Bottom'; $statusBar.Height = 26; $statusBar.Padding = '8,4,0,0'
$statusBar.Text = "Ready. Needs SSH access to $PiHost (lab network)."
$statusBar.BackColor = $C.Panel
$form.Controls.Add($statusBar)

$ansi = [regex]'\x1b\[[0-9;]*m'
function Add-Line([string]$line) {
  $line = $ansi.Replace($line, '')
  $color = $C.Body
  if ($line -match '^\s*ok\b')                      { $color = $C.Ok }
  elseif ($line -match 'error|!!|FAIL|denied')     { $color = $C.Bad }
  elseif ($line -match '^(==>|> )')                 { $color = $C.Warn }
  $out.SelectionStart = $out.TextLength; $out.SelectionLength = 0
  $out.SelectionColor = $color
  $out.AppendText($line + "`n")
  $out.ScrollToCaret()
}

# ---------------------------------------------------------------- header: Pi health
$header = New-Object System.Windows.Forms.Panel
$header.Dock = 'Top'; $header.Height = 46; $header.BackColor = $C.Panel
$form.Controls.Add($header)
$hTitle = New-Label $header 'Dilly DMZ' 12 11 $true
$health = New-Label $header 'Pi: checking...' 110 14
$health.ForeColor = $C.Body

# ---------------------------------------------------------------- tabs
$tabs = New-Object System.Windows.Forms.TabControl
$tabs.Dock = 'Top'; $tabs.Height = 360
$form.Controls.Add($tabs)
function New-Tab($name) {
  $t = New-Object System.Windows.Forms.TabPage
  $t.Text = $name; $t.BackColor = $C.Bg; $t.ForeColor = $C.Text; $t.Padding = '10,10,10,10'
  $tabs.TabPages.Add($t); return $t
}
$tabDeploy = New-Tab 'Deploy'
$tabCont   = New-Tab 'Containers'
$tabTools  = New-Tab 'Pi & tools'

# dock order: header, tabs, then output fills the rest
$out.BringToFront()

# ================================================================ process runners
# Streaming: one at a time, output goes to the pane (deploy script, logs, commands).
# Captures: run in the background and hand their lines to a callback (lists, health).
$script:proc = $null
$script:readers = @()
$script:onStreamDone = $null
$script:captures = New-Object System.Collections.ArrayList

function New-Proc([string]$file, [string]$arguments, [bool]$stdin) {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $file; $psi.Arguments = $arguments
  $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
  $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true; $psi.RedirectStandardInput = $stdin
  $p = New-Object System.Diagnostics.Process
  $p.StartInfo = $psi
  [void]$p.Start()
  return $p
}
# Remote shell script fed on stdin: no quoting problems.
function Start-SshProc([string]$remoteScript) {
  $p = New-Proc $Ssh "-o BatchMode=yes -o ConnectTimeout=8 $PiHost ""bash -s""" $true
  $p.StandardInput.Write(($remoteScript -replace "`r", '') + "`n")
  $p.StandardInput.Close()
  return $p
}

function Set-Busy([bool]$busy) {
  foreach ($b in $script:busyButtons) { $b.Enabled = -not $busy }
  $btnStop.Enabled = $busy
}

function Watch-Stream($p, [string]$label, $onDone) {
  $script:proc = $p
  $script:onStreamDone = $onDone
  $script:readers = @(
    @{ Stream = $p.StandardOutput; Task = $p.StandardOutput.ReadLineAsync() },
    @{ Stream = $p.StandardError;  Task = $p.StandardError.ReadLineAsync() }
  )
  $statusBar.Text = "$label..."
  Set-Busy $true
}

function Start-Run([string[]]$scriptArgs, [string]$label) {
  if ($script:proc) { return }
  if (-not (Test-Path $GitBash)) { [System.Windows.Forms.MessageBox]::Show("Git Bash not found at $GitBash"); return }
  $out.Clear()
  $all = @($scriptArgs)
  if ($dry.Checked) { $all += '--dry-run' }
  Add-Line ('> deploy-dmz ' + ($all -join ' '))
  $unixScript = '/' + $Script.Substring(0,1).ToLower() + ($Script.Substring(2) -replace '\\','/')
  $p = New-Proc $GitBash ('"' + $unixScript + '" ' + (($all | ForEach-Object { '"' + $_ + '"' }) -join ' ')) $false
  Watch-Stream $p $label $null
}

function Start-Remote([string]$remoteScript, [string]$label, $onDone = $null, [bool]$clear = $true) {
  if ($script:proc) { [System.Windows.Forms.MessageBox]::Show('Something is still running. Press Stop first.', 'Dilly DMZ Deploy'); return }
  if ($clear) { $out.Clear() }
  Add-Line "> $label"
  Watch-Stream (Start-SshProc $remoteScript) $label $onDone
}

function Start-Capture([string]$remoteScript, $onDone) {
  $p = Start-SshProc $remoteScript
  $job = @{ Proc = $p; Lines = (New-Object System.Collections.ArrayList); OnDone = $onDone
            Readers = @(@{ Stream = $p.StandardOutput; Task = $p.StandardOutput.ReadLineAsync() },
                        @{ Stream = $p.StandardError;  Task = $p.StandardError.ReadLineAsync() }) }
  [void]$script:captures.Add($job)
}

function Drain($readers, $sink) {
  $open = 0
  foreach ($r in $readers) {
    while ($r.Task -and $r.Task.IsCompleted) {
      $line = $r.Task.Result
      if ($null -eq $line) { $r.Task = $null; break }
      & $sink $line
      $r.Task = $r.Stream.ReadLineAsync()
    }
    if ($r.Task) { $open++ }
  }
  return $open
}

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 150
$timer.Add_Tick({
  # single UI thread: safe to touch controls here
  $open = Drain $script:readers { param($l) Add-Line $l }
  if ($script:proc -and $script:proc.HasExited -and $open -eq 0) {
    $code = $script:proc.ExitCode
    $script:proc = $null
    Set-Busy $false
    if ($code -eq 0) { $statusBar.Text = 'Finished OK.' } else { $statusBar.Text = "Finished with errors (exit $code)." }
    Add-Line ('---- exit ' + $code + ' ----')
    $cb = $script:onStreamDone; $script:onStreamDone = $null
    if ($cb) { & $cb $code }
    if ($env:DMZ_GUI_SELFTEST -and $script:selftestDone) { & $script:selftestDone }
  }
  foreach ($job in @($script:captures)) {
    $lines = $job.Lines
    $openC = Drain $job.Readers { param($l) [void]$lines.Add($l) }
    if ($job.Proc.HasExited -and $openC -eq 0) {
      $script:captures.Remove($job)
      & $job.OnDone @($job.Lines) $job.Proc.ExitCode
    }
  }
})
$timer.Start()

# ================================================================ Deploy tab
New-Label $tabDeploy 'Services' 10 8 $true | Out-Null
$list = New-Object System.Windows.Forms.CheckedListBox
$list.Location = '10,36'; $list.Size = '230,280'; $list.CheckOnClick = $true
$list.BackColor = $C.Deep; $list.ForeColor = $C.Text; $list.BorderStyle = 'FixedSingle'
$Services | ForEach-Object { [void]$list.Items.Add($_) }
$tabDeploy.Controls.Add($list)

$allBox = New-Object System.Windows.Forms.CheckBox
$allBox.Text = 'Select all'; $allBox.Location = '260,40'; $allBox.AutoSize = $true
$allBox.Add_CheckedChanged({ for ($i = 0; $i -lt $list.Items.Count; $i++) { $list.SetItemChecked($i, $allBox.Checked) } })
$tabDeploy.Controls.Add($allBox)
$dry = New-Object System.Windows.Forms.CheckBox
$dry.Text = 'Dry run (show only)'; $dry.Location = '260,68'; $dry.AutoSize = $true
$tabDeploy.Controls.Add($dry)
$noBuild = New-Object System.Windows.Forms.CheckBox
$noBuild.Text = 'Skip image build'; $noBuild.Location = '260,96'; $noBuild.AutoSize = $true
$tabDeploy.Controls.Add($noBuild)

$btnDeploy  = New-Btn $tabDeploy 'Deploy selected'  480 36  (Rgb 245 184 46)
$btnRestart = New-Btn $tabDeploy 'Restart selected' 480 78  (Rgb 52 211 153)
$btnStatus  = New-Btn $tabDeploy 'Status (all)'     480 120 (Rgb 56 189 248)
$btnLogs    = New-Btn $tabDeploy 'Follow logs'      480 162 (Rgb 148 163 184)
$btnStop    = New-Btn $tabDeploy 'Stop'             480 204 (Rgb 244 63 94)
$deployHelp = New-Label $tabDeploy "Deploy copies your local code to the Pi, rebuilds the ticked services and checks their health.`nRestart / Logs need no rebuild. Stop ends whatever is running below (logs, a deploy, a command)." 260 260

function Get-Selected { @($list.CheckedItems | ForEach-Object { [string]$_ }) }
function Need-Selection {
  $sel = Get-Selected
  if ($sel.Count -eq 0) { [System.Windows.Forms.MessageBox]::Show('Tick at least one service first.', 'Dilly DMZ Deploy'); return $null }
  return ,$sel
}
$btnDeploy.Add_Click({
  $sel = Need-Selection; if (-not $sel) { return }
  $a = @($sel); if ($noBuild.Checked) { $a += '--no-build' }
  Start-Run $a ('Deploying ' + ($sel -join ', '))
})
$btnRestart.Add_Click({
  $sel = Need-Selection; if (-not $sel) { return }
  Start-Run (@($sel) + '--restart') ('Restarting ' + ($sel -join ', '))
})
$btnStatus.Add_Click({ Start-Run @('status') 'Checking status' })
$btnLogs.Add_Click({
  $sel = Need-Selection; if (-not $sel) { return }
  Start-Run (@($sel) + '--logs') 'Following logs (press Stop to end)'
})
$btnStop.Add_Click({
  if ($script:proc -and -not $script:proc.HasExited) {
    & taskkill.exe /PID $script:proc.Id /T /F | Out-Null   # bash/ssh and children
    Add-Line '---- stopped ----'
  }
})

# ================================================================ Containers tab
$lv = New-Object System.Windows.Forms.ListView
$lv.View = 'Details'; $lv.FullRowSelect = $true; $lv.MultiSelect = $true; $lv.HideSelection = $false
$lv.Location = '10,10'; $lv.Size = '820,306'; $lv.Anchor = 'Top,Left,Right,Bottom'
$lv.BackColor = $C.Deep; $lv.ForeColor = $C.Text; $lv.BorderStyle = 'FixedSingle'
foreach ($col in @(@('Container', 250), @('State', 90), @('Status', 200), @('CPU', 80), @('Memory', 180))) {
  [void]$lv.Columns.Add($col[0], $col[1])
}
$tabCont.Controls.Add($lv)

$cx = 850
$btnCRefresh = New-Btn $tabCont 'Refresh'           $cx 10  (Rgb 56 189 248) 260
$btnCStart   = New-Btn $tabCont 'Start'             $cx 52  (Rgb 52 211 153) 125
$btnCStop    = New-Btn $tabCont 'Stop'              ($cx + 135) 52 (Rgb 244 63 94) 125
$btnCRestart = New-Btn $tabCont 'Restart'           $cx 94  (Rgb 245 184 46) 260
$btnCLogs    = New-Btn $tabCont 'Last 200 log lines' $cx 136 (Rgb 148 163 184) 260
$btnCFollow  = New-Btn $tabCont 'Follow logs'       $cx 178 (Rgb 148 163 184) 260
foreach ($b in @($btnCRefresh, $btnCStart, $btnCStop, $btnCRestart, $btnCLogs, $btnCFollow)) { $b.Anchor = 'Top,Right' }
$autoBox = New-Object System.Windows.Forms.CheckBox
$autoBox.Text = 'Refresh every 10 s'; $autoBox.Location = "$cx,224"; $autoBox.AutoSize = $true; $autoBox.Checked = $true; $autoBox.Anchor = 'Top,Right'
$tabCont.Controls.Add($autoBox)
$cHelp = New-Label $tabCont 'Select one or more rows (Ctrl/Shift-click).' $cx 252
$cHelp.Anchor = 'Top,Right'

$script:contBusy = $false
function Update-Containers {
  if ($script:contBusy) { return }
  $script:contBusy = $true
  Start-Capture @'
sudo docker ps -a --format '{{.Names}}|{{.State}}|{{.Status}}'
echo '---'
sudo docker stats --no-stream --format '{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}'
'@ {
    param($lines, $code)
    $script:contBusy = $false
    if ($code -ne 0) { $statusBar.Text = "Could not list containers (ssh exit $code)."; return }
    $stats = @{}; $rows = @(); $inStats = $false
    foreach ($l in $lines) {
      if ($l -eq '---') { $inStats = $true; continue }
      $f = $l.Split('|')
      if ($f.Count -lt 3) { continue }
      if ($inStats) { $stats[$f[0]] = $f } else { $rows += ,$f }
    }
    $selected = @($lv.SelectedItems | ForEach-Object { $_.Text })
    $lv.BeginUpdate(); $lv.Items.Clear()
    foreach ($r in ($rows | Sort-Object { $_[0] })) {
      $it = New-Object System.Windows.Forms.ListViewItem($r[0])
      [void]$it.SubItems.Add($r[1]); [void]$it.SubItems.Add($r[2])
      $s = $stats[$r[0]]
      [void]$it.SubItems.Add($(if ($s) { $s[1] } else { '' }))
      [void]$it.SubItems.Add($(if ($s) { $s[2] } else { '' }))
      $it.ForeColor = $(if ($r[1] -eq 'running') { $C.Ok } elseif ($r[1] -eq 'exited') { $C.Dim } else { $C.Warn })
      if ($selected -contains $r[0]) { $it.Selected = $true }
      [void]$lv.Items.Add($it)
    }
    $lv.EndUpdate()
  }
}

$safeName = '^[A-Za-z0-9][A-Za-z0-9_.-]*$'
function Get-Chosen([bool]$single = $false) {
  $names = @($lv.SelectedItems | ForEach-Object { $_.Text } | Where-Object { $_ -match $safeName })
  if ($names.Count -eq 0) { [System.Windows.Forms.MessageBox]::Show('Select a container first.', 'Dilly DMZ Deploy'); return $null }
  if ($single -and $names.Count -gt 1) { $names = @($names[0]) }
  return ,$names
}
function Invoke-DockerAction([string]$verb) {
  $names = Get-Chosen; if (-not $names) { return }
  if ($verb -eq 'stop') {
    $core = @($names | Where-Object { $CoreContainers -contains $_ })
    $msg = "Stop $($names -join ', ')?"
    if ($core.Count) { $msg += "`n`n$($core -join ' and ') hold every game's saved data: games stop saving until you start it again." }
    if (-not (Confirm $msg)) { return }
  }
  Start-Remote "sudo docker $verb $($names -join ' ')" "docker $verb $($names -join ', ')" { param($code) Update-Containers }
}
$btnCRefresh.Add_Click({ Update-Containers })
$btnCStart.Add_Click({ Invoke-DockerAction 'start' })
$btnCStop.Add_Click({ Invoke-DockerAction 'stop' })
$btnCRestart.Add_Click({ Invoke-DockerAction 'restart' })
$btnCLogs.Add_Click({
  $n = Get-Chosen $true; if (-not $n) { return }
  Start-Remote "sudo docker logs --tail 200 $($n[0]) 2>&1" "last 200 log lines of $($n[0])"
})
$btnCFollow.Add_Click({
  $n = Get-Chosen $true; if (-not $n) { return }
  Start-Remote "sudo docker logs -f --tail 50 $($n[0]) 2>&1" "following $($n[0]) (press Stop on the Deploy tab or here)"
})
$lv.Add_DoubleClick({ $btnCLogs.PerformClick() })

# ================================================================ Pi & tools tab
New-Label $tabTools 'Data' 10 8 $true | Out-Null
$btnBackup   = New-Btn $tabTools 'Back up database now'      10 36  (Rgb 245 184 46) 260
$btnBkFolder = New-Btn $tabTools 'Open backups folder'       10 78  (Rgb 148 163 184) 260
$btnBkList   = New-Btn $tabTools 'List backups on the Pi'    10 120 (Rgb 148 163 184) 260
New-Label $tabTools "Backups: a compressed copy of the whole database, kept on the Pi (last 14)`nand copied to Documents\Dilly Backups on this PC." 10 162 | Out-Null

New-Label $tabTools 'Open' 300 8 $true | Out-Null
$btnAdmin  = New-Btn $tabTools 'Admin site'               300 36  (Rgb 56 189 248) 240
$btnRedis  = New-Btn $tabTools 'Redis viewer'             300 78  (Rgb 56 189 248) 240
$btnPg     = New-Btn $tabTools 'Postgres viewer'          300 120 (Rgb 56 189 248) 240
New-Label $tabTools "Opens the SSH tunnel (closes with this app)`nand the page in your browser." 300 162 | Out-Null

New-Label $tabTools 'Pi' 570 8 $true | Out-Null
$btnPiInfo  = New-Btn $tabTools 'Pi details'               570 36  (Rgb 148 163 184) 240
$btnClean   = New-Btn $tabTools 'Free disk space (Docker)' 570 78  (Rgb 52 211 153) 240
$btnUpdates = New-Btn $tabTools 'Check OS updates'         570 120 (Rgb 148 163 184) 240
$btnReboot  = New-Btn $tabTools 'Reboot Pi'                570 162 (Rgb 244 63 94) 240

New-Label $tabTools 'Run a command on the Pi' 830 8 $true | Out-Null
$cmdBox = New-Object System.Windows.Forms.TextBox
$cmdBox.Location = '830,40'; $cmdBox.Size = '300,26'; $cmdBox.BackColor = $C.Deep; $cmdBox.ForeColor = $C.Text
$cmdBox.Font = New-Object System.Drawing.Font('Consolas', 10); $cmdBox.Anchor = 'Top,Left,Right'
$tabTools.Controls.Add($cmdBox)
$btnRunCmd = New-Btn $tabTools 'Run' 830 74 (Rgb 245 184 46) 120
New-Label $tabTools "Runs as your Pi user (add sudo yourself).`nExample: sudo docker system df" 830 114 | Out-Null

$btnBackup.Add_Click({
  Start-Remote @'
set -euo pipefail
dir=/var/backups/dilly
sudo mkdir -p "$dir"
f="$dir/dillygaming-$(date +%Y%m%d-%H%M%S).sql.gz"
echo "==> dumping the database (pg_dump inside dilly-postgres-1)"
sudo docker exec dilly-postgres-1 sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' | gzip | sudo tee "$f" >/dev/null
sudo chmod 640 "$f"
# keep the newest 14
ls -1t "$dir"/dillygaming-*.sql.gz | tail -n +15 | xargs -r sudo rm -f
echo "  ok saved $f ($(du -h "$f" | cut -f1))"
echo "BACKUP=$f"
'@ 'Backing up the database' {
    param($code)
    if ($code -ne 0) { return }
    $last = ($out.Lines | Where-Object { $_ -like 'BACKUP=*' } | Select-Object -Last 1)
    if (-not $last) { return }
    $remote = $last.Substring(7)
    New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
    Add-Line "==> copying to $BackupDir"
    # the file is root-only on the Pi: stream it with sudo instead of scp
    $dest = Join-Path $BackupDir ([IO.Path]::GetFileName($remote))
    $p = New-Proc $Ssh "-o BatchMode=yes $PiHost ""sudo cat $remote""" $false
    $fs = [IO.File]::Create($dest)
    $p.StandardOutput.BaseStream.CopyTo($fs); $fs.Close(); $p.WaitForExit()
    if ($p.ExitCode -eq 0) { Add-Line ("  ok copied to $dest ({0:N0} KB)" -f ((Get-Item $dest).Length / 1KB)) }
    else { Add-Line "  error: copy failed (ssh exit $($p.ExitCode))" }
  }
})
$btnBkFolder.Add_Click({ New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null; Start-Process explorer.exe $BackupDir })
$btnBkList.Add_Click({ Start-Remote 'sudo ls -lh /var/backups/dilly 2>/dev/null || echo "no backups yet"' 'Backups on the Pi' })

# ---- tunnel + browser
$script:tunnel = $null
function Test-Port([int]$port) {
  $c = New-Object System.Net.Sockets.TcpClient
  try { $ar = $c.BeginConnect('127.0.0.1', $port, $null, $null); return ($ar.AsyncWaitHandle.WaitOne(300) -and $c.Connected) } catch { return $false } finally { $c.Close() }
}
function Open-Tunneled([int]$port, [string]$url) {
  if (-not (Test-Port $port)) {
    if (-not $script:tunnel -or $script:tunnel.HasExited) {
      $statusBar.Text = 'Opening the SSH tunnel...'
      $script:tunnel = Start-Process $Ssh -ArgumentList '-N', '-o', 'BatchMode=yes', '-o', 'ExitOnForwardFailure=yes', "$PiHost-admin" -WindowStyle Hidden -PassThru
    }
    $deadline = (Get-Date).AddSeconds(10)
    while (-not (Test-Port $port) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 300 }
    if (-not (Test-Port $port)) { $statusBar.Text = "Tunnel did not come up on port $port (is $PiHost-admin in ~/.ssh/config?)."; return }
  }
  $statusBar.Text = "Tunnel up: $url"
  Start-Process $url
}
$btnAdmin.Add_Click({ Open-Tunneled 8089 'http://localhost:8089' })
$btnRedis.Add_Click({ Open-Tunneled 5540 'http://localhost:5540' })
$btnPg.Add_Click({ Open-Tunneled 8090 'http://localhost:8090' })

$btnPiInfo.Add_Click({
  Start-Remote @'
echo "==> $(hostname) · $(uptime -p)"
echo "temperature: $(( $(cat /sys/class/thermal/thermal_zone0/temp) / 1000 )) C · power: $(sudo vcgencmd get_throttled 2>/dev/null | cut -d= -f2) (0x0 = fine)"
echo; free -h; echo; df -h / /var/lib/docker 2>/dev/null | awk '!seen[$0]++'
echo; echo "==> Docker disk use"; sudo docker system df
echo; echo "==> Firewall"; sudo ufw status | head -12
'@ 'Pi details'
})
$btnClean.Add_Click({
  if (-not (Confirm "Delete unused Docker images and old build cache on the Pi?`n`nRunning containers are not touched. The next deploy of a service may take longer.")) { return }
  Start-Remote @'
echo "==> before"; sudo docker system df
sudo docker image prune -f
sudo docker builder prune -f --filter until=72h
echo "==> after"; sudo docker system df
'@ 'Freeing disk space'
})
$btnUpdates.Add_Click({ Start-Remote 'sudo apt-get update -qq >/dev/null 2>&1; apt list --upgradable 2>/dev/null | tail -n +2 | head -40; echo "(install with: sudo apt-get upgrade)"' 'Checking for OS updates' })
$btnReboot.Add_Click({
  if (-not (Confirm "Reboot the Pi now?`n`nEvery game goes offline for about two minutes, then the containers start again by themselves.")) { return }
  Start-Remote 'echo "rebooting..."; sudo systemctl reboot' 'Rebooting the Pi'
})
$btnRunCmd.Add_Click({
  $cmd = $cmdBox.Text.Trim(); if (-not $cmd) { return }
  Start-Remote $cmd $cmd
})
$cmdBox.Add_KeyDown({ if ($_.KeyCode -eq 'Enter') { $_.SuppressKeyPress = $true; $btnRunCmd.PerformClick() } })

# buttons that start a streaming job are disabled while one runs
$script:busyButtons = @($btnDeploy, $btnRestart, $btnStatus, $btnLogs, $btnCStart, $btnCStop, $btnCRestart, $btnCLogs, $btnCFollow,
                        $btnBackup, $btnBkList, $btnPiInfo, $btnClean, $btnUpdates, $btnReboot, $btnRunCmd)
# Stop on the Containers / tools tabs too
$btnStop2 = New-Btn $tabCont 'Stop following' $cx 280 (Rgb 244 63 94) 260
$btnStop2.Anchor = 'Top,Right'
$btnStop2.Add_Click({ $btnStop.PerformClick() })
Set-Busy $false

# ================================================================ header health
$script:healthBusy = $false
function Update-Health {
  if ($script:healthBusy) { return }
  $script:healthBusy = $true
  Start-Capture @'
echo "temp=$(( $(cat /sys/class/thermal/thermal_zone0/temp) / 1000 ))"
echo "load=$(cut -d' ' -f1 /proc/loadavg)"
free -m | awk '/Mem:/{printf "mem=%.1f / %.1f GB\n", $3/1024, $2/1024}'
df -h / | awk 'NR==2{print "disk=" $3 " / " $2 " (" $5 ")"}'
echo "up=$(uptime -p | sed 's/^up //')"
echo "thr=$(sudo vcgencmd get_throttled 2>/dev/null | cut -d= -f2)"
echo "ctr=$(sudo docker ps -q | wc -l)/$(sudo docker ps -aq | wc -l)"
'@ {
    param($lines, $code)
    $script:healthBusy = $false
    if ($code -ne 0) { $health.Text = "Pi: unreachable over SSH ($PiHost)"; $health.ForeColor = $C.Bad; return }
    $v = @{}; foreach ($l in $lines) { $i = $l.IndexOf('='); if ($i -gt 0) { $v[$l.Substring(0, $i)] = $l.Substring($i + 1) } }
    $power = if ($v.thr -eq '0x0') { 'power OK' } else { "power warning $($v.thr)" }
    $health.Text = "Pi  {0} C  ·  load {1} (4 cores)  ·  RAM {2}  ·  disk {3}  ·  {4} containers running  ·  up {5}  ·  {6}" -f $v.temp, $v.load, $v.mem, $v.disk, $v.ctr, $v.up, $power
    $hot = ([int]('0' + $v.temp)) -ge 75
    $health.ForeColor = $(if ($hot -or $v.thr -ne '0x0') { $C.Warn } else { $C.Body })
  }
}

$slow = New-Object System.Windows.Forms.Timer
$slow.Interval = 10000
$script:tick = 0
$slow.Add_Tick({
  $script:tick++
  if ($autoBox.Checked -and $tabs.SelectedTab -eq $tabCont) { Update-Containers }
  if ($script:tick % 3 -eq 0) { Update-Health }
})
$slow.Start()
$tabs.Add_SelectedIndexChanged({ if ($tabs.SelectedTab -eq $tabCont) { Update-Containers } })
$form.Add_Shown({ Update-Health; Update-Containers })

$form.Add_FormClosing({
  if ($script:proc -and -not $script:proc.HasExited) { & taskkill.exe /PID $script:proc.Id /T /F | Out-Null }
  if ($script:tunnel -and -not $script:tunnel.HasExited) { $script:tunnel.Kill() }
})

# DMZ_GUI_SELFTEST=<file>: click Status on open; when it finishes, save the header, the
# container list and the output to <file>, then close (for testing).
if ($env:DMZ_GUI_SELFTEST) {
  $script:selftestDone = {
    $rows = @($lv.Items | ForEach-Object { ($_.SubItems | ForEach-Object { $_.Text }) -join ' | ' })
    (@("HEADER: $($health.Text)", 'CONTAINERS:') + $rows + @('OUTPUT:', $out.Text)) | Set-Content -Encoding utf8 $env:DMZ_GUI_SELFTEST
    $form.Close()
  }
  $form.Add_Shown({ $btnStatus.PerformClick() })
}
[void]$form.ShowDialog()
