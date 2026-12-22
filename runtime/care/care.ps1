param(
    [ValidateSet('scan','run','review','apply','undo','compare','trial','plan','sign','commit','restore','pause','resume')]
    [string]$Mode='scan',
    [string]$Id='',
    [string]$Pair=''
)
$ErrorActionPreference='Stop'
$py=Join-Path $PSScriptRoot 'python\python.exe'
if(!(Test-Path -LiteralPath $py)){$py=Join-Path $PSScriptRoot '.wheels\local\python.exe'}
$lock=$null
try {
    if($Mode -in 'review','apply','install','undo','pause','resume','compare','trial','plan','sign','commit','restore'){
        $lock=[IO.File]::Open("$HOME\.skillrelay\sync.lock",'Open','ReadWrite','None')
        $env:CARE_SYNC_LOCKED='1'
    }
    & $py -B -E -s "$PSScriptRoot\care.py" $Mode $Id $Pair
    if($LASTEXITCODE){throw "Skill maintenance exited with code $LASTEXITCODE"}
} finally {
    if($lock){$lock.Dispose()}
    $env:CARE_SYNC_LOCKED=$null
}
