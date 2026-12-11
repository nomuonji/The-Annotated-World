import copy,importlib.util,io,json,unittest,wave,zipfile
from pathlib import Path
s=importlib.util.spec_from_file_location("audit",Path(__file__).with_name("dialogue-speech-audit.py"));m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
class Verify(unittest.TestCase):
    def fixture(self):
        wav=io.BytesIO()
        with wave.open(wav,"wb") as w:w.setnchannels(1);w.setsampwidth(2);w.setframerate(16000);w.writeframes(b"\0"*32000)
        t={"speaker":"MAYA","en":"A test.","ja":"テスト","scene":"quote","quoteId":"q1","visual":{"kind":"source"}}
        source={"slug":"example"}
        video=b"fixture only"
        r={"publicationApproved":False,"source":source,"mp4Sha256":m.sha(video),"voices":{"MAYA":"voice1"},"durationSec":1.2,"timeline":[{**t,"voice":"voice1","start":0,"speechEnd":1,"end":1.2,"audioSha256":m.sha(wav.getvalue())}]}
        manifest={"format":"dialogue-preview-v1","publicationApproved":False,"source":source,"turns":[t],"pinnedSpeechAudit":{"mp4Sha256":m.sha(video)}}
        archive=io.BytesIO()
        with zipfile.ZipFile(archive,"w") as z:z.writestr("voice-report.json",json.dumps(r));z.writestr("dialogue.mp4",video);z.writestr("audio/00.wav",wav.getvalue())
        data=archive.getvalue();manifest["pinnedSpeechAudit"]["zipSha256"]=m.sha(data)
        return data,manifest
    def test_valid(self):
        data,p=self.fixture();self.assertEqual(len(m.verify_archive(data,p)[0]["timeline"]),1)
    def test_wrong_zip(self):
        data,p=self.fixture();p["pinnedSpeechAudit"]["zipSha256"]="0"*64
        with self.assertRaises(ValueError):m.verify_archive(data,p)
    def test_wrong_mp4(self):
        data,p=self.fixture();p["pinnedSpeechAudit"]["mp4Sha256"]="0"*64
        with self.assertRaises(ValueError):m.verify_archive(data,p)
    def test_text_changed(self):
        data,p=self.fixture();p["turns"][0]["en"]="Changed"
        with self.assertRaises(ValueError):m.verify_archive(data,p)
    def test_public(self):
        data,p=self.fixture();p["publicationApproved"]=True
        with self.assertRaises(ValueError):m.verify_archive(data,p)
    def test_source_changed(self):
        data,p=self.fixture();p["source"]={"slug":"different"}
        with self.assertRaises(ValueError):m.verify_archive(data,p)
    def test_normalization(self):self.assertEqual(m.ratio("It's a test.","Its a test"),1.0)
if __name__=="__main__":unittest.main()
