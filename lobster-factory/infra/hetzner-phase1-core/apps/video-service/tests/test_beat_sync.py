"""Card D3 剪輯點對齊音樂節拍: the music bed's beats read locally (music_beat_grid), each cut between shots moved to the
nearest beat within 0.3 s unless that would slow a clip past 1.25x (beat_align / _beat_sync), a transition 1 or 2 beats
(cut_joins), and a render without beat_sync on the timeline exactly as before. Music fixtures are made by ffmpeg here:
a click every 60/BPM s from a known first beat over a held tone. The ffmpeg cases are skipped without it.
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
from server import _validate_sound  # noqa: E402

MUSIC = {"asset_url": "https://r2/m.mp3"}


def _click_track(path: str, bpm: float, first: float, seconds: float = 30.0) -> None:
    period = 60.0 / bpm
    lead = period - first  # mod(t + lead, period) is 0 at t = first, first + period, ...
    expr = f"0.8*sin(2*PI*1000*t)*exp(-60*mod(t+{lead:.6f},{period:.6f}))+0.15*sin(2*PI*220*t)"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"aevalsrc='{expr}':s=44100:d={seconds}",
                    "-c:a", "aac", path], check=True)


class Validation(unittest.TestCase):
    def test_without_it_the_request_is_the_old_one(self):
        self.assertNotIn("beat_sync", _validate_sound({"music": MUSIC}, True))
        self.assertNotIn("beat_sync", _validate_sound({"music": MUSIC, "beat_sync": False}, True))
        self.assertIs(_validate_sound({"music": MUSIC, "beat_sync": True}, True)["beat_sync"], True)

    def test_refusals(self):
        with self.assertRaisesRegex(ValueError, "配樂"):
            _validate_sound({"beat_sync": True}, True)  # no music, no beat: refused, never ignored
        for v in ("yes", 1, None):
            with self.assertRaisesRegex(ValueError, "beat_sync"):
                _validate_sound({"music": MUSIC, "beat_sync": v}, True)


class Align(unittest.TestCase):
    beats = [0.25 + 0.6 * k for k in range(20)]

    def test_cuts_land_on_beats_within_the_window(self):
        out = pipeline.beat_align([2.0, 2.0, 3.0], self.beats, [1.5] * 3, [float("inf")] * 3, 24)
        cuts = [sum(out[: i + 1]) for i in range(2)]
        for c in cuts:
            self.assertLessEqual(min(abs(b - c) for b in self.beats), 1 / 48 + 1e-9)  # a beat, to half a frame
        self.assertEqual(out[2], 3.0)  # the last shot keeps its length
        for d in out:
            self.assertAlmostEqual(d * 24, round(d * 24))  # frame grid

    def test_a_beat_past_the_slow_cap_leaves_the_cut(self):
        # cut at 2.0; the only beat within 0.3 s is 2.05 (later): the clip may not be slowed past its cap of 2.0
        self.assertEqual(pipeline.beat_align([2.0, 2.0], self.beats, [1.5, 1.5], [2.0, 9.0], 24), [2.0, 2.0])
        # nor into the spoken words: 3.85 would cut the first shot to 3.83 s, under its words' 3.9 s
        self.assertEqual(pipeline.beat_align([4.0, 1.0], self.beats, [3.9, 1.0], [9.0, 9.0], 24)[0], 4.0)

    def test_no_beat_in_reach_keeps_every_cut(self):
        self.assertEqual(pipeline.beat_align([1.55, 2.0], [0.0, 2.5], [0.5] * 2, [9.0] * 2, 24), [1.55, 2.0])

    def test_transitions_last_one_or_two_beats(self):
        b = {"transition": "fade", "transition_s": 1.0}
        self.assertEqual(pipeline.cut_joins(b, [4.0, 4.0]), [("fade", 1.0)])  # off: as before
        self.assertEqual(pipeline.cut_joins({**b, "beat_s": 0.6}, [4.0, 4.0]), [("fade", 1.2)])  # 2 beats nearer 1.0
        self.assertEqual(pipeline.cut_joins({**b, "beat_s": 0.6, "transition_s": 0.5}, [4.0, 4.0]), [("fade", 0.6)])
        self.assertEqual(pipeline.cut_joins({**b, "beat_s": 0.6}, [2.0, 2.0]), [("fade", 0.6)])  # 2 beats > half a shot
        self.assertEqual(pipeline.cut_joins({**b, "beat_s": 0.6, "cuts": [{"transition": "none"}]}, [4.0, 4.0]), [(None, 0.0)])
        # Codex 2026-12-05 r2: not even one beat fits half a 0.8 s shot -> the W18 length, as with beat sync off
        short = {**b, "transition_s": 0.3}
        self.assertEqual(pipeline.cut_joins({**short, "beat_s": 0.6}, [0.8, 0.8]), [("fade", 0.3)])

    def test_the_grid_loops_with_the_bed(self):
        self.assertEqual([round(t, 3) for t in pipeline.beat_times((1.0, 0.5, 2.2), 5.0)], [0.5, 1.5, 2.7, 3.7, 4.9])


class RenderTimeline(unittest.TestCase):
    """render_video_multiformat with every slow step stubbed: what lengths and bookends the compose step gets."""

    def run_render(self, beat_sync: bool, grid=(0.6, 0.25, 30.0)):
        seen = {}

        def compose(scenes, files, audio, name, w, h, fps, **kw):
            seen.update(shot_s=list(kw["shot_seconds"]), bookends=kw["bookends"])
            return "/tmp/base.mp4"
        bookends = {"intro": None, "outro": None, "transition": "fade", "transition_s": 1.0}
        pics = {"a.mp4": 1.6, "b.png": 0.0, "c.png": 0.0}
        with mock.patch.multiple(pipeline, generate_audio=mock.Mock(return_value=["v0", "v1", "v2"]),
                                 _shot_seconds=mock.Mock(side_effect=[2.0, 2.0, 3.0]),
                                 _scene_seconds=mock.Mock(return_value=2.0),
                                 _picture_seconds=mock.Mock(side_effect=lambda p: pics[p]),
                                 music_beat_grid=mock.Mock(return_value=grid) if beat_sync else mock.Mock(side_effect=AssertionError("read")),
                                 compose_base_video=compose, _mix_music=mock.Mock(side_effect=lambda v, *a: v),
                                 master_audio=mock.Mock()), \
\
                mock.patch("shutil.move"), mock.patch.object(pipeline.config, "OUTPUT_DIR", pathlib.Path(tempfile.mkdtemp())):
            pipeline.render_video_multiformat([{"narration": "x"}] * 3, {"16x9": ["a.mp4", "b.png", "c.png"]}, "t",
                                              bookends=bookends, music="/tmp/m.mp3", beat_sync=beat_sync)
        return seen, bookends

    def test_off_is_the_old_timeline(self):
        seen, bookends = self.run_render(False)
        self.assertEqual(seen["shot_s"], [2.0, 2.0, 3.0])
        self.assertIs(seen["bookends"], bookends)
        self.assertNotIn("beat_s", bookends)

    def test_on_moves_cuts_onto_beats_but_never_past_the_slow_cap(self):
        seen, bookends = self.run_render(True)
        # shot 1 is a 1.6 s clip (cap 2.0 s): the beat at 2.05 would slow it past 1.25x, 1.45 is out of reach -> stays
        self.assertEqual(seen["shot_s"][0], 2.0)
        # shot 2 is a still: its cut at 4.0 moves back to the beat at 3.85 (to the frame grid), the last shot as it was
        self.assertAlmostEqual(seen["shot_s"][1], 44 / 24)
        self.assertLessEqual(abs(sum(seen["shot_s"][:2]) - 3.85), 0.3)
        self.assertEqual(seen["shot_s"][2], 3.0)
        self.assertEqual(seen["bookends"]["beat_s"], 0.6)
        self.assertNotIn("beat_s", bookends)  # the caller's dict untouched

    def test_a_long_clip_cut_at_15_s_is_never_stretched_past_it(self):
        # Codex 2026-12-05: a 60 s clip cut to 15 s (SHOT_CLIP_MAX_S); the only beat in reach, 15.15, must not lengthen it past 15 s
        with mock.patch.multiple(pipeline, music_beat_grid=mock.Mock(return_value=(0.5, 0.15, 60.0)),
                                 _scene_seconds=mock.Mock(return_value=3.0), _picture_seconds=mock.Mock(return_value=60.0)):
            shot_s, _ = pipeline._beat_sync([15.0, 3.0], "/tmp/m.mp3", ["v0", "v1"], [["a.mp4"], ["b.png"]], None)
        self.assertLessEqual(shot_s[0], pipeline.SHOT_CLIP_MAX_S)

    def test_shifts_that_add_up_still_find_their_beat(self):
        # Codex 2026-12-05 r2: each cut moves 0.25 s later (1.75 s shots, a beat every 2 s), so the third cut sits at
        # 5.75 s and its beat at 6.0 -- past the timeline's own 5.35 s plus one snap; the grid must reach that far
        with mock.patch.multiple(pipeline, music_beat_grid=mock.Mock(return_value=(2.0, 0.0, 600.0)),
                                 _scene_seconds=mock.Mock(return_value=1.0)), mock.patch.object(pipeline.config, "FPS", 24):
            shot_s, _ = pipeline._beat_sync([1.75, 1.75, 1.75, 0.1], "/tmp/m.mp3", ["v"] * 4, [["a.png"]] * 4, None)
        self.assertEqual(shot_s, [2.0, 2.0, 2.0, 0.1])

    def test_no_steady_beat_changes_nothing(self):
        seen, bookends = self.run_render(True, grid=None)
        self.assertEqual(seen["shot_s"], [2.0, 2.0, 3.0])
        self.assertIs(seen["bookends"], bookends)


@unittest.skipUnless(shutil.which("ffmpeg"), "ffmpeg not installed (runs in the video-service container)")
class BeatGrid(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()

    def tearDown(self):
        shutil.rmtree(self.dir, ignore_errors=True)

    def test_known_tempo_and_first_beat(self):
        for bpm, first in ((100.0, 0.25), (128.0, 0.1), (75.0, 0.6)):
            path = f"{self.dir}/m{bpm:g}.m4a"
            _click_track(path, bpm, first)
            period, got_first, length = pipeline.music_beat_grid(path)
            self.assertAlmostEqual(period, 60 / bpm, delta=0.002, msg=bpm)
            self.assertLessEqual(min(abs(got_first - first), period - abs(got_first - first)), 0.03, msg=bpm)
            self.assertAlmostEqual(length, 30.0, delta=0.1)
            # 30 s on: still on the beat (no drift from a period off by a little)
            late = first + int((28 - first) * bpm / 60) * 60 / bpm
            beats = pipeline.beat_times((period, got_first, length), 29.0)
            self.assertLessEqual(min(abs(b - late) for b in beats), 0.05, msg=bpm)

    def test_a_bed_without_a_beat_moves_nothing(self):
        for i, src in enumerate(("anoisesrc=c=pink:a=0.3:d=20", "anoisesrc=c=white:a=0.3:d=20:seed=3", "sine=f=220:d=20")):
            path = f"{self.dir}/pad{i}.m4a"
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", src, "-c:a", "aac", path], check=True)
            self.assertIsNone(pipeline.music_beat_grid(path), src)

    def test_a_beat_under_noise_is_still_found(self):
        path = f"{self.dir}/mixed.m4a"
        _click_track(f"{self.dir}/c.m4a", 100.0, 0.25)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", f"{self.dir}/c.m4a", "-f", "lavfi", "-i", "anoisesrc=c=pink:a=0.1:d=30",
                        "-filter_complex", "amix=inputs=2:normalize=0", "-c:a", "aac", path], check=True)
        self.assertAlmostEqual(pipeline.music_beat_grid(path)[0], 0.6, delta=0.005)


if __name__ == "__main__":
    unittest.main()
