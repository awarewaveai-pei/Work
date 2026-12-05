"""Card E3: a scene may carry a line already spoken in its character's voice (voice_url from next-admin). The render uses
that file instead of TTS for that scene only; captions are spread by character count; a caller can never name a local
file (voice_path is this service's own field). Scenes without it render exactly as before (TTS)."""
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
os.environ.setdefault("ALLOW_INSECURE_LOCAL_RENDER", "true")

import pipeline  # noqa: E402
import server  # noqa: E402


class Validate(unittest.TestCase):
    def payload(self, scene):
        return {"scenes": [{"id": 1, "narration": "一"}, scene], "format_assets": {"16x9": ["https://a/1.png", "https://a/2.png"]}}

    def test_voice_url_is_https_and_voice_path_is_never_taken_from_a_caller(self):
        server._validate(self.payload({"id": 2, "narration": "二", "voice_url": "https://r2.example/v.mp3"}))
        for bad in ({"id": 2, "narration": "二", "voice_url": "http://r2.example/v.mp3"},
                    {"id": 2, "narration": "二", "voice_path": "/etc/passwd"}):
            with self.assertRaises(ValueError):
                server._validate(self.payload(bad))
        with self.assertRaises(ValueError):
            server._validate({"scenes": [{"id": 1, "narration": "一", "voice_url": "https://a/v.mp3"}], "assets": ["https://a/1.png"]})


@unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "needs ffmpeg")
class Audio(unittest.TestCase):
    def test_a_spoken_line_replaces_tts_for_its_scene_only(self):
        d = tempfile.mkdtemp()
        try:
            voice = os.path.join(d, "voice.wav")
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=300:duration=2.4", voice], check=True)
            spoken = []

            async def tts(text, path, voice=""):
                spoken.append(text)
                subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=500:duration=1", path], check=True)
                return [{"startMs": 0, "endMs": 1000, "text": text}]
            cues = []
            with mock.patch.object(pipeline.config, "TEMP_DIR", __import__("pathlib").Path(d)), mock.patch.object(pipeline, "_tts", side_effect=tts):
                files = pipeline.generate_audio([{"id": 1, "narration": "旁白這句"}, {"id": 2, "narration": "角色說的，兩句。", "voice_path": voice}], cues_out=cues)
            self.assertEqual(spoken, ["旁白這句"], "TTS only for the scene without a spoken line")
            self.assertAlmostEqual(pipeline._audio_duration(files[1]), 2.4 + 0.5, delta=0.1)  # _audio_duration adds its 0.5 s tail
            self.assertEqual(cues[0], [{"startMs": 0, "endMs": 1000, "text": "旁白這句"}], "the TTS scene keeps its own times")
            self.assertEqual(cues[1][-1]["endMs"], round(pipeline._audio_duration(files[1]) * 1000), "spread over the spoken line")
        finally:
            shutil.rmtree(d, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()
