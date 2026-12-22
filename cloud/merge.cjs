'use strict';
// Work on a staged encrypted snapshot. The real vault is loaded only after conflict checks.
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const home=os.homedir(), root=path.join(home,'.skillrelay');
const stage=process.argv[2], incoming=path.join(stage,'.skillrelay');
const vault=path.join(root,'vault.cjs'), file=(...p)=>path.join(root,...p);
function check(ok,why){if(!ok)throw Error(why)}
check(path.resolve(__dirname,'..')===root && path.dirname(stage)===root && /^cloud-[a-f0-9]{32}$/.test(path.basename(stage)),'Not a staged vault');
const oldHome=os.homedir;
let v;
try {
  os.homedir=()=>stage;
  v=require(vault);
}finally{
  os.homedir=oldHome;
  delete require.cache[require.resolve(vault)];
}
check(v.root===incoming,'Unexpected staged vault');
const rekey=fs.readFileSync(file('recovery.key'),'utf8').trim()!==fs.readFileSync(path.join(incoming,'recovery.key'),'utf8').trim();
const current=file('repo','skills.bin'), remote=path.join(incoming,'repo','skills.bin');
const prior=file('cloud-base.bin');
if(rekey){
  check(fs.existsSync(remote),'Restoring requires a remote snapshot');
  for(const p of ['cloud.json','cloud-base.bin','skill-learning.bin','notes','skill-care','repo/data','repo/archives'])
    check(!fs.existsSync(file(p)),'Use a fresh installation to restore another key');
}
const base=v.readDoc(prior,'baseline'), cloud=v.readDoc(remote,'skills');
const left=path.join(home,'.codex','skills'),right=path.join(home,'.gemini','config','skills');
const a=v.scan(left), b=v.scan(right);
const {merged,conflicts}=v.mergeSkills(base,a,b,cloud);
const issues=Object.keys(conflicts);
if(issues.length){
  v.write(file('cloud-conflicts.json'),JSON.stringify(issues,null,2));
  throw Error('Conflicting skills. Review cloud-conflicts.json. Neither replica was changed.');
}
const keys=Object.keys(merged);
check(new Set(keys.map(k=>k.toLowerCase())).size===keys.length,'Ambiguous case');
for(const name of keys){
  const data=merged[name];
  check(typeof data==='string' && Buffer.byteLength(data,'base64')<=16*1024*1024,'Invalid skill content');
  check(Buffer.from(data,'base64').toString('base64')===data,'Invalid encoded skill');
}
check(JSON.stringify(a)===JSON.stringify(v.scan(left))&&JSON.stringify(b)===JSON.stringify(v.scan(right)),'Concurrent edit');
const previous=file('base.bin');
const backup=file('cloud-backups',path.basename(stage));
fs.mkdirSync(backup,{recursive:true});
for(const f of [current,previous,prior]){
  if(fs.existsSync(f))fs.copyFileSync(f,path.join(backup,path.basename(f)),fs.constants.COPYFILE_EXCL);
}
if(rekey){
  fs.copyFileSync(file('recovery.key'),path.join(backup,'recovery.key'),fs.constants.COPYFILE_EXCL);
  for(const p of ['memory-v1.bin','pending.bin']){
    if(fs.existsSync(file(p)))fs.renameSync(file(p),path.join(backup,p));
  }
  v.write(file('recovery.key'),fs.readFileSync(path.join(incoming,'recovery.key')));
}
v.write(previous,v.encrypt('baseline',Buffer.from(JSON.stringify(base))));
if(fs.existsSync(remote))v.write(current,fs.readFileSync(remote));
else v.write(current,v.encrypt('skills',Buffer.from('{}')));
const live=require(vault);
check(live.root===root,'Unexpected live root');
live.syncSkills();
check(!JSON.parse(fs.readFileSync(file('conflicts.json'),'utf8')).length,'Skills changed since preview');
const result=live.readDoc(current,'skills');
check(Object.keys(result).length===keys.length&&keys.every(k=>merged[k]===result[k]),'Skills changed since preview');
live.write(file('cloud-conflicts.json'),'[]');
