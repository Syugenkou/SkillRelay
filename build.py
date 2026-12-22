"""Build the Windows offline ZIP with Python 3.11+. Only allow listed files."""
from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
import hashlib,json,sys,urllib.request
root=Path(__file__).resolve().parent
cache=Path(sys.argv[1] if len(sys.argv)>1 else root/'cache').resolve()
out=Path(sys.argv[2] if len(sys.argv)>2 else root/'dist').resolve()
out.mkdir(exist_ok=True,parents=True)
hf='https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2/resolve/2c4055b12046f11709e9df2c122e59ffbdc2f900/'
def fetch(rel,url,sha):
    fp=cache/rel
    if not fp.exists():
        fp.parent.mkdir(parents=True,exist_ok=True)
        if url.startswith('pypi:'):
            package,version=url[5:].split('/')
            with urllib.request.urlopen(f'https://pypi.org/pypi/{package}/{version}/json') as r:
                url=next(a['url'] for a in json.load(r)['urls'] if a['filename']==fp.name)
        urllib.request.urlretrieve(url,fp)
    with fp.open('rb') as r:
        if hashlib.file_digest(r,'sha256').hexdigest()!=sha.lower():raise ValueError(rel)
    return fp
node='node-v24.24.0-win-x64'
art=out/'SkillRelay-Windows-x64.zip'
manifest={}
with ZipFile(art,'w',ZIP_DEFLATED,compresslevel=3) as z:
    def add(name,b):
        if name in manifest:raise ValueError(name)
        manifest[name]=hashlib.sha256(b).hexdigest()
        z.writestr('runtime/'+name,b)
    def unpack(archive):
        with ZipFile(archive) as src:
            for f in src.namelist():
                if not f.endswith('/'):add('care/python/'+f,src.read(f))
    for fn in ('launcher.cjs','Start.cmd','Cloud.cmd','README.md','NOTICE.md','LICENSE','docs/sources.md','docs/walkthrough.md','docs/cover.jpg','docs/01.jpg','docs/02.jpg','docs/03.jpg','docs/04.jpg','docs/integration.md','docs/maintenance.md','docs/learning.md','docs/cloud.md','cloud/README.md'):
        z.write(root/fn,fn)
    for f in """vault.cjs auto.ps1 memory.cjs local-sync.ps1 schedule.ps1 bridge/bridge.cjs bridge/router.cjs
        care/sources.py care/dashboard.py care/demo.py care/assessment.json care/care.ps1 care/care.py care/curation.py care/guard.cjs care/history.cjs
        care/semantics.py care/weekly.ps1 care/vendor/quick_validate.py care/vendor/license.txt care/vendor/NOTICE.txt
        codex-app-server-mcp/launch.mjs codex-app-server-mcp/LICENSE codex-app-server-mcp/package-lock.json
        codex-app-server-mcp/package.json codex-app-server-mcp/server.mjs codex-app-server-mcp/lib/codex-bridge.mjs
        learning/SKILL.md learning/learn.cjs learning/learn.ps1
        relay/sync.cjs relay/portable.cjs relay/proposals.cjs relay/cloud.cjs
        relay/setup.ps1 relay/run.ps1 relay/STARTUP.md""".split():add(f,(root/'runtime'/f).read_bytes())
    add('learning/learning.md',(root/'docs/learning.md').read_bytes())
    for fn in ('cloud/sync.ps1','cloud/merge.cjs'):add(fn,(root/fn).read_bytes())
    with ZipFile(fetch(node+'.zip','https://nodejs.org/dist/v24.24.0/'+node+'.zip','97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc')) as src:
        add('node.exe',src.read(node+'/node.exe'))
        add('NODE-LICENSE.txt',src.read(node+'/LICENSE'))
    unpack(fetch('python314.zip','https://www.python.org/ftp/python/3.14.11/python-3.14.11-embed-amd64.zip','52B9775FE08EB7344068FB2EA161482CD78FDCCBBE921603271CD60AAAEC5964'))
    y=fetch('pyyaml-6.0.3-cp312-cp312-win_amd64.whl','pypi:PyYAML/6.0.3','5FCD34E47F6E0B794D17DE1B4FF496C00986E1C83F7AB2FB8FCFE9616FF7477B')
    add('care/.wheels/'+y.name,y.read_bytes())
    for file,version,h in [
        ('numpy-2.5.5-cp314-cp314-win_amd64.whl','numpy/2.5.5','20145B11776D2F7570CD61351B156A51D3A341822282095BAA819D87272BC710'),
        ('onnxruntime-1.32.0-cp314-cp314-win_amd64.whl','onnxruntime/1.32.0','2B08EE990D00AB2EE129C5E039F7339963335A4D76F5BD22BFB4F896AE1CEC0A'),
        ('tokenizers-1.0.0-cp311-abi3-win_amd64.whl','tokenizers/1.0.0','55CB7BF9E131B8436C3B22D2C0693CC6D3F596CABBBB46F11A1F8C44F3210662')]:
        unpack(fetch('v8/'+file,'pypi:'+version,h))
    add('care/multi.onnx',fetch('v8/multi.onnx',hf+'onnx/model_quantized.onnx','66fc00f5f29afcaff34092e1bdd20008ca3918265a82fb9695a551e510cc4ebc').read_bytes())
    add('care/tokenizer.json',fetch('v8/tokenizer.json',hf+'tokenizer.json','b60b6b43406a48bf3638526314f3d232d97058bc93472ff2de930d43686fa441').read_bytes())
    z.writestr('files.json',json.dumps(manifest,sort_keys=True))
print(art,hashlib.sha256(art.read_bytes()).hexdigest())
