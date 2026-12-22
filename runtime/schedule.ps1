param([switch]$Disable)
$ErrorActionPreference='Stop'
if($PSScriptRoot -ne (Join-Path $HOME '.skillrelay') -or $PSVersionTable.PSVersion.Major -lt 7){throw 'Run installed copy from PowerShell 7'}
$name='SkillRelay - Weekly review'
$exe=(Get-Process -Id $PID).Path
$argsText="-NoProfile -NonInteractive -WindowStyle Hidden -File ""$PSScriptRoot\care\weekly.ps1"""
$old=Get-ScheduledTask -TaskName $name -TaskPath '\' -ErrorAction SilentlyContinue
if($old){
    if($old.Actions.Count -ne 1 -or $old.Actions[0].Arguments -cne $argsText -or $old.Actions[0].Execute -ne $exe){throw 'Unrelated task'}
    if($Disable){Disable-ScheduledTask -InputObject $old}else{Enable-ScheduledTask -InputObject $old}
}elseif(!$Disable){
    $trigger=New-ScheduledTaskTrigger -Weekly -DaysOfWeek Friday -At '16:00'
    $run=New-ScheduledTaskAction -Execute $exe -Argument $argsText -WorkingDirectory "$PSScriptRoot\care"
    $who=New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
    Register-ScheduledTask -TaskName $name -Trigger $trigger -Action $run -Principal $who
}
