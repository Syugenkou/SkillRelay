"""Local preview, joint signoff and explicit commit of simple Markdown changes."""
import json, re, uuid, time

def preview(c,name,spec):
    op,_,arg=spec.partition(',')
    def entry(n):
        c.check(c.SLUG.fullmatch(n) and len(n)<=64 and not c.read(c.ARCHIVE/'hold'/n),'held or invalid')
        c.guard(n)
        tree=c.files(c.LEFT/n)
        c.check(list(tree)==['SKILL.md'] and tree==c.files(c.RIGHT/n),'requires matching standalone Markdown')
        raw=c.read(c.LEFT/n/'SKILL.md')
        c.check(c.digest(raw)==tree['SKILL.md'] and c.validate_skill(c.LEFT/n)[0],'changed or invalid')
        h,b=re.split(r'\r?\n---\r?\n',raw.decode(),maxsplit=1)
        meta=c.yaml.safe_load(h[3:])
        c.check(set(meta)=={'name','description'} and meta['name']==n and c.eligible(n,b),'protected or complex')
        return raw.decode(),b,c.version(tree)
    old,body,rev=entry(name)
    changes={}
    if op=='split':
        heads=list(re.finditer(r'^## [^\r\n]+',body,re.M))
        c.check(arg.isdigit() and 1<=int(arg)<=len(heads),'choose a section number')
        cut=len(old)-len(body)+heads[int(arg)-1].start()
        ref='references/section-'+rev[:16]+'.md'
        changes[name]=dict(old=old,new=old[:cut]+'[详细步骤]('+ref+')\n',revision=rev,ref=ref,tail=old[cut:])
    else:
        c.check((op=='archive' and not arg) or (op=='merge' and name!=arg and arg),'bad action')
        if op=='merge':
            target,_,targetrev=entry(arg)
            changes[arg]=dict(old=target,new=target.rstrip('\r\n')+'\n\n## '+name+'\n\n'+body,revision=targetrev)
        stub=f"---\nname: {name}\ndescription: 已归档，禁止触发此技能\n---\n\n<!-- archived:{rev} -->\n"
        if arg:stub+='相关内容已迁入 '+arg+'。\n'
        changes[name]=dict(old=old,new=stub,revision=rev)
    return dict(skill=name,spec=spec,changes=changes)

def key(c,obj):
    return c.digest(json.dumps(obj,sort_keys=True).encode())

def apply(c,plan,undo):
    changes=plan['changes']
    done=[]
    try:
        for name,x in changes.items():
            c.guard(name)
            old,new=x['old'].encode(),x['new'].encode()
            tree={'SKILL.md':c.digest(old)}
            c.check(c.version(tree)==x['revision'],'base changed')
            target={'SKILL.md':c.digest(new)}
            if 'ref' in x:target[x['ref']]=c.digest(x['tail'].encode())
            for root in [c.LEFT,c.RIGHT]:
                folder=root/name
                c.check(c.files(folder)==(target if undo else tree),'skill changed')
                if 'ref' in x and not undo:
                    file=folder/x['ref']
                    c.put(file,x['tail'].encode(),None)
                    done.append((file,None,x['tail'].encode()))
                file=folder/'SKILL.md'
                a,b=(new,old) if undo else (old,new)
                c.put(file,b,a)
                done.append((file,a,b))
                c.check(c.validate_skill(folder)[0],'invalid result')
                c.check(c.files(folder)==dict(target,**{'SKILL.md':c.digest(b)}),'post-check failed')
        for name in changes:
            c.check(c.files(c.LEFT/name)==c.files(c.RIGHT/name),'copies differ')
    except Exception:
        for file,a,b in reversed(done):
            if a is None:
                c.check(c.read(file)==b,'reference edited')
                file.unlink()
            else:c.put(file,a,b)
        raise

def run(c,mode,name,data):
    plans=c.ARCHIVE/'plans'
    if mode=='plan':
        obj=preview(c,name,data)
        ident=key(c,obj)
        path=plans/ident/'preview.json'
        if not c.read(path):c.write_json(path,obj)
        return dict(id=ident,preview=str(path))
    c.check(re.fullmatch('[a-f0-9]{64}',name),'bad plan id')
    path=plans/name
    obj=json.loads(c.read(path/'preview.json'))
    c.check(name==key(c,obj),'changed preview')
    state=path/'status.json'
    status=json.loads(c.read(state) or b'{}')
    if mode=='restore':
        c.check(status.get('state')=='done','not restorable')
        apply(c,obj,True)
        for n in obj['changes']:c.put(c.ARCHIVE/'hold'/n,b'hold',c.read(c.ARCHIVE/'hold'/n))
        c.write_json(state,dict(state='restored'))
        return dict(restored=name)
    c.check(not status and obj==preview(c,obj['skill'],obj['spec']),'stale or already applied')
    if mode=='sign':
        expert,peer,approval=data.split(',')
        c.check(approval=='approve' and re.fullmatch('/root/[a-z0-9_]{1,64}',expert) and
                str(uuid.UUID(peer))==peer and uuid.UUID(peer).version==4,'joint review required')
        receipt=dict(expert=expert,peer=peer,plan=name,at=time.time())
        c.put(plans/'reviews'/peer,json.dumps(receipt).encode(),None)
        c.write_json(path/'joint.json',receipt)
        return dict(signed=name)
    rec=json.loads(c.read(path/'joint.json') or b'{}')
    c.check(data=='confirm' and rec.get('plan')==name and 0<=time.time()-rec['at']<3600 and
            str(uuid.UUID(rec['peer']))==rec['peer'] and json.loads(c.read(plans/'reviews'/rec['peer']))==rec,'confirmation required')
    c.put(plans/'used'/rec['peer'],b'used',None)
    c.write_json(state,dict(state='prepared'))
    try:apply(c,obj,False)
    except Exception:
        c.write_json(state,{})
        raise
    c.write_json(state,dict(state='done'))
    return dict(backup=name)
