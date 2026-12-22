"""Optional named, read-only skill roots. No registration mutates an agent."""
import json,re,sys
from pathlib import Path

def roots(c):
    raw=c.read(c.VAULT/'sources.json')
    if raw is None:return {}
    entries=json.loads(raw.decode('utf-8-sig'))
    c.check(isinstance(entries,list),'sources.json must be an array')
    seen={c.LEFT,c.RIGHT}
    result={}
    for item in entries:
        c.check(isinstance(item,dict) and set(item)<= {'name','path','shareWithMcp'},'invalid source')
        name=item.get('name','')
        c.check(isinstance(name,str) and re.fullmatch('[a-z][a-z0-9-]{0,31}',name)
                and name not in result and name not in ['codex','antigravity'],'invalid or duplicate source')
        value=item.get('path')
        c.check(isinstance(value,str) and re.match(r'^[a-zA-Z]:[\\/]',value) and ':' not in value[2:],'local drive required')
        path=Path(value)
        c.check(path.is_absolute() and '..' not in path.parts and path.parent!=path,'unsafe root')
        c.safe(path)
        c.check(path.is_dir() and path not in seen and not path.is_relative_to(c.VAULT),'missing, duplicate or reserved source')
        seen.add(path)
        result[name]=(path,item.get('shareWithMcp') is True)
    return result

def inventory(c):
    result={}
    for alias,(folder,_) in roots(c).items():
        for entry in folder.iterdir():
            if len(entry.name)>64 or not c.SLUG.fullmatch(entry.name): continue
            name=alias+'/'+entry.name
            row=dict(name=name,readonly=True,synced=False,saving=0,valid=False,issues=['附加来源 · 只读'])
            try:
                c.safe(entry)
                if not entry.is_dir():continue
                raw=c.read(entry/'SKILL.md')
                if raw is None:continue
                c.check(len(raw)<=200000,'limit')
                ok,_=c.validate_skill(entry)
                c.check(ok,'invalid')
                meta=c.yaml.safe_load(raw.decode().split('\n---',1)[0].replace('---','',1))
                c.check(meta['name']==entry.name,'name mismatch')
                row.update(valid=True,desc=len(meta['description']),size=len(raw),revision=c.digest(raw),
                           inactive=b'<!-- archived:' in raw)
            except (ValueError,OSError,KeyError,TypeError,c.yaml.YAMLError):
                row['issues'].append('入口无法校验')
            result[name]=row
    return result

def shared(c):
    result={}
    for alias,(folder,share) in roots(c).items():
        if not share:continue
        for entry in folder.iterdir():
            if not c.SLUG.fullmatch(entry.name) or len(entry.name)>64:continue
            try:
                c.safe(entry)
                raw=c.read(entry/'SKILL.md')
                if not raw or len(raw)>200000 or b'<!-- archived:' in raw:continue
                if c.validate_skill(entry)[0]:result[alias+'/'+entry.name]=raw.decode()[:16000]
            except (OSError,ValueError,c.yaml.YAMLError):continue
    return result

if __name__=='__main__':
    sys.path.insert(0,str(Path(__file__).resolve().parent))
    import care
    print(json.dumps(shared(care),ensure_ascii=True))
