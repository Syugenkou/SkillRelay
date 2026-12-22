'use strict';
// Only compose questions from reviewed vocabulary. No captured substrings enter a case.
const p=require('node:path'),os=require('node:os');
const categories=[
 ['image-export',/image export|导出图片|图片导出/i,'图片导出','保留原图'],
 ['project-settings',/project settings|项目设置/i,'项目设置','恢复检查'],
 ['chat-to-skills',/技能|skill|自动沉淀|归档对话/i,'个人技能管理','验证和可撤回性'],
 ['github-reuse-first',/github|开源|现成方案/i,'开源项目复用','上游兼容与许可'],
 ['shared-memory',/shared memory|previous conversation|shared knowledge|共享记忆|共享知识|接着上次|之前的对话|聊天记录/i,'跨客户端记忆','来源与时间'],
];
const verbs=[[/restore|rollback|undo|撤回|恢复|还原|回滚/,'恢复旧版本'],[/compare|difference|区别|差别|比较|对比/,'比较两种做法'],
 [/verify|check|test|evaluate|review|验证|检查|确认|测试|审核|评估/,'检查结果是否可靠'],[/fix|error|debug|failure|排查|失败|报错|异常|不对|修复|问题/,'定位失败原因'],
 [/integrate|install|migrate|整合|接入|集成|安装|迁移|换机/,'整合到现有环境'],[/automate|batch|自动|批量/,'减少重复操作'],[/improve|optimize|prune|精简|优化|改进|完善/,'改进现有流程']];
const exclude=/不记录|不要记|别记|不要保存|不要沉淀|不许存|不留痕|隐私|保密|简历|密码|登录|身份证|账号|凭据|权限|收款|患者|客户|密钥|令牌|员工|电话|邮件|地址|工资|合同|secret|login|password|email|phone|customer|client name|credential|token|password|https?:|[\\/@]|[a-z0-9_-]{26}|\d{6}|<.*>|\[redacted\]/i;
function extract(index){
 const result=[],seen=new Set();
 for(const row of Object.values(index)){
   if(row.skip||!['codex','antigravity','aionui'].includes(row.source))continue;
   const msgs=row.messages.filter(x=>x.role==='user');
   if(msgs.some(x=>/do not|don.t|private|confidential|forget|opt.out|never (save|record)|不要记录|不留痕|勿存|不要保存|不要沉淀|禁止记录|不要学习|不要用历史|不记录|保密|别记住|别存/i.test(x.text)))continue;
   for(const {text} of msgs){
     if(text.length<7||text.length>220||exclude.test(text))continue;
     const cat=categories.find(x=>x[1].test(text)),act=verbs.find(x=>x[0].test(text));
     if(!cat||!act)continue;
     const [skill,,topic,focus]=cat;
     const constraint=/不要|read.only|analysis only|只看|只读|不能|禁止|先别|别改/i.test(text)?'限定只分析，不动原件。':/保留|已有|原来|现有|preserve|existing/i.test(text)?'保留既有设置。':'';
     const english=!/[\u3400-\u9fff]/.test(text);
     const task=english?['For',skill,['restore the old version','compare two approaches','verify the result','diagnose a failure','integrate with the current system','reduce repetitive steps','improve the workflow'][verbs.indexOf(act)]+'.',constraint.startsWith('限定')?'Read only.':constraint?'Preserve existing settings.':'','Give acceptance checks.'].join(' '):'围绕'+topic+'，请'+act[1]+'。'+constraint+'说明如何验收。';
     if(seen.has(task))continue;
     seen.add(task);
     result.push({skill,task,focus});
   }
 }
 return result;
}
if(require.main===module){
 const home=os.homedir(),root=p.join(home,'.skillrelay'),v=require(p.join(root,'vault.cjs'));
 const pause=v.readDoc(p.join(root,'skill-learning.bin'),'skill-learning/v1');
 if(pause.paused){console.log('[]');process.exit(0)}
 const index=v.readDoc(p.join(root,'memory-v1.bin'),'shared-memory/1');
 console.log(JSON.stringify(extract(index).map(x=>({...x,id:'history-'+v.mac(x.task).slice(0,16)}))));
}
module.exports={extract};
