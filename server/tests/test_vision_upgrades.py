"""Tests for colour-cast correction, garment embeddings in the response, and the evaluation metrics (no models)."""

import base64
import unittest

import numpy as np

from eval.run import boundary_f
from styleme_server import imaging
from styleme_server.pipeline import Garment
from styleme_server.server import garment_json

NAVY = np.array([25, 35, 90], np.float32)


def scene(background=(150, 150, 150), garment=NAVY, cast=(1.0, 1.0, 1.0)):
    """A garment on a backdrop, photographed under light with the given per-channel cast (in linear light)."""
    rgb = np.empty((200, 200, 3), np.float32)
    rgb[:] = background
    rgb[50:150, 60:140] = garment
    lin = (rgb / 255.0) ** 2.2 * np.asarray(cast, np.float32)
    shot = (np.clip(lin, 0, 1) ** (1 / 2.2) * 255).round().astype(np.uint8)
    foreground = np.zeros((200, 200), np.float32)
    foreground[50:150, 60:140] = 1
    return shot, foreground


class WhiteBalanceTest(unittest.TestCase):
    def test_warm_light_cast_is_removed_from_the_garment_colour(self):
        shot, fg = scene(cast=(1.18, 1.0, 0.82))  # warm bulb: navy looks purple-grey
        gains = imaging.white_balance_gains(shot, fg)
        self.assertIsNotNone(gains)
        fixed = imaging.apply_white_balance(shot, gains)[100, 100].astype(np.float32)
        before = np.abs(shot[100, 100].astype(np.float32) - NAVY).max()
        after = np.abs(fixed - NAVY).max()
        self.assertLess(after, before * 0.5)
        self.assertLess(after, 8)

    def test_neutral_light_changes_nothing(self):
        shot, fg = scene()
        self.assertIsNone(imaging.white_balance_gains(shot, fg))
        self.assertIs(imaging.apply_white_balance(shot, None), shot)

    def test_coloured_wall_is_not_mistaken_for_a_cast(self):
        # A saturated blue backdrop under neutral light: no correction (it would turn the navy garment brown).
        shot, fg = scene(background=(40, 80, 200))
        self.assertIsNone(imaging.white_balance_gains(shot, fg))

    def test_gains_are_capped(self):
        shot, fg = scene(cast=(1.5, 1.0, 0.75))  # strong light: never trust more than -20 % / +25 %
        gains = imaging.white_balance_gains(shot, fg)
        self.assertIsNotNone(gains)
        self.assertEqual((gains[0], gains[2]), (0.8, 1.25))

    def test_extreme_cast_is_left_alone(self):
        # So tinted that the backdrop no longer looks neutral: indistinguishable from a coloured wall, so no guess.
        shot, fg = scene(cast=(2.0, 1.0, 0.4))
        self.assertIsNone(imaging.white_balance_gains(shot, fg))

    def test_too_little_background_gives_no_estimate(self):
        shot = np.full((100, 100, 3), (200, 150, 100), np.uint8)
        self.assertIsNone(imaging.white_balance_gains(shot, np.ones((100, 100), np.float32)))

    def test_colour_sample_applies_gains_but_keeps_alpha(self):
        rgba = np.dstack([np.full((10, 10, 3), (120, 100, 80), np.uint8), np.full((10, 10), 200, np.uint8)])
        w, h, raw = imaging.color_sample(rgba, size=10, gains=(0.9, 1.0, 1.2))
        px = np.frombuffer(raw, np.uint8).reshape(h, w, 4)[5, 5]
        self.assertLess(px[0], 120)
        self.assertGreater(px[2], 80)
        self.assertEqual(px[3], 200)


class EmbeddingInResponseTest(unittest.TestCase):
    def garment(self, embedding):
        rgba = np.zeros((40, 30, 4), np.uint8)
        rgba[5:35, 5:25] = (30, 40, 90, 255)
        return Garment(kind="item", rgba=rgba, preview=imaging.compose_preview(rgba), embedding=embedding)

    def test_embedding_is_sent_as_float16_with_its_model(self):
        vec = np.random.default_rng(1).normal(size=768).astype(np.float32)
        vec /= np.linalg.norm(vec)
        out = garment_json(self.garment(vec), "fashion-siglip")
        self.assertEqual(out["embedding"]["model"], "fashion-siglip")
        self.assertEqual(out["embedding"]["dims"], 768)
        back = np.frombuffer(base64.b64decode(out["embedding"]["f16"]), np.float16).astype(np.float32)
        self.assertGreater(float(back @ vec), 0.9999)  # float16 loses nothing that matters for similarity

    def test_no_embedding_without_a_model(self):
        self.assertNotIn("embedding", garment_json(self.garment(None), "fashion-siglip"))
        self.assertNotIn("embedding", garment_json(self.garment(np.ones(4, np.float32)), None))


class EvalMetricsTest(unittest.TestCase):
    def test_boundary_f_rewards_accurate_edges(self):
        truth = np.zeros((100, 100), bool)
        truth[20:80, 20:80] = True
        shifted = np.zeros_like(truth)
        shifted[28:88, 28:88] = True  # same size, edges 8 px off
        self.assertAlmostEqual(boundary_f(truth, truth), 1.0)
        self.assertLess(boundary_f(shifted, truth), 0.5)
        near = np.zeros_like(truth)
        near[21:81, 21:81] = True  # 1 px off: within tolerance
        self.assertGreater(boundary_f(near, truth), 0.95)


if __name__ == "__main__":
    unittest.main()
