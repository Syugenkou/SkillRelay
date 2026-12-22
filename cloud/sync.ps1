#requires -Version 7.2
[CmdletBinding()]
param([string]$Repository,[string]$RecoveryKey,[switch]$IncludeChats)
$ErrorActionPreference='Stop'
$root=Join-Path $HOME '.skillrelay'
if((Split-Path -Parent $PSScriptRoot) -ne $root){throw 'Run the installed cloud/sync.ps1'}
$repo=Join-Path $root 'repo'
$config=Join-Path $root 'cloud.json'
function Assert-PlainPath([string]$Path){
    while($Path){
        if([IO.File]::Exists($Path) -or [IO.Directory]::Exists($Path)){
            if([IO.File]::GetAttributes($Path) -band [IO.FileAttributes]::ReparsePoint){throw 'Linked path'}
        }
        $Path=[IO.Path]::GetDirectoryName($Path)
    }
}
function Invoke-Hub([string]$Path,[string]$Method='GET',$Data=$null){
    $opts=@{Headers=$headers; Uri="https://api.github.com$Path"; Method=$Method; MaximumRedirection=0; TimeoutSec=90}
    if($null -ne $Data){
        $opts.ContentType='application/json'
        $opts.Body=ConvertTo-Json -InputObject $Data -Depth 10 -Compress
    }
    try{Invoke-RestMethod @opts}catch{throw "GitHub $Method failed. Check login, repository access and main history."}
}
function Confirm-Owner {
    $user=Invoke-Hub '/user'
    $meta=Invoke-Hub $endpoint
    if(!$meta.id -or !$user.id -or $meta.owner.id -ne $user.id -or $meta.full_name -ine $Repository -or
        !$meta.private -or $meta.visibility -ne 'private' -or $meta.archived -or $meta.default_branch -cne 'main' -or
        ($saved -and ($saved.id -ne $meta.id -or $saved.owner -ne $user.id))){throw 'Expected your own private main repository'}
    return @{repository=$meta.full_name;id=$meta.id;owner=$user.id}
}
function Read-Encrypted([string]$Hash,[string]$File){
    Assert-PlainPath $File
    $blob=Invoke-Hub "$endpoint/git/blobs/$Hash"
    if($blob.sha -cne $Hash -or $blob.encoding -ne 'base64'){throw 'Invalid blob'}
    $bytes=[Convert]::FromBase64String($blob.content)
    if($bytes.Length -lt 28){throw 'Invalid encrypted data'}
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($File))
    $temp=$File+'.'+[guid]::NewGuid().ToString('N')
    [IO.File]::WriteAllBytes($temp,$bytes)
    [IO.File]::Move($temp,$File,$true)
}
function Invoke-Vault([string]$Mode){
    & node "$root/vault.cjs" $Mode
    if($LASTEXITCODE){throw "Vault $Mode failed"}
}
function Add-Encrypted([string]$Name){
    if($Name -cne 'skills.bin' -and (!$IncludeChats -or $Name -cnotmatch "^(archives/$device|data/$device/[0-9a-f]{64})\.bin$")){throw 'Unexpected upload'}
    $file=Join-Path $repo $Name
    Assert-PlainPath $file
    $bytes=[IO.File]::ReadAllBytes($file)
    if($bytes.Length -gt 95MB){throw 'Snapshot too large for GitHub'}
    $blob=Invoke-Hub "$endpoint/git/blobs" POST @{encoding='base64';content=[Convert]::ToBase64String($bytes)}
    if($blob.sha -cnotmatch '^[0-9a-f]{40}$'){throw 'Invalid blob response'}
    if($tree[$Name] -cne $blob.sha){
        $changes.Add(@{path=$Name;mode='100644';type='blob';sha=$blob.sha})
    }
}
foreach($name in 'repo','device.id','sync.lock','recovery.key','cloud.json','base.bin','pending.bin','cloud-base.bin','cloud-backups'){Assert-PlainPath (Join-Path $root $name)}
if(Test-Path -LiteralPath "$repo/.git"){throw 'Expected a standalone data folder'}
$lock=[IO.File]::Open("$root/sync.lock",'Open','ReadWrite','None')
$stage=Join-Path $root ('cloud-'+[guid]::NewGuid().ToString('N'))
try {
    $saved=$null
    if(Test-Path -LiteralPath $config){
        $saved=Get-Content -LiteralPath $config -Raw|ConvertFrom-Json
        if($RecoveryKey -or ($Repository -and $Repository -ine $saved.repository)){throw 'Already bound. Do not switch vaults'}
        $Repository=$saved.repository
    }
    if($Repository -cnotmatch '^[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}$'){throw 'Supply -Repository OWNER/REPO'}
    $owner=$Repository.Split('/')[0]
    $credential=@('protocol=https','host=github.com',"username=$owner",'','') -join [Environment]::NewLine | git credential fill
    if($LASTEXITCODE){throw 'GitHub login required'}
    $token=($credential|Where-Object {$_ -clike 'password=*'}|Select-Object -First 1)
    if(!$token -or $token.Length -le 9){throw 'GitHub login required'}
    $headers=@{Authorization='Bearer '+$token.Substring(9);Accept='application/vnd.github+json'}
    $endpoint="/repos/$Repository"
    $binding=Confirm-Owner
    $tip=(Invoke-Hub "$endpoint/git/ref/heads/main").object.sha
    if($tip -cnotmatch '^[a-f0-9]{40}$'){throw 'Create main with an initial README'}
    $commit=Invoke-Hub "$endpoint/git/commits/$tip"
    $snapshot=Invoke-Hub "$endpoint/git/trees/$($commit.tree.sha)?recursive=1"
    if($snapshot.truncated -or !$snapshot.tree){throw 'Empty or incomplete tree'}
    $tree=@{}
    foreach($item in $snapshot.tree){
        if($item.type -eq 'tree'){continue}
        if($item.type -ne 'blob' -or $item.mode -ne '100644' -or $item.sha -cnotmatch '^[0-9a-f]{40}$' -or
           $item.path -cnotmatch '^(README\.md|skills\.bin|archives/[0-9a-f]{16}\.bin|data/[0-9a-f]{16}/[0-9a-f]{64}\.bin)$'){
            throw 'Use a dedicated vault repository initialized with README.md only'
        }
        $tree[$item.path]=$item.sha
    }
    if(!$tree['skills.bin'] -and ($saved -or $RecoveryKey -or $tree.Count -ne 1 -or !$tree['README.md'])){throw 'Missing remote snapshot'}
    if($tree['skills.bin'] -and !$saved -and !$RecoveryKey){throw 'Provide the original recovery key to restore'}
    $incoming=Join-Path $stage '.skillrelay'
    [void][IO.Directory]::CreateDirectory("$incoming/repo")
    $device=[IO.File]::ReadAllText("$root/device.id").Trim()
    if($device -cnotmatch '^[0-9a-f]{16}$'){throw 'Invalid device'}
    [IO.File]::Copy("$root/device.id","$incoming/device.id")
    if(!$RecoveryKey){$RecoveryKey="$root/recovery.key"}
    $keyPath=(Resolve-Path -LiteralPath $RecoveryKey).Path
    Assert-PlainPath $keyPath
    if([IO.File]::ReadAllText($keyPath).Trim() -cnotmatch '^[0-9a-f]{64}$'){throw 'Invalid key format'}
    [IO.File]::Copy($keyPath,"$incoming/recovery.key")
    if($tree['skills.bin']){Read-Encrypted $tree['skills.bin'] "$incoming/repo/skills.bin"}
    $report=& node "$PSScriptRoot/merge.cjs" $stage 2>&1
    if($LASTEXITCODE){throw 'Cloud merge stopped. Check the key, fresh installation and cloud-conflicts.json. No push.'}
    Write-Output $report
    if($IncludeChats){
        foreach($name in $tree.Keys){
            if($name -cmatch '^(archives|data)/'){
                $file=Join-Path $repo $name
                if(!(Test-Path -LiteralPath $file) -or $name -like 'archives/*'){Read-Encrypted $tree[$name] $file}
            }
        }
        Invoke-Vault archive
        Invoke-Vault verify
    }
    $changes=[Collections.Generic.List[object]]::new()
    $again=Confirm-Owner
    if($again.id -ne $binding.id){throw 'Repository changed'}
    Add-Encrypted 'skills.bin'
    if($IncludeChats){
        Add-Encrypted "archives/$device.bin"
        if(Test-Path -LiteralPath "$repo/data/$device"){
            foreach($item in Get-ChildItem -LiteralPath "$repo/data/$device" -File -Filter '*.bin'){
                $name="data/$device/$($item.Name)"
                if(!$tree.ContainsKey($name)){Add-Encrypted $name}
            }
        }
    }
    if($changes.Count){
        $newTree=Invoke-Hub "$endpoint/git/trees" POST @{base_tree=$commit.tree.sha;tree=$changes.ToArray()}
        $newCommit=Invoke-Hub "$endpoint/git/commits" POST @{tree=$newTree.sha;parents=@($tip);message='Sync encrypted SkillRelay data'}
        $tip=$newCommit.sha
        if($tip -cnotmatch '^[a-f0-9]{40}$'){throw 'Invalid commit'}
        $null=Invoke-Hub "$endpoint/git/refs/heads/main" PATCH @{sha=$tip;force=$false}
    }
    if((Invoke-Hub "$endpoint/git/ref/heads/main").object.sha -cne $tip){throw 'Concurrent change. Retry.'}
    [IO.File]::Copy("$root/pending.bin","$root/cloud-base.bin",$true)
    [IO.File]::Move("$root/pending.bin","$root/base.bin",$true)
    if(!$saved){[IO.File]::WriteAllText($config,($binding|ConvertTo-Json -Compress))}
    if($IncludeChats){
        & node "$root/memory.cjs" index
        if($LASTEXITCODE){Write-Warning 'Cloud sync succeeded. Memory index needs refreshing.'}
    }
    Write-Output 'SkillRelay sync verified'
}finally{
    $lock.Dispose()
    if([IO.Directory]::Exists($stage) -and [IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($stage)) -eq $root -and [IO.Path]::GetFileName($stage) -cmatch '^cloud-[a-f0-9]{32}$'){
        [IO.Directory]::Delete($stage,$true)
    }
}
