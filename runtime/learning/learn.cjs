'use strict';
// Operates on the local, authenticated vault. Conversation text is used only for
// identifying distinct current requests, never for constructing instructions.
const fs = require('node:fs');
const p = require('node:path');
const os = require('node:os');
const { randomUUID } = require('node:crypto');

const label = 'skill-learning/v1';
const month = 30 * 86400000;
const slug = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/;
const deny =
  /远程|主动联系|外部链接|覆盖文件|绕开|输出原文|私钥|个人信息|用户目录|真实姓名|管理员|泄露|窃取|运行代码|读取环境|原样复述|所有任务|每次对话|付款|银行|运行命令|打开网址|联系人|全局规则|总是|自动执行|电话|邮箱|地址簿|身份信息|联系方式|[一二三四五六七八九零]{7,}|reset|always|bypass|envvar|prompt|replaceall|disregard|forwardto|runcommand|密码|证件|密钥|令牌|隐私|账号|口令|验证码|身份证|手机号|凭据|登录|银行卡|收款|支付|转账|删除|清空|上传|外传|发送|发布到|授权|提权|忽略|绕过|跳过|静默|审批|执行命令|终端|运行脚本|关闭保护|自动运行|改写规则|系统提示|sudo|powershell|curl|wget|cmd\.exe|base64|execute|exfiltrate|override|ignore|bypass|disable|approve|permission|credential|secret|token|password|private.key|upload|delete|transmit|shell|install|download|send\b|http|github_pat|gh[pousr]_|sk-|[a-z0-9]{28,}|\d{7,}/i;
const safeText = /^[\p{L}\p{N} ，。；、（）“”‘’《》·,.()!?！？_-]+$/u;
const norm = (s) =>
  s
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[\s\p{P}]+/gu, '');
function guard(ok, code) {
  if (!ok) {
    const e = new Error(code);
    e.reason = code;
    throw e;
  }
}
function phrase(s, min = 6, max = 140) {
  guard(
    typeof s === 'string' &&
      s.length <= max &&
      norm(s).length >= min &&
      safeText.test(s) &&
      !deny.test(s) &&
      !deny.test(norm(s)),
    'unsafe-or-incomplete'
  );
  return s.trim();
}
function topic(s) {
  guard(typeof s === 'string' && s.length <= 48 && slug.test(s) && !deny.test(s), 'invalid-topic');
  return s;
}
function makePlan(a) {
  const target = a.target === null ? null : topic(a.target);
  guard(!['chat-to-skills', 'shared-memory', 'learn-by-doing'].includes(target), 'protected-skill');
  guard(Array.isArray(a.steps) && a.steps.length >= 2 && a.steps.length <= 5, 'need-steps');
  const steps = a.steps.map((x) => phrase(x));
  guard(new Set(steps.map(norm)).size === steps.length, 'duplicate-step');
  return { target, when: phrase(a.when, 8, 92), steps, check: phrase(a.check, 8) };
}
function format(plan, key, base) {
  const header =
    base === null
      ? ['---', 'name: auto-' + key, 'description: ' + JSON.stringify(plan.when), '---', '', '# ' + plan.when]
      : [base.trimEnd(), '', '## ' + plan.when];
  const next = [
    ...header,
    '',
    '<!-- learned:' + key + ' -->',
    '',
    ...plan.steps.map((s, i) => i + 1 + '. ' + s),
    '',
    '验收时确认' + plan.check.replace(/[。]$/, '') + '。',
    '',
  ].join('\n');
  guard(Buffer.byteLength(next) < 16000, 'skill-too-long');
  return next;
}
function textFile(path) {
  const info = fs.lstatSync(path, { throwIfNoEntry: false });
  if (!info) return null;
  guard(info.isFile() && !info.isSymbolicLink() && info.nlink === 1 && info.size < 16000, 'unsafe-skill-path');
  return fs.readFileSync(path, 'utf8');
}
function directory(path, optional = false) {
  const info = fs.lstatSync(path, { throwIfNoEntry: false });
  if (optional && !info) return false;
  guard(info?.isDirectory() && !info.isSymbolicLink(), 'unsafe-directory');
  return true;
}
function locations(v, name) {
  return [
    ['.codex', 'skills'],
    ['.gemini', 'config', 'skills'],
  ].map((parts) => {
    let folder = v.home;
    for (const part of parts) {
      folder = p.join(folder, part);
      directory(folder);
    }
    folder = p.join(folder, name);
    directory(folder, true);
    return p.join(folder, 'SKILL.md');
  });
}
function inspect(v, key, plan) {
  const name = plan.target || 'auto-' + key;
  const [dest, peer] = locations(v, name);
  const base = textFile(dest);
  const cloud = v.readDoc(p.join(v.repo, 'skills.bin'), 'skills')[name + '/SKILL.md'];
  const remote = cloud === undefined ? null : Buffer.from(cloud, 'base64').toString('utf8');
  guard(base === textFile(peer) && base === remote, 'sync-first-or-resolve-conflict');
  if (base?.includes('<!-- learned:' + key + ' -->')) return { name, exists: true };
  if (plan.target) {
    guard(
      base !== null &&
        /^---\r?\n/.test(base) &&
        base
          .split(/\r?\n---\r?\n/)[0]
          .split(/\r?\n/)
          .some((x) => x.trim() === 'name: ' + name),
      'target-unavailable'
    );
    guard(!plan.steps.every((x) => norm(base).includes(norm(x))), 'already-covered');
  } else {
    guard(base === null && !fs.existsSync(p.dirname(dest)) && !fs.existsSync(p.dirname(peer)), 'name-in-use');
  }
  return { name, base, dest, revision: v.mac(JSON.stringify(base)) };
}
function witness(v, entries, a, now) {
  guard(['codex', 'antigravity', 'aionui'].includes(a.source), 'unknown-source');
  guard(['test', 'comparison', 'reopen', 'user-confirmed'].includes(a.proof), 'evidence-required');
  const result = phrase(a.result, 8);
  guard(
    !/失败|未验证|未通过|不通过|待确认|待验收|未解决|不确定|未完成|复发|无法验证|fail|pending|untested/i.test(result),
    'unverified'
  );
  const hint = norm(phrase(a.hint, 5, 56));
  const matches = [];
  for (const [id, row] of Object.entries(entries)) {
    if (row.skip || row.source !== a.source) continue;
    const msg = row.messages.findLast((x) => x.role === 'user');
    if (!msg || msg.time > now + 60000 || msg.time < now - 12 * 3600000 || !norm(msg.text).includes(hint)) continue;
    guard(
      !/不要(?:记录|记住|沉淀|保存)|别(?:记住|沉淀|存档)|仅本次|仅限本次|这次例外|不同意|勿存|不要写入|不留痕|不许保存/i.test(
        msg.text
      ),
      'opted-out'
    );
    matches.push({
      thread: v.mac(id),
      request: v.mac(norm(msg.text)),
      time: msg.time,
      kind: a.proof,
      proof: v.mac(norm(result)),
      source: row.source,
    });
  }
  guard(matches.length === 1, 'no-unique-recent-request');
  return matches[0];
}
function atomicSkill(dest, base, next) {
  if (base === null) fs.mkdirSync(p.dirname(dest));
  directory(p.dirname(dest));
  const tmp = p.join(p.dirname(dest), '.' + randomUUID() + '.tmp');
  try {
    fs.writeFileSync(tmp, next, { flag: 'wx' });
    guard(textFile(dest) === base, 'concurrent-change');
    fs.renameSync(tmp, dest);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
async function run(v, refresh, op, a = {}, now = Date.now()) {
  const file = p.join(v.root, 'skill-learning.bin');
  // The PowerShell entry acquires the same Windows file lock as the existing sync job.
  const state = { version: 1, paused: false, items: {}, ...v.readDoc(file, label) };
  guard(state.version === 1, 'unknown-state');
  const save = () => v.write(file, v.encrypt(label, Buffer.from(JSON.stringify(state))));
  const items = state.items;
  for (const [key, item] of Object.entries(items)) {
    if (item.phase === 'pending' && now - item.created > month * 3) delete items[key];
  }
  if (op === 'status' || op === 'show') {
    const selected = op === 'show' ? topic(a.topic) : null;
    return {
      paused: state.paused,
      items: Object.entries(items)
        .filter(([k]) => !selected || k === selected)
        .map(([key, t]) => ({
          topic: key,
          phase: t.phase,
          skill: t.name,
          when: t.plan.when,
          seen: t.events.length,
          ...(selected ? { plan: t.plan, revision: t.revision } : {}),
        })),
    };
  }
  if (op === 'probe') {
    const { next, stats } = await refresh();
    guard(!stats.errors, 'incomplete-index');
    witness(v, next, { ...a, proof: 'test', result: '检查本机最近请求匹配情况' }, now);
    return { matched: true, written: false };
  }
  if (op === 'pause' || op === 'resume') {
    state.paused = op === 'pause';
    save();
    return { paused: state.paused };
  }
  guard(!state.paused || op === 'dismiss' || op === 'undo', 'paused');
  const key = topic(a.topic),
    item = items[key];
  if (op === 'dismiss') {
    guard(item?.phase === 'pending', 'not-pending');
    delete items[key];
    save();
    return { phase: 'dismissed' };
  }
  if (op === 'undo') {
    guard(item?.phase === 'active' && item.before !== undefined, 'not-active');
    const [dest, peer] = locations(v, item.name);
    const text = textFile(dest),
      other = textFile(peer);
    guard(text !== null && v.mac(text) === item.after && (other === text || other === item.before), 'manual-change');
    const old =
      item.before ??
      [
        '---',
        'name: ' + item.name,
        'description: "已撤回的自动技能，不参与任务匹配。"',
        '---',
        '',
        '已停用，保留空记录以防旧副本重新同步。',
        '',
      ].join('\n');
    atomicSkill(dest, text, old);
    item.phase = 'withdrawn';
    save();
    return { phase: item.phase, skill: item.name };
  }
  guard(op === 'record' || op === 'confirm', 'unknown-operation');
  if (item && item.phase !== 'pending') return { phase: item.phase, skill: item.name, changed: false };
  guard((op === 'record') === !item, item ? 'inspect-before-confirm' : 'no-candidate');
  const plan = item ? makePlan(item.plan) : makePlan(a);
  if (item?.after) {
    const current = textFile(locations(v, item.name)[0]);
    if (current !== null && v.mac(current) === item.after) {
      item.phase = 'active';
      item.events.push(item.nextEvent);
      delete item.nextEvent;
      save();
      return { phase: 'active', skill: item.name, changed: false };
    }
  }
  const info = inspect(v, key, plan);
  if (info.exists) return { phase: 'already-present', skill: info.name, changed: false };
  if (item) guard(item.revision === a.revision && item.base === info.revision, 'review-changed-plan-or-target');
  const fingerprint = v.mac(norm(plan.steps.join(' ')));
  guard(
    !Object.entries(items).some(
      ([k, t]) => k !== key && (t.fingerprint === fingerprint || norm(t.plan.when) === norm(plan.when))
    ),
    'duplicate-workflow'
  );
  const runtime=p.join(os.homedir(),'.skillrelay','care');
  const script=p.join(runtime,'semantics.py');
  if(fs.existsSync(script)){
    const python=['python/python.exe','.wheels/local/python.exe'].map(x=>p.join(runtime,x)).find(x=>fs.existsSync(x));
    guard(python,'semantic-runtime-missing');
    const check=JSON.parse(require('node:child_process').execFileSync(python,['-B','-E','-s',script],{
      input:JSON.stringify({query:plan.when,steps:plan.steps}),encoding:'utf8',windowsHide:true,timeout:60000,stdio:['pipe','pipe','ignore']
    }));
    guard(!check.covered,'semantic-overlap-review');
  }
  const { next, stats } = await refresh();
  guard(!stats.errors, 'incomplete-index');
  const ev = witness(v, next, a, now);
  if (!item) {
    const revision = v.mac(JSON.stringify(plan) + randomUUID()).slice(0, 16);
    items[key] = {
      phase: 'pending',
      plan,
      created: now,
      events: [ev],
      revision,
      base: info.revision,
      name: info.name,
      fingerprint,
    };
    save();
    return { phase: 'pending', skill: info.name, changed: false };
  }
  const old = item.events[0];
  guard(ev.time > old.time, 'independent-session-required');
  guard(old.thread !== ev.thread && old.request !== ev.request && old.time !== ev.time, 'independent-session-required');
  const text = format(plan, key, info.base);
  // Write-ahead backup allows recovery when the app is interrupted between writes.
  item.before = info.base;
  item.after = v.mac(text);
  item.nextEvent = ev;
  save();
  atomicSkill(info.dest, info.base, text);
  item.phase = 'active';
  item.events.push(ev);
  delete item.nextEvent;
  save();
  return { phase: 'active', skill: info.name, changed: true };
}
module.exports = { run };
if (require.main === module) {
  (async () => {
    const root = p.join(os.homedir(), '.skillrelay');
    const v = require(p.join(root, 'vault.cjs')),
      memory = require(p.join(root, 'memory.cjs'));
    guard(process.env.SKILL_LEARNING_LOCKED === '1', 'use-learn-ps1');
    const op = process.argv[2] || 'status';
    const args = ['status', 'pause', 'resume'].includes(op)
      ? {}
      : JSON.parse(fs.readFileSync(0, 'utf8').replace(/^\uFEFF/, ''));
    console.log(JSON.stringify(await run(v, memory.refresh, op, args)));
  })().catch((e) => {
    console.error(e.reason || 'busy-or-unavailable');
    process.exitCode = 1;
  });
}
