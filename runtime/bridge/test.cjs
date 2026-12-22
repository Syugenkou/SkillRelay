'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {makeBridge,origin,flags,start}=require('./bridge.cjs');
const {EventEmitter}=require('node:events');
const {PassThrough}=require('node:stream');
const input={task:'检查闭区间的下界',complexity:'medium'};
const direct=()=>'direct';
const {plan,startCodex}=require('./router.cjs');
test('route by specialty, difficulty, override and model availability',()=>{
  assert.equal(plan({task:'把这封邮件翻译成英语'}).model,'gemini-4-carbon-low');
  assert.equal(plan({task:'对比多个方案'}).model,'gemini-4-neon-medium');
  assert.equal(plan({task:'实现界面设计并跑测试'}).agent,'codex');
  assert.equal(plan({task:'定位并发死锁'}).model,'gpt-6.3-astra');
  assert.equal(plan({task:'写一个小函数'}).model,'gpt-6.2-sol');
  assert.equal(plan({task:'只用 Codex 翻译'}).agent,'codex');
  assert.equal(plan({task:'只用 Antigravity 检查代码'}).agent,'antigravity');
  assert.equal(plan({task:'普通问题'},['gpt-6.3-astra']).model,'gpt-6.3-astra');
  assert.equal(plan({task:'普通问题'},[]).model,null);
});
test('respect pinned model and resumed threads, adjust Codex effort on new tasks',async()=>{
  const bridge={start:async a=>a,listModels:async()=>({models:[{id:'gpt-6.2-sol',supportedReasoningEfforts:['low']}]})};
  const a=await startCodex(bridge,{prompt:'计算 1+1'});
  assert.equal(a.model,'gpt-6.2-sol');assert.equal(a.effort,'low');
  for(const input of [{prompt:'x',model:'fixed'},{prompt:'x',threadId:'old'}]){
    assert.deepEqual(await startCodex(bridge,input),input);
  }
});
test('lead mode uses an explicit available model for specialist text work',async()=>{
  const b=makeBridge({guard:direct,run:j=>j.end('completed',null,'summary')});
  const r=await b.call('dispatch',{complexity:'medium',lead:true,domain:'synthesis',task:'摘要'});
  assert.equal(r.mode,'lead');assert.equal(r.model,'gemini-4-neon-medium');
});
test('simple, sensitive and reverse requests never start a process',async()=>{
  let calls=0;
  const run=()=>{calls++};
  const b=makeBridge({guard:direct,run});
  for(const [context,complexity] of [['','simple'],['api_key=example','medium'],['C:\\Users\\test\\file','complex'],['x@example.org','medium']]){
    assert.equal((await b.call('dispatch',{...input,context,complexity})).mode,'solo');
  }
  for(const source of ['reverse','unknown']){
    assert.equal((await makeBridge({guard:()=>source,run}).call('dispatch',input)).reason,source);
  }
  assert.equal(calls,0);
});
test('review returns result and checks input lengths',async()=>{
  const b=makeBridge({guard:direct,run:j=>j.end('completed',null,'n=1')});
  const r=await b.call('dispatch',input);
  assert.equal(r.answer,'n=1');assert.equal(r.mode,'review');
  await assert.rejects(b.call('dispatch',{...input,task:'x'.repeat(1801)}));
  await assert.rejects(b.call('dispatch',{...input,complexity:'typo'}));
});
test('parallel work, busy guard, collect and cancel',async()=>{
  let j;
  const b=makeBridge({guard:direct,run:t=>{j=t;t.cancel=()=>t.end('cancelled')}});
  const a={...input,complexity:'complex'};
  const r=await b.call('dispatch',a);
  assert.equal(r.status,'running');assert.equal(r.mode,'parallel');
  assert.equal((await b.call('dispatch',a)).reason,'busy');
  assert.equal((await b.call('collect',{id:r.id,waitSeconds:0})).status,'running');
  j.end('completed',null,'abcd');
  assert.equal((await b.call('collect',r)).answer,'abcd');
  const r2=await b.call('dispatch',a);
  assert.equal((await b.call('cancel',r2)).status,'cancelled');
  await assert.rejects(b.call('collect',{id:'invalid'}));
});
test('MCP and file permissions denied, no task in process arguments',()=>{
  const deny=JSON.parse(flags[flags.indexOf('--settings')+1]).permissions.deny;
  for(const action of ['mcp','read_file','write_file','command','read_url','unsandboxed','execute_url'])assert.ok(deny.includes(action+'(*)'));
  assert.ok(!flags.includes('--dangerously-skip-permissions'));
  assert.ok(flags.includes('--no-server')&&flags.includes('--sandbox'));
});
test('CLI timeout, missing program, quota and early tool use fail closed',async()=>{
  for(const why of ['timeout','launch','quota','tool_use']){
    function mock(exe,args,opt){
      assert.ok(!args.join(' ').includes(input.task));
      assert.equal(opt.shell,false);
      if(why==='launch')throw Error('not installed');
      const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough(),kill(){this.emit('close')}});
      process.nextTick(()=>{
        if(why==='quota'){child.stdout.end('{"event":"result","result":{"status":"ERROR","error":"quota"}}\n');child.emit('close')}
        if(why==='tool_use')child.stdout.end('{"event":"step_update","step_update":{"tool_call":{}}}\n');
      });
      return child;
    }
    const b=makeBridge({guard:direct,run:(j,a)=>start(j,a,'stub',mock,35)});
    const r=await b.call('dispatch',input);
    assert.equal(r.status,'failed');assert.equal(r.reason,why);
  }
});
test('child marker blocks re-entry',()=>{
  const old=process.env.CODEX_AGY_CHILD;
  process.env.CODEX_AGY_CHILD='1';
  assert.equal(origin(),'reverse');
  if(old===undefined)delete process.env.CODEX_AGY_CHILD;else process.env.CODEX_AGY_CHILD=old;
});
test('a Windows reverse launcher cannot delegate back through stdio',{skip:process.platform!=='win32'},()=>{
  const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'agy-origin-'));
  const dir=path.join(root,'codex-app-server-mcp'),file=path.join(dir,'launch.mjs');
  fs.mkdirSync(dir);
  const request=JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'dispatch',arguments:input}})+'\n';
  try{
    fs.writeFileSync(file,"import {execFileSync} from 'node:child_process';process.stdout.write(execFileSync(process.execPath,[process.argv[2],'missing.exe'],{input:process.argv[3]}))");
    const response=require('node:child_process').execFileSync(process.execPath,[file,require.resolve('./bridge.cjs'),request],{windowsHide:true,timeout:12000});
    const payload=JSON.parse(JSON.parse(response).result.content[0].text);
    assert.equal(payload.reason,'reverse');
  }finally{
    fs.unlinkSync(file);fs.rmdirSync(dir);fs.rmdirSync(root);
  }
});

test('selected mode is honored by the shared routing policy',()=>{
 assert.equal(plan({task:'排查跨模块死锁',mode:'economy'}).model,'gpt-6.2-astra');
 assert.equal(plan({task:'排查跨模块死锁',mode:'quality'}).effort,'xhigh');
 assert.equal(plan({task:'解释什么是死锁',mode:'balanced'}).model,'gpt-6-luna');
 assert.equal(plan({task:'总结多个方案',mode:'economy'}).model,'gemini-4-carbon-low');
});
test('Codex chooses supported effort without forcing the maximum',async()=>{
 const bridge={start:async a=>a,listModels:async()=>({models:[{model:'gpt-6.3-astra',supportedReasoningEfforts:[{reasoningEffort:'medium'},{reasoningEffort:'max'}]}]})};
 const outcome=await startCodex(bridge,{prompt:'排查并发死锁'});
 assert.equal(outcome.effort,'medium');
});
