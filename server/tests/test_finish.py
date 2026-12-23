"""Tests for the product-photo finish and on-model framing (no ML models needed)."""

import unittest

import cv2
import numpy as np

from styleme_server import imaging
from styleme_server.pipeline import Pipeline
from tests.test_imaging import tee_mask


def wrinkled_tee(size=400, base=(150, 40, 45), seed=0):
    """A red tee with soft diagonal creases, a printed white stripe, lint specks and a side-to-side light falloff."""
    rng = np.random.default_rng(seed)
    mask = tee_mask(size).astype(np.float32)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    creases = 14 * np.sin((xx + yy) / 9.0)  # low-contrast shading
    falloff = (xx / size - 0.5) * 30  # one side darker
    rgb = np.empty((size, size, 3), np.float32)
    for c in range(3):
        rgb[..., c] = base[c] + creases + falloff
    rgb[200:215, 120:280] = (245, 245, 245)  # print: must stay sharp
    for y, x in rng.integers(130, 340, (60, 2)):  # lint
        rgb[y, x] = (235, 230, 230)
    return np.clip(rgb, 0, 255).astype(np.uint8), mask


class StudioFinishTest(unittest.TestCase):
    def test_creases_lint_and_uneven_light_are_reduced(self):
        rgb, mask = wrinkled_tee()
        out = imaging.studio_finish(rgb, mask)
        body = np.zeros_like(mask, bool)
        body[240:340, 130:270] = True  # plain fabric, away from print and edges
        L_in = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB)[..., 0].astype(np.float32)
        L_out = cv2.cvtColor(out, cv2.COLOR_RGB2LAB)[..., 0].astype(np.float32)
        self.assertLess(L_out[body].std(), L_in[body].std() * 0.6)

    def test_print_edges_stay_sharp_and_hue_is_kept(self):
        rgb, mask = wrinkled_tee()
        out = imaging.studio_finish(rgb, mask)
        self.assertGreater(int(out[207, 200].min()), 210)  # print still white
        self.assertGreater(int(out[207, 200, 1]) - int(out[225, 200, 1]), 150)  # and still contrasts with fabric
        self.assertLess(int(out[225, 200, 1]), 90)  # fabric just below it still red, not smeared
        hue = lambda px: cv2.cvtColor(np.uint8([[px]]), cv2.COLOR_RGB2HSV)[0, 0, 0]  # noqa: E731
        self.assertLessEqual(abs(int(hue(out[300, 200])) - int(hue(rgb[300, 200]))), 4)

    def test_lint_speck_is_removed(self):
        rgb = np.full((300, 300, 3), (30, 30, 35), np.uint8)
        rgb[150, 150] = (220, 220, 220)
        out = imaging.studio_finish(rgb, np.ones((300, 300), np.float32))
        self.assertLess(int(out[150, 150].max()), 90)

    def test_faded_black_gets_deeper(self):
        rgb = np.full((200, 200, 3), (55, 55, 58), np.uint8)
        out = imaging.studio_finish(rgb, np.ones((200, 200), np.float32))
        self.assertLess(out.mean(), rgb.mean() - 3)

    def test_strong_irons_harder_but_keeps_print_and_hue(self):
        rgb, mask = wrinkled_tee()
        body = np.zeros_like(mask, bool)
        body[240:340, 130:270] = True
        lum = lambda im: cv2.cvtColor(im, cv2.COLOR_RGB2LAB)[..., 0].astype(np.float32)  # noqa: E731
        std = imaging.studio_finish(rgb, mask)
        strong = imaging.studio_finish(rgb, mask, level="strong")
        self.assertLess(lum(strong)[body].std(), lum(std)[body].std())
        self.assertGreater(int(strong[207, 200].min()), 200)  # print still white
        self.assertGreater(int(strong[207, 200, 1]) - int(strong[225, 200, 1]), 140)
        hue = lambda px: cv2.cvtColor(np.uint8([[px]]), cv2.COLOR_RGB2HSV)[0, 0, 0]  # noqa: E731
        self.assertLessEqual(abs(int(hue(strong[300, 200])) - int(hue(rgb[300, 200]))), 5)

    def test_strong_outline_is_smoother(self):
        mask = tee_mask().astype(np.float32)
        rng = np.random.default_rng(4)
        jagged = mask.copy()
        edge = cv2.morphologyEx(mask, cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)) > 0
        ys, xs = np.nonzero(edge)
        for y, x in zip(*[a[rng.choice(len(ys), 400, replace=False)] for a in (ys, xs)]):
            jagged[max(0, y - 2) : y + 3, max(0, x - 2) : x + 3] = rng.integers(0, 2)
        perimeter = lambda a: cv2.arcLength(  # noqa: E731
            max(cv2.findContours((a > 0.5).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], key=len), True
        )
        self.assertLess(perimeter(imaging.smooth_silhouette(jagged, "strong")), perimeter(imaging.smooth_silhouette(jagged)))

    def test_zero_strength_is_identity(self):
        rgb, mask = wrinkled_tee()
        self.assertTrue(np.array_equal(imaging.studio_finish(rgb, mask, 0), rgb))

    def test_silhouette_loses_fuzz_but_keeps_shape(self):
        mask = tee_mask().astype(np.float32)
        fuzzy = mask.copy()
        rng = np.random.default_rng(2)
        edge = cv2.morphologyEx(mask, cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)) > 0
        ys, xs = np.nonzero(edge)
        pick = rng.choice(len(ys), 300, replace=False)
        for y, x in zip(ys[pick], xs[pick]):  # stray fibres sticking out of the outline
            fuzzy[y : y + 1, x : min(399, x + 4)] = 1
        smooth = imaging.smooth_silhouette(fuzzy)
        iou = np.logical_and(smooth > 0.5, mask > 0).sum() / np.logical_or(smooth > 0.5, mask > 0).sum()
        self.assertGreater(iou, 0.97)
        fibres = (fuzzy > 0) & ~(cv2.dilate(mask, np.ones((3, 3), np.uint8)) > 0)
        self.assertLess((smooth[fibres] > 0.5).mean(), 0.2)


class FramingTest(unittest.TestCase):
    def test_window_has_preview_aspect_and_contains_box(self):
        x0, y0, x1, y1 = imaging.frame_window((100, 200, 300, 350), (1000, 800), pad=0.1)
        self.assertAlmostEqual((x1 - x0) / (y1 - y0), 0.8, places=2)
        self.assertTrue(x0 <= 100 and y0 <= 200 and x1 >= 300 and y1 >= 350)

    def test_window_outside_photo_is_transparent(self):
        rgba = np.full((100, 100, 4), 255, np.uint8)
        cut = imaging.cut_window(rgba, (-20, -10, 80, 115))
        self.assertEqual(cut.shape[:2], (125, 100))
        self.assertEqual(cut[0, 0, 3], 0)
        self.assertEqual(cut[50, 50, 3], 255)

    def test_framed_preview_fills_canvas(self):
        rgba = np.zeros((500, 400, 4), np.uint8)
        rgba[:, :, :3] = (10, 20, 30)
        rgba[:, :, 3] = 255
        out = imaging.compose_framed(rgba)
        self.assertEqual(out.shape, (1280, 1024, 3))
        self.assertEqual(tuple(out[2, 2]), (10, 20, 30))  # edge to edge, no padding


class FakeParser:
    """Labels a 'person': face (11) at the top, upper clothes (4) on the torso, pants (6) below."""

    def probabilities(self, rgb):
        h, w = rgb.shape[:2]
        probs = np.zeros((18, h, w), np.float32)
        probs[0] = 1
        def put(label, y0, y1, x0, x1):  # noqa: E306
            probs[:, y0:y1, x0:x1] = 0
            probs[label, y0:y1, x0:x1] = 1
        put(11, 20, 80, 160, 240)
        put(4, 80, 230, 120, 280)
        put(6, 230, 380, 140, 260)
        return probs


class FakeSegmenter:
    def probability(self, rgb):
        m = np.zeros(rgb.shape[:2], np.float32)
        m[20:380, 120:280] = 1
        return m


class FakeTagger:
    def __init__(self):
        self.seen = []

    def embed_image(self, rgb):
        self.seen.append(rgb)
        return np.zeros(4)

    def score(self, emb, attribute, top=1, allowed=None):
        return []


class WornPipelineTest(unittest.TestCase):
    def test_worn_garments_show_the_wearer_but_sample_only_the_garment(self):
        rgb = np.full((400, 400, 3), 240, np.uint8)
        rgb[20:80, 160:240] = (200, 160, 130)  # face
        rgb[80:230, 120:280] = (20, 20, 25)  # black jacket
        rgb[230:380, 140:260] = (40, 60, 140)  # blue jeans
        tagger = FakeTagger()
        result = Pipeline(tagger, FakeParser(), {"fast": FakeSegmenter()}).process(rgb, quality="fast")
        self.assertEqual(result.mode, "worn")
        top = next(g for g in result.garments if g.kind == "top")
        self.assertEqual(top.steps["view"], "on_model")
        self.assertAlmostEqual(top.rgba.shape[1] / top.rgba.shape[0], 0.8, places=2)
        # The frame shows more than the jacket (some of the wearer's jeans/face), the cut-out only the jacket.
        self.assertGreater((top.rgba[..., 3] > 128).sum(), (top.cutout[..., 3] > 128).sum())
        solid = top.garment_rgba[top.garment_rgba[..., 3] > 250][:, :3]
        self.assertLess(solid.mean(), 40)  # colour sample is the black jacket, not the jeans
        self.assertEqual(top.preview.shape, (1280, 1024, 3))


if __name__ == "__main__":
    unittest.main()
