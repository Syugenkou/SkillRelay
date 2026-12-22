"""Local multilingual sentence retrieval. No text or embeddings persisted."""
import hashlib, json, re, sys
from pathlib import Path
from functools import lru_cache

ROOT = Path(__file__).resolve().parent
MODEL = 'paraphrase-multilingual-MiniLM-L12-v2-int8-2c4055b'
@lru_cache(maxsize=1)
def engine():
    import onnxruntime as ort
    from tokenizers import Tokenizer
    base=ROOT if (ROOT/'multi.onnx').exists() else ROOT/'.wheels/v8'
    for fn,sha in [('multi.onnx','66fc00f5f29afcaff34092e1bdd20008ca3918265a82fb9695a551e510cc4ebc'),
                   ('tokenizer.json','b60b6b43406a48bf3638526314f3d232d97058bc93472ff2de930d43686fa441')]:
        with (base/fn).open('rb') as fp:
            if hashlib.file_digest(fp,'sha256').hexdigest()!=sha:
                raise ValueError('embedding asset changed')
    tok=Tokenizer.from_file(str(base/'tokenizer.json'))
    tok=tok.compile()
    opt=ort.SessionOptions()
    opt.intra_op_num_threads=3
    return tok,ort.InferenceSession(str(base/'multi.onnx'),sess_options=opt,providers=['CPUExecutionProvider'])

def encode(texts):
    import numpy as np
    v,session=engine()
    rows=[v.encode(x[:1200]).ids for x in texts]
    out=np.zeros((len(rows),384),dtype=np.float32)
    order=sorted(range(len(rows)),key=lambda i:len(rows[i]))
    for start in range(0,len(rows),16):
        ix=order[start:start+16]
        a=np.ones((len(ix),max(len(rows[i]) for i in ix)),dtype=np.int64)
        for k,i in enumerate(ix):a[k,:len(rows[i])]=rows[i]
        mask=(a!=1).astype(np.int64)
        feeds={'input_ids':a,'attention_mask':mask,'token_type_ids':np.zeros_like(a)}
        hidden=session.run(None,{x.name:feeds[x.name] for x in session.get_inputs()})[0]
        z=(hidden*mask[:,:,None]).sum(axis=1)/mask.sum(axis=1,keepdims=True).clip(min=1)
        out[ix]=z/np.maximum(np.linalg.norm(z,axis=1,keepdims=True),1e-8)
    return out

def risk(t):
    return bool(re.search(r"禁止|别改|不要|不可|切勿|只允许|不许|不要|禁止|只读|不可|不得|不允许|严禁|从不|勿|never|don't|cannot|without|avoid|do not|must not|read.only",t,re.I))

def passages(c,rows):
    import sources
    extra=sources.roots(c)
    docs=[]
    for name,row in rows.items():
        if not row['valid'] or row.get('inactive'):continue
        if row.get('readonly'):
            alias,skill=name.split('/')
            if alias not in extra:continue
            folder=extra[alias][0]/skill
            tree={'SKILL.md':row['revision']}
        else:
            folder=c.LEFT/name if (c.LEFT/name/'SKILL.md').exists() else c.RIGHT/name
            tree=c.files(folder)
            if c.version(tree)!=row['revision']:continue
        for path in ['SKILL.md']+sorted(x for x in tree if x.startswith('references/') and x.endswith('.md'))[:32]:
            try:data=c.read(folder/path)
            except (ValueError,OSError):continue
            if data is None:continue
            if c.digest(data)!=tree[path] or len(data)>200000:continue
            fence=False
            count=0
            for n,line in enumerate(data.decode('utf8',errors='replace').splitlines(),1):
                if line.lstrip().startswith(('~~~',chr(96)*3)):fence=not fence;continue
                if fence or line.startswith(('#','|','<!--','name:')):continue
                t=re.sub(r'\]\([^)]*\)|https?://\S+|[A-Za-z]:[\\/]\S+',' ',line)
                t=re.sub(r'^description:|^\s*(?:\d+[.)]|[-*])\s+','',t).strip()
                if len(t)<(6 if re.search(r"[\u4e00-\u9fff]",t) else 14):continue
                docs.append((name,path,n,t))
                if len(docs)>=2500:return docs
                count+=1
                if count>=35:break
    return docs

def analyze(c,rows):
    docs=passages(c,rows)
    found=[]
    if docs:
        import numpy as np
        vec=encode([d[3] for d in docs])
        for i,(a,p,m,x) in enumerate(docs):
            scores=vec[:i]@vec[i]
            for j in np.flatnonzero(scores>=0.77)[-30:]:
                b,q,n,y=docs[j]
                if a==b and p==q and m==n:continue
                found.append(dict(left=f'{a}/{p}#L{m}',right=f'{b}/{q}#L{n}',similarity=round(float(scores[j]),4),
                    boundary=risk(x)!=risk(y) or re.findall(r'\d+',x)!=re.findall(r'\d+',y)))
    found.sort(key=lambda x:-x['similarity'])
    return dict(model=MODEL,passages=len(docs),count=len(found),matches=found[:40])

def rank(query,items):
    vec=encode([query]+items)
    return [round(float(x),5) for x in vec[1:]@vec[0]]

def duplicate(query):
    import care as c
    docs=passages(c,c.inventory())
    scores=rank(query,[d[3] for d in docs])
    return [dict(skill=docs[i][0],line=docs[i][2],score=scores[i],boundary=risk(query)!=risk(docs[i][3]))
            for i in sorted(range(len(scores)),key=scores.__getitem__,reverse=True)[:5] if scores[i]>=0.86]

if __name__=='__main__':
    sys.path.insert(0,str(ROOT))
    data=json.loads(sys.stdin.buffer.read().decode('utf-8-sig'))
    query=data['query']
    if 'items' in data:
        result=rank(query,data['items'][:220])
    elif 'steps' in data:
        import care as c
        docs=passages(c,c.inventory())
        steps=data['steps']
        vec=encode(steps+[d[3] for d in docs])
        mat=vec[:len(steps)]@vec[len(steps):].T
        result={'covered':any(all(any(mat[i,j]>=0.94 and risk(t)==risk(d[3]) and re.findall(r'\d+',t)==re.findall(r'\d+',d[3]) for j,d in enumerate(docs) if d[0]==name)
                           for i,t in enumerate(steps)) for name in {d[0] for d in docs})}
    else:result=duplicate(query)
    print(json.dumps(result))
