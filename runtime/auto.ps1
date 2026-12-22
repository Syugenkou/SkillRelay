# Register only the local, read-only scan. Never enable an existing disabled task.
param([switch]$CheckOnly)
$ErrorActionPreference='Stop'
if($PSScriptRoot -ne (Join-Path $HOME '.skillrelay')){throw 'Use installed copy'}
$name='SkillRelay - Local scan'
$exe=Join-Path $PSScriptRoot 'care\python\pythonw.exe'
$arguments='-I -B "'+(Join-Path $PSScriptRoot 'care\care.py')+'" run'
if(!(Test-Path -LiteralPath $exe)){throw 'Missing runtime'}
if($CheckOnly){Write-Output $arguments;return}
$task=Get-ScheduledTask -TaskName $name -TaskPath '\' -ErrorAction SilentlyContinue
if($task){
    if($task.Actions.Count -ne 1 -or $task.Actions[0].Execute -ne $exe -or $task.Actions[0].Arguments -ne $arguments){throw 'Conflicting local scan task'}
    Write-Output $task.State
    return
}
$action=New-ScheduledTaskAction -Execute $exe -Argument $arguments -WorkingDirectory "$PSScriptRoot\care"
$trigger=New-ScheduledTaskTrigger -Weekly -DaysOfWeek Friday -At '14:00'
$who=New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
$options=New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
Register-ScheduledTask -TaskName $name -TaskPath '\' -Action $action -Trigger $trigger -Principal $who -Settings $options|Out-Null
Write-Output 'Ready'
