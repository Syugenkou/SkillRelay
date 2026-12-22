"""Build a local, isolated skill library using artificial examples only."""
import sys, json, tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
import care as c
import semantics

def demo():
    base=Path(tempfile.mkdtemp(prefix='SkillRelay-demo-'))
    c.HOME=base
    c.VAULT=base/'offline'
    c.ARCHIVE=c.VAULT/'skill-care'
    c.RESULTS=base/'results'
    c.LEFT,c.RIGHT=base/'client-a',base/'client-b'
    steps='导出图片时先保留未经修改的原始文件，然后在副本上添加日期。'
    examples={
        'image-export':('导出图片并保留原始文件','# 图片导出\n\n'+steps+'\n\n'+steps),
        'image-copy':('Create a dated image copy','Keep the original file when exporting an image. Add the date to a copy.'),
        'delivery-check':('检查交付文件','发布前不要覆盖原始图片，请逐项检查编号和数量。'),
        'delivery-draft':('检查交付草稿','发布前覆盖原始图片，请逐项检查编号和数量。'),
        'table-check':('核对表格合计','先排除汇总行，再比较各组小计与原始明细是否一致。'),
    }
    for name,(desc,body) in examples.items():
        for folder in [c.LEFT,c.RIGHT]:
            file=folder/name/'SKILL.md'
            file.parent.mkdir(parents=True)
            file.write_text(f"---\nname: {name}\ndescription: {desc}\n---\n\n{body}\n",encoding='utf8')
    rows=c.inventory()
    group={}
    row=rows['image-export']
    # Hypothetical three-arm regression for explaining the rejection rule.
    c.trial(row,row['revision']+',demo-regression,111,100,101',group)
    c.write_json(c.RESULTS/'comparisons.json',group)
    c.render(rows,group,False,deep=True)
    page=c.RESULTS/'library.html'
    label='<aside style="background:#14274e;color:white;padding:14px;text-align:center">教学演示 · 5 个虚构技能 · 三组成绩为示例，非模型实测 · 未读取你的技能或聊天</aside>'
    import re
    html,n=re.subn(r'(<body\b[^>]*>)',lambda m:m[0]+label,page.read_text(encoding='utf8'),count=1,flags=re.I)
    if not n:raise RuntimeError('demo label missing')
    page.write_text(html,encoding='utf8')
    print(json.dumps({'path':str(page),'valid':row['valid'],'saving':row['saving'],'matches':json.loads((c.RESULTS/'semantic.json').read_bytes())['count']}))
if __name__=='__main__':demo()
