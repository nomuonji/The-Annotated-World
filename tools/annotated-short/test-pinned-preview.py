import importlib.util,json,tempfile,unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location("pinned",Path(__file__).with_name("pinned-preview.py"))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class Test(unittest.TestCase):
    def test_plan(self):
        with tempfile.TemporaryDirectory() as td:
            folder=Path(td)/"aw-003-fixture";folder.mkdir()
            b={"selectedHook":"paradox","publication":{"approved":False}}
            bp=folder/"brief.json";bp.write_text(json.dumps(b))
            s={"clipId":folder.name,"stage":"rendered","script":{"renderMatchesBrief":True},"render":{"renderMatchesBrief":True,"derivedBriefBlob":m.blob(bp.read_bytes()),"publicationApproved":False,"artifactUrl":"https://github.com/nomuonji/The-Annotated-World/actions/runs/123/artifacts/456","sha256":"a"*64,"sourceRevision":"b"*40}}
            sp=folder/"status.json"
            def write():sp.write_text(json.dumps(s))
            write();self.assertEqual(m.plan(folder)["artifact"],"456")
            bp.write_text(json.dumps({**b,"changed":True}))
            with self.assertRaises(ValueError):m.plan(folder)
            bp.write_text(json.dumps(b))
            s["render"]["artifactUrl"]="https://example.com/actions/runs/123/artifacts/456";write()
            with self.assertRaises(ValueError):m.plan(folder)
            s["stage"]="pilot_rendered";write();self.assertIsNone(m.plan(folder))
if __name__=="__main__":unittest.main()
