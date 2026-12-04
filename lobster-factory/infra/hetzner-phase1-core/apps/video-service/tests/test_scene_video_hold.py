"""A shot's video clip shorter than its voice holds its last frame -- no loop back to its first frame, no dip to black.

2026-11-30 快速輸出 of 「實測｜深夜的塔羅牌」: a 4.10 s clip under ~4.2 s of voice looped (-stream_loop) back to its own
first frame, and every scene faded to black at both ends, which read as a flicker at each join.
Needs ffmpeg (the service image has it); skipped without it.
"""
import pathlib
import shutil
import subprocess
import sys
import tempfile
import unittest

SERVICE_DIR = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVICE_DIR))

import pipeline  # noqa: E402


def _mean_luma(path: str, at: float) -> float:
    out = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{at:.3f}", "-i", path, "-frames:v", "1", "-vf", "scale=8:8,format=gray",
                          "-f", "rawvideo", "-"], capture_output=True, check=True).stdout
    return sum(out) / len(out)


@unittest.skipUnless(shutil.which("ffmpeg"), "ffmpeg not installed")
class SceneVideoHoldTests(unittest.TestCase):
    def test_short_clip_holds_last_frame_without_black(self):
        with tempfile.TemporaryDirectory() as d:
            clip, voice, out = f"{d}/clip.mp4", f"{d}/voice.m4a", f"{d}/scene.mp4"
            # 1 s clip: black for its first half, white for its second half (a loop would show black again after 1 s)
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=black:s=320x180:r=24:d=0.5",
                            "-f", "lavfi", "-i", "color=white:s=320x180:r=24:d=0.5", "-filter_complex", "[0][1]concat=n=2:v=1[v]",
                            "-map", "[v]", "-c:v", "libx264", "-pix_fmt", "yuv420p", clip], check=True)
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "sine=f=440:d=2", "-c:a", "aac", voice], check=True)
            old = pipeline.config.TEMP_DIR
            pipeline.config.TEMP_DIR = pathlib.Path(d)
            try:
                pipeline._render_scene_ffmpeg(clip, "測試", voice, 2.5, out, 320, 180, 24, burn_captions=False)
            finally:
                pipeline.config.TEMP_DIR = old
            self.assertGreater(_mean_luma(out, 0.75), 200, "the clip's own second half")
            for t in (1.25, 1.8, 2.4):  # past the clip: its last frame (white), never its first (black) nor a fade
                self.assertGreater(_mean_luma(out, t), 200, f"at {t}s the scene is not the clip's held last frame")

    def test_clip_a_little_short_is_slowed_not_frozen(self):
        # 2026-11-30 審片: holding a 4.1 s clip's last frame under 4.5 s of voice made a 0.5 s still -> 技術檢查「畫面凍結」.
        # A clip up to 1.25x shorter than its voice is slowed instead: no still of 0.5 s (the review's freezedetect).
        with tempfile.TemporaryDirectory() as d:
            clip, voice, out = f"{d}/clip.mp4", f"{d}/voice.m4a", f"{d}/scene.mp4"
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=320x180:r=24:d=2",
                            "-c:v", "libx264", "-pix_fmt", "yuv420p", clip], check=True)
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "sine=f=440:d=2.5", "-c:a", "aac", voice], check=True)
            old = pipeline.config.TEMP_DIR
            pipeline.config.TEMP_DIR = pathlib.Path(d)
            try:
                pipeline._render_scene_ffmpeg(clip, "測試", voice, 2.5, out, 320, 180, 24, burn_captions=False)
            finally:
                pipeline.config.TEMP_DIR = old
            log = subprocess.run(["ffmpeg", "-v", "info", "-i", out, "-vf", "freezedetect=n=-60dB:d=0.5", "-an", "-f", "null", "-"],
                                 capture_output=True).stderr.decode("utf-8", "ignore")
            self.assertNotIn("freeze_start", log, "a 2 s clip under 2.5 s of voice still freezes")

    def test_transition_joins_the_shots_without_moving_the_narration(self):
        # operator 2026-11-30: 轉場就是片子之間 -- the chosen transition joins shot to shot, not only 片頭／片尾
        from unittest import mock
        with tempfile.TemporaryDirectory() as d:
            black, white, voice = f"{d}/b.mp4", f"{d}/w.mp4", f"{d}/v.m4a"
            for path, color in ((black, "black"), (white, "white")):
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"color={color}:s=320x180:r=24:d=2.5",
                                "-c:v", "libx264", "-pix_fmt", "yuv420p", path], check=True)
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "sine=f=440:d=2", "-c:a", "aac", voice], check=True)
            used = []
            real = pipeline._run_ffmpeg
            def spy(cmd, *a, **k):
                used.append(" ".join(cmd))
                return real(cmd, *a, **k)
            with mock.patch.object(pipeline.config, "TEMP_DIR", pathlib.Path(d)), \
                    mock.patch.object(pipeline, "_audio_duration", return_value=2.5), \
                    mock.patch.object(pipeline, "_run_ffmpeg", spy):
                out = pipeline.compose_base_video([{"narration": "一"}, {"narration": "二"}], [black, white], [voice, voice], "x",
                                                  320, 180, 24, burn_captions=False,
                                                  bookends=pipeline.resolve_bookends({"intro": None, "outro": None,
                                                                                      "transition": "crossfade", "transition_s": 0.5}))
            self.assertTrue(any("xfade=transition=fade:" in c for c in used), "no xfade between the shots")
            got = {s["codec_type"]: float(s.get("duration") or 0) for s in pipeline._probe_streams(out)}
            self.assertAlmostEqual(got["video"], 5.0, delta=0.15)
            self.assertAlmostEqual(got["audio"], 5.0, delta=0.15)
            self.assertLess(_mean_luma(out, 2.2), 30, "shot 1 before its join")
            self.assertTrue(30 < _mean_luma(out, 2.75) < 225, "no blend inside the transition")
            self.assertGreater(_mean_luma(out, 3.4), 225, "shot 2 after the transition")

    def test_clip_longer_than_its_voice_plays_to_its_end(self):
        # operator 2026-12-03 (DISPATCH 批 8): a 6 s clip under 3 s of voice was cut to 3 s. The shot is the longer of the
        # two: the voice ends, the picture plays on to the clip's last frame; captions and the next shot follow.
        from unittest import mock
        with tempfile.TemporaryDirectory() as d:
            clip, still, voice = f"{d}/clip.mp4", f"{d}/still.png", f"{d}/v.m4a"
            # 6 s clip: black for 4.5 s, then white (its end) -- a 3 s cut never shows white
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=black:s=320x180:r=24:d=4.5",
                            "-f", "lavfi", "-i", "color=white:s=320x180:r=24:d=1.5", "-filter_complex", "[0][1]concat=n=2:v=1[v]",
                            "-map", "[v]", "-c:v", "libx264", "-pix_fmt", "yuv420p", clip], check=True)
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=gray:s=320x180", "-frames:v", "1", still], check=True)
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "sine=f=440:d=2.5", "-c:a", "aac", voice], check=True)
            with mock.patch.object(pipeline.config, "TEMP_DIR", pathlib.Path(d)), \
                    mock.patch.object(pipeline, "_audio_duration", return_value=3.0):
                lengths = [pipeline._shot_seconds(voice, [clip], 24, "longer"), pipeline._shot_seconds(voice, [still], 24, "longer")]
                self.assertAlmostEqual(lengths[0], 6.0, delta=0.05, msg="clip longer than voice: the clip's length")
                self.assertAlmostEqual(lengths[1], 3.0, delta=0.05, msg="a still keeps the voice's length (as before)")
                # without the option (every other caller: article videos with long stock clips) the voice sets it, as before
                self.assertAlmostEqual(pipeline._shot_seconds(voice, [clip], 24), 3.0, delta=0.05)
                # a clip whose sound runs past its picture (6 s picture, 10 s sound): the picture sets it (Codex 2026-12-03)
                loud = f"{d}/loud.mp4"
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", clip, "-f", "lavfi", "-i", "sine=f=440:d=10", "-map", "0:v",
                                "-map", "1:a", "-c:v", "copy", "-c:a", "aac", loud], check=True)
                self.assertAlmostEqual(pipeline._shot_seconds(voice, [loud], 24, "longer"), 6.0, delta=0.05, msg="picture, not sound")
                with mock.patch.object(pipeline, "SHOT_CLIP_MAX_S", 4.0):
                    self.assertAlmostEqual(pipeline._shot_seconds(voice, [clip], 24, "longer"), 4.0, delta=0.05, msg="capped")
                out = pipeline.compose_base_video([{"narration": "一"}, {"narration": "二"}], [clip, still], [voice, voice], "x",
                                                  320, 180, 24, burn_captions=False, shot_seconds=lengths,
                                                  bookends=pipeline.resolve_bookends({"intro": None, "outro": None,
                                                                                      "transition": "crossfade", "transition_s": 0.5}))
                sink = {}
                pipeline._caption_result(sink, [[{"startMs": 0, "endMs": 2000, "text": "a"}]] * 2, [voice, voice], "", 0.0,
                                         lead_s=0.0, shot_seconds=lengths)
            got = {s["codec_type"]: float(s.get("duration") or 0) for s in pipeline._probe_streams(out)}
            self.assertAlmostEqual(got["video"], 9.0, delta=0.15, msg="6 s + 3 s")
            self.assertAlmostEqual(got["audio"], 9.0, delta=0.15)
            self.assertGreater(_mean_luma(out, 5.4), 200, "the clip's end (white) is shown, not cut at the voice")
            self.assertEqual(sink["cues"][1]["startMs"], 6000, "the next shot's caption starts after the whole clip")


if __name__ == "__main__":
    unittest.main()
