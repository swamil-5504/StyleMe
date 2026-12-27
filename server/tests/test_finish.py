"""Tests for the product-photo finish and on-model framing (no ML models needed)."""

import unittest

import cv2
import numpy as np

from styleme_server import imaging
from styleme_server import pipeline as pipeline_module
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
    """The background matte. By default it covers the whole person; `box` narrows it (None: it finds nothing)."""

    def __init__(self, box=(20, 380, 120, 280)):
        self.box = box

    def probability(self, rgb):
        m = np.zeros(rgb.shape[:2], np.float32)
        if self.box:
            y0, y1, x0, x1 = self.box
            m[y0:y1, x0:x1] = 1
        return m


class FakeTagger:
    def __init__(self):
        self.seen = []

    def embed_image(self, rgb):
        self.seen.append(rgb)
        return np.zeros(4)

    def score(self, emb, attribute, top=1, allowed=None):
        return []


FACE, JACKET, JEANS = (200, 160, 130), (20, 20, 25), (40, 60, 140)


def worn_photo():
    rgb = np.full((400, 400, 3), 240, np.uint8)
    rgb[20:80, 160:240] = FACE
    rgb[80:230, 120:280] = JACKET
    rgb[230:380, 140:260] = JEANS
    return rgb


def run_worn(segmenter=None):
    pipeline = Pipeline(FakeTagger(), FakeParser(), {"fast": segmenter or FakeSegmenter()})
    result = pipeline.process(worn_photo(), quality="fast")
    return result, {g.kind: g for g in result.garments}


def opaque_share(rgba):
    return float((rgba[..., 3] > 128).mean())


def near(pixels, colour, tol=30):
    return (np.abs(pixels.astype(int) - colour).max(axis=-1) <= tol).mean()


class WornPipelineTest(unittest.TestCase):
    def test_preview_shows_the_wearer_but_master_is_only_the_garment(self):
        result, by_kind = run_worn()
        self.assertEqual(result.mode, "worn")
        top, bottom = by_kind["top"], by_kind["bottom"]
        self.assertEqual(top.steps["view"], "on_model")
        self.assertEqual(top.preview.shape, (1280, 1024, 3))
        # The on-model preview includes the wearer: the jeans below the jacket are in the top's frame.
        self.assertGreater(near(top.preview, JEANS), 0.02)
        # The master (used by outfit boards) is the garment alone: no face, no jeans, mostly opaque.
        for garment, own, others in ((top, JACKET, (FACE, JEANS)), (bottom, JEANS, (FACE, JACKET))):
            solid = garment.rgba[garment.rgba[..., 3] > 128][:, :3]
            self.assertGreater(opaque_share(garment.rgba), 0.7)
            self.assertGreater(near(solid, own), 0.95)
            for other in others:
                self.assertLess(near(solid, other), 0.01)

    def test_matte_that_keeps_only_a_print_still_gives_full_garments(self):
        # The background model kept only a small patch on the jacket (a print or logo), as it can on real photos.
        for segmenter in (FakeSegmenter(box=(140, 170, 180, 220)), FakeSegmenter(box=None)):
            with self.subTest(matte=segmenter.box):
                _, by_kind = run_worn(segmenter)
                self.assertEqual(set(by_kind), {"top", "bottom"})
                for kind in ("top", "bottom"):
                    garment = by_kind[kind]
                    self.assertGreater(opaque_share(garment.rgba), 0.7, kind)  # master not blank
                    # Preview not a blank frame: the garment is visible on it, not just the backdrop.
                    own = JACKET if kind == "top" else JEANS
                    self.assertGreater(near(garment.preview, own), 0.2, kind)

    def test_falls_back_to_product_cutout_when_frame_would_miss_the_garment(self):
        person = np.zeros((400, 400, 4), np.uint8)  # a wearer matte that covers nothing
        alpha = np.zeros((400, 400), np.float32)
        alpha[80:230, 120:280] = 1
        self.assertIsNone(pipeline_module._on_model(person, worn_photo(), alpha, "top", enhance=True))


if __name__ == "__main__":
    unittest.main()
