"""Card B4 全片色調統一: before the cut every shot is colour-matched to one reference shot (per Y'CbCr plane its mean and
spread, pipeline.color_grades), so cuts don't jump in colour; without color_match the scene graph is exactly the old one.
Clips are made by ffmpeg here (the same pattern under two tints). The ffmpeg cases are skipped without it.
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
from server import _validate_color_match  # noqa: E402

# Shot 2's mean Y', Cb, Cr after matching sits within this many 8-bit codes of shot 1's (its tint was ~25-40 codes off).
TOLERANCE = 3.0


class Validation(unittest.TestCase):
    def test_without_it_the_request_is_the_old_one(self):
        self.assertIsNone(_validate_color_match({}, 3, True))
        self.assertIsNone(_validate_color_match({"color_match": None}, 3, True))
        self.assertEqual(_validate_color_match({"color_match": {"reference": 2}}, 3, True), 2)

    def test_refusals(self):
        for v in ({"reference": 3}, {"reference": -1}, {"reference": True}, {"reference": "0"}, {}, 1, "yes"):
            with self.assertRaisesRegex(ValueError, "color_match.reference"):
                _validate_color_match({"color_match": v}, 3, True)
        with self.assertRaisesRegex(ValueError, "多比例"):
            _validate_color_match({"color_match": {"reference": 0}}, 3, False)  # refused, never dropped

    def test_a_picture_already_on_the_reference_gets_no_filter(self):
        ref = ((120.0, 40.0), (128.0, 10.0), (128.0, 10.0))
        self.assertIsNone(pipeline.color_grade(ref, ref))
        self.assertIn("lutyuv", pipeline.color_grade(((120.0, 40.0), (150.0, 10.0), (128.0, 10.0)), ref))

    def test_a_flat_shot_is_never_blown_up(self):
        g = pipeline.color_grade(((60.0, 2.0), (128.0, 0.5), (128.0, 0.5)), ((120.0, 40.0), (128.0, 10.0), (128.0, 10.0)))
        self.assertIn(f"*{pipeline.COLOR_SPREAD_LIMIT:.4f}+", g)  # Y' spread scaled at most the limit, not 20x
        self.assertIn("*1.0000+", g)  # a plane with no spread (< 1 code) keeps it


class Off(unittest.TestCase):
    def test_off_never_measures_and_passes_no_grade(self):
        seen = {}
        def compose(*a, **k):
            seen.update(k)
            return "/tmp/base.mp4"
        with mock.patch.multiple(pipeline, generate_audio=mock.Mock(return_value=["v0", "v1"]), _shot_seconds=mock.Mock(return_value=2.0),
                                 _caption_result=mock.Mock(), compose_base_video=compose, master_audio=mock.Mock(),
                                 picture_stats=mock.Mock(side_effect=AssertionError("measured with color_match off"))), \
                mock.patch("shutil.move"), mock.patch.object(pipeline.config, "OUTPUT_DIR", pathlib.Path(tempfile.mkdtemp())):
            pipeline.render_video_multiformat([{"narration": "x"}] * 2, {"16x9": ["a.mp4", "b.png"]}, "t")
        self.assertIsNone(seen["grades"])

    def test_a_scene_without_a_grade_has_the_old_graph(self):
        cmds = []
        with mock.patch.object(pipeline, "_run_ffmpeg", lambda cmd, *a: cmds.append(cmd)), \
                mock.patch.object(pipeline, "_media_info", return_value=(2.0, False)), \
                mock.patch.object(pipeline, "_fit_bt709", return_value="FIT"):
            pipeline._render_scene_ffmpeg("a.mp4", "一", "v.m4a", 2.0, "o.mp4", 320, 180, 24, burn_captions=False)
            pipeline._render_scene_ffmpeg("a.png", "一", "v.m4a", 2.0, "o.mp4", 320, 180, 24, burn_captions=False)
        graphs = [c[c.index("-filter_complex") + 1] for c in cmds]
        # the pre-B4 video chain, literally
        self.assertTrue(graphs[0].startswith("[0:v]setpts=1.000000*PTS,FIT,tpad=stop_mode=clone:stop_duration=2.000[bg0];"), graphs[0])
        self.assertIn(f"format=yuv420p,{pipeline._BT709_TAG},fade=t=in", graphs[1])
        for g in graphs:
            self.assertNotIn("lutyuv", g)


def _clip(path: str, tint: str) -> None:
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=320x180:r=24:d=2", "-vf", f"{tint},format=yuv420p",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", path], check=True)


def _mean_yuv(path: str) -> tuple:
    stats = pipeline.picture_stats(path, 320, 180)
    return tuple(m for m, _ in stats)


@unittest.skipUnless(shutil.which("ffmpeg"), "ffmpeg not installed (runs in the video-service container)")
class Match(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.warm, self.cold = f"{self.dir}/warm.mp4", f"{self.dir}/cold.mp4"
        _clip(self.warm, "lutrgb=r='val*1.1':b='val*0.75'")
        _clip(self.cold, "lutrgb=r='val*0.7':g='val*0.85':b='val*1.1'")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "sine=f=440:d=2", "-c:a", "aac", f"{self.dir}/v.m4a"], check=True)

    def tearDown(self):
        shutil.rmtree(self.dir, ignore_errors=True)

    def test_shot_two_lands_on_shot_one(self):
        before = (_mean_yuv(self.warm), _mean_yuv(self.cold))
        apart = [abs(a - b) for a, b in zip(*before)]
        self.assertGreater(min(apart), 10, f"the fixture's two tints are not apart on every plane: {apart}")
        grades = pipeline.color_grades([self.warm, self.cold], 0, 320, 180, [2.0, 2.0])
        self.assertIsNone(grades[0])  # the reference itself is left as it is
        out = f"{self.dir}/scene.mp4"
        with mock.patch.object(pipeline.config, "TEMP_DIR", pathlib.Path(self.dir)):
            pipeline._render_scene_ffmpeg(self.cold, "測試", f"{self.dir}/v.m4a", 2.0, out, 320, 180, 24, burn_captions=False, grade=grades[1])
        after = _mean_yuv(out)
        for plane, got, want in zip("YUV", after, before[0]):
            self.assertLessEqual(abs(got - want), TOLERANCE, f"{plane}: {got:.1f} vs reference {want:.1f} (was {before[1]})")

    def test_only_what_the_shot_shows_is_measured(self):
        # Codex 2026-12-05: a clip cold for its first 2 s and warm for 6 s more, in a 2 s shot, is matched on its cold part
        long = f"{self.dir}/long.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", self.cold, "-i", self.warm, "-i", self.warm, "-i", self.warm,
                        "-filter_complex", "[0:v][1:v][2:v][3:v]concat=n=4:v=1[v]", "-map", "[v]", "-c:v", "libx264", "-pix_fmt", "yuv420p", long], check=True)
        shown = pipeline.picture_stats(long, 320, 180, 2.0)
        for (got, _), (want, _) in zip(shown, pipeline.picture_stats(self.cold, 320, 180)):
            self.assertLessEqual(abs(got - want), 1.0)
        self.assertIn("lutyuv", pipeline.color_grades([self.warm, long], 0, 320, 180, [2.0, 2.0])[1])

    def test_the_reference_can_be_another_shot(self):
        grades = pipeline.color_grades([self.warm, self.cold], 1, 320, 180, [2.0, 2.0])
        self.assertIsNone(grades[1])
        self.assertIn("lutyuv", grades[0])


if __name__ == "__main__":
    unittest.main()
