'use strict';
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const {DatabaseSync,backup} = require('node:sqlite');
const {createHmac,createCipheriv,createDecipheriv,randomBytes} = require('node:crypto');
const {zstdCompressSync:zip,zstdDecompressSync:unzip}=require('node:zlib');
const root=path.join(os.homedir(),'.skillrelay'), repo=path.join(root,'repo');
const home=os.homedir(), device=fs.readFileSync(path.join(root,'device.id'),'utf8').trim();
const key=fs.readFileSync(path.join(root,'recovery.key'),'utf8').trim();
function check(ok,why){if(!ok) throw Error(why)}
check(/^[0-9a-f]{64}$/.test(key)&&/^[0-9a-f]{16}$/.test(device),'Invalid key or device');
const derive=label=>createHmac('sha256',Buffer.from(key,'hex')).update('vault-v1/'+label).digest();
const mac=b=>createHmac('sha256',derive('ids')).update(b).digest('hex');
const mkdir=p=>fs.mkdirSync(p,{recursive:true});
function write(file,data){
  mkdir(path.dirname(file));
  const tmp=file+'.'+randomBytes(8).toString('hex')+'.tmp';
  try {fs.writeFileSync(tmp,data,{flag:'wx'});fs.renameSync(tmp,file)}
  finally{fs.rmSync(tmp,{force:true})}
}
function encrypt(label,data){
  const iv=randomBytes(12), c=createCipheriv('aes-256-gcm',derive(label),iv);
  const body=Buffer.concat([c.update(zip(data)),c.final()]);
  return Buffer.concat([iv,c.getAuthTag(),body]);
}
function decrypt(label,data){
  const c=createDecipheriv('aes-256-gcm',derive(label),data.subarray(0,12));
  c.setAuthTag(data.subarray(12,28));
  return unzip(Buffer.concat([c.update(data.subarray(28)),c.final()]));
}
function readDoc(file,label){
  return fs.existsSync(file)?JSON.parse(decrypt(label,fs.readFileSync(file))):{};
}
function putDoc(file,label,doc){
  const raw=JSON.stringify(doc);
  if(!fs.existsSync(file)||JSON.stringify(readDoc(file,label))!==raw)
    write(file,encrypt(label,Buffer.from(raw)));
}
function *walk(dir,base=''){
  if(!fs.existsSync(dir))return;
  check(!fs.lstatSync(dir).isSymbolicLink(),'Linked root');
  for(const item of fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
    const name=base+item.name;
    if(item.isSymbolicLink()||['.git','node_modules','__pycache__','.venv','.system'].includes(item.name))continue;
    if(item.isDirectory())yield*walk(path.join(dir,item.name),name+'/');
    else if(item.isFile())yield name;
  }
}
function blockFile(id,computer=device){
  check(/^[a-f0-9]{64}$/.test(id)&&/^[a-f0-9]{16}$/.test(computer),'Bad ID');
  return path.join(repo,'data',computer,id+'.bin');
}
const catalogue=d=>path.join(repo,'archives',d+'.bin');
function unpack(id,d){
  const buf=decrypt('block',fs.readFileSync(blockFile(id,d)));
  check(mac(buf)===id,'Corrupt block');
  return buf;
}
async function snapshot(file) {
  if(!file.endsWith('.db'))return fs.readFileSync(file);
  const db=new DatabaseSync(file,{readOnly:true,timeout:5000});
  const tmp=path.join(root,'backup-'+randomBytes(10).toString('hex')+'.tmp');
  try{
    await backup(db,tmp);
    return fs.readFileSync(tmp);
  }finally{db.close();fs.rmSync(tmp,{force:true})}
}
async function archive(){
  const old=readDoc(catalogue(device),'archive/'+device), next={};
  const codex=path.join(home,'.codex'), agy=path.join(home,'.gemini/antigravity');
  const sources=[];
  for(const folder of ['sessions','archived_sessions']){
    for(const rel of walk(path.join(codex,folder)))
      if(/(^|\/)rollout-[^/]+\.jsonl(\.zst)?$/.test(rel))sources.push(['.codex',folder+'/'+rel]);
  }
  if(fs.existsSync(path.join(codex,'session_index.jsonl')))sources.push(['.codex','session_index.jsonl']);
  for(const file of walk(path.join(agy,'conversations')))
    if(/^[a-f0-9-]+\.db$/i.test(file))sources.push(['.gemini/antigravity','conversations/'+file]);
  for(const file of walk(path.join(home,'.gemini/antigravity-cli/conversations')))
    if(/^[a-f0-9-]+\.db$/i.test(file))sources.push(['.gemini/antigravity-cli','conversations/'+file]);
  for(const file of ['conversation_summaries.db','agyhub_summaries_proto.pb'])
    if(fs.existsSync(path.join(agy,file)))sources.push(['.gemini/antigravity',file]);
  const virtual=require('./memory.cjs').librarySources();
  for(const name of virtual.keys())sources.push(['library',name.slice(8)]);
  const step=4*1024*1024;
  let added=0;
  for(const [folder,rel] of sources){
    const name=folder+'/'+rel, file=path.join(home,name), raw=virtual.get(name);
    const st=raw?null:fs.statSync(file);
    const stamp=raw?[mac(raw)]:[st.size,st.mtimeMs];
    if(file.endsWith('.db')&&fs.existsSync(file+'-wal')){
      const wal=fs.statSync(file+'-wal'); stamp.push(wal.size,wal.mtimeMs);
    }
    const sig=stamp.join('/');
    if(old[name]?.sig===sig && old[name].blocks.every(id=>fs.existsSync(blockFile(id)))){
      next[name]=old[name];continue;
    }
    const buf=raw||await snapshot(file), blocks=[];
    for(let i=0;i<buf.length;i+=step){
      const b=buf.subarray(i,i+step), id=mac(b), out=blockFile(id);
      if(!fs.existsSync(out)){
        write(out,encrypt('block',b));added+=fs.statSync(out).size;
        check(unpack(id,device).equals(b),'Block verification failed');
      }
      blocks.push(id);
    }
    next[name]={sig,blocks,size:buf.length};
  }
  check(sources.length>0||!Object.keys(old).length,'No sources');
  putDoc(catalogue(device),'archive/'+device,next);
  const keep=new Set(Object.values(next).flatMap(x=>x.blocks));
  for(const name of walk(path.join(repo,'data',device))){
    if(/^[a-f0-9]{64}\.bin$/.test(name)&&!keep.has(name.slice(0,-4)))fs.unlinkSync(blockFile(name.slice(0,-4)));
  }
  console.log(JSON.stringify({files:sources.length,codex:sources.filter(x=>x[1].startsWith('sessions/')||x[1].startsWith('archived_sessions/')).length,antigravity:sources.filter(x=>x[1].startsWith('conversations/')).length,blocks:keep.size,added}));
}
function restore(dest){
  if(dest){check(path.isAbsolute(dest)&&!fs.existsSync(dest),'Choose a new absolute destination'); mkdir(dest)}
  const skillsFile=path.join(repo,'skills.bin');
  check(fs.existsSync(skillsFile),'Missing skill bundle');
  const skills=readDoc(skillsFile,'skills');
  for(const [name,value] of Object.entries(skills)){
    check(validSkill(name),'Invalid skill filename');
    if(dest)write(path.join(dest,'skills',name),Buffer.from(value,'base64'));
  }
  console.log(JSON.stringify({skillFiles:Object.keys(skills).length}));
  for(const f of walk(path.join(repo,'archives'))){
    if(!/^[a-f0-9]{16}\.bin$/.test(f))continue;
    const d=f.slice(0,-4), cat=readDoc(catalogue(d),'archive/'+d);
    let count=0,bytes=0;
    for(const [name,item] of Object.entries(cat)){
      check(/^(\.codex|\.gemini\/antigravity(?:-cli)?|library\/(?:aionui|notes))\/[\w./-]+$/.test(name)&&!name.includes('..'),'Unsafe path');
      const raw=Buffer.concat(item.blocks.map(id=>unpack(id,d)));
      check(raw.length===item.size,'Length mismatch');
      if(dest)write(path.join(dest,d,name),raw);
      count++; bytes+=raw.length;
    }
    console.log(JSON.stringify({device:d,verified:count,bytes}));
  }
}
async function main(){
  const arg=process.argv[2];
  if(arg==='archive')await archive();
  else if(arg==='verify')restore();
  else if(arg==='restore'&&process.argv[3])restore(path.resolve(process.argv[3]));
  else if(arg==='skills')syncSkills();
  else throw Error('Use archive, skills, verify or restore <new-folder>');
}
module.exports={mergeSkills,scan,mac,encrypt,decrypt,syncSkills,archive,restore,readDoc,
  root,repo,home,device,unpack,walk,write,catalogue};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});

function validSkill(name){
  return /^[\w-]+\/[^\\:]+$/.test(name)&&name.split('/').every(x=>x&&!x.startsWith('.')&&!/[. ]$/.test(x)&&!/^(__pycache__|node_modules|credentials?|auth|secrets?|id_rsa|id_ed25519|token|passwords?)(\.|$)/i.test(x))&&!/\.(pem|pfx|p12|key|kdbx|pyc|tmp|lock)$/i.test(name);
}
function scan(dir){
  const result={};
  for(const name of walk(dir)){
    if(!validSkill(name)||!fs.existsSync(path.join(dir,name.split('/')[0],'SKILL.md')))continue;
    const file=path.join(dir,name);
    check(fs.statSync(file).size<=16*1024*1024,'Skill file too large');
    result[name]=fs.readFileSync(file).toString('base64');
  }
  return result;
}
function installSkill(dir,name,old,value){
  check(validSkill(name),'Invalid skill filename');
  let p=dir;
  for(const part of name.split('/')){
    p=path.join(p,part);
    if(fs.existsSync(p))check(!fs.lstatSync(p).isSymbolicLink(),'Linked skill path');
  }
  check((fs.existsSync(p)?fs.readFileSync(p).toString('base64'):undefined)===old,'Concurrent skill change');
  write(p,Buffer.from(value,'base64'));
}
function mergeSkills(baseline,localA,localB,cloud){
  const merged={}, conflicts={};
  for(const name of [...new Set([baseline,localA,localB,cloud].flatMap(Object.keys))].sort()){
    check(validSkill(name),'Invalid skill path');
    const values=[localA[name],localB[name],cloud[name]].filter(v=>v!==undefined);
    const edits=[...new Set(values.filter(v=>mac(v)!==baseline[name]))];
    if(edits.length>1){
      conflicts[name]={codex:localA[name],antigravity:localB[name],cloud:cloud[name]};
      if(cloud[name]!==undefined)merged[name]=cloud[name];
    }else if(values.length)merged[name]=edits[0]??values[0];
  }
  return {merged,conflicts};
}
function syncSkills(){
  const a=path.join(home,'.codex/skills'),b=path.join(home,'.gemini/config/skills');
  const cloudFile=path.join(repo,'skills.bin'),baseFile=path.join(root,'base.bin');
  const base=readDoc(baseFile,'baseline'), cloud=readDoc(cloudFile,'skills');
  const left=scan(a),right=scan(b),{merged,conflicts}=mergeSkills(base,left,right,cloud);
  const log=[];
  for(const [name,value] of Object.entries(merged)){
    if(conflicts[name])continue;
    for(const [folder,previous] of [[a,left],[b,right]]){
      if(previous[name]!==value){
        installSkill(folder,name,previous[name],value);
        log.push(name);
      }
    }
    base[name]=mac(value);
  }
  putDoc(cloudFile,'skills',merged);
  const issues=Object.keys(conflicts);
  if(issues.length)putDoc(path.join(repo,'archives',device+'-conflicts.bin'),'conflicts/'+device,conflicts);
  write(path.join(root,'conflicts.json'),JSON.stringify(issues,null,2));
  putDoc(path.join(root,'pending.bin'),'baseline',base);
  console.log(JSON.stringify({skills:Object.keys(merged).filter(n=>n.endsWith('/SKILL.md')).length,files:Object.keys(merged).length,updated:log.length,conflicts:issues.length}));
}
