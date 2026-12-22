$ErrorActionPreference='Stop'
if($PSScriptRoot -ne (Join-Path $HOME '.skillrelay') -or $PSVersionTable.PSVersion.Major -lt 7){throw 'Use installed copy with PowerShell 7'}
$lock=[IO.File]::Open("$PSScriptRoot/sync.lock",'Open','ReadWrite','None')
try{
    & "$PSScriptRoot/node.exe" "$PSScriptRoot/vault.cjs" skills
    if($LASTEXITCODE){throw 'Sync incomplete'}
    [IO.File]::Move("$PSScriptRoot/pending.bin","$PSScriptRoot/base.bin",$true)
    if((Get-Content "$PSScriptRoot/conflicts.json" -Raw|ConvertFrom-Json).Count){throw 'Check conflicts.json before continuing'}
}finally{$lock.Dispose()}
