"""Card H1: the pre-release review names the shot for tested failure types (opening border / setup-sheet cut, caption
outside the frame) and holds a mastered film to -14 LUFS +-1; a film the renderer did not master keeps the old range.
The ffmpeg cases need ffmpeg/ffprobe + fonts (the service image has them)."""
import os
import pathlib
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
from quality import evaluate_signal_quality  # noqa: E402

PROBE = {"streams": [{"codec_type": "video"}, {"codec_type": "audio"}], "format": {"duration": "10"}}


def _rules(report: dict) -> dict:
    return {f["ruleId"]: f for f in report["findings"]}


class Rules(unittest.TestCase):
    def test_opening_defects_name_the_shot(self):
        report = evaluate_signal_quality(PROBE, {"integratedLufs": -14, "shotOpenings": [
            {"shot": 1, "openingBorder": 0.0, "laterBorder": 0.0, "openingCutAt": None},
            {"shot": 2, "openingBorder": 0.9, "laterBorder": 0.0, "openingCutAt": 4.6},
            {"shot": 3, "openingBorder": 1.0, "laterBorder": 1.0, "openingCutAt": None}]})  # letterboxed throughout
        found = _rules(report)
        self.assertEqual(report["status"], "failed")
        self.assertEqual(set(found), {"picture.opening_border", "picture.opening_cut"})
        self.assertEqual(found["picture.opening_border"]["evidence"]["shot"], 2)
        self.assertIn("第 2 鏡", found["picture.opening_cut"]["message"])

    def test_caption_outside_names_shot_or_line(self):
        found = _rules(evaluate_signal_quality(PROBE, {"integratedLufs": -14, "captionsOutside": [{"index": 4, "shot": 3}]}))
        self.assertIn("第 3 鏡", found["caption.outside_frame"]["message"])
        found = _rules(evaluate_signal_quality(PROBE, {"integratedLufs": -14, "captionsOutside": [{"index": 4, "shot": None}]}))
        self.assertIn("第 5 句", found["caption.outside_frame"]["message"])

    def test_loudness_target_only_on_a_mastered_film(self):
        self.assertEqual(evaluate_signal_quality(PROBE, {"integratedLufs": -14.8, "loudnessTarget": -14})["status"], "passed")
        self.assertIn("audio.loudness_target", _rules(evaluate_signal_quality(PROBE, {"integratedLufs": -16.2, "loudnessTarget": -14})))
        self.assertEqual(evaluate_signal_quality(PROBE, {"integratedLufs": -20})["status"], "passed", "unmastered: old -30..-6 range")


class Tag(unittest.TestCase):
    def test_fields_round_trip_and_old_tags_still_read(self):
        probe = lambda c: {"format": {"tags": {"comment": c}}}
        new = probe("awarewave:stills=0.000-2.000|shots=2.000-5.500;5.500-9.000|lufs=-14")
        self.assertEqual(pipeline.still_windows(new), [(0.0, 2.0)])
        self.assertEqual(pipeline.shot_windows(new), [(2.0, 5.5), (5.5, 9.0)])
        self.assertEqual(pipeline.loudness_target(new), -14.0)
        old = probe("awarewave:stills=0.000-2.000")
        self.assertEqual((pipeline.still_windows(old), pipeline.shot_windows(old), pipeline.loudness_target(old)), ([(0.0, 2.0)], [], None))
        self.assertEqual(pipeline.still_windows(probe("awarewave:stills=|shots=0.000-3.000")), [])

    def test_clean_spans_leave_out_transition_blends(self):
        b = {"intro": {"duration": 2.0}, "outro": {"duration": 2.0}, "transition": "fade", "transition_s": 0.5}
        # main starts at 1.5 (intro 2 - 0.5); shot 1 blends with the intro to 2.0, shot 2 with shot 1, shot 2 into the outro
        self.assertEqual(pipeline.clean_shot_spans([3.0, 4.0], 1.5, b), [(2.0, 4.5), (5.0, 8.0)])
        self.assertEqual(pipeline.clean_shot_spans([3.0, 4.0], 3.0, None), [(3.0, 6.0), (6.0, 10.0)])
        # card D2 mixed cuts: hard / dissolve / black dip (3 s clamped to half the shortest shot = 1.5) + fade bookends
        mixed = dict(b, cuts=[{"transition": "none", "transition_s": 0.5}, {"transition": "fade", "transition_s": 1.0},
                              {"transition": "fadeblack", "transition_s": 3.0}])
        self.assertEqual(pipeline.cut_joins(mixed, [3.0, 4.0, 3.0, 5.0]), [(None, 0.0), ("fade", 1.0), ("fadeblack", 1.5)])
        self.assertEqual(pipeline.clean_shot_spans([3.0, 4.0, 3.0, 5.0], 1.5, mixed),
                         [(2.0, 4.5), (4.5, 8.5), (9.5, 11.5), (13.0, 16.0)])
        # bookends without a transition join by a plain cut: only the cuts blend
        plain = dict(mixed, transition="none")
        self.assertEqual(pipeline.clean_shot_spans([3.0, 4.0, 3.0, 5.0], 2.0, plain)[0], (2.0, 5.0))


@unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe") and pipeline._font_path(), "needs ffmpeg + fonts")
class RealRender(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.temp = mock.patch.object(pipeline.config, "TEMP_DIR", pathlib.Path(self.dir))
        self.temp.start()
        self.fmt, (self.w, self.h) = next(iter(pipeline.config.FORMATS.items()))

    def tearDown(self):
        self.temp.stop()
        shutil.rmtree(self.dir, ignore_errors=True)

    def film(self, name: str, shot2: str, volume_db: float) -> str:
        """shot 1 = 3 s moving test picture; shot 2 = 3.5 s given by shot2; a tone at volume_db, mastered like a render."""
        w, h, out = self.w, self.h, f"{self.dir}/{name}.mp4"
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", f"testsrc2=size={w}x{h}:rate=24:duration=3",
                        "-f", "lavfi", "-i", f"mandelbrot=size={w}x{h}:rate=24", "-f", "lavfi", "-i", "sine=frequency=330:duration=6.5",
                        "-filter_complex", f"[1:v]trim=duration=3.5,setpts=PTS-STARTPTS,{shot2}[s2];[0:v][s2]concat=n=2:v=1[v];"
                        f"[2:a]volume={volume_db}dB[a]", "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-pix_fmt", "yuv420p",
                        "-c:a", "aac", out], check=True, capture_output=True)
        return pipeline.master_audio(out, pipeline.clean_shot_spans([3.0, 3.5], 0.0, None))

    def test_setup_sheet_opening_is_named_and_the_master_hits_minus_14(self):
        # W8 type: shot 2's first 1.5 s are a letterboxed still (the sheet), then the scene fills the frame
        q, on = self.h // 4, ":t=fill:enable='lt(t,1.5)'"
        sheet = (f"drawbox=x=0:y={q}:w=iw:h={2 * q}:color=white{on},drawbox=x=0:y=0:w=iw:h={q}:color=black{on},"
                 f"drawbox=x=0:y={3 * q}:w=iw:h=ih-{3 * q}:color=black{on}")
        item = server._build_output_meta({self.fmt: self.film("sheet", sheet, -30)})[self.fmt]
        found = _rules(item["signal_qa"])
        self.assertEqual(found["picture.opening_border"]["evidence"]["shot"], 2)
        self.assertEqual(found["picture.opening_cut"]["evidence"]["shot"], 2)
        self.assertNotIn("audio.loudness_target", found, "a -30 dB tone is mastered to -14 +-1")
        self.assertEqual(item["signal_qa"]["measurements"]["loudnessTarget"], -14.0)

    def test_a_clean_film_passes(self):
        item = server._build_output_meta({self.fmt: self.film("clean", "null", -6)})[self.fmt]
        self.assertEqual(item["signal_qa"]["status"], "passed", item["signal_qa"]["findings"])

    def test_a_real_render_is_mastered_and_tagged_and_passes_the_new_checks(self):
        run = lambda *a: subprocess.run(["ffmpeg", "-y", "-v", "error", *a], check=True, capture_output=True)
        voice, photo, intro = f"{self.dir}/v.wav", f"{self.dir}/p.png", f"{self.dir}/intro.mp4"
        run("-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-af", "volume=-24dB", voice)
        run("-f", "lavfi", "-i", "testsrc2=size=640x360", "-frames:v", "1", photo)
        run("-f", "lavfi", "-i", "testsrc2=size=640x360:rate=30", "-f", "lavfi", "-i", "sine=frequency=220", "-t", "3",
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", intro)

        lines = ["第一句", "第二句", "第三句"]

        def speak(scenes, **kwargs):
            kwargs["cues_out"].extend([[{"startMs": 0, "endMs": 900, "text": t}] for t in lines])
            return [voice] * 3
        clean, captions = {}, {}
        # card D2: a plain cut, then a black dip, with an intro crossfade
        b = {"intro": {"asset": intro}, "outro": None, "transition": "crossfade", "transition_s": 0.5,
             "cuts": [{"transition": "none", "transition_s": 0.5}, {"transition": "fade-black", "transition_s": 0.5}]}
        with mock.patch.object(pipeline, "generate_audio", side_effect=speak), \
                mock.patch.object(pipeline, "_audio_duration", return_value=2.5), \
                mock.patch.object(pipeline.config, "OUTPUT_DIR", pathlib.Path(self.dir)), \
                mock.patch.dict(pipeline.config.FORMATS, {"16x9": (640, 360)}, clear=True):
            outputs, _ = pipeline.render_video_multiformat([{"id": i + 1, "narration": t} for i, t in enumerate(lines)],
                                                           {"16x9": [photo] * 3}, "h1", bookends=b, clean_sink=clean,
                                                           caption_sink=captions)
            item = server._build_output_meta(outputs, pipeline.caption_utils.burn_cues(captions["cues"], pipeline._split_narration))["16x9"]
        probe = server._probe_video(outputs["16x9"])
        # intro 3 s - 0.5 crossfade = main from 2.5; shot 1 clean after the intro blend (3.0), shot 2 right at its plain
        # cut (5.0), shot 3 after the black dip (7.5 + 0.5)
        self.assertEqual(pipeline.shot_windows(probe), [(3.0, 5.0), (5.0, 7.5), (8.0, 10.0)])
        self.assertEqual(pipeline.still_windows(probe), [(0.0, 3.0)])
        qa = item["signal_qa"]
        self.assertEqual(qa["measurements"]["loudnessTarget"], -14.0)
        self.assertLessEqual(abs(qa["measurements"]["integratedLufs"] + 14), 1.0)
        self.assertFalse({"audio.loudness_target", "picture.opening_border", "picture.opening_cut", "caption.outside_frame"}
                         & set(_rules(qa)), qa["findings"])

    def test_caption_geometry_from_the_renderer(self):
        shots = [(0.0, 3.0), (3.0, 6.0)]
        cues = [{"start_ms": 500, "end_ms": 2500, "text": "一句正常的字幕"},
                {"start_ms": 3500, "end_ms": 5500, "text": "字" * 30000}]
        outside = server._captions_outside(cues, (self.w, self.h), shots)
        self.assertEqual([(c["index"], c["shot"]) for c in outside], [(1, 2)])

    def test_a_caption_over_the_lower_half_but_inside_the_frame_is_not_outside(self):
        # Codex 2026-12-05: max_h (lower half) is the layout's aim, not the frame edge.
        st = pipeline._text_box("caption", self.w, self.h)
        n, height = 10, 0
        while height <= st["max_h"]:
            n += 10
            lines, size = pipeline._fit_text("字" * n, st["size"], st["max_w"], st["max_h"])
            height = pipeline._text_height(len(lines), pipeline._font(size), size)
        self.assertLess(height, self.h - st["bottom"] - 2 * st["box"])
        self.assertEqual(server._captions_outside([{"start_ms": 0, "end_ms": 1000, "text": "字" * n}], (self.w, self.h), [(0.0, 3.0)]), [])


if __name__ == "__main__":
    unittest.main()
