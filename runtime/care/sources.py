"""Bounded, read-only discovery. Nothing is shared unless explicitly requested."""
import json
import os
from pathlib import Path
import re
import stat
import sys


# Fixed locations only. Do not search drives, workspace trees or environment variables.
DEFAULTS = {
    'agents': '.agents/skills',
    'claude': '.claude/skills',
    'cursor': '.cursor/skills',
    'windsurf': '.windsurf/skills',
    'codeium-windsurf': '.codeium/windsurf/skills',
    'gemini': '.gemini/skills',
    'gemini-global': '.gemini/antigravity/skills',
    'opencode': '.config/opencode/skills',
    'config-agents': '.config/agents/skills',
    'copilot': '.copilot/skills',
    'github': '.github/skills',
    'cline': '.cline/skills',
    'roo': '.roo/skills',
    'trae': '.trae/skills',
    'kiro': '.kiro/skills',
    'continue': '.continue/skills',
    'qwen': '.qwen/skills',
    'goose': '.config/goose/skills',
    'amp': '.config/amp/skills',
}


def _local(path):
    if not path.is_absolute() or '..' in path.parts or path.parent == path:
        return False
    if os.name == 'nt':
        import ctypes
        if not re.fullmatch('[A-Za-z]:', path.drive):
            return False
        if any(':' in p or p.endswith((' ', '.')) or os.path.isreserved(p) for p in path.parts[1:]):
            return False
        if ctypes.windll.kernel32.GetDriveTypeW(path.anchor) not in (2, 3, 6):
            return False
    return True


def _plain(path, *, directory=True):
    # Check ancestors first, before opening anything under a potential junction.
    if not _local(path):
        return False
    for part in (*reversed(path.parents), path):
        info = part.lstat()
        if stat.S_ISLNK(info.st_mode) or getattr(info, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
            return False
        if part == path and not directory:
            return stat.S_ISREG(info.st_mode) and info.st_nlink == 1
        if not stat.S_ISDIR(info.st_mode):
            return False
    return True


def _config(c):
    file = c.VAULT/'sources.json'
    try:
        if not _plain(file, directory=False):
            return []
        raw = c.read(file)
        entries = json.loads(raw.decode('utf-8-sig')) if raw else []
        return entries if isinstance(entries, list) else []
    except (ValueError, OSError, RecursionError):
        return []


def roots(c):
    # Explicit names and paths take precedence, including disabled overrides.
    result, reserved, claimed = {}, {'codex', 'antigravity'}, {c.LEFT, c.RIGHT}
    def add(alias, folder, share):
        if folder in claimed or folder.is_relative_to(c.VAULT):
            return
        claimed.add(folder)
        try:
            if _plain(folder):
                result[alias] = folder, share
        except (OSError, ValueError):
            pass

    for item in _config(c):
        if not isinstance(item, dict) or set(item) - {'name', 'path', 'shareWithMcp', 'enabled'}:
            continue
        name = item.get('name')
        if not isinstance(name, str) or not re.fullmatch('[a-z][a-z0-9-]{0,31}', name) or name in reserved:
            continue
        reserved.add(name)
        if item.get('enabled', True) is not True:
            continue
        value = item.get('path')
        if value is None and name in DEFAULTS:
            folder = c.HOME/DEFAULTS[name]
        elif isinstance(value, str) and value:
            folder = Path(value)
        else:
            continue
        add(name, folder, item.get('shareWithMcp') is True)

    if c.VAULT.parent == c.HOME:
        for alias, relative in DEFAULTS.items():
            if alias not in reserved:
                add(alias, c.HOME/relative, False)
    return result


def _entries(c, folder):
    try:
        if not _plain(folder):
            return
        for entry in folder.iterdir():
            if len(entry.name)>64 or not c.SLUG.fullmatch(entry.name):
                continue
            try:
                if _plain(entry/'SKILL.md', directory=False):
                    yield entry
            except (OSError, ValueError):
                continue
    except (OSError, ValueError):
        return


def inventory(c):
    result={}
    for alias,(folder,_) in roots(c).items():
        for entry in _entries(c, folder):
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
            except (ValueError,OSError,KeyError,TypeError,RecursionError,AttributeError,IndexError,c.yaml.YAMLError):
                row['issues'].append('入口无法校验')
            result[name]=row
    return result

def shared(c):
    result={}
    for alias,(folder,share) in roots(c).items():
        if not share:continue
        for entry in _entries(c, folder):
            try:
                c.safe(entry)
                raw=c.read(entry/'SKILL.md')
                if not raw or len(raw)>200000 or b'<!-- archived:' in raw:continue
                if c.validate_skill(entry)[0]:result[alias+'/'+entry.name]=raw.decode()[:16000]
            except (OSError,ValueError,TypeError,KeyError,AttributeError,RecursionError,IndexError,c.yaml.YAMLError):continue
    return result

if __name__=='__main__':
    sys.path.insert(0,str(Path(__file__).resolve().parent))
    import care
    print(json.dumps(shared(care),ensure_ascii=True))
