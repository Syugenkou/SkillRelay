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
function install(){
  if(fs.existsSync(root)){local();console.log('Existing installation retained. 已保留原目录。');return;}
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
  console.log(execFileSync(py(root),['-B','-I',p.join(root,'care','care.py'),'run'],{encoding:'utf8',windowsHide:true}));
  if(open)report(p.join(root,'care','results','library.html'));
}
async function main(){
  if(process.argv[2]==='library')return library(false);
  if(process.argv[2]==='demo')return demo(process.argv[3]);
  if(process.argv[2]==='install')return install();
  if(process.argv[2]==='scan')return scan(false);
  const io=require('node:readline/promises').createInterface({input:process.stdin,output:process.stdout});
  try{
    for(;;){
      console.log('\n  SKILLRELAY   /   Windows x64     1.1\n\n  1  Library   体验个人技能库 · 虚构技能和对照样例\n  2  Install   安装到本机 · 保留已有目录\n  3  Scan      扫描我的技能库 · 语义查重和回归报告\n  4  Search    中英检索 · 仅用虚构笔记\n  0  Exit      退出\n');
      const n=(await io.question('  > ')).trim();
      try{
        if(n==='0')return;
        if(n==='1')library(true);
        if(n==='4'){
          demo();
          for(;;){
            const q=(await io.question('\n  再搜一次 / Enter 返回 > ')).trim();
            if(!q)break;
            demo(q.slice(0,160));
          }
        }
        if(n==='2')install();
        if(n==='3')scan(true);
      }catch(e){console.error(e.message)}
    }
  }finally{io.close()}
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
