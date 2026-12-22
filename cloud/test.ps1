#requires -Version 7.2
param([switch]$Fixture)
$ErrorActionPreference='Stop'
$parent=Split-Path $PSScriptRoot
if(!$Fixture){
    $old=$env:USERPROFILE
    $tmp=Join-Path $PSScriptRoot ('test-'+[guid]::NewGuid().ToString('N'))
    [void][IO.Directory]::CreateDirectory($tmp)
    try{
        $env:USERPROFILE=$tmp
        & (Get-Process -Id $PID).Path -NoProfile -File $PSCommandPath -Fixture
        if($LASTEXITCODE){throw 'Cloud test failed'}
    }finally{
        $env:USERPROFILE=$old
        if([IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($tmp)) -eq $PSScriptRoot -and [IO.Path]::GetFileName($tmp) -cmatch '^test-[a-f0-9]{32}$'){
            [IO.Directory]::Delete($tmp,$true)
        }
    }
    return
}
if((Split-Path $HOME) -ne $PSScriptRoot -or (Split-Path $HOME -Leaf) -cnotmatch '^test-[0-9a-f]{32}$' -or (& node -p 'require("os").homedir()') -ne $HOME){throw 'Fixture isolation failed'}
$dir=Join-Path $HOME '.skillrelay'
$src=Join-Path $parent 'runtime'
if(!(Test-Path "$src/vault.cjs")){$src=$parent}
[void][IO.Directory]::CreateDirectory("$dir/cloud")
[void][IO.Directory]::CreateDirectory("$dir/repo")
Copy-Item "$src/vault.cjs" $dir
[IO.File]::WriteAllText("$dir/memory.cjs",'module.exports={librarySources:()=>new Map()}')
Copy-Item "$PSScriptRoot/sync.ps1","$PSScriptRoot/merge.cjs" "$dir/cloud"
[IO.File]::WriteAllText("$dir/sync.lock",'')
[IO.File]::WriteAllText("$dir/device.id",'1'*16)
[IO.File]::WriteAllText("$dir/recovery.key",'a'*64)
$left="$HOME/.codex/skills/sample"
$right="$HOME/.gemini/config/skills/sample"
[void][IO.Directory]::CreateDirectory($left)
[IO.File]::WriteAllText("$left/SKILL.md",'Demo-only plaintext')
$mock=@{Private=$false;Tip=('1'*40);Tree=@{'README.md'=('a'*40)};Blobs=@{};Patches=0}
function git { $null=$input; $global:LASTEXITCODE=0; 'password=simulated' }
function Invoke-RestMethod($Uri,$Method,$Headers,$MaximumRedirection,$TimeoutSec,$Body,$ContentType){
    $path=([uri]$Uri).AbsolutePath
    $data=if($Body){$Body|ConvertFrom-Json}
    if($path -eq '/user'){return @{id=5}}
    if($path -eq '/repos/tester/empty'){return @{id=7;owner=@{id=5};full_name='tester/empty';private=$mock.Private;visibility='private';default_branch='main'}}
    if($path.EndsWith('/git/ref/heads/main')){return @{object=@{sha=$mock.Tip}}}
    if($path -match '/git/commits/[a-f0-9]+$'){return @{tree=@{sha=('3'*40)}}}
    if($path -match '/git/trees/[a-f0-9]+$'){
        return @{tree=@(foreach($n in $mock.Tree.Keys){@{path=$n;mode='100644';type='blob';sha=$mock.Tree[$n]}})}
    }
    if($path -match '/git/blobs/([a-f0-9]+)$'){return @{content=$mock.Blobs[$Matches[1]];encoding='base64';sha=$Matches[1]}}
    if($path.EndsWith('/git/blobs')){
        $raw=[Convert]::FromBase64String($data.content)
        if([Text.Encoding]::UTF8.GetString($raw) -match 'Demo-only plaintext'){throw 'Plaintext'}
        $hash=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($raw)).Substring(0,40).ToLowerInvariant()
        $mock.Blobs[$hash]=$data.content
        return @{sha=$hash}
    }
    if($path.EndsWith('/git/trees')){
        foreach($f in $data.tree){$mock.Tree[$f.path]=$f.sha}
        return @{sha=('4'*40)}
    }
    if($path.EndsWith('/git/commits')){return @{sha=('5'*40)}}
    if($path.EndsWith('/git/refs/heads/main') -and $Method -eq 'PATCH' -and !$data.force){
        $mock.Tip=$data.sha
        $mock.Patches++
        return
    }
    throw "Unexpected mock request $path"
}
$sync="$dir/cloud/sync.ps1"
function Expect-Stop([scriptblock]$Action,[string]$Pattern){
    try{& $Action}catch{if($_.Exception.Message -match $Pattern){return};throw}
    throw 'Expected a rejected operation'
}
Expect-Stop {& $sync -Repository tester/empty} 'private'
$mock.Private=$true
& $sync -Repository tester/empty
if($mock.Tree.Count -ne 2 -or !$mock.Tree['skills.bin'] -or $mock.Patches -ne 1){throw 'Invalid upload'}
& $sync
if($mock.Patches -ne 1){throw 'Redundant snapshot'}
[IO.File]::WriteAllText("$left/SKILL.md",'edit A')
[IO.File]::WriteAllText("$right/SKILL.md",'edit B')
Expect-Stop {& $sync} 'Cloud merge stopped'
if((Get-Content "$right/SKILL.md") -ne 'edit B' -or $mock.Patches -ne 1){throw 'Conflict not preserved'}
[IO.Directory]::Move($dir,"$HOME/old")
[IO.Directory]::Move($left,"$HOME/a")
[IO.Directory]::Move($right,"$HOME/b")
[void][IO.Directory]::CreateDirectory("$dir/repo")
Copy-Item "$HOME/old/cloud" "$dir/cloud" -Recurse
Copy-Item "$HOME/old/vault.cjs","$HOME/old/memory.cjs","$HOME/old/sync.lock" $dir
[IO.File]::WriteAllText("$dir/device.id",'2'*16)
[IO.File]::WriteAllText("$dir/recovery.key",'b'*64)
Expect-Stop {& $sync -Repository tester/empty -RecoveryKey "$dir/recovery.key"} 'Cloud merge stopped'
if(Test-Path "$left/SKILL.md"){throw 'Bad key accepted'}
& $sync -Repository tester/empty -RecoveryKey "$HOME/old/recovery.key"
if((Get-Content "$left/SKILL.md") -ne 'Demo-only plaintext' -or (Get-Content "$right/SKILL.md") -ne 'Demo-only plaintext'){throw 'Restore failed'}
[void][IO.Directory]::CreateDirectory("$HOME/.codex/sessions")
[IO.File]::WriteAllText("$HOME/.codex/sessions/rollout-sample.jsonl",'Demo-only plaintext')
& $sync -IncludeChats
if($mock.Tree.Count -ne 4 -or $mock.Patches -ne 2){throw 'Chat snapshot not uploaded'}
& $sync
if($mock.Patches -ne 2){throw 'Chat snapshot changed in default mode'}
Write-Output 'PASS private-only, encrypted snapshot, repeat, conflicts, wrong key, two-replica restore, optional archive'
