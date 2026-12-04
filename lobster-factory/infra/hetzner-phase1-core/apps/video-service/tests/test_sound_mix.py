"""Card W19 快速輸出的聲音: a shot clip's own sound kept under the narration (native_sound), one music bed under the
main video (music), and a request with neither sounding as before. Fixtures are made by ffmpeg here (sine / testsrc):
the narration is a 440 Hz tone, a clip's own sound 1000 Hz, the music 2000 Hz, so each is measured in its own band.
Needs ffmpeg (the service image has it); the ffmpeg cases are skipped without it.
"""
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

SERVICE_DIR = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVICE_DIR))

import pipeline  # noqa: E402
from server import _validate_sound  # noqa: E402


def _ff(*args):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *args], check=True)


def _band_db(path: str, freq: int, start: float, end: float) -> float:
    """Mean level (dB) of one frequency band of a file's sound between start and end seconds (three bandpass stages:
    one leaks the 440 Hz narration into the 1000 Hz band at about -23 dB)."""
    err = subprocess.run(["ffmpeg", "-hide_banner", "-i", path, "-vn", "-af",
                          f"atrim={start}:{end}," + ",".join([f"bandpass=f={freq}:width_type=q:w=8"] * 3) + ",volumedetect", "-f", "null", "-"],
                         capture_output=True).stderr.decode("utf-8", "ignore")
    m = re.search(r"mean_volume: (-?[0-9.]+|-inf) dB", err)
    return -200.0 if not m or m.group(1) == "-inf" else float(m.group(1))


def _length(path: str) -> float:
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
                         capture_output=True, text=True, check=True).stdout
    return float(out.strip())


class SoundValidation(unittest.TestCase):
    def test_without_the_fields_the_old_sound(self):
        self.assertEqual(_validate_sound({}, True), {"music": None, "native_sound": False, "shot_length": "voice"})
        self.assertEqual(_validate_sound({}, False), {"music": None, "native_sound": False, "shot_length": "voice"})

    def test_accepts_and_refuses(self):
        self.assertEqual(_validate_sound({"music": {"asset_url": "https://r2/m.mp3"}, "native_sound": "keep"}, True),
                         {"music": {"asset_url": "https://r2/m.mp3"}, "native_sound": True, "shot_length": "voice"})
        self.assertEqual(_validate_sound({"shot_length": "longer"}, True)["shot_length"], "longer")
        for payload, multi, msg in [
            ({"native_sound": "loud"}, True, "native_sound"),
            ({"music": {"asset_url": "http://x/m.mp3"}}, True, "https"),
            ({"music": "https://x/m.mp3"}, True, "https"),
            ({"native_sound": "keep"}, False, "多比例"),  # never dropped silently on the old single-set path
            ({"shot_length": "clip"}, True, "shot_length"),
            ({"shot_length": "longer"}, False, "多比例"),
        ]:
            with self.assertRaisesRegex(ValueError, msg):
                _validate_sound(payload, multi)


@unittest.skipUnless(shutil.which("ffmpeg"), "ffmpeg not installed (runs in the video-service container)")
class NativeSound(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.clip, self.voice = f"{self.dir}/clip.mp4", f"{self.dir}/voice.m4a"
        # a 2 s clip with its own 1000 Hz sound, under 2.5 s of voice: slowed 1.25x to fill it (_MAX_SLOW)
        _ff("-f", "lavfi", "-i", "testsrc2=s=320x180:r=24:d=2", "-f", "lavfi", "-i", "sine=f=1000:d=2",
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", self.clip)
        _ff("-f", "lavfi", "-i", "sine=f=440:d=2.5", "-c:a", "aac", self.voice)

    def tearDown(self):
        shutil.rmtree(self.dir, ignore_errors=True)

    def render(self, native: bool) -> str:
        out = f"{self.dir}/scene_{int(native)}.mp4"
        with mock.patch.object(pipeline.config, "TEMP_DIR", pathlib.Path(self.dir)):
            pipeline._render_scene_ffmpeg(self.clip, "測試", self.voice, 2.5, out, 320, 180, 24, burn_captions=False,
                                          native_sound=native)
        return out

    def test_every_sound_chain_is_finite_and_the_call_is_bounded(self):
        # live 2026-12-03: an endless apad under amix stalled ffmpeg at random (99% CPU, no end) -- the render job and the
        # service's render lock held for good. Each scene's sound now ends at the shot length and the call has a timeout.
        seen = []
        real = subprocess.run

        def spy(cmd, *a, **kw):
            if cmd and cmd[0] == "ffmpeg" and "-filter_complex" in cmd:
                seen.append((cmd[cmd.index("-filter_complex") + 1], kw.get("timeout")))
            return real(cmd, *a, **kw)
        for native in (False, True):
            with mock.patch.object(pipeline.subprocess, "run", side_effect=spy):
                self.render(native)
        self.assertEqual(len(seen), 2)
        for graph, timeout in seen:
            self.assertNotRegex(graph, r"apad(\[|,|;|$)", "no endless pad")
            self.assertIn("apad=whole_dur=2.500000", graph)
            self.assertEqual(timeout, pipeline._FFMPEG_TIMEOUT_S)

    def test_off_is_the_narration_only(self):
        out = self.render(False)
        self.assertLess(_band_db(out, 1000, 0.2, 2.3), _band_db(out, 440, 0.2, 2.3) - 40)

    def test_keep_mixes_it_18_db_under_the_narration_and_follows_the_slowed_picture(self):
        out = self.render(True)
        voice, native = _band_db(out, 440, 0.2, 2.3), _band_db(out, 1000, 0.2, 2.3)
        self.assertAlmostEqual(voice - native, 18, delta=4)
        # slowed with the picture (atempo): the clip's 2 s of sound still sounds at 2.3 s, under the slowed last frames
        self.assertGreater(_band_db(out, 1000, 2.2, 2.4), native - 4)
        self.assertAlmostEqual(_length(out), 2.5, delta=0.1)


@unittest.skipUnless(shutil.which("ffmpeg"), "ffmpeg not installed (runs in the video-service container)")
class MusicBed(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.photo, self.voice, self.quiet = f"{self.dir}/p.png", f"{self.dir}/v.m4a", f"{self.dir}/q.m4a"
        self.music = f"{self.dir}/music.m4a"
        _ff("-f", "lavfi", "-i", "color=gray:s=640x360", "-frames:v", "1", self.photo)
        _ff("-f", "lavfi", "-i", "sine=f=440:d=2.5", "-c:a", "aac", self.voice)     # shot 1: narration throughout
        _ff("-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-t", "2.5", "-c:a", "aac", self.quiet)  # shot 2: none
        _ff("-f", "lavfi", "-i", "sine=f=2000:d=1.5", "-c:a", "aac", self.music)  # shorter than the film: looped

    def tearDown(self):
        shutil.rmtree(self.dir, ignore_errors=True)

    def render(self, music):
        with mock.patch.object(pipeline, "generate_audio", return_value=[self.voice, self.quiet]), \
                mock.patch.object(pipeline, "_audio_duration", return_value=2.5), \
                mock.patch.object(pipeline.config, "TEMP_DIR", pathlib.Path(self.dir)), \
                mock.patch.object(pipeline.config, "OUTPUT_DIR", pathlib.Path(self.dir)), \
                mock.patch.dict(pipeline.config.FORMATS, {"16x9": (640, 360)}):
            outputs, _ = pipeline.render_video_multiformat([{"id": 1, "narration": "一"}, {"id": 2, "narration": "二"}],
                                                           {"16x9": [self.photo, self.photo]}, "music_" + str(bool(music)),
                                                           music=music)
        return outputs["16x9"]

    def test_bed_ducks_under_the_narration_fades_out_and_keeps_the_length(self):
        out = self.render(self.music)
        self.assertAlmostEqual(_length(out), 5.0, delta=0.15)
        speaking, free = _band_db(out, 2000, 0.6, 2.0), _band_db(out, 2000, 2.9, 3.2)
        self.assertGreater(free, -60, "the music (looped past its 1.5 s) sounds where nobody speaks")
        self.assertLess(speaking, free - 6, "the music is not pressed down under the narration")
        self.assertLess(_band_db(out, 2000, 4.75, 4.95), free - 12, "the music does not fade out at the end")
        self.assertGreater(_band_db(out, 440, 0.6, 2.0), speaking + 6, "the narration stays above the music")

    def test_without_music_no_bed(self):
        out = self.render(None)
        self.assertLess(_band_db(out, 2000, 2.9, 3.2), -80)
        self.assertAlmostEqual(_length(out), 5.0, delta=0.15)


if __name__ == "__main__":
    unittest.main()
