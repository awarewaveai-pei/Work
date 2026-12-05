"""Card D4 J-cut／L-cut: at each cut between shots the next shot's narration may start before the picture cut (J) or after
it (L); the picture cuts never move (D3's beats hold), the captions follow the voice, and without speech_cuts the sound
is made exactly as before. The ffmpeg cases build two stills and two tone "voices" here; skipped without ffmpeg.
"""
import pathlib
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

SERVICE_DIR = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVICE_DIR))

import pipeline  # noqa: E402
from server import _validate_speech_cuts  # noqa: E402

FPS = 24


class Validation(unittest.TestCase):
    def test_without_it_the_request_is_the_old_one(self):
        self.assertIsNone(_validate_speech_cuts({}, 3, True))
        self.assertEqual(_validate_speech_cuts({"speech_cuts": [-0.3, 0]}, 3, True), [-0.3, 0.0])

    def test_refusals(self):
        for v in ([-0.3], [-0.3, 0, 0], [-1.5, 0], [True, 0], ["0.3", 0], [float("nan"), 0], -0.3):
            with self.assertRaisesRegex(ValueError, "speech_cuts"):
                _validate_speech_cuts({"speech_cuts": v}, 3, True)
        with self.assertRaisesRegex(ValueError, "多比例"):
            _validate_speech_cuts({"speech_cuts": [0.3, 0]}, 3, False)  # refused, never dropped


class Offsets(unittest.TestCase):
    def test_on_the_frame_grid_toward_zero(self):
        self.assertEqual(pipeline.speech_offsets([2.0, 2.0], [1.0, 1.0], [-0.3], FPS), [0.0, -7 / FPS, 0.0])
        self.assertEqual(pipeline.speech_offsets([2.0, 2.0], [1.0, 1.0], [0.25], FPS), [0.0, 0.25, 0.0])
        self.assertEqual(pipeline.speech_offsets([2.0, 2.0], [1.0, 1.0], [0.0], FPS), [0.0, 0.0, 0.0])

    def test_a_j_cut_never_cuts_the_words_before_it(self):
        # shot 1's words fill 1.9 of its 2.0 s: the next voice may come in only 0.1 s early
        o = pipeline.speech_offsets([2.0, 2.0], [1.9, 1.0], [-0.5], FPS)
        self.assertLessEqual(-o[1], 0.1 + 1e-9)
        self.assertGreaterEqual(2.0 - 0 + o[1], 1.9 - 1e-9)

    def test_an_l_cut_leaves_room_for_its_shot_words_and_the_next_j(self):
        # shot 2: 2.0 s, words 1.5, the next cut asks J 0.3 -> its L may be at most 0.2 s
        o = pipeline.speech_offsets([2.0, 2.0, 2.0], [1.0, 1.5, 1.0], [0.5, -0.3], FPS)
        self.assertLessEqual(o[1], 0.2 + 1e-9)
        self.assertGreater(o[1], 0)
        spans = [d - o[i] + o[i + 1] for i, d in enumerate([2.0, 2.0, 2.0])]
        for span, words in zip(spans, [1.0, 1.5, 1.0]):
            self.assertGreaterEqual(span, words - 1e-9)
        self.assertAlmostEqual(sum(spans), 6.0)  # the voices tile the picture's timeline


class Timeline(unittest.TestCase):
    """render_video_multiformat with the slow steps stubbed: what reaches the compose step and the captions."""

    def run_render(self, speech_cuts, beat=False):
        seen = {}
        def compose(*a, **k):
            seen.update(k)
            return "/tmp/base.mp4"
        sink = {}
        cues = lambda *a, **k: (k["cues_out"].extend([[{"startMs": 0, "endMs": 900, "text": "一"}]] * 3), ["v0", "v1", "v2"])[1]
        with mock.patch.multiple(pipeline, generate_audio=mock.Mock(side_effect=cues), _shot_seconds=mock.Mock(side_effect=[2.0, 2.0, 3.0]),
                                 _scene_seconds=mock.Mock(return_value=1.5), compose_base_video=compose, master_audio=mock.Mock(),
                                 speech_track=mock.Mock(return_value="/tmp/speech.wav"), _lay_voice=mock.Mock(side_effect=lambda v, *a: v),
                                 burn_script_captions=mock.Mock(), _mix_music=mock.Mock(side_effect=lambda v, *a: v),
                                 music_beat_grid=mock.Mock(return_value=(0.5, 0.15, 60.0)), _picture_seconds=mock.Mock(return_value=10.0)), \
                mock.patch("shutil.move"), mock.patch.object(pipeline.config, "OUTPUT_DIR", pathlib.Path(tempfile.mkdtemp())):
            pipeline.render_video_multiformat([{"narration": "x"}] * 3, {"16x9": ["a.png", "b.mp4", "c.png"]}, "t", caption_sink=sink,
                                              music="/tmp/m.mp3" if beat else None, beat_sync=beat, speech_cuts=speech_cuts)
            seen["speech_track"] = pipeline.speech_track.call_count
        return seen, sink

    def test_off_is_the_old_sound(self):
        for cuts in (None, [0, 0]):
            seen, _ = self.run_render(cuts)
            self.assertFalse(seen["mute_voice"])
            self.assertTrue(seen["burn_captions"])
            self.assertEqual(seen["speech_track"], 0)

    def test_on_the_picture_stays_and_the_captions_follow_the_voice(self):
        seen, sink = self.run_render([-0.3, 0.25])
        self.assertEqual(seen["shot_seconds"], [2.0, 2.0, 3.0])  # picture cuts unmoved
        self.assertTrue(seen["mute_voice"])
        self.assertFalse(seen["burn_captions"])  # burned onto the join, where the voice is
        self.assertEqual([c["startMs"] for c in sink["cues"]], [0, round((2.0 - 7 / FPS) * 1000), round(4.25 * 1000)])

    def test_beat_sync_still_lands_the_picture_cuts_on_beats(self):
        off, _ = self.run_render(None, beat=True)
        on, _ = self.run_render([-0.3, -0.3], beat=True)
        self.assertEqual(on["shot_seconds"], off["shot_seconds"])  # D4 moves voices only


def _ff(*args):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *args], check=True)


def _onset(path: str, after: float) -> float:
    """First time past `after` where the film's sound rises above a whisper (8 kHz mono samples)."""
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "-"],
                         capture_output=True, check=True).stdout
    import numpy as np
    x = np.abs(np.frombuffer(raw, dtype=np.int16).astype(np.float64))
    start = int(after * 8000)
    hits = np.nonzero(x[start:] > 3000)[0]
    return (start + int(hits[0])) / 8000 if len(hits) else float("inf")


@unittest.skipUnless(shutil.which("ffmpeg"), "ffmpeg not installed (runs in the video-service container)")
class Onset(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.photo = f"{self.dir}/p.png"
        _ff("-f", "lavfi", "-i", "color=gray:s=320x180", "-frames:v", "1", self.photo)
        self.voices = [f"{self.dir}/v{i}.m4a" for i in (0, 1)]
        for v, f in zip(self.voices, (440, 660)):
            _ff("-f", "lavfi", "-i", f"sine=f={f}:d=1.0", "-af", "volume=0.5", "-c:a", "aac", v)

    def tearDown(self):
        shutil.rmtree(self.dir, ignore_errors=True)

    def render(self, cuts):
        cues = lambda *a, **k: (k["cues_out"].extend([[{"startMs": 0, "endMs": 900, "text": "一"}]] * 2), self.voices)[1]
        sink = {}
        with mock.patch.object(pipeline, "generate_audio", side_effect=cues), \
                mock.patch.object(pipeline, "_audio_duration", return_value=2.0), \
                mock.patch.object(pipeline.config, "TEMP_DIR", pathlib.Path(self.dir)), \
                mock.patch.object(pipeline.config, "OUTPUT_DIR", pathlib.Path(self.dir)), \
                mock.patch.object(pipeline.config, "FPS", FPS), \
                mock.patch.dict(pipeline.config.FORMATS, {"16x9": (320, 180)}):
            outputs, _ = pipeline.render_video_multiformat([{"id": 1, "narration": "一"}, {"id": 2, "narration": "二"}],
                                                           {"16x9": [self.photo, self.photo]}, "speech_" + str(cuts),
                                                           caption_sink=sink, speech_cuts=cuts)
        return outputs["16x9"], sink

    def test_speech_onset_against_the_picture_cut(self):
        frame = 1 / FPS
        # (no case without cuts: the old -c copy concat already starts the second voice ~2 AAC frames late, as before D4)
        for cuts, want in (([-0.3], 2.0 - 7 / FPS), ([0.25], 2.25)):
            out, sink = self.render(cuts)
            got = _onset(out, 1.2)
            self.assertLessEqual(abs(got - want), frame, f"{cuts}: the second voice starts at {got:.3f} s, wanted {want:.3f}")
            self.assertAlmostEqual(sink["cues"][1]["startMs"] / 1000, want, delta=0.002)  # its caption with it


if __name__ == "__main__":
    unittest.main()
