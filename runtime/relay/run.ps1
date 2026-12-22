#requires -Version 7.2
[CmdletBinding()]
param([switch]$Personal,[switch]$Initialize,[string]$Repository)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$expected=if($Personal){Join-Path $HOME '.personal-ai-vault'}else{Join-Path $HOME '.skillrelay'}
if($root -ne $expected -or $PSScriptRoot -ne "$root\relay"){throw 'Use the installed relay'}
$dir=Join-Path $root 'relay-data'
$cfg=Join-Path $dir 'config.json'
if($Personal){
    $bins=Join-Path $HOME '.cache\codex-runtimes\codex-primary-runtime\dependencies'
    $env:Path="$bins\native\git\cmd;$bins\node\bin;$env:Path"
}
function Test-RelayPath([string]$path){
    while($path){
        if((Test-Path -LiteralPath $path) -and ((Get-Item -LiteralPath $path -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Linked path'}
        $path=Split-Path -Parent $path
    }
}
Test-RelayPath $PSScriptRoot
Test-RelayPath $cfg
Test-RelayPath "$root\sync.lock"
if(!(Test-Path -LiteralPath $dir)){[void][IO.Directory]::CreateDirectory($dir)}
$node=if(Test-Path "$root\node.exe"){"$root\node.exe"}else{(Get-Command node.exe -CommandType Application |Select-Object -First 1).Source}
$env:GIT_TERMINAL_PROMPT='0'
$env:GCM_INTERACTIVE='never'
$env:NODE_OPTIONS=''
$env:NODE_PATH=''
$existing=if(Test-Path -LiteralPath $cfg){Get-Content -LiteralPath $cfg -Raw | ConvertFrom-Json}
if($existing){
    if(($Repository -and $existing.repository -ine $Repository) -or $existing.personal -ne $Personal.IsPresent){throw 'Different library configured'}
    $Repository=$existing.repository
}elseif(!$Initialize){throw 'Run Cloud.cmd first'}
if($Repository -and $Repository -cnotmatch '^[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$'){throw 'Expected owner/repo'}
$login=@('protocol=https','host=github.com')
if($Repository){$login+="username=$($Repository.Split('/')[0])"}
$pair=(($login+@('','')) -join [Environment]::NewLine) | git credential fill | Where-Object {$_ -clike 'password=*'} | Select-Object -First 1
if(!$pair -or $pair.Length -lt 10){throw 'Sign into GitHub with Git Credential Manager first'}
$headers=@{Authorization="Bearer $($pair.Substring(9))";Accept='application/vnd.github+json'}
function Invoke-RelayGitHub([string]$path,[string]$body){
    $params=@{Uri="https://api.github.com$path";Headers=$headers;MaximumRedirection=0;TimeoutSec=30}
    if($body){$params.Method='POST';$params.ContentType='application/json';$params.Body=$body}
    Invoke-RestMethod @params
}
$user=Invoke-RelayGitHub '/user'
if(!$Repository){$Repository="$($user.login)/SkillRelay-Library"}
if($user.login -ine $Repository.Split('/')[0]){throw 'GitHub owner mismatch'}
try{$meta=Invoke-RelayGitHub "/repos/$Repository"}
catch{
    if(!$Initialize -or $existing -or [int]$_.Exception.Response.StatusCode -ne 404){throw 'Cannot verify private library'}
    $body=@{name=$Repository.Split('/')[1];private=$true;auto_init=$false;has_wiki=$false;has_issues=$false;has_projects=$false} | ConvertTo-Json -Compress
    $meta=Invoke-RelayGitHub '/user/repos' $body
}
if(!$user.id -or !$meta.id -or !$meta.private -or $meta.visibility -cne 'private' -or $meta.fork -or $meta.archived -or
    $meta.owner.id -ne $user.id -or $meta.full_name -ine $Repository -or $meta.default_branch -cne 'main' -or !$meta.permissions.push -or
    ($existing -and ($existing.id -ne $meta.id -or $existing.owner -ne $user.id))){throw 'Expected the original private GitHub library on main'}
$headers.Clear()
$pair=$null
$lock=[IO.File]::Open("$root\sync.lock",'Open','ReadWrite','None')
$prior=$env:SKILLRELAY_LOCK
function Invoke-RelayLocal {
    if($Personal -or (Test-Path "$root\cloud.json")){return}
    & $node --disable-warning=ExperimentalWarning "$root\vault.cjs" skills
    if($LASTEXITCODE){throw 'Local convergence failed'}
    [IO.File]::Move("$root\pending.bin","$root\base.bin",$true)
}
try{
    if(!$existing){
        $config=@{repository=$meta.full_name;id=$meta.id;owner=$user.id;personal=$Personal.IsPresent}
        $tmp=Join-Path $dir ([guid]::NewGuid().ToString('N')+'.tmp')
        [IO.File]::WriteAllText($tmp,($config | ConvertTo-Json -Compress))
        [IO.File]::Move($tmp,$cfg)
    }
    Invoke-RelayLocal
    if((Get-Content "$root\conflicts.json" -Raw | ConvertFrom-Json).Count){throw 'Resolve existing local conflicts first'}
    $env:SKILLRELAY_LOCK='1'
    $mode=if($Initialize){'initial'}else{'sync'}
    $report=& $node --disable-warning=ExperimentalWarning "$PSScriptRoot\sync.cjs" $mode
    if($LASTEXITCODE){throw 'Relay incomplete. Check GitHub access and private library history.'}
    $report
    $result=$report|ConvertFrom-Json
    if($result.pulled){Invoke-RelayLocal}
    if($result.conflicts){throw 'Conflicting documents retained. See relay-data/state.json'}
}finally{
    $env:SKILLRELAY_LOCK=$prior
    $lock.Dispose()
}
