#requires -Version 7.2
param([string]$Zip="$PSScriptRoot/../dist/SkillRelay-Windows-x64.zip",[switch]$Fixture)
$ErrorActionPreference='Stop'
if(!$Fixture){
    $homeBefore=$env:USERPROFILE
    $dir=Join-Path ([IO.Path]::GetTempPath()) ('SkillRelay 测试 '+[guid]::NewGuid().ToString('N'))
    [void][IO.Directory]::CreateDirectory($dir)
    try{
        $env:USERPROFILE=$dir
        & (Get-Process -Id $PID).Path -NoProfile -File $PSCommandPath -Fixture -Zip (Resolve-Path $Zip).Path
        if($LASTEXITCODE){throw 'Fixture failed'}
    }finally{$env:USERPROFILE=$homeBefore}
    return
}
if($HOME -ne $env:USERPROFILE -or (Split-Path $HOME -Leaf) -notmatch '^SkillRelay 测试 [0-9a-f]{32}$' -or (Get-ChildItem $HOME -Force|Where-Object Name -ne AppData)){throw 'Isolated user required'}
$base=Join-Path $HOME 'app'
[IO.Compression.ZipFile]::ExtractToDirectory($Zip,$base)
$node="$base/runtime/node.exe"
$cli="$base/launcher.cjs"
$vault="$HOME/.skillrelay"
if((& $node -p "require('os').homedir()") -ne $HOME){throw 'Incorrect user directory'}
if(!(Test-Path "$base/Cloud.cmd") -or !(Test-Path "$base/docs/cloud.md")){throw 'Missing cloud setup or guide'}
$library=& $node $cli library|ConvertFrom-Json
if($LASTEXITCODE -or !$library.valid -or !$library.saving -or !$library.matches -or !([IO.File]::ReadAllText($library.path).Contains('教学演示')) -or (Test-Path $vault)){throw 'Library demo failed'}
$result=& $node $cli demo
$result
if($LASTEXITCODE -or $result[2] -notmatch 'Restore the previous' -or (Test-Path $vault)){throw 'Demo failed'}
$other=& $node $cli demo '写一份简报'
if($LASTEXITCODE -or $other[2] -notmatch 'Write a newsletter'){throw 'Reordering failed'}
& $node $cli test-auto
if($LASTEXITCODE){throw 'Automatic startup failed'}
if([IO.File]::ReadAllText("$vault/skillrelay.version") -ne '1.2.0'){throw 'Unexpected package version'}
foreach($file in 'sync.cjs','portable.cjs','proposals.cjs','cloud.cjs','setup.ps1','run.ps1','STARTUP.md'){
    if((Get-FileHash "$vault/relay/$file").Hash -ne (Get-FileHash "$base/runtime/relay/$file").Hash){throw "Invalid relay payload: $file"}
}
$hash=(Get-FileHash "$vault/recovery.key").Hash
& $node $cli install
if($LASTEXITCODE -or $hash -ne (Get-FileHash "$vault/recovery.key").Hash){throw 'Key changed'}
& $node $cli scan
if($LASTEXITCODE){throw 'Scan failed'}
$dir="$HOME/.codex/skills/image-export"
[void][IO.Directory]::CreateDirectory($dir)
[IO.File]::WriteAllText("$dir/SKILL.md","---\nname: image-export\ndescription: Export a copy\n---\n\nKeep the original file.\n".Replace('\n',[Environment]::NewLine))
& "$vault/local-sync.ps1"
if(!(Test-Path "$HOME/.gemini/config/skills/image-export/SKILL.md")){throw 'Missing peer'}
$stats=(& $node $cli scan|Out-String|ConvertFrom-Json)
if($LASTEXITCODE -or $stats.valid -ne 1 -or $stats.synced -ne 1){throw 'Skill scan failed'}
& $node -e "const m=require(process.argv[1]);m.saveNote('June','Hold images 07 and 12 until approved.');m.run('memory_semantic',{query:'哪两张图还在等确认？'}).then(async r=>{let h=r.hits[0];if(h.text||h.source!=='notes')throw Error('metadata');const c=await m.run('memory_context',{thread:h.thread,index:h.index});if(!JSON.stringify(c).includes('07 and 12'))throw Error('context')})" "$vault/memory.cjs"
if($LASTEXITCODE){throw 'Memory failed'}
[void][IO.Directory]::CreateDirectory("$HOME/.claude/skills/image-export")
Copy-Item "$dir/SKILL.md" "$HOME/.claude/skills/image-export/SKILL.md"
$sources=@()
foreach($alias in 'project','editor'){
    $folder=Join-Path $HOME $alias
    [void][IO.Directory]::CreateDirectory("$folder/image-export")
    Copy-Item "$dir/SKILL.md" "$folder/image-export/SKILL.md"
    $sources+=@{name=$alias;path=$folder;shareWithMcp=($alias -eq 'editor')}
}
$sources|ConvertTo-Json|Set-Content "$vault/sources.json" -Encoding utf8
$stats=(& $node $cli scan|Out-String|ConvertFrom-Json)
if($LASTEXITCODE -or $stats.count -ne 4 -or $stats.synced -ne 1 -or $stats.valid -ne 4){throw 'Multi-source scan failed'}
& $node -e "require(process.argv[1]).run('memory_skills',{}).then(r=>{if(!r.names.includes('editor/image-export')||r.names.includes('project/image-export')||r.names.includes('claude/image-export'))throw Error('Sharing failed')})" "$vault/memory.cjs"
if($LASTEXITCODE){throw 'MCP source isolation failed'}
[IO.File]::WriteAllText("$vault/sources.json",'[]')
Copy-Item "$PSScriptRoot/test_care.py" "$vault/care/test_care.py"
& "$vault/care/python/python.exe" -B "$vault/care/test_care.py"
if($LASTEXITCODE){throw 'Regression suite failed'}
Write-Output 'PASS demo, bilingual ranking, isolated install, repeat, scan, sync and source retrieval'
