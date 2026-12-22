'use strict';
const fs=require('node:fs'),p=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const root=p.join(os.homedir(),'.skillrelay'),src=p.join(__dirname,'runtime');
const py=base=>p.join(base,'care','python','python.exe');
const local=()=>{if(!fs.existsSync(p.join(root,'skillrelay.version')))throw Error('Install SkillRelay first.');};
function demo(query='恢复项目设置'){
  const items=['Restore the previous project settings.','Write a newsletter.'];
  const scores=JSON.parse(execFileSync(py(src),['-I','-B',p.join(src,'care','semantics.py')],
    {input:JSON.stringify({query,items}),encoding:'utf8',windowsHide:true}));
  console.log('\nDemo  /  虚构笔记      '+query);
  const pairs=items.map((text,i)=>({text,score:scores[i]})).sort((a,b)=>b.score-a.score);
  for(const [i,row] of pairs.entries())console.log('  '+(i+1)+'    '+row.score.toFixed(3)+'    '+row.text);
  console.log('  本机计算。分数表示相似度，仍需核对原文。');
}
function upgrade(){
  const mark=p.join(root,'skillrelay.version');
  if(fs.lstatSync(root).isSymbolicLink()||fs.lstatSync(mark).isSymbolicLink())throw Error('Linked installation');
  const version=fs.readFileSync(mark,'utf8').trim();
  if(version==='1.1.0')return;
  if(version!=='1.0.0')throw Error('Unknown installation');
  const old={'care/semantics.py':'0592e6f0a6d88890668ba252b763f3b086d0546267ff87f84db0628081adee11',
    'memory.cjs':'422a9af2fc17a88096b079f44989130769042a78c2b64246a98f1f6058777f7b',
    'care/care.py':'f298afe9bc0c6dacd8662b57ae80b0e15e3239d9de826339ef79e1bca8238212'};
  const files=JSON.parse(fs.readFileSync(p.join(__dirname,'files.json'),'utf8'));
  const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
  const plan=[];
  for(const name of ['care/dashboard.py','care/sources.py','care/demo.py','learning/SKILL.md','learning/learning.md','auto.ps1',...Object.keys(old)]){
    const dest=p.join(root,name),data=fs.readFileSync(p.join(src,name));
    if(fs.lstatSync(p.dirname(dest)).isSymbolicLink()||digest(data)!==files[name])throw Error('Invalid upgrade payload');
    const stat=fs.lstatSync(dest,{throwIfNoEntry:false});
    if(stat&&(stat.isSymbolicLink()||stat.nlink!==1))throw Error('Linked file');
    const before=stat?digest(fs.readFileSync(dest)):null;
    if(before===files[name])continue;
    if(before!==(old[name]||null))throw Error('Local changes retained: '+name);
    plan.push({dest,data,before});
  }
  const backup=fs.mkdtempSync(p.join(root,'before-1.1-'));
  for(const {dest,data,before} of plan){
    if(!before){fs.writeFileSync(dest,data,{flag:'wx'});continue;}
    const file=p.join(backup,p.basename(dest));
    fs.copyFileSync(dest,file,fs.constants.COPYFILE_EXCL);
    if(digest(fs.readFileSync(file))!==before)throw Error('Concurrent change');
    fs.writeFileSync(file+'.new',data,{flag:'wx'});
    fs.renameSync(file+'.new',dest);
  }
  fs.writeFileSync(mark,'1.1.0');
}
function install(){
  if(fs.existsSync(root)){local();upgrade();console.log('Existing installation retained. 已保留原目录。');return;}
  const stage=p.join(os.homedir(),'.skillrelay-init-'+crypto.randomUUID());
  fs.mkdirSync(stage,{recursive:false});
  const sid=execFileSync(p.join(process.env.SystemRoot,'System32','whoami.exe'),['/user','/fo','csv','/nh'],{encoding:'utf8'}).match(/S-1-[\d-]+/)[0];
  execFileSync(p.join(process.env.SystemRoot,'System32','icacls.exe'),[stage,'/inheritance:r','/grant:r','*'+sid+':(OI)(CI)F','*S-1-5-18:(OI)(CI)F'],{windowsHide:true});
  const files=JSON.parse(fs.readFileSync(p.join(__dirname,'files.json'),'utf8'));
  for(const [file,hash] of Object.entries(files)){
    if(!/^[\w./+@ -]+$/.test(file)||file.split('/').some(x=>!x||x==='..'||x==='.'))throw Error('Unexpected path');
    const b=fs.readFileSync(p.join(src,file));
    if(crypto.createHash('sha256').update(b).digest('hex')!==hash)throw Error('Changed file: '+file);
    const to=p.join(stage,file);
    fs.mkdirSync(p.dirname(to),{recursive:true});
    fs.writeFileSync(to,b,{flag:'wx'});
  }
  for(const [name,data] of Object.entries({'recovery.key':crypto.randomBytes(32).toString('hex'),'device.id':crypto.randomBytes(8).toString('hex'),'sync.lock':'','conflicts.json':'[]','skillrelay.version':'1.1.0'}))
    fs.writeFileSync(p.join(stage,name),data,{flag:'wx'});
  fs.mkdirSync(p.join(stage,'repo'));
  fs.renameSync(stage,root);
  console.log('Installed / 已安装到 %USERPROFILE%\\.skillrelay  ·  未启用同步和历史检索');
}
function report(file){
  if(!fs.existsSync(file))throw Error('Report unavailable');
  console.log(file);
  require('node:child_process').spawn(p.join(process.env.SystemRoot,'explorer.exe'),[file],{detached:true,stdio:'ignore'}).unref();
}
function library(open){
  const result=JSON.parse(execFileSync(py(src),['-B','-I',p.join(src,'care','demo.py')],{encoding:'utf8',windowsHide:true}));
  if(open)report(result.path);else console.log(JSON.stringify(result));
}
function scan(open){
  local();
  const raw=execFileSync(py(root),['-B','-I',p.join(root,'care','care.py'),'run'],{encoding:'utf8',windowsHide:true}).trim();
  console.log(raw);
  if(raw==='paused'){console.log('已暂停，未执行扫描。');return;}
  if(!open)return;
  if(JSON.parse(raw).count===0)return library(true);
  report(p.join(root,'care','results','library.html'));
}
function automatic(test){
  console.log('SkillRelay  ·  正在准备本机个人技能库…');
  install();
  const ps=p.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  let failed=false;
  try{
    const state=execFileSync(ps,['-NoProfile','-NonInteractive','-File',p.join(root,'auto.ps1'),...(test?['-CheckOnly']:[])],
        {encoding:'utf8',windowsHide:true,timeout:30000,stdio:['ignore','pipe','pipe']}).trim();
    console.log('Local scan · Friday 14:00 · '+state);
  }catch{
    if(test)throw Error('Invalid task action');
    failed=true;
    console.warn('系统未允许注册本机扫描计划。仍可直接运行 Start.cmd 查看最新检查结果。');
  }
  scan(!test);
  if(failed)process.exitCode=2;
}
try{
  const arg=process.argv[2];
  if(arg==='library')library(false);
  else if(arg==='demo')demo(process.argv[3]);
  else if(arg==='install')install();
  else if(arg==='scan')scan(false);
  else if(arg==='test-auto')automatic(true);
  else if(!arg)automatic(false);
  else throw Error('Unsupported command');
}catch(e){console.error(e.message);process.exitCode=1}
