import unittest
from unittest.mock import patch
import tempfile
from pathlib import Path
import os
import uuid
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
import care as c
import curation,semantics

LINE = '核对每个有效帧的时间顺序和对应标记是否保持一致。'
NAME = 'frame-review'
def make(body, name=NAME):
    return f"---\nname: {name}\ndescription: 核对时间顺序和标记\n---\n\n# 示例\n\n{body}\n".encode()

class Cases(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        base = Path(tmp.name)
        paths = patch.multiple(c, LEFT=base/'a', RIGHT=base/'b', RESULTS=base/'reports', ARCHIVE=base/'vault', VAULT=base/'offline')
        paths.start()
        self.addCleanup(paths.stop)
        self.files = [x/NAME/'SKILL.md' for x in (c.LEFT,c.RIGHT)]
        self.data = make(LINE+'\n\n'+LINE)
        for p in self.files:
            p.parent.mkdir(parents=True)
            p.write_bytes(self.data)
        self.rev = c.inventory()[NAME]['revision']

    def test_no_change_from_scan_or_score(self):
        c.main('run')
        self.assertFalse(c.ARCHIVE.exists())
        self.assertEqual(self.files[0].read_bytes(),self.data)
        self.assertIn('未测',(c.RESULTS/'report.md').read_text(encoding='utf8'))

    def test_exact_and_newlines(self):
        for nl in [b'\n',b'\r\n']:
            original = self.data.replace(b'\n',nl)
            after = c.compact(NAME,original)
            self.assertEqual(after,make(LINE).replace(b'\n',nl))
            self.assertEqual(c.compact(NAME,after),after)
        sample = make(LINE+'\n\n'+LINE.replace('有效','无效'))
        self.assertEqual(c.compact(NAME,sample),sample)

    def test_protected_formats(self):
        for prefix in ['~~~\n','    例子\n','| 表头 |\n','<!-- learned:topic -->\n','- 列表\n','授权\n','<pre>\n','[示例](references/a.md)\n']:
            data = make(prefix+LINE+'\n\n'+LINE)
            self.assertEqual(c.compact(NAME,data),data)
        for name in [*c.PROTECTED,'auto-something']:
            self.assertEqual(c.compact(name,self.data),self.data)
        data = b'\xef\xbb\xbf'+self.data
        self.assertEqual(c.compact(NAME,data),data)

    def test_drift(self):
        self.files[1].write_bytes(make('修改'))
        self.assertFalse(c.inventory()[NAME]['synced'])
        with self.assertRaises(ValueError):
            c.swap_pair(NAME,self.data,make(LINE),self.rev)
        self.assertEqual(self.files[0].read_bytes(),self.data)

    def test_lock_failure_rolls_back(self):
        orig = c.put
        def busy(p,data,old):
            if p==self.files[1]:
                raise PermissionError
            orig(p,data,old)
        with patch.object(c,'put',busy),self.assertRaises(PermissionError):
            c.swap_pair(NAME,self.data,make(LINE),self.rev)
        for p in self.files:
            self.assertEqual(p.read_bytes(),self.data)

    def test_link(self):
        os.link(self.files[0],self.files[0].parent/'other.md')
        self.assertFalse(c.inventory()[NAME]['valid'])

    def test_guard_and_stale_review(self):
        row = c.inventory()[NAME]
        with patch.object(c,'guard',side_effect=ValueError),self.assertRaises(ValueError):
            c.apply_review(row,self.rev)
        with self.assertRaises(ValueError):
            c.apply_review(row,'stale')
        self.assertEqual(self.files[0].read_bytes(),self.data)

    def test_undo_and_hold(self):
        with patch.object(c,'guard'):
            c.review(c.inventory()[NAME],f'{self.rev},/root/test,{uuid.uuid4()},approve')
            with self.assertRaises(ValueError):
                c.apply_review(c.inventory()[NAME],self.rev)
            results={}
            c.trial(c.inventory()[NAME],self.rev+',test,111,101,111',results)
            c.write_json(c.RESULTS/'comparisons.json',results)
            key = c.apply_review(c.inventory()[NAME],self.rev)
            self.assertEqual(self.files[1].read_bytes(),make(LINE))
            c.undo(key)
            for f in self.files:
                self.assertEqual(f.read_bytes(),self.data)
            with self.assertRaises(ValueError):
                c.apply_review(c.inventory()[NAME],self.rev)

    def test_review_gate(self):
        row = c.inventory()[NAME]
        with patch.object(c,'guard'):
            with self.assertRaises(ValueError):
                c.apply_review(row,self.rev)
            c.review(row,f'{self.rev},/root/test,{uuid.uuid4()},hold')
            with self.assertRaises(ValueError):
                c.apply_review(row,self.rev)
            c.review(row,f'{self.rev},/root/test,{uuid.uuid4()},approve')
            with patch.object(c.time,'time',return_value=2524608000),self.assertRaises(ValueError):
                c.apply_review(row,self.rev)
            c.require_joint(NAME,self.rev)
            with self.assertRaisesRegex(ValueError,'concurrent edit'):
                c.require_joint(NAME,self.rev)

    def test_preserve_later_edit(self):
        key = c.replace(NAME,make(LINE),self.rev)
        self.files[0].write_bytes(make("手改"))
        with self.assertRaises(ValueError):
            c.undo(key)
        self.assertEqual(self.files[0].read_bytes(),make("手改"))

    def test_evidence(self):
        row = c.inventory()[NAME]
        samples = {}
        pair=self.rev+',frame-case,3,4,4'
        c.compare(row,pair,samples)
        for bad in [pair,self.rev+',bad-case,-1,1,2',self.rev+',bad-case,2,3,2','old,x,1,0,1']:
            with self.assertRaises(ValueError):
                c.compare(row,bad,samples)
        c.render({NAME:row},samples,False)
        self.assertIn('有样例退步',(c.RESULTS/'report.md').read_text(encoding='utf8'))
        for f in self.files:
            (f.parent/'reference.md').write_text('change')
        c.render(c.inventory(),samples,False)
        self.assertIn('未测',(c.RESULTS/'report.md').read_text(encoding='utf8'))

    def test_pause(self):
        with patch.dict(os.environ, CARE_SYNC_LOCKED='1'):
            c.main('pause')
            with self.assertRaises(ValueError):
                c.main('apply',NAME,self.rev)
            c.main('resume')
            self.assertEqual(c.read(c.ARCHIVE/'paused'),b'no')

    def test_no_equal_score_substitution(self):
        row=c.inventory()[NAME]
        results={}
        c.trial(row,self.rev+',case-a,110,100,101',results)
        c.trial(row,self.rev+',case-b,111,100,111',results)
        c.write_json(c.RESULTS/'comparisons.json',results)
        with self.assertRaisesRegex(ValueError,'regression'):
            c.regression(row)
        with self.assertRaisesRegex(ValueError,'unknown replay'):
            c.trial(row,self.rev+',history-unknown,111,101,111',results)

    def test_opposite(self):
        for a,b in [('禁止修改原始文件','Modify the original file'),('请写入工作区','Do not write to workspace')]:
            self.assertNotEqual(semantics.risk(a),semantics.risk(b))

    def signed(self,op):
        key=curation.run(c,'plan',NAME,op)['id']
        with self.assertRaises(ValueError):
            curation.run(c,'commit',key,'confirm')
        curation.run(c,'sign',key,f'/root/test,{uuid.uuid4()},approve')
        with self.assertRaises(ValueError):
            curation.run(c,'commit',key,'')
        return key

    @patch.object(c,'guard',lambda n:None)
    def test_archive_restore(self):
        key=self.signed('archive')
        curation.run(c,'commit',key,'confirm')
        self.assertTrue(c.inventory()[NAME]['inactive'])
        curation.run(c,'restore',key,'')
        for f in self.files:self.assertEqual(f.read_bytes(),self.data)

    @patch.object(c,'guard',lambda n:None)
    def test_stale(self):
        key=self.signed('archive')
        for f in self.files:f.write_bytes(make('edited'))
        with self.assertRaises(ValueError):
            curation.run(c,'commit',key,'confirm')

    @patch.object(c,'guard',lambda n:None)
    def test_merge_restore(self):
        for root in (c.LEFT,c.RIGHT):
            p=root/'other-task/SKILL.md'
            p.parent.mkdir()
            p.write_bytes(make('Target','other-task'))
        key=self.signed('merge,other-task')
        curation.run(c,'commit',key,'confirm')
        self.assertIn(LINE.encode(),p.read_bytes())
        curation.run(c,'restore',key,'')
        self.assertEqual(p.read_bytes(),make('Target','other-task'))
        for f in self.files:self.assertEqual(f.read_bytes(),self.data)

    @patch.object(c,'guard',lambda n:None)
    def test_split_and_restore(self):
        before=make('Intro\n\n## Details\n'+LINE)
        for f in self.files:f.write_bytes(before)
        key=self.signed('split,1')
        curation.run(c,'commit',key,'confirm')
        for f in self.files:
            ref=next((f.parent/'references').glob('*.md'))
            self.assertTrue(before.endswith(ref.read_bytes()))
            self.assertNotIn(LINE.encode(),f.read_bytes())
        curation.run(c,'restore',key,'')
        for f in self.files:self.assertEqual(f.read_bytes(),before)

    @patch.object(c,'guard',lambda n:None)
    def test_archive_rollback(self):
        key=self.signed('archive')
        orig=c.put
        def busy(p,data,old):
            if p==self.files[1]:raise PermissionError
            orig(p,data,old)
        with patch.object(c,'put',busy),self.assertRaises(PermissionError):
            curation.run(c,'commit',key,'confirm')
        for f in self.files:self.assertEqual(f.read_bytes(),self.data)

if __name__=='__main__':
    unittest.main(verbosity=2)
