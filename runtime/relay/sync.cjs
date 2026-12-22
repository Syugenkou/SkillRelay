'use strict';
const fs=require('node:fs'),p=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const {validName,validPath,check,plain,read,put,validate,inbound,merge,scan,sha}=require('./portable.cjs');
const proposals=require('./proposals.cjs');
const prefix='.agents/skills/',marker='.skillrelay.json',inbox=/^inbox\/([a-f0-9]{64})\.json$/;
const github=/^[a-zA-Z\d][a-zA-Z\d-]{0,38}\/[a-zA-Z\d][a-zA-Z\d_.-]{0,95}$/;
function destination(id){
  check(github.test(id.repository)&&!id.repository.endsWith('.')&&Number.isSafeInteger(id.id)&&id.id>0&&Number.isSafeInteger(id.owner)&&id.owner>0,'bad-identity');
  return 'https://github.com/'+id.repository+'.git';
}
// A fresh bare repository uses no remote checkout, working tree or Git hooks.
// One fast-forward push publishes only validated blobs from this exchange.
function transport(temp,remote){
  const env={...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'never',GIT_LFS_SKIP_SMUDGE:'1',
    GIT_AUTHOR_NAME:'SkillRelay',GIT_AUTHOR_EMAIL:'relay@localhost',GIT_COMMITTER_NAME:'SkillRelay',GIT_COMMITTER_EMAIL:'relay@localhost'};
  for(const key of ['GIT_DIR','GIT_INDEX_FILE','GIT_WORK_TREE','GIT_OBJECT_DIRECTORY','GIT_ALTERNATE_OBJECT_DIRECTORIES','GIT_COMMON_DIR'])delete env[key];
  const git=(args,input)=>{
    const r=spawnSync('git',['-c','core.hooksPath='+p.join(temp,'no-hooks'),'-c','core.fsmonitor=false','-c','core.autocrlf=false',
      '-c','http.followRedirects=false','-c','submodule.recurse=false','-c','commit.gpgSign=false','-c','core.symlinks=false',
      ...args],{cwd:temp,env,input,encoding:'utf8',windowsHide:true,timeout:60000,maxBuffer:2*1024*1024});
    check(r.status===0,'git-'+args[0]+'-failed');return r.stdout;
  };
  git(['init','--bare','-q']);
  git(['remote','add','origin',remote]);
  for(const arg of [[],['--push']])check(git(['remote','get-url',...arg,'origin']).trim()===remote,'redirected-remote');
  const branches=git(['ls-remote','--heads','origin']).trim();
  const tip=branches.match(/^([0-9a-f]{40})\s+refs\/heads\/main$/m)?.[1];
  check(!branches||tip,'missing-main');
  const blobs=new Map();
  if(tip){
    git(['fetch','--quiet','--no-tags','--no-recurse-submodules','--depth=1','origin','refs/heads/main']);
    check(git(['rev-parse','FETCH_HEAD']).trim()===tip,'retry-changed-head');
    let total=0;
    for(const row of git(['ls-tree','-rlz',tip]).split('\0').filter(Boolean)){
      const m=row.match(/^100644 blob ([a-f\d]{40}) +(\d+)\t([^\n\r\t]+)$/);
      check(m&&+m[2]<=65536&&(total+=+m[2])<=8*1024*1024&&blobs.size<1024,'unsafe-tree');
      const key=m[3];
      check(key===marker||key==='learning.txt'||inbox.test(key)||key.startsWith(prefix)&&validPath(key.slice(prefix.length)),'unexpected-entry');
      const text=git(['cat-file','blob',m[1]]);
      check(!text.includes('\ufffd')&&!text.includes('\r')&&!text.includes('\0'),'invalid-encoding');
      blobs.set(key,text);
    }
    git(['read-tree',tip]);
  }
  function send(writes){
    if(!writes.size)return;
    for(const [key,text] of writes){
      if(text===null){git(['update-index','--index-info'],'0 '+ '0'.repeat(40)+'\t'+key+'\n');continue}
      const blob=git(['hash-object','-w','--stdin'],text).trim();
      git(['update-index','--add','--cacheinfo','100644',blob,key]);
    }
    const tree=git(['write-tree']).trim();
    const commit=git(['commit-tree',tree,...(tip?['-p',tip]:[]),'-m','Sync portable skill documents and learning inbox']).trim();
    git(['push','-q','origin',commit+':refs/heads/main']);
    check(git(['ls-remote','origin','refs/heads/main']).startsWith(commit+'\t'),'verify-remote');
  }
  return {blobs,tip,send};
}
function exchange({remote,dir,skills,identity,initial=false,cloud=false,ingest,candidate,allowed,peer,paused=false}){
  const url=destination(identity);
  check(remote===url||p.isAbsolute(remote),'unexpected-remote');
  check(plain(dir),'missing-data');
  const scratch=fs.mkdtempSync(p.join(dir,'scratch-'));
  try{
    const {blobs,tip,send}=transport(scratch,remote);
    const stateFile=p.join(dir,'state.json'),data=read(stateFile,2*1024*1024);
    const state=data?JSON.parse(data):{id:identity.id,base:{},handled:{}};
    check(state.id===identity.id,'library-changed');
    const writes=new Map(),pulls=[],pending=[],issues=[],remoteDocs=new Map();
    const manifest={schema:1,repository:identity.repository,id:identity.id,owner:identity.owner};
    const info=JSON.stringify(manifest)+'\n';
    check(tip?blobs.get(marker)===info:initial&&!cloud&&!data,'not-a-dedicated-library');
    if(!tip)writes.set(marker,info);
    const local=scan(skills,allowed);
    for(const [key,s] of blobs){
      if(key===marker||key==='learning.txt')continue;
      if(key.startsWith(prefix)){
        const name=key.slice(prefix.length);
        remoteDocs.set(name,validate(name,s));
      }else{
        check(key==='inbox/'+sha(s)+'.json','modified-proposal');
        if(!cloud&&!state.handled[key])pending.push([key,proposals.validate(JSON.parse(s))]);
      }
    }
    for(const k of remoteDocs.keys())check(remoteDocs.has(k.split('/')[0]+'/SKILL.md'),'missing-entrypoint');
    const keys=new Set([...local.docs.keys(),...remoteDocs.keys(),...Object.keys(state.base)]);
    const groups=new Map();
    for(const k of keys){
      check(validPath(k),'bad-baseline');
      const name=k.split('/')[0];
      if(!groups.has(name))groups.set(name,[]);
      groups.get(name).push(k);
    }
    for(const [name,files] of groups){
      if(local.skipped.has(name))continue;
      const actions=[];
      try{
        for(const k of files){
          const l=local.docs.get(k)??null,r=remoteDocs.get(k)??null;
          const op=merge(state.base[k],l,r);
          check(!['missing','conflict'].includes(op),op);
          if(op==='pull'&&!cloud){
            inbound(k,r,l);
            if(peer)check(read(p.join(peer,k))===l,'peer-changed');
          }
          if(op==='push'&&cloud)inbound(k,l,r);
          if(op==='push'&&peer)check(read(p.join(peer,k))===l,'peer-changed');
          actions.push({k,l,r,op});
        }
      }catch(e){issues.push({name,reason:e.reason||'review'});continue}
      for(const {k,l,r,op} of actions){
        if(op==='push')writes.set(prefix+k,l);
        if(op==='pull')pulls.push({k,old:l,next:r});
        if(l!==null||r!==null)state.base[k]=sha(op==='push'?l:r);
      }
    }
    const policy=paused?'paused':'enabled';
    // The pause bit is synchronized separately from local verification history.
    if(!cloud&&blobs.get('learning.txt')!==policy)writes.set('learning.txt',policy);
    let proposed=false;
    if(cloud&&candidate){
      check(blobs.get('learning.txt')==='enabled','learning-paused');
      const raw=JSON.stringify(proposals.validate(candidate))+'\n';
      const key='inbox/'+sha(raw)+'.json';
      if(!blobs.has(key))writes.set(key,raw);
      proposed=true;
    }
    const received={};
    for(const [key,s] of pending){
      check(typeof ingest==='function','missing-receiver');
      const item=ingest(s);
      if(item.phase!=='full')state.handled[key]=item.phase;
      received[item.phase]=(received[item.phase]||0)+1;
    }
    if(!cloud)for(const [key] of blobs)if(inbox.test(key)&&state.handled[key])writes.set(key,null);
    for(const {k,old} of pulls)check(read(p.join(skills,k))===old,'concurrent-edit');
    send(writes);
    for(const {k,old,next} of pulls){
      const file=p.join(skills,k);
      if(old!==null)put(p.join(dir,'undo',sha(old)+'.md'),old);
      put(file,next,old);
    }
    state.issues=issues;state.skipped=[...local.skipped];state.lastSuccess=new Date().toISOString();
    put(stateFile,JSON.stringify(state,null,2));
    return {pushed:[...writes.keys()].filter(k=>k.startsWith(prefix)).length,pulled:pulls.length,conflicts:issues.length,
      skipped:local.skipped.size,documents:Object.keys(state.base).length,proposed,received,learning:cloud?blobs.get('learning.txt'):policy};
  }finally{
    if(p.dirname(scratch)===dir&&p.basename(scratch).startsWith('scratch-'))fs.rmSync(scratch,{recursive:true,force:true});
  }
}
module.exports={exchange,destination};
if(require.main===module){
  try{
    const root=p.dirname(__dirname),dir=p.join(root,'relay-data');
    const identity=JSON.parse(read(p.join(dir,'config.json')));
    const v=require(p.join(root,'vault.cjs'));
    check(p.resolve(v.root)===root&&process.env.SKILLRELAY_LOCK==='1','use-run-ps1');
    if(identity.personal)v.semanticRoot=p.join(os.homedir(),'Documents','ChatGPT','plu');
    const learning=v.readDoc(p.join(root,'skill-learning.bin'),'skill-learning/v1');
    const result=exchange({dir,skills:p.join(v.home,'.codex','skills'),peer:p.join(v.home,'.gemini','config','skills'),
      identity,initial:process.argv[2]==='initial',remote:destination(identity),paused:!!learning.paused,ingest:x=>proposals.ingest(v,x)});
    console.log(JSON.stringify(result));
  }catch(e){console.error(e.reason||'sync-unavailable');process.exitCode=1}
}
