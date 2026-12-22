'use strict';
// Invoked by the private environment's startup skill, never by checking out
// arbitrary scripts from the personal document repository.
const fs=require('node:fs'),p=require('node:path'),os=require('node:os');
const {check,plain,put,read,validName}=require('./portable.cjs');
const {exchange,destination}=require('./sync.cjs');
const {validate}=require('./proposals.cjs');
function expose(skills,base){
  if(!plain(base))fs.mkdirSync(base,{recursive:true,mode:0o700});
  const loaded=[],shadowed=[];
  if(plain(skills))for(const name of fs.readdirSync(skills)){
    if(!validName(name))continue;
    const from=p.join(skills,name),to=p.join(base,name);
    if(!plain(from)||!read(p.join(from,'SKILL.md')))continue;
    const prior=fs.lstatSync(to,{throwIfNoEntry:false});
    if(!prior)fs.symlinkSync(from,to,process.platform==='win32'?'junction':'dir');
    else if(!prior.isSymbolicLink()||p.resolve(base,fs.readlinkSync(to))!==from){shadowed.push(name);continue}
    loaded.push(name);
  }
  return {loaded,shadowed};
}
function main(){
  const [op,repository,id,owner]=process.argv.slice(2);
  check(['start','finish','learn','status'].includes(op),'use-start-finish-learn-or-status');
  const home=os.homedir(),dir=p.join(home,'.skillrelay-cloud'),skills=p.join(dir,'skills'),config=p.join(dir,'config.json');
  if(!plain(dir))fs.mkdirSync(dir,{mode:0o700});
  const lock=p.join(dir,'sync.lock');
  if(!plain(skills))fs.mkdirSync(skills,{mode:0o700});
  fs.mkdirSync(lock);
  try {
    const saved=read(config);
    const identity=repository?{repository,id:Number(id),owner:Number(owner)}:JSON.parse(saved||'{}');
    const remote=destination(identity);
    check(!saved||saved===JSON.stringify(identity),'different-library');
    if(op==='status'){
      const status=JSON.parse(read(p.join(dir,'state.json'),2*1024*1024)||'{}');
      console.log(JSON.stringify({last:status.lastSuccess,documents:Object.keys(status.base||{}).length,conflicts:status.issues?.length}));
      return;
    }
    const queue=p.join(dir,'pending.json');
    if(op==='learn'){
      check(!read(queue),'retry-finish-first');
      const input=JSON.parse(fs.readFileSync(0,'utf8'));
      check(input&&!Object.hasOwn(input,'created'),'unexpected-timestamp');
      const proposal=validate({...input,created:Date.now()});
      put(queue,JSON.stringify(proposal),null);
    }
    const pending=read(queue),candidate=pending?validate(JSON.parse(pending)):undefined;
    let result;
    try{result=exchange({remote,dir,skills,identity,cloud:true,candidate})}
    catch(e){
      if(e.reason==='learning-paused'&&pending)fs.unlinkSync(queue);
      throw e;
    }
    if(!saved)put(config,JSON.stringify(identity),null);
    if(result.proposed&&pending)fs.unlinkSync(queue);
    const exposed=expose(skills,p.join(home,'.agents','skills'));
    console.log(JSON.stringify({...result,...exposed,skills}));
    if(result.conflicts)process.exitCode=2;
  }finally{fs.rmdirSync(lock)}
}
module.exports={expose};
if(require.main===module)try{main()}catch(e){console.error(e.reason||'cloud-sync-failed');process.exitCode=1}
