# Dilly DMZ Deploy: a small Windows window around deploy-dmz.sh (README section 13.3).
# Pick services, then Deploy / Restart / Status / Logs. Output streams into the window.
# Launch: powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File deploy-dmz-gui.ps1
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$Script   = Join-Path $PSScriptRoot 'deploy-dmz.sh'
$GitBash  = 'C:\Program Files\Git\bin\bash.exe'
$Services = @('dillyverse','dilly-strike','dilly-gone-mad','dilly-hub','rome-royale',
              'empire-tycoon','dilly-exchange','dilly-auth','dilly-admin-auth','viewers')

$form = New-Object System.Windows.Forms.Form
$form.Text = 'Dilly DMZ Deploy'
$form.Size = New-Object System.Drawing.Size(960, 680)
$form.StartPosition = 'CenterScreen'
$form.BackColor = [System.Drawing.Color]::FromArgb(11, 18, 34)
$form.ForeColor = [System.Drawing.Color]::FromArgb(241, 245, 249)
$form.Font = New-Object System.Drawing.Font('Segoe UI', 10)

$left = New-Object System.Windows.Forms.Panel
$left.Dock = 'Left'; $left.Width = 240; $left.Padding = '12,12,12,12'
$form.Controls.Add($left)

$title = New-Object System.Windows.Forms.Label
$title.Text = 'Services'; $title.Font = New-Object System.Drawing.Font('Segoe UI', 12, [System.Drawing.FontStyle]::Bold)
$title.AutoSize = $true; $title.Location = '12,10'
$left.Controls.Add($title)

$list = New-Object System.Windows.Forms.CheckedListBox
$list.Location = '12,40'; $list.Size = '214,250'; $list.CheckOnClick = $true
$list.BackColor = [System.Drawing.Color]::FromArgb(4, 7, 15); $list.ForeColor = $form.ForeColor
$list.BorderStyle = 'FixedSingle'
$Services | ForEach-Object { [void]$list.Items.Add($_) }
$left.Controls.Add($list)

$allBox = New-Object System.Windows.Forms.CheckBox
$allBox.Text = 'Select all'; $allBox.Location = '12,296'; $allBox.AutoSize = $true
$allBox.Add_CheckedChanged({ for ($i = 0; $i -lt $list.Items.Count; $i++) { $list.SetItemChecked($i, $allBox.Checked) } })
$left.Controls.Add($allBox)

$dry = New-Object System.Windows.Forms.CheckBox
$dry.Text = 'Dry run (show only)'; $dry.Location = '12,322'; $dry.AutoSize = $true
$left.Controls.Add($dry)

$noBuild = New-Object System.Windows.Forms.CheckBox
$noBuild.Text = 'Skip image build'; $noBuild.Location = '12,348'; $noBuild.AutoSize = $true
$left.Controls.Add($noBuild)

function New-Btn($text, $y, $r, $g, $b) {
  $btn = New-Object System.Windows.Forms.Button
  $btn.Text = $text; $btn.Location = "12,$y"; $btn.Size = '214,36'
  $btn.FlatStyle = 'Flat'; $btn.FlatAppearance.BorderSize = 0
  $btn.BackColor = [System.Drawing.Color]::FromArgb($r, $g, $b)
  $btn.ForeColor = [System.Drawing.Color]::FromArgb(6, 9, 17)
  $btn.Font = New-Object System.Drawing.Font('Segoe UI', 10, [System.Drawing.FontStyle]::Bold)
  $left.Controls.Add($btn); return $btn
}
$btnDeploy  = New-Btn 'Deploy selected'  386 245 184 46
$btnRestart = New-Btn 'Restart selected' 428 52 211 153
$btnStatus  = New-Btn 'Status (all)'     470 56 189 248
$btnLogs    = New-Btn 'Follow logs'      512 148 163 184
$btnStop    = New-Btn 'Stop'             554 244 63 94

$out = New-Object System.Windows.Forms.RichTextBox
$out.Dock = 'Fill'; $out.ReadOnly = $true; $out.WordWrap = $false
$out.BackColor = [System.Drawing.Color]::FromArgb(4, 7, 15); $out.ForeColor = [System.Drawing.Color]::FromArgb(203, 213, 225)
$out.Font = New-Object System.Drawing.Font('Consolas', 9.5); $out.BorderStyle = 'None'
$form.Controls.Add($out)
$out.BringToFront()

$statusBar = New-Object System.Windows.Forms.Label
$statusBar.Dock = 'Bottom'; $statusBar.Height = 26; $statusBar.Padding = '8,4,0,0'
$statusBar.Text = 'Ready. Needs SSH access to dmzpi (lab network).'
$statusBar.BackColor = [System.Drawing.Color]::FromArgb(16, 25, 46)
$form.Controls.Add($statusBar)

$script:proc = $null
$ansi = [regex]'\x1b\[[0-9;]*m'

function Add-Line([string]$line) {
  $line = $ansi.Replace($line, '')
  $color = [System.Drawing.Color]::FromArgb(203, 213, 225)
  if ($line -match '^\s*ok\b')            { $color = [System.Drawing.Color]::FromArgb(110, 231, 183) }
  elseif ($line -match 'error|!!|FAIL')   { $color = [System.Drawing.Color]::FromArgb(253, 164, 175) }
  elseif ($line -match '^==>')            { $color = [System.Drawing.Color]::FromArgb(252, 211, 77) }
  $out.SelectionStart = $out.TextLength; $out.SelectionLength = 0
  $out.SelectionColor = $color
  $out.AppendText($line + "`n")
  $out.ScrollToCaret()
}

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 150
$script:readers = @()
$timer.Add_Tick({
  # Drain finished async line reads (single-threaded: safe to touch the UI here)
  $open = 0
  foreach ($r in $script:readers) {
    while ($r.Task -and $r.Task.IsCompleted) {
      $line = $r.Task.Result
      if ($null -eq $line) { $r.Task = $null; break }
      Add-Line $line
      $r.Task = $r.Stream.ReadLineAsync()
    }
    if ($r.Task) { $open++ }
  }
  if ($script:proc -and $script:proc.HasExited -and $open -eq 0) {
    $code = $script:proc.ExitCode
    $script:proc = $null
    Set-Busy $false
    if ($code -eq 0) { $statusBar.Text = 'Finished OK.' } else { $statusBar.Text = "Finished with errors (exit $code)." }
    Add-Line ('---- exit ' + $code + ' ----')
    if ($env:DMZ_GUI_SELFTEST) { $out.Text | Set-Content -Encoding utf8 $env:DMZ_GUI_SELFTEST; $form.Close() }
  }
})
$timer.Start()

function Set-Busy([bool]$busy) {
  foreach ($b in @($btnDeploy, $btnRestart, $btnStatus, $btnLogs)) { $b.Enabled = -not $busy }
  $btnStop.Enabled = $busy
}
Set-Busy $false

function Get-Selected { @($list.CheckedItems | ForEach-Object { [string]$_ }) }

function Start-Run([string[]]$scriptArgs, [string]$label) {
  if ($script:proc) { return }
  if (-not (Test-Path $GitBash)) { [System.Windows.Forms.MessageBox]::Show("Git Bash not found at $GitBash"); return }
  $out.Clear()
  $all = @($scriptArgs)
  if ($dry.Checked) { $all += '--dry-run' }
  Add-Line ("> deploy-dmz " + ($all -join ' '))
  $statusBar.Text = "$label..."
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $GitBash
  $unixScript = '/' + $Script.Substring(0,1).ToLower() + ($Script.Substring(2) -replace '\\','/')
  $psi.Arguments = '"' + $unixScript + '" ' + (($all | ForEach-Object { '"' + $_ + '"' }) -join ' ')
  $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
  $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
  $p = New-Object System.Diagnostics.Process
  $p.StartInfo = $psi
  [void]$p.Start()
  $script:proc = $p
  $script:readers = @(
    @{ Stream = $p.StandardOutput; Task = $p.StandardOutput.ReadLineAsync() },
    @{ Stream = $p.StandardError;  Task = $p.StandardError.ReadLineAsync() }
  )
  Set-Busy $true
}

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
    # Kill bash and its ssh child
    & taskkill.exe /PID $script:proc.Id /T /F | Out-Null
    Add-Line '---- stopped ----'
  }
})
$form.Add_FormClosing({ if ($script:proc -and -not $script:proc.HasExited) { & taskkill.exe /PID $script:proc.Id /T /F | Out-Null } })

# DMZ_GUI_SELFTEST=<file>: click Status on open, save the output to <file>, then close (for testing).
if ($env:DMZ_GUI_SELFTEST) { $form.Add_Shown({ $btnStatus.PerformClick() }) }
[void]$form.ShowDialog()
