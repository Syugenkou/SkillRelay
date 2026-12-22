#requires -Version 7.2
[CmdletBinding()]param([switch]$Personal,[string]$Repository)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$program=(Get-Process -Id $PID).Path
$script=Join-Path $PSScriptRoot 'run.ps1'
$name=if($Personal){'SkillRelay - Personal cloud'}else{'SkillRelay - Cloud'}
$arguments='-NoProfile -NonInteractive -WindowStyle Hidden -File "'+$script+'"'
if($Personal){$arguments+=' -Personal'}
$task=Get-ScheduledTask -TaskName $name -TaskPath '\' -ErrorAction SilentlyContinue
if($task -and ($task.Actions.Count -ne 1 -or $task.Actions[0].Execute -ne $program -or $task.Actions[0].Arguments -cne $arguments)){throw 'Existing task has a different command'}
& $script -Personal:$Personal -Repository $Repository -Initialize
if(!$task){
    $who=[Security.Principal.WindowsIdentity]::GetCurrent().Name
    $action=New-ScheduledTaskAction -Execute $program -Argument $arguments -WorkingDirectory $root
    $user=New-ScheduledTaskPrincipal -UserId $who -LogonType Interactive -RunLevel Limited
    $triggers=@((New-ScheduledTaskTrigger -AtLogOn -User $who),(New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(10) -RepetitionInterval (New-TimeSpan -Minutes 10)))
    $opts=New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 8) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
    Register-ScheduledTask -TaskName $name -TaskPath '\' -Action $action -Trigger $triggers -Principal $user -Settings $opts | Out-Null
}
$state=(Get-ScheduledTask -TaskName $name -TaskPath '\' -ErrorAction Stop).State
$cfg=Get-Content -LiteralPath "$root\relay-data\config.json" -Raw | ConvertFrom-Json
Write-Output "Private library $($cfg.repository) · Windows task $state · 10 min"
Write-Output "Cloud startup arguments: $($cfg.repository) $($cfg.id) $($cfg.owner)"
Write-Output "Add this private library to your own Codex environment, then apply relay/STARTUP.md. See docs/cloud.md."
