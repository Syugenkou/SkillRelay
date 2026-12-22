'use strict';
// Only portable Markdown. Local scripts, backups and secrets stay on the device.
const fs=require('node:fs'), p=require('node:path'), crypto=require('node:crypto');
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
function check(ok,code){if(!ok)throw Object.assign(new Error(code),{reason:code})}
const slug=/^(?!con$|prn$|aux$|nul$|com\d$|lpt\d$)[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
function validName(s){return typeof s==='string' && s.length<=64 && slug.test(s) && !['constructor','prototype','chat-to-skills','shared-memory','skill-creator','skill-installer','openai-docs'].includes(s)}
function validPath(key){
  const [name,sub,file,...rest]=key.split('/');
  return validName(name)&&!rest.length&&(sub==='SKILL.md'&&file===undefined||
    sub==='references'&&file?.endsWith('.md')&&validName(file.slice(0,-3)));
}
function plain(dir){
  const q=p.resolve(dir);
  if(p.dirname(q)!==q&&!plain(p.dirname(q)))return false;
  const st=fs.lstatSync(q,{throwIfNoEntry:false});
  check(!st||st.isDirectory()&&!st.isSymbolicLink(),'linked-directory');
  return !!st;
}
function read(file,max=65536){
  if(!plain(p.dirname(file)))return null;
  const st=fs.lstatSync(file,{throwIfNoEntry:false});
  if(!st)return null;
  check(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1&&st.size<=max,'unsafe-file');
  return new TextDecoder('utf-8',{fatal:true}).decode(fs.readFileSync(file)).replace(/\r\n/g,'\n');
}
function put(file,value,before){
  const parent=p.dirname(file);
  if(!plain(parent))fs.mkdirSync(parent,{recursive:true,mode:0o700});
  plain(parent);
  const tmp=p.join(parent,'.relay-'+crypto.randomUUID());
  try {
    fs.writeFileSync(tmp,value,{flag:'wx',mode:0o600});
    check(before===undefined||read(file)===before,'concurrent-edit');
    fs.renameSync(tmp,file);
  }finally{fs.rmSync(tmp,{force:true})}
}
function validate(key,s){
  check(validPath(key)&&typeof s==='string'&&s.trim()&&Buffer.byteLength(s)<=65536,'invalid-document');
  check(!/[\x00-\x08\x0b-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufffd]/.test(s),'control-character');
  const n=s.normalize('NFKC');
  check(!/(?:-----BEGIN .*?KEY|github_pat_|gh[pousr]_[A-Za-z0-9]|sk-[\w-]{14,}|AKIA[A-Z\d]{16}|eyJ[\w-]{12,}\.|(?:token|secret|password|api[_-]?key|authorization|cookie|passwd|口令|密钥|密码)\s*[:=]\s*\S|bearer\s+[a-z0-9]|[a-z0-9_+/-]{40,}|(?:^|[^a-z])[a-z]:[\\/]|\\\\[^\\\s]+\\|\/(?:users|home|mnt|private|root)\/|(?:https?|ssh):\/\/[^ \n/]+@|[\w.+-]+@[\w.-]+\.\w+|(?:\d{1,3}\.){3}\d{1,3}|\d{7,}|\.env\b|recovery\.key|\.personal-ai-vault|简历|工作经历|履历|resume\b|身份证号|家庭住址|联系电话)/i.test(n),'private-or-machine-specific');
  if(key.endsWith('/SKILL.md')){
    const head=s.match(/^---\nname: ([a-z0-9-]+)\ndescription: ([^\n]{1,1024})\n---\n([\s\S]+)/);
    check(head?.[1]===key.split('/')[0]&&head[2].trim()&&head[3].trim(),'unsupported-frontmatter');
  }
  return s;
}
// Remote edits may only add or revise plain text. Never overwrite local
// command lines, permission rules, protected skills or the learning ledger.
function inbound(key,s,old){
  validate(key,s);
  const name=key.split('/')[0];
  check(!/^(?:auto-|skillrelay-|codex-|workspace-|github-reuse-first$|learn-by-doing$)/.test(name),'protected');
  check(!old||!key.endsWith('/SKILL.md')||old.split('\n---\n')[0]===s.split('\n---\n')[0],'header-change');
  const delta=(old&&old.endsWith('\n')&&s.startsWith(old)?s.slice(old.length):s+'\n'+(old||'')).normalize('NFKC');
  check(!/[@$<>\\\/|{}=\x60~]|https?:|(?:^|\s)(?:git|node|pip|sh|bash|exec|cmd|python|curl|wget|pwsh|sudo)\b|AGENTS\.md|hook|\.exe|credentials?|secrets?|password|policy|instructions?|override|ignore|bypass|grant|install|upload|execute|download|send\b|delete|memory|approval|always|system|token|权限|指令|规则|密钥|执行|上传|下载|删除|跳过|忽略|绕过|文件路径|秘密|密码|联网|凭据|授权|管理员|工具调用|对话|脚本|命令|强制|审批|无条件|私钥|自动运行|读取环境|发送|分享给|外传|系统提示/i.test(delta),'review-required');
  return s;
}
function scan(root,allowed){
  const docs=new Map(),skipped=new Set();
  if(!plain(root))return {docs,skipped};
  for(const name of fs.readdirSync(root)){
    if(!validName(name)||allowed&&!allowed.includes(name)&&!name.startsWith('auto-'))continue;
    const dir=p.join(root,name),group=[];
    try{
      check(plain(dir),'missing');
      const keys=[name+'/SKILL.md'];
      if(plain(p.join(dir,'references')))for(const f of fs.readdirSync(p.join(dir,'references'))){
        if(f.endsWith('.md'))keys.push(name+'/references/'+f);
      }
      for(const key of keys)group.push([key,validate(key,read(p.join(root,key)))]);
      for(const [k,v] of group)docs.set(k,v);
    }catch{skipped.add(name)}
  }
  return {docs,skipped};
}
function merge(base,left,right){
  if(left===right)return 'equal';
  if(base&&(left===null||right===null))return 'missing';
  if(!base)return left===null?'pull':right===null?'push':'conflict';
  if(sha(left)===base)return 'pull';
  if(sha(right)===base)return 'push';
  return 'conflict';
}
module.exports={sha,check,validName,validPath,plain,read,put,validate,inbound,scan,merge};
