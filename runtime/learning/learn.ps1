[CmdletBinding()]
param(
    [Parameter(Mandatory,Position=0)]
    [ValidateSet('status','show','probe','record','confirm','dismiss','pause','resume','undo')]
    [string]$Action,
    [Parameter(Position=1)]
    [string]$Json='{}'
)
$ErrorActionPreference='Stop'
$vaultDir=Join-Path $HOME '.skillrelay'
$nodeExe=Join-Path $HOME '.skillrelay\node.exe'
if (!(Test-Path -LiteralPath $nodeExe)) {
    $nodeExe=(Get-Command node.exe -CommandType Application|Select-Object -First 1).Source
}
$lock=[IO.File]::Open((Join-Path $vaultDir 'sync.lock'),'OpenOrCreate','ReadWrite','None')
$prior=$env:SKILL_LEARNING_LOCKED
try {
    $env:SKILL_LEARNING_LOCKED='1'
    $OutputEncoding=[Text.UTF8Encoding]::new($false)
    $Json | & $nodeExe "$PSScriptRoot\learn.cjs" $Action
    if ($LASTEXITCODE) {throw 'No automatic change. Check the reported cause.'}
} finally {
    $env:SKILL_LEARNING_LOCKED=$prior
    $lock.Dispose()
}
