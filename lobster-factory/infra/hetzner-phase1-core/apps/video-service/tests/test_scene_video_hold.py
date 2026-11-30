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


if __name__ == "__main__":
    unittest.main()
