"""Build a local, script-free skill library snapshot using only allowlisted fields."""
from datetime import datetime
from html import escape
import json
import os
from pathlib import Path
import re
from tempfile import NamedTemporaryFile


def _dict(value):
    return value if isinstance(value, dict) else {}


def _list(value):
    return value if isinstance(value, list) else []


def _number(value):
    return value if type(value) is int and 0 <= value <= 10**10 else 0


def _read(file):
    try:
        if file.is_symlink() or file.stat().st_nlink != 1 or file.stat().st_size > 16 * 1024 * 1024:
            return {}
        return _dict(json.loads(file.read_text(encoding='utf-8-sig')))
    except (OSError, ValueError, RecursionError):
        return {}


def _name(text):
    if isinstance(text, str) and re.fullmatch(r'(?:[a-z][a-z0-9-]{0,31}/)?[a-z0-9][a-z0-9-]{0,63}', text):
        return escape(text)
    return '名称异常'


def _trial(samples):
    totals = [0, 0, 0]
    points = tested = 0
    loss = False
    for item in _dict(samples).values():
        bits = _list(_dict(item).get('bits'))
        if len(bits) != 3 or not all(isinstance(b, str) and re.fullmatch('[01]{3,32}', b) for b in bits):
            continue
        if len(set(map(len, bits))) != 1:
            continue
        tested += 1
        points += len(bits[0])
        loss |= any(a < b or c < a for a, b, c in zip(*bits))
        for i, b in enumerate(bits):
            totals[i] += b.count('1')
    return totals, points, tested, loss


def _location(value, rows):
    # Only show known skill identifiers, file classes and line numbers.
    if not isinstance(value, str):
        return '位置待核对'
    hit = re.fullmatch(r'((?:[a-z][a-z0-9-]{0,31}/)?[a-z0-9-]{1,64})/(SKILL\.md|references/[^#\r\n]{1,250}\.md)#L([1-9]\d{0,7})', value)
    if not hit or hit[1] not in rows:
        return '位置待核对'
    part = '入口' if hit[2] == 'SKILL.md' else '参考资料'
    return f'{_name(hit[1])} <small>{part} · 第 {int(hit[3])} 行</small>'


def _page(folder):
    inventory = _read(folder/'inventory.json')
    rows = _dict(inventory.get('skills'))
    semantics = _read(folder/'semantic.json')
    replay = _read(folder/'replay.json')
    comparisons = _read(folder/'comparisons.json')
    try:
        stamp = datetime.fromisoformat(inventory.get('time')).strftime('%Y-%m-%d　%H:%M')
    except (TypeError, ValueError, OverflowError):
        stamp = '时间未知'
    paused = inventory.get('paused')
    state = '维护暂停' if paused is True else '维护启用' if paused is False else '状态未知'
    synced = valid = candidates = tested = losses = 0
    table = []
    for name, raw in sorted(rows.items()):
        row = _dict(raw)
        ok, same = row.get('valid') is True, row.get('synced') is True
        valid += ok
        synced += same
        active = row.get('inactive') is not True
        saving = _number(row.get('saving')) if active and same and ok else 0
        candidates += bool(saving)
        rev = row.get('revision')
        cases = {}
        if same and ok and isinstance(rev, str) and re.fullmatch('[a-f0-9]{64}', rev):
            cases = _dict(comparisons.get(name)).get(rev)
        totals, count, tests, loss = _trial(cases)
        tested += bool(count)
        losses += loss
        grade = '已归档' if not active else '合格' if ok else '待核对'
        label = '只读来源' if row.get('readonly') else '一致' if same else '待核对'
        next_step = ('保留原文' if loss else f'可省 {saving:,} B' if saving else '—')
        if count:
            scores = ''.join(f'<td>{n}<small> / {count}</small></td>' for n in totals)
            scores += f'<td class="{"warn" if loss else "blue"}">{tests} 例 · {"有退步" if loss else "未见退步"}</td>'
        else:
            scores = '<td colspan="4" class="muted">暂无有效三组记录</td>'
        version = rev[:10] if isinstance(rev,str) and re.fullmatch('[a-f0-9]{64}',rev) else '—'
        table.append(f'<tr><th scope="row">{_name(name)}<br><small>{version}</small></th><td>{grade}</td>'
                     f'<td class="{"blue" if same else "warn"}">{label}</td><td>{next_step}</td>{scores}</tr>')
    matches = []
    for entry in _list(semantics.get('matches'))[:40]:
        item = _dict(entry)
        score = item.get('similarity')
        if type(score) not in (float, int) or not 0 <= score <= 1.001:
            continue
        tag = '否定或数字有差异' if item.get('boundary') is True else '需核对语境'
        matches.append(f'<li><b>{score:.3f}</b><span>{_location(item.get("left"),rows)}</span>'
                       f'<small>↔</small><span>{_location(item.get("right"),rows)}</span><em>{tag}</em></li>')
    samples = sum(1 for item in _list(replay.get('cases')) if isinstance(item, dict) and
                  isinstance(item.get('skill'), str) and item['skill'] in rows and
                  isinstance(item.get('revision'), str) and
                  item['revision'] == _dict(rows[item['skill']]).get('revision'))
    detail = '尚无可用的语义报告'
    if type(semantics.get('passages')) is int:
        detail = f'扫描 {_number(semantics["passages"]):,} 段，共 {_number(semantics.get("count"))} 组线索，当前展示 {len(matches)} 组'
    replay_note = f'{samples} 个抽象用例' if replay.get('status') in ('ready','empty') else '抽象用例暂不可用'
    if table:
        listing = ('<div class="scroll"><table><thead><tr><th>技能名称</th><th>格式</th><th>双端</th>'
                   '<th>精简候选</th><th>原版</th><th>停用</th><th>候选版</th><th>回归检查</th></tr></thead>'
                   '<tbody>'+''.join(table)+'</tbody></table></div>')
    else:
        blank = '尚未发现个人技能。请添加来源后重新扫描。' if isinstance(inventory.get('skills'),dict) else '技能清单暂不可用。请重新扫描。'
        listing = '<p class="empty">'+blank+'</p>'
    extra=sum(1 for x in rows.values() if _dict(x).get('readonly'))
    stats = ''.join(f'<div><span>{caption}</span><strong>{amount}</strong><small>{note}</small></div>'
                    for caption, amount, note in [
                        ('技能总数', len(rows), f'{valid} 项格式合格'),
                        ('双端一致', synced, f'{len(rows)-synced-extra} 项待核对 · {extra} 项只读'),
                        ('精简候选', candidates, '等待联合复核'),
                        ('三组已测', tested, f'{losses} 项出现退步')])
    return HEAD + f"""
<header><b>SkillRelay</b><span>本机报告　/　{escape(stamp)}</span></header>
<main><div class="heading"><h1>个人技能库</h1><span class="blue">●　{state}</span></div>
<section class="stats">{stats}</section>
<h2>技能清单</h2>
<p>三组对照仅统计双端一致的当前版本。三组分数表示通过的验收点数与总数，同分也可能有单项退步。</p>
{listing}
<h2>中英相似段落</h2>
<p>{detail}。{replay_note}。语义结果来自最近一次深度扫描，改动后请重跑 <code>run</code>。</p>
{('<ul>'+''.join(matches)+'</ul>') if matches else '<p class="empty">暂无可展示的相似位置。</p>'}
<section class="notes">
<div><h3>改动前</h3><p>相似度只用来定位。先核对否定、数字和适用范围。合并、拆分或归档前，先看预览、联合复核，并取得本人明确确认。</p></div>
<div><h3>如何撤回</h3><p>普通精简使用 <code>undo 备份编号</code>，结构调整使用 <code>restore 计划编号</code>。在原机通过维护脚本操作，若之后有手工编辑，先比对改动。</p></div>
</section></main><footer>此页仅供查看 · 数据缺失或格式异常时可能只显示部分结果</footer></body></html>"""


def render(results: Path):
    """A failed optional report must never interrupt a maintenance operation."""
    folder = Path(results).absolute()
    temp = None
    try:
        if any(p.is_symlink() or getattr(p, 'is_junction', lambda: False)() for p in (folder, *folder.parents)):
            return False
        html = _page(folder)
        with NamedTemporaryFile(mode='w', encoding='utf-8', dir=folder, delete=False) as out:
            temp = Path(out.name)
            out.write(html)
        os.replace(temp, folder/'library.html')
        return True
    except (OSError, ValueError, OverflowError):
        return False
    finally:
        if temp is not None:
            try:
                temp.unlink(missing_ok=True)
            except OSError:
                pass


HEAD = """<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>个人技能库 · SkillRelay</title>
<style>
:root{--blue:#204dc4;--ink:#1b2438;--line:#dbdfdf;--dim:#566174}
*{box-sizing:border-box}
body{background:#faf9f5;color:var(--ink);max-width:1220px;margin:auto;padding:0 5% 3rem;
font:15px/1.65 system-ui,"Microsoft YaHei UI","PingFang SC",sans-serif;font-variant-numeric:tabular-nums}
header,.heading{display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap}
header{padding:1.5rem 0;border-bottom:1px solid var(--line);color:var(--dim);font-size:.86rem}
header b{font-size:1.25rem;letter-spacing:-.04em}b,.blue{color:var(--blue)}
.heading{padding:2.3rem 0 1.5rem}h1,h2,h3{line-height:1.3;margin:0;letter-spacing:-.025em}
h1{font-size:clamp(2rem,4vw,3rem)}h2{font-size:1.45rem;margin-top:3.2rem}
.stats,.notes{display:grid;grid-template-columns:repeat(4,1fr);gap:1.2rem}
.stats div{border-top:3px solid var(--blue);padding:.8rem 0;color:var(--dim)}
strong{display:block;color:var(--blue);line-height:1.35;font-size:2.65rem;letter-spacing:-.05em}
p,small,footer,.muted{color:var(--dim)}p{margin:.6rem 0 1.15rem}small,footer{font-size:.82rem}
.scroll{overflow-x:auto}table{width:100%;border-collapse:collapse;text-align:left;white-space:nowrap}
td,th,li{border-bottom:1px solid var(--line);padding:.85rem .75rem}
thead{background:#e9eefb;color:#27427f}tbody tr:hover{background:white}
ul{padding:0;margin:0;border-top:1px solid var(--line)}
li{display:grid;grid-template-columns:4rem 1fr 2rem 1fr auto;align-items:center;gap:.5rem;overflow-wrap:anywhere}
li small{display:block}em,.warn{font-style:normal;color:#924000}
.notes{grid-template-columns:1fr 1fr;gap:2rem;margin-top:3rem;border-top:1px solid var(--line);padding:1.8rem 0}
code{color:var(--blue)}.empty{background:#fff;padding:1.6rem}
@media(max-width:710px){.stats{grid-template-columns:repeat(2,1fr)}.notes,li{grid-template-columns:1fr}.notes{gap:1rem}}
@media print{body{padding:0;font-size:10pt}.scroll{overflow:visible}td,th{white-space:normal;overflow-wrap:anywhere;padding:4px}li,tr{break-inside:avoid}}
</style></head><body>"""
