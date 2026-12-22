"""本机个人技能维护。写操作由 care.ps1 串行化，入口文件以外的内容只核对、不执行。"""
import hashlib
import json
import os
import re
import sys
import uuid
import time
from collections import defaultdict
from datetime import datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
HOME = Path.home()
VAULT = HOME / '.skillrelay'
RESULTS = HERE / 'results'
ARCHIVE = VAULT / 'skill-care'
LEFT = HOME / '.codex/skills'
RIGHT = HOME / '.gemini/config/skills'
SLUG = re.compile(r'[a-z0-9]+(?:-[a-z0-9]+)*')
PROTECTED = {'skillrelay-learning','chat-to-skills','shared-memory','learn-by-doing','workspace-and-codex-collab',
             'github-reuse-first','sample-audit','sample-check','sample-utils',
             'aionui-integration'}
WHEEL = HERE / '.wheels/pyyaml-6.0.3-cp312-cp312-win_amd64.whl'

def check(ok, reason):
    if not ok:
        raise ValueError(reason)

def digest(data):
    return hashlib.sha256(data).hexdigest()

check(digest(WHEEL.read_bytes()) == '5fcd34e47f6e0b794d17de1b4ff496c00986e1c83f7ab2fb8fcfe9616ff7477b', 'PyYAML wheel changed')
sys.path.insert(0, str(WHEEL))
import yaml
sys.path.insert(0,str(HERE))
sys.path.insert(0, str(HERE/'vendor' if (HERE/'vendor').is_dir() else HERE/'windows/vendor'))
from quick_validate import validate_skill

def safe(path):
    for item in [path, *path.parents]:
        check(not item.is_symlink() and not item.is_junction(), 'linked path')
    if path.exists() and not path.is_dir():
        check(path.is_file() and path.stat().st_nlink == 1, 'unsafe file')

def read(path):
    safe(path)
    if not path.exists():
        return None
    check(path.stat().st_size <= 16 * 1024 * 1024, 'oversize file')
    return path.read_bytes()

def put(path, data, expected):
    safe(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name('.' + uuid.uuid4().hex + '.tmp')
    try:
        with temp.open('xb') as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        check(read(path) == expected, 'concurrent edit')
        if expected is None:
            os.rename(temp, path)  # Windows refuses to replace an existing target
        else:
            os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)

def write_json(file, data):
    put(file, json.dumps(data, ensure_ascii=False, indent=2).encode(), read(file))

def files(folder):
    safe(folder)
    check(folder.is_dir(), 'missing copy')
    result = {}
    for base, dirs, names in folder.walk():
        for d in list(dirs):
            if d.startswith('.') or d in ('__pycache__','node_modules'):
                dirs.remove(d)
            else:
                safe(base / d)
        for f in names:
            if f.startswith('.') or f.endswith(('.pyc','.tmp','.lock')):
                continue
            name = (base/f).relative_to(folder).as_posix()
            result[name] = digest(read(base/f))
    check('SKILL.md' in result, 'missing SKILL.md')
    return result

def version(tree):
    return digest(json.dumps(tree, sort_keys=True).encode())

def eligible(name, text):
    if name in PROTECTED or name.startswith('auto-') or name.endswith('-resume'):
        return False
    # Only elementary prose. Complex Markdown, active learning, sensitive operations and templates are review-only.
    if re.search(r'<!--|[<>~\x60|{}\[\]\\]|^(?:\s*[>*+/-]|\s*\d+[.)])\s|^ {2,}|\t|  $|授权|权限|凭据|发布|删除|付款|安全|撤回|已停用|执行命令|账号|隐私|password|credential|token|sudo|https?://', text, re.I|re.M):
        return False
    return True

def compact(name, raw):
    text = raw.decode('utf-8')
    header = re.match(r'\A---\r?\n.*?\r?\n---\r?\n', text, re.S)
    if not header or not eligible(name, text[header.end():]):
        return raw
    nl = '\r\n' if '\r\n' in text else '\n'
    if '\r' in text.replace(nl,'') or '\n' in text.replace(nl,''):
        return raw
    # Collapse only adjacent verbatim standalone prose paragraphs, preserving headings and punctuation.
    body = text[header.end():].replace(nl,'\n')
    keep = []
    trailing = '\n' if body.endswith('\n') else ''
    for block in re.split(r'\n{2,}', body.rstrip('\n')):
        if keep and block == keep[-1] and re.fullmatch(r'[\u4e00-\u9fffA-Za-z0-9][\u4e00-\u9fffA-Za-z0-9 ，。、；：,.!?！？]{19,}[。.!?！？]', block):
            continue
        keep.append(block)
    return (header[0] + ('\n\n'.join(keep)+trailing).replace('\n',nl)).encode()

def inspect(name, passages):
    primary = LEFT if (LEFT/name).is_dir() else RIGHT
    tree = files(primary/name)
    raw = read(primary/name/'SKILL.md')
    check(tree['SKILL.md'] == digest(raw), 'concurrent edit')
    text = raw.decode()
    issues = []
    valid, message = validate_skill(primary/name)
    check(valid, '格式校验失败')
    meta = yaml.safe_load(text.split('\n---',1)[0].replace('---','',1))
    check(meta['name'] == name and meta['description'].strip(), '名称或说明异常')
    body = re.split(r'\r?\n---\r?\n', text, maxsplit=1)[1]
    if len(meta['description']) > 200:
        issues.append('说明较长，核对触发范围')
    if len(raw) >= 8000 or len(body.splitlines()) > 150:
        issues.append('入口较长，可拆分独立章节')
    for link in re.findall(r'\]\(((?:references|scripts|assets)/[^)#\n]+)',body):
        if link not in tree:
            issues.append('缺少引用文件')
    for n, line in enumerate(text.splitlines(),1):
        if len(line) >= 32 and not line.startswith(('description:', '#','|','    ')):
            passages[digest(line.encode())].append((name,n))
    row = dict(name=name, revision=version(tree), size=len(raw), desc=len(meta['description']),
               valid=True, inactive="<!-- archived:" in body, issues=issues, saving=len(raw)-len(compact(name,raw)), synced=False)
    try:
        row['synced'] = primary==LEFT and tree == files(RIGHT/name)
    except (OSError, ValueError):
        pass
    if not row['synced']:
        issues.append('副本缺失或不一致')
    if row['saving']:
        issues.append('相邻重复文字或冗余空行')
    return row

def inventory():
    passages = defaultdict(list)
    rows = {}
    names = set()
    for root in (LEFT, RIGHT):
        safe(root)
        if not root.exists():continue
        for folder in root.iterdir():
            if SLUG.fullmatch(folder.name) and len(folder.name)<=64 and folder.is_dir():
                names.add(folder.name)
    for name in sorted(names):
        try:
            rows[name] = inspect(name, passages)
        except (ValueError,OSError,TypeError,KeyError,IndexError,AttributeError,yaml.YAMLError) as err:
            rows[name] = dict(name=name, valid=False, synced=False, saving=0,
                              issues=['需检查目录、编码或格式（'+type(err).__name__+'）'])
    for found in passages.values():
        if len(found)>1:
            for name, line in found:
                other = next((a,b) for a,b in found if (a,b)!=(name,line))
                rows[name]['issues'].append(f'第{line}行与 {other[0]} 第{other[1]}行相同')
    import sources
    rows.update(sources.inventory(sys.modules[__name__]))
    return rows

def swap_pair(name, old, new, expected_revision):
    check(SLUG.fullmatch(name) and len(name)<=64, 'invalid name')
    folders = [LEFT/name, RIGHT/name]
    for folder in folders:
        check(version(files(folder)) == expected_revision, 'revision changed')
    changed = []
    try:
        for folder in folders:
            file = folder/'SKILL.md'
            put(file,new,old)
            changed.append(file)
            check(validate_skill(folder)[0], 'invalid result')
        check(files(folders[0]) == files(folders[1]), 'verification failed')
        check(all(read(folder/'SKILL.md')==new for folder in folders), 'verify entry')
    except Exception:
        for file in reversed(changed):
            put(file,old,new)
        raise

def replace(name, new, revision):
    old = read(LEFT/name/'SKILL.md')
    check(old and new != old,'unchanged')
    key = datetime.now().strftime('%Y%m%d-%H%M%S-') + uuid.uuid4().hex[:8]
    dest = ARCHIVE/key
    put(dest/'original.md',old,None)
    meta = dict(skill=name,before=digest(old),after=digest(new),status='prepared')
    write_json(dest/'change.json',meta)
    swap_pair(name,old,new,revision)
    meta.update(status='done',revision=version(files(LEFT/name)))
    write_json(dest/'change.json',meta)
    return key

def undo(key):
    check(re.fullmatch(r'\d{8}-\d{6}-[0-9a-f]{8}',key), 'invalid backup')
    dest = ARCHIVE/key
    meta = json.loads(read(dest/'change.json'))
    name = meta['skill']
    check(SLUG.fullmatch(name) and meta['status']=='done', 'not restorable')
    before = read(dest/'original.md')
    current = read(LEFT/name/'SKILL.md')
    check(digest(before)==meta['before'] and digest(current)==meta['after'], 'edited after maintenance')
    swap_pair(name,current,before,meta['revision'])
    meta['status']='restored'
    write_json(dest/'change.json',meta)
    # Do not immediately reapply a reverted change.
    put(ARCHIVE/'hold'/name,b'hold',read(ARCHIVE/'hold'/name))

def guard(name):
    import subprocess, shutil
    exe = VAULT/'node.exe'
    if not exe.is_file(): exe = shutil.which('node.exe')
    check(exe, 'Node.js unavailable')
    reply = subprocess.run([exe, HERE/'guard.cjs', name], check=True, capture_output=True,timeout=15)
    info = json.loads(reply.stdout)
    check(not info['paused'] and not info['blocked'],'learning paused, protected or sync pending')

def proposal(name, rev):
    # Bind the recorded review to the current proposed bytes, not just the input.
    return digest(compact(name,read(LEFT/name/'SKILL.md')))

def review(row,data):
    rev, expert, external, decision = data.split(',')
    check(row['valid'] and row['synced'] and rev==row['revision'], 'unreviewable version')
    check(re.fullmatch(r'/root/[a-z0-9_]{1,64}',expert), 'missing reviewer')
    check(str(uuid.UUID(external))==external and uuid.UUID(external).version==4,'invalid peer id')
    check(decision in ('approve','hold'),'unknown review decision')
    name = row['name']
    record = dict(skill=name, revision=rev, reviewed=proposal(name,rev), expert=expert,
                  peer=external, decision=decision, at=time.time())
    # Receipts record orchestrator decisions. They are not model-provider attestations.
    file = ARCHIVE/'reviews'/name/(external+'.json')
    put(file,json.dumps(record).encode(),None)
    write_json(ARCHIVE/'latest'/(name+'.json'),record)

def require_joint(name,rev):
    record = json.loads(read(ARCHIVE/'latest'/(name+'.json')) or b'{}')
    check(record.get('skill')==name and record.get('decision')=='approve' and
          record.get('revision')==rev and record.get('reviewed')==proposal(name,rev)
          and 0<=time.time()-record['at']<3600,'joint review missing, stale or held')
    check(json.loads(read(ARCHIVE/'reviews'/name/(record['peer']+'.json')))==record,'review mismatch')
    put(ARCHIVE/'used'/name/record['peer'],b'used',None)

def apply_review(row, rev):
    name = row['name']
    check(row['synced'] and row['valid'] and row['saving'] and row['revision']==rev, 'recheck candidate')
    check(read(ARCHIVE/'hold'/name) is None, 'held')
    guard(name)
    regression(row)
    require_joint(name,rev)
    raw = read(LEFT/name/'SKILL.md')
    return replace(name,compact(name,raw),rev)

def compare(row, data, evidence):
    revision, case, on, off, total = data.split(',')
    check(row['valid'] and row['synced'] and row['revision']==revision,'comparison outdated')
    check(SLUG.fullmatch(case) and len(case)<=48, 'invalid case')
    on,off,total = map(int,[on,off,total])
    check(1<=total<=100 and 0<=on<=total and 0<=off<=total,'invalid counts')
    group = evidence.setdefault(row['name'],{}).setdefault(revision,{})
    check(case not in group, 'duplicate case')
    group[case] = dict(on=on,off=off,total=total,day=datetime.now().date().isoformat())

def replay(rows):
    import subprocess,shutil
    cases=[]
    status='empty'
    if (VAULT/'memory-v1.bin').is_file():
        try:
            exe=VAULT/'node.exe'
            proc=subprocess.run([exe if exe.is_file() else shutil.which('node.exe') or 'node',HERE/'history.cjs'],
                                check=True,capture_output=True,timeout=30)
            for item in json.loads(proc.stdout):
                row=rows.get(item['skill'])
                if row and row['valid'] and row['synced'] and not row.get('inactive'):
                    cases.append(dict(**item,revision=row['revision']))
            status='ready' if cases else 'empty'
        except (ValueError,KeyError,OSError,subprocess.SubprocessError):
            status='unavailable'
    write_json(RESULTS/'replay.json',dict(status=status,cases=cases))
    return cases

def trial(row,data,evidence):
    rev,case,on,off,new=data.split(',')
    check(re.fullmatch(r'[01]{3,32}',on) and all(re.fullmatch('[01]{'+str(len(on))+'}',s) for s in [off,new]),'bad checks')
    history=json.loads(read(RESULTS/'replay.json') or b'{"cases":[]}')['cases']
    if case.startswith('history-'):
        check(any(i['id']==case and i['revision']==rev and i['skill']==row['name'] for i in history),'unknown replay')
    compare(row,f"{rev},{case},{on.count('1')},{off.count('1')},{len(on)}",evidence)
    sample=evidence[row['name']][rev][case]
    sample.update(bits=[on,off,new],candidate=proposal(row['name'],rev),at=time.time(),
                  regression=any(a<b or c<a for a,b,c in zip(on,off,new)))

def regression(row):
    name,rev=row['name'],row['revision']
    group=json.loads(read(RESULTS/'comparisons.json') or b'{}').get(name,{}).get(rev,{})
    eligible=[(k,x) for k,x in group.items() if x.get('candidate')==proposal(name,rev)]
    check(eligible and all(not x.get('regression') and x['on']>=x['off'] for x in group.values()),'missing trial or regression')
    check(any(x['on']>x['off'] and x['on']==x['total'] and 0<=time.time()-x['at']<3600 for _,x in eligible),'no current gain')
    history=json.loads(read(RESULTS/'replay.json') or b'{"cases":[]}')['cases']
    if any(x['skill']==name and x['revision']==rev for x in history):
        check(any(k.startswith('history-') for k,_ in eligible),'history trial required')

def render(rows, evidence, paused, deep=False):
    moment = datetime.now().astimezone().isoformat(timespec='seconds')
    good = sum(row['valid'] for row in rows.values())
    same = sum(row['synced'] for row in rows.values())
    lines = ['# 个人技能评估', '', f'{moment}　维护'+('已暂停' if paused else '已启用'),
             '', f"共 {len(rows)} 项，格式合格 {good} 项，双端文件一致 {same} 项。",
             '', '对照列依次列出启用和停用时通过的验收点。样例只代表当前版本，未测、低频或篇幅长都不足以判定技能无效。',
             '', '| 技能 | 入口字节 | 描述字数 | 对照 | 复核线索 |','|---|---:|---:|---|---|']
    for name,r in rows.items():
        cases = evidence.get(name,{}).get(r.get('revision'),{}) if r['synced'] else {}
        result = '未测'
        advice = list(r['issues'])
        if cases:
            on, off, total = (sum(x[k] for x in cases.values()) for k in ['on','off','total'])
            result = f'{on}/{total} · {off}/{total}（{len(cases)} 例）'
            if any(x.get('regression') or x['off']>x['on'] for x in cases.values()):
                advice.append('有样例退步，复查约束')
            elif on==off:
                advice.append('本组未见增益，换边界样例复验')
        r['cases'] = len(cases)
        r['review'] = advice
        note = '，'.join(dict.fromkeys(advice)) or '—'
        lines.append(f"| {name} | {r.get('size','—')} | {r.get('desc','—')} | {result} | {note} |")
    lines.extend(['','入口超过 8000 字节或 150 行、描述超过 200 字仅提醒复核。相同行只定位到行号。扫描不会自动根据得分删改技能。',
                  '', '精简决策指定 GPT-6.3 Astra（ultra）。未能调用时只做检查。备份编号见本地变更记录。',''])
    if deep:
        import semantics
        findings=semantics.analyze(sys.modules[__name__],rows)
        write_json(RESULTS/'semantic.json',findings)
        replay(rows)
    semantic=json.loads(read(RESULTS/'semantic.json') or b'{}')
    samples=json.loads(read(RESULTS/'replay.json') or b'{"cases":[]}')
    if semantic:
        lines.extend(['## 最近一次中英检查','',f"检查 {semantic['passages']} 段，列出最多 40 处相似位置。历史抽象用例 {len(samples['cases'])} 个。相似度仅供定位，改动后请重新运行 run。",''])
        for x in semantic['matches']:
            lines.append(f"- {x['similarity']:.3f} · {x['left']} ↔ {x['right']}"+(' · 否定或数字有差异' if x['boundary'] else ''))
    write_json(RESULTS/'inventory.json',dict(time=moment,paused=paused,skills=rows))
    path = RESULTS/'report.md'
    put(path,'\n'.join(lines).encode(),read(path))
    import dashboard
    dashboard.render(RESULTS)

def main(mode, name='', data=''):
    if mode not in ('scan','run'):
        check(os.environ.get('CARE_SYNC_LOCKED')=='1', 'use care.ps1')
    flag = ARCHIVE/'paused'
    if mode in ('pause','resume'):
        put(flag,b'yes' if mode=='pause' else b'no',read(flag))
    paused = read(flag)==b'yes'
    if paused and mode=='run':
        print('paused')
        return
    if paused and mode in ('review','apply','install','compare','trial','plan','sign','commit'):
        raise ValueError('paused')
    evidence_file = RESULTS/'comparisons.json'
    evidence = json.loads(read(evidence_file) or b'{}')
    key = None
    if mode=='undo':
        undo(name)
    rows = inventory()
    if mode in ('plan','sign','commit','restore'):
        import curation
        result=curation.run(sys.modules[__name__],mode,name,data)
        print(json.dumps(result))
        return
    if mode=='review':
        check(not rows[name].get('readonly'),'read-only source')
        review(rows[name],data)
    if mode=='apply':
        key = apply_review(rows[name],data)
        rows = inventory()
    if mode in ('compare','trial'):
        (trial if mode=='trial' else compare)(rows[name],data,evidence)
        write_json(evidence_file,evidence)
    if key or mode=='undo':
        history = RESULTS/'changes.json'
        events = json.loads(read(history) or b'[]')
        events.append(dict(action=mode,id=key or name,skill='chat-to-skills' if mode=='install' else name))
        write_json(history,events)
    render(rows,evidence,paused,mode=="run")
    print(json.dumps(dict(count=len(rows),valid=sum(r['valid'] for r in rows.values()),
                          synced=sum(r['synced'] for r in rows.values()),backup=key,paused=paused,
                          candidates=[r['name'] for r in rows.values() if r['saving']])))
if __name__=='__main__':
    main(*sys.argv[1:])
