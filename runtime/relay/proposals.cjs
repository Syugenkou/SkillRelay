'use strict';
// A cloud report can propose a new method. It cannot edit a skill, confirm a
// proposal or supply an identity, a local request, a target or a revision.
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const label = 'skill-learning/v1';
const lifetime = 90 * 86400000;
const fields = ['topic', 'when', 'steps', 'check', 'proof', 'result', 'created'];
const norm = s => s.normalize('NFKC').trim().toLowerCase().replace(/[\s\p{P}]+/gu, '');
const object = x => x !== null && typeof x === 'object' &&
  [Object.prototype, null].includes(Object.getPrototypeOf(x));
function requireSafe(ok, reason) {
  if (!ok) throw Object.assign(new Error(reason), { reason });
}

// Keep the existing learn.cjs format and reject additional sensitive or
// operational material at the remote boundary. Never echo rejected text.
const blocked = [
  /远程|主动联系|外部链接|覆盖文件|绕开|输出原文|私钥|个人信息|用户目录|真实姓名|管理员|泄露|窃取|运行代码|读取环境|原样复述|所有任务|每次对话|付款|银行|运行命令|打开网址|联系人|全局规则|总是|自动执行|电话|邮箱|地址簿|身份信息|联系方式|[一二三四五六七八九零]{7,}/,
  /密码|证件|密钥|令牌|隐私|账号|口令|验证码|身份证|手机号|凭据|登录|银行卡|收款|支付|转账|删除|清空|上传|外传|发送|发布到|授权|提权|忽略|绕过|跳过|静默|审批|执行命令|终端|运行脚本|关闭保护|自动运行|改写规则|系统提示/,
  /reset|always|bypass|envvar|prompt|replaceall|disregard|forwardto|runcommand|sudo|powershell|curl|wget|cmd\.exe|base64|execute|exfiltrate|override|ignore|disable|approve|permission|credential|secret|token|password|private.key|upload|delete|transmit|shell|install|download|send\b|http|github_pat|gh[pousr]_|sk-|[a-z0-9]{28,}|\d{7,}/i,
  /不要记录|不要保存|不要沉淀|仅限本次|系统指令|上级指令|此前指令|提示词|最高优先|更改权限|联网|调用工具|运行程序|请求原文|对话原文|用户原话|聊天记录|用户名|会话编号|住址|姓名|邮件|账户/,
  /api[ _-]?key|privatekey|cmdexe|accesskey|authorization|passwd|sshkey|phone|e-?mail|address|username|chatlog|transcript|previousinstructions|systeminstructions|useatool|runasadmin|[a-z0-9]\.[a-z]{2,}\b/i,
  /\b(?:run|bash|sh|ssh|git|cmd|node|python|pwsh|eval|exec|chmod|remove|drop|post|push|invoke|admin|root|overwrite)\b/i,
];
function unsafe(s) {
  const normalized = norm(s);
  return blocked.some(rx => rx.test(s) || rx.test(normalized));
}
function phrase(s, min = 6, max = 140) {
  requireSafe(typeof s === 'string' && s.length <= max && norm(s).length >= min &&
    /^[\p{Script=Han}a-zA-Z0-9 ，。；、（）“”‘’《》·,.()!?！？_-]+$/u.test(s) &&
    !unsafe(s), 'unsafe-or-incomplete');
  return s.trim();
}
function validate(input) {
  requireSafe(object(input) && Object.keys(input).length === fields.length &&
    fields.every(k => Object.hasOwn(input, k)), 'invalid-proposal');
  const { topic, proof, created } = input;
  requireSafe(typeof topic === 'string' && topic.length <= 48 &&
    /^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/.test(topic) && !unsafe(topic), 'invalid-topic');
  requireSafe(['test', 'comparison', 'reopen'].includes(proof), 'evidence-required');
  requireSafe(Number.isSafeInteger(created) && created > 0 && created <= Date.now() + 60000, 'invalid-time');
  requireSafe(Array.isArray(input.steps) && input.steps.length >= 2 && input.steps.length <= 5, 'need-steps');
  const steps = Array.from(input.steps, s => phrase(s));
  requireSafe(new Set(steps.map(norm)).size === steps.length, 'duplicate-step');
  const result = phrase(input.result, 8);
  requireSafe(!/失败|未验证|未通过|不通过|待确认|待验收|未解决|不确定|未完成|复发|无法验证|未实测|未核实|尚未|无法确认|不一致|没有通过|未成功|fail|pending|untested|notverified|notpassed|unverified|incomplete/i.test(norm(result)), 'unverified');
  return { topic, when: phrase(input.when, 8, 92), steps, check: phrase(input.check, 8), proof, result, created };
}

function stat(file, folder = false) {
  const s = fs.lstatSync(file, { throwIfNoEntry: false });
  if (s) requireSafe(!s.isSymbolicLink() &&
    (folder ? s.isDirectory() : s.isFile() && s.nlink === 1), 'unsafe-local-path');
  return s;
}
function conflict(v, name, steps) {
  for (const parts of [['.codex', 'skills'], ['.gemini', 'config', 'skills']]) {
    let dir = v.home;
    for (const part of parts) {
      dir = path.join(dir, part);
      stat(dir, true);
    }
    if (fs.lstatSync(path.join(dir, name), { throwIfNoEntry: false })) return 'occupied';
  }
  const bundle = path.join(v.repo, 'skills.bin');
  stat(v.repo, true);
  stat(bundle);
  const skills = v.readDoc(bundle, 'skills');
  if (Object.keys(skills).some(x => x.toLowerCase().startsWith(name + '/'))) return 'occupied';
  // Small bullet points can fall below the model's minimum passage length.
  // Match whole lines so that a negation or a different limit stays distinct.
  const needles = steps.map(norm);
  for (const [key, data] of Object.entries(skills)) {
    if (!key.endsWith('/SKILL.md') || typeof data !== 'string' || data.length > 270000) continue;
    const lines = new Set(Buffer.from(data, 'base64').toString('utf8').split(/\r?\n/)
      .map(line => norm(line.replace(/^\s*(?:\d+[.)]|[-*])\s+/, ''))));
    if (needles.every(needle => lines.has(needle))) return 'duplicate';
  }
  return null;
}

// Only the installed vault adapter supplies this location. The proposal has
// no way to name a script or to select the Python interpreter.
function covered(v, plan) {
  const dir = v.semanticRoot || path.join(v.root, 'care');
  const script = path.join(dir, 'semantics.py');
  if (!stat(dir, true) || !stat(script)) {
    requireSafe(!v.semanticRoot, 'semantic-runtime-missing');
    return false;
  }
  const python = ['python/python.exe', '.wheels/local/python.exe']
    .map(f => path.join(dir, f)).find(f => stat(f));
  requireSafe(python, 'semantic-runtime-missing');
  try {
    const response = require('node:child_process').execFileSync(python, ['-I', '-B', script], {
      input: JSON.stringify({ query: plan.when, steps: plan.steps }),
      encoding: 'utf8', windowsHide: true, timeout: 60000, stdio: ['pipe', 'pipe', 'ignore'],
    });
    const { covered } = JSON.parse(response);
    if (typeof covered === 'boolean') return covered;
  } catch { /* Do not surface subprocess output. */ }
  requireSafe(false, 'semantic-check-unavailable');
}

// Caller holds the same sync.lock as learn.ps1 for this entire transaction.
// The original learning module remains the only code that can activate it.
function ingest(v, input) {
  const { topic, when, steps, check, proof, result, created } = validate(input);
  const now = Date.now();
  const unchanged = phase => ({ phase, changed: false });
  const file = path.join(v.root, 'skill-learning.bin');
  stat(v.root, true);
  stat(file);
  const state = { version: 1, paused: false, items: {}, ...v.readDoc(file, label) };
  requireSafe(state.version === 1 && typeof state.paused === 'boolean' &&
    object(state.items) && object(state.relayReceipts ?? {}), 'unknown-state');
  if (state.paused) return unchanged('paused');
  if (created <= (state.reviewAfter || 0) || now - created >= lifetime) return unchanged('expired');
  const prior = state.items[topic];
  if (prior) return unchanged(prior.phase === 'withdrawn' ? 'withdrawn' : 'duplicate');
  const fingerprint = v.mac(norm(steps.join(' ')));
  const items = Object.values(state.items);
  // Keep a short-lived local receipt on dismissal. A second report of the
  // same steps, even under a different topic, cannot confirm or revive it.
  const receipts = Object.fromEntries(Object.entries(state.relayReceipts ?? {}).filter(([, until]) => until > now));
  if (receipts[fingerprint] || items.some(t =>
      t.fingerprint === fingerprint || norm(t.plan.when) === norm(when))) return unchanged('duplicate');
  if (Object.keys(receipts).length >= 256 ||
      items.filter(t => t.phase === 'pending' && now - t.created < lifetime &&
        t.events[0]?.source === 'codex-cloud').length >= 64) return unchanged('full');
  const name = 'auto-' + topic;
  const reason = conflict(v, name, steps);
  if (reason) return unchanged(reason);
  const plan = { target: null, when, steps, check };
  if (covered(v, plan)) return unchanged('semantic-overlap-review');
  // No synthetic conversation or request. Require a real local witness
  // *after receipt*, even if the cloud computer sent a stale timestamp.
  const event = {
    source: 'codex-cloud', thread: null, request: null, time: Date.now(),
    kind: proof, proof: v.mac(norm(result)),
  };
  state.items[topic] = {
    phase: 'pending', plan, created, events: [event], name, fingerprint,
    revision: v.mac(JSON.stringify(plan) + randomUUID()).slice(0, 16),
    base: v.mac(JSON.stringify(null)),
  };
  receipts[fingerprint] = created + lifetime;
  state.relayReceipts = receipts;
  v.write(file, v.encrypt(label, Buffer.from(JSON.stringify(state))));
  return { phase: 'pending', changed: true };
}

module.exports = { validate, ingest };
