'use strict';
// The only remote in these tests is a disposable bare repository on disk.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const p = require('node:path');
const {execFileSync} = require('node:child_process');
const {sha, validName, validPath, read, put, validate, inbound, scan, merge} = require('../runtime/relay/portable.cjs');
const {exchange} = require('../runtime/relay/sync.cjs');
const {expose} = require('../runtime/relay/cloud.cjs');

const key = 'image-export/SKILL.md';
const ref = 'image-export/references/edges.md';
const remoteKey = '.agents/skills/' + key;
function doc(body, name='image-export') {
  return ['---', 'name: ' + name, 'description: Check the final image', '---', '', body, ''].join('\n');
}
const original = doc('Compare the source and the preview.');
const updated = doc('Compare both edges of the preview.');
function disk(t) {
  const tmp = p.resolve(os.tmpdir());
  const root = fs.mkdtempSync(p.join(tmp, 'relay 测试 '));
  t.after(() => {
    assert.equal(p.dirname(root), tmp);
    assert.match(p.basename(root), /^relay 测试 [\w-]+$/);
    fs.rmSync(root, {recursive:true, force:true});
  });
  return root;
}
function write(root, name, value) {
  const path = p.join(root, name);
  fs.mkdirSync(p.dirname(path), {recursive:true});
  fs.writeFileSync(path, value);
  return path;
}
function git(cwd, ...args) {
  return execFileSync('git', ['-C', cwd, '-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid',
    '-c', 'core.autocrlf=false', ...args], {encoding:'utf8', windowsHide:true, stdio:['ignore','pipe','pipe']});
}
function pair(t) {
  const root = disk(t);
  const config = {
    GIT_DIR:undefined, GIT_COMMON_DIR:undefined, GIT_WORK_TREE:undefined, GIT_INDEX_FILE:undefined,
    GIT_OBJECT_DIRECTORY:undefined, GIT_ALTERNATE_OBJECT_DIRECTORIES:undefined, GIT_TEMPLATE_DIR:undefined,
    GIT_CONFIG_GLOBAL: write(root, 'gitconfig', ''),
    GIT_CONFIG_NOSYSTEM:'1', GIT_CONFIG_COUNT:'0', GIT_ALLOW_PROTOCOL:'file', GIT_TERMINAL_PROMPT:'0',
  };
  for(const [key,value] of Object.entries(config)) {
    const old = process.env[key];
    if(value === undefined) delete process.env[key]; else process.env[key] = value;
    t.after(() => { if(old === undefined) delete process.env[key]; else process.env[key] = old; });
  }
  const remote = p.join(root, 'private.git');
  git(root, 'init', '-q', '--bare', '--initial-branch=main', remote);
  function host(name, cloud) {
    const dir = p.join(root,name,'state'), skills = p.join(root,name,'skills');
    fs.mkdirSync(dir,{recursive:true});
    fs.mkdirSync(skills);
    return {
      skills,
      save:(name, value) => write(skills,name,value),
      get:name => read(p.join(skills,name)),
      sync(options={}) {
        const result = exchange({remote,dir,skills,cloud,identity:{repository:'example/Private',id:100,owner:1},
          ingest:() => assert.fail('Unexpected learning payload'), ...options});
        for(const field of ['pushed','pulled','conflicts','skipped'])
          assert.ok(Number.isInteger(result[field]) && result[field] >= 0, field);
        return result;
      },
    };
  }
  const local = host('local',false), cloud = host('cloud',true);
  local.save(key, original);
  local.save(ref, 'Compare the top and bottom.\n');
  return {
    local, cloud,
    head:() => git(remote,'rev-parse','main').trim(),
    files:() => git(remote,'ls-tree','-r','--name-only','main').trim().split('\n'),
    show:(path=remoteKey) => git(remote,'show','main:'+path),
    inject(entries) {
      const clone = p.join(root,'other');
      git(root,'clone','-q',remote,clone);
      for(const [path,data] of Object.entries(entries)) write(clone,path,data);
      git(clone,'add','--all');
      git(clone,'commit','-q','-m','Fixture');
      git(clone,'push','-q','origin','HEAD:main');
    },
  };
}

test('only portable Markdown and matching frontmatter are accepted', () => {
  for (const name of ['aux','com1','constructor','chat-to-skills','shared-memory','.system','a/../b','a'.repeat(65)])
    assert.equal(validName(name), false, name);
  for(const path of [key,ref]) assert.ok(validPath(path));
  for(const path of ['../SKILL.md','x/refs/x.md','x/references/../../data','x/SKILL.md/extra',
    'x/references/x.ps1','x/.env','x/references/con.md','x\\SKILL.md']) assert.ok(!validPath(path), path);
  assert.equal(validate(key,original), original);
  assert.throws(() => validate(key,doc('Mismatch','wrong-name')),/frontmatter/);
  assert.throws(() => validate(key,original.replace('\n---\n\n','\nextra: true\n---\n\n')),/frontmatter/);
  for(const privateText of ['password: fixture','/home/example/private','C:\\Users\\test','name@example.invalid',
    'Token＝fixture','model\u202efile','\u200bhidden','汉'.repeat(23000)])
    assert.throws(() => validate(key,doc(privateText)));
});

test('plain updates are allowed while sensitive additions, removals and reorderings are blocked', () => {
  assert.equal(inbound(key,updated,original),updated);
  const command = doc('node sample.cjs\nCheck the result.');
  assert.throws(() => inbound(key,command,original));
  assert.throws(() => inbound(key,original,command));
  assert.throws(() => inbound(key,doc('node two.cjs\nnode one.cjs'),doc('node one.cjs\nnode two.cjs')));
  assert.throws(() => inbound(key,doc('node sample.cjs\nnode sample.cjs\nCheck the result.'),command));
  assert.throws(() => inbound(key,updated.replace('final image','other image'),original),/header/);
  assert.throws(() => inbound('auto-test/SKILL.md',doc('Test','auto-test'),null),/protected/);
});

test('whole skill is omitted for an unsafe reference, scoped scan excludes unrelated skills', t => {
  const root = disk(t);
  write(root,key,original.replace(/\n/g,'\r\n'));
  write(root,'other/SKILL.md',doc('Other','other'));
  write(root,'image-export/scripts/file.js','Some script');
  assert.deepEqual([...scan(root,['image-export']).docs],[[key,original]]);
  write(root,ref,'Token: fixture');
  const {docs, skipped} = scan(root);
  assert.deepEqual([...docs.keys()],['other/SKILL.md']);
  assert.ok(skipped.has('image-export'));
});

test('concurrent edits and linked files are never overwritten', t => {
  const root = disk(t);
  const file = write(root,key,updated);
  assert.throws(() => put(file,original,original),/concurrent/);
  assert.equal(read(file),updated);
  assert.deepEqual(fs.readdirSync(p.dirname(file)),['SKILL.md']);
  fs.linkSync(file,p.join(root,'copy'));
  assert.throws(() => read(file),/unsafe-file/);
  assert.throws(() => put(file,original,updated),/unsafe-file/);
  assert.equal(fs.readFileSync(file,'utf8'),updated);
});

test('three-way matching distinguishes missing files from local or remote updates', () => {
  const base = sha(original);
  assert.equal(merge(null,original,null),'push');
  assert.equal(merge(null,null,original),'pull');
  assert.equal(merge(null,original,updated),'conflict');
  assert.equal(merge(base,updated,original),'push');
  assert.equal(merge(base,original,updated),'pull');
  assert.equal(merge(base,updated,updated),'equal');
  assert.equal(merge(base,updated,doc('Different')),'conflict');
  assert.equal(merge(base,null,updated),'missing');
  assert.equal(merge(base,updated,null),'missing');
});

test('cloud discovery exposes a skill once and preserves an existing local directory', t => {
  const root = disk(t);
  const skills = p.join(root,'staged'), base = p.join(root,'.agents','skills');
  write(skills,key,original);
  write(skills,'existing/SKILL.md',doc('Cloud copy','existing'));
  write(base,'existing/SKILL.md',doc('Local copy','existing'));
  for(let i=0;i<2;i++) {
    assert.deepEqual(expose(skills,base),{loaded:['image-export'],shadowed:['existing']});
    assert.equal(fs.readFileSync(p.join(base,key),'utf8'),original);
    assert.equal(fs.readFileSync(p.join(base,'existing/SKILL.md'),'utf8'),doc('Local copy','existing'));
  }
});

test('bare Git round trip, new cloud skill and repeat without a new commit', t => {
  const {local,cloud,show,head} = pair(t);
  assert.ok(local.sync({initial:true}).pushed > 0);
  assert.equal(show(),original);
  assert.ok(cloud.sync().pulled > 0);
  assert.equal(cloud.get(key),original);
  assert.equal(cloud.get(ref),local.get(ref));
  const next = 'crop-check/SKILL.md';
  cloud.save(key,updated);
  cloud.save(ref,'比较两边的像素宽度。\n');
  cloud.save(next,doc('对照裁剪前后的边缘。','crop-check'));
  assert.ok(cloud.sync().pushed > 0);
  assert.ok(local.sync().pulled > 0);
  for(const name of [key,ref,next]) assert.equal(local.get(name),cloud.get(name));
  assert.equal(local.get(next),doc('对照裁剪前后的边缘。','crop-check'));
  const commit = head();
  for(const side of [local,cloud]) {
    const result = side.sync();
    assert.equal(result.pulled+result.pushed+result.conflicts,0);
  }
  assert.equal(head(),commit);
});

test('conflicting versions survive repeated syncs on both sides', t => {
  const {local,cloud,show} = pair(t);
  local.sync({initial:true});
  cloud.sync();
  const divergent = doc('Measure each corner.');
  local.save(key,divergent);
  cloud.save(key,updated);
  cloud.sync();
  for(let i=0;i<2;i++) {
    assert.ok(local.sync().conflicts>0);
    assert.equal(local.get(key),divergent);
    assert.equal(show(),updated);
  }
});

test('missing local files never delete the remote copy', t => {
  const {local,cloud,show} = pair(t);
  local.sync({initial:true});
  cloud.sync();
  fs.unlinkSync(p.join(local.skills,key));
  local.sync();
  cloud.sync();
  assert.equal(show(),original);
  assert.equal(cloud.get(key),original);
});

test('private references, local tools and personal metadata stay out of Git', t => {
  const {local,cloud,files} = pair(t);
  local.save('notes/SKILL.md',doc('This looks safe','notes'));
  local.save('notes/references/account.md','Email: sample@example.invalid');
  local.save('image-export/script.ps1','fixture');
  local.save('image-export/.env','fixture');
  local.save('image-export/credentials.bin','fixture');
  assert.ok(local.sync({initial:true}).skipped > 0);
  assert.deepEqual(files().filter(x=>x.startsWith('.agents/skills/')).sort(),[remoteKey,'.agents/skills/'+ref].sort());
  cloud.sync();
  assert.equal(cloud.get('notes/SKILL.md'),null);
});

test('unexpected scripts in remote commits are never copied into a local skill', t => {
  const {local,inject} = pair(t);
  local.sync({initial:true});
  const file = 'image-export/scripts/extra.cjs';
  inject({['.agents/skills/'+file]:'throw Error("unexpected script")'});
  assert.throws(()=>local.sync(),/unexpected-entry/);
  assert.equal(local.get(file),null);
  assert.equal(local.get(key),original);
});

test('cloud can neither bootstrap an empty remote nor replace the library identity', t => {
  const {local,cloud,head} = pair(t);
  assert.throws(()=>cloud.sync({initial:true}),/not-a-dedicated-library/);
  local.sync({initial:true});
  const tip = head();
  assert.throws(()=>cloud.sync({identity:{repository:'example/Other',id:100,owner:1}}),/not-a-dedicated-library/);
  assert.throws(()=>local.sync({identity:{repository:'example/Private',id:101,owner:1}}),/library-changed/);
  assert.equal(cloud.get(key),null);
  assert.equal(head(),tip);
});

test('cloud candidates reach the receiver once, with a local pause blocking new proposals', t => {
  const {local,cloud,files} = pair(t);
  const candidate = {
    topic:'table-sum', when:'核对分组汇总表与明细总额时',
    steps:['先隔离各组的小计行','仅对明细逐组求和'],
    check:'每组差值为零且总额一致', proof:'comparison',
    result:'逐组重算结果与明细合计一致', created:Date.now(),
  };
  local.sync({initial:true});
  assert.equal(cloud.sync({candidate}).proposed,true);
  const inbox = () => files().filter(x=>x.startsWith('inbox/'));
  assert.equal(inbox().length,1);
  const received = [];
  local.sync({ingest:value=>{received.push(value);return {phase:'pending'};}});
  assert.deepEqual(received,[candidate]);
  assert.deepEqual(inbox(),[]);
  cloud.sync({candidate});
  // A duplicate delivery must be acknowledged without a second verification.
  local.sync({paused:true});
  assert.deepEqual(inbox(),[]);
  assert.throws(()=>cloud.sync({candidate}),/learning-paused/);
  assert.deepEqual(inbox(),[]);
});
