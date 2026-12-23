"""Unit tests for the deterministic image operations (no ML models needed). Run: python -m unittest -v"""

import io
import unittest

import cv2
import numpy as np
from PIL import Image

from styleme_server import imaging


def tee_mask(size=400) -> np.ndarray:
    """A symmetric T-shirt silhouette."""
    m = np.zeros((size, size), np.uint8)
    pts = np.array([[150, 80], [60, 120], [30, 190], [90, 215], [110, 180], [110, 360], [290, 360], [290, 180],
                    [310, 215], [370, 190], [340, 120], [250, 80], [225, 100], [175, 100]], np.int32)  # fmt: skip
    cv2.fillPoly(m, [pts], 1)
    return m


def rotate(mask: np.ndarray, angle: float) -> np.ndarray:
    h, w = mask.shape
    mat = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1.0)
    return cv2.warpAffine(mask, mat, (w, h), flags=cv2.INTER_NEAREST)


class StraighteningTest(unittest.TestCase):
    def test_upright_garment_is_left_alone(self):
        s = imaging.estimate_straightening(tee_mask().astype(np.float32))
        self.assertFalse(s.applied)
        self.assertEqual(s.angle, 0.0)

    def test_tilted_garment_is_straightened(self):
        s = imaging.estimate_straightening(rotate(tee_mask(), 8).astype(np.float32))
        self.assertTrue(s.applied)
        self.assertAlmostEqual(s.angle, -8, delta=1.5)

    def test_large_tilts_are_not_guessed(self):
        s = imaging.estimate_straightening(rotate(tee_mask(), 40).astype(np.float32))
        self.assertLess(abs(s.angle), 21)

    def test_asymmetric_shapes_are_not_rotated(self):
        m = np.zeros((300, 300), np.uint8)
        m[30:270, 40:100] = 1  # an L shape (e.g. a single boot): no rotation makes it symmetric
        m[210:270, 40:260] = 1
        self.assertFalse(imaging.estimate_straightening(m.astype(np.float32)).applied)


class MaskTest(unittest.TestCase):
    def test_specks_are_removed_but_second_shoe_kept(self):
        m = np.zeros((200, 300), np.uint8)
        m[50:150, 20:120] = 1  # left shoe
        m[55:150, 170:265] = 1  # right shoe
        m[5:8, 5:8] = 1  # speck
        kept = imaging.keep_main_components(m)
        self.assertEqual(kept[6, 6], 0)
        self.assertEqual(kept[100, 200], 1)

    def test_pinholes_fill_but_openings_stay(self):
        m = np.ones((200, 200), np.uint8)
        m[100, 100] = 0  # pinhole
        m[:, :20] = 0  # open area touching the border
        out = imaging.fill_small_holes(m)
        self.assertEqual(out[100, 100], 1)
        self.assertEqual(out[50, 5], 0)

    def test_hanger_hook_is_trimmed(self):
        m = tee_mask()
        m[20:82, 197:203] = 1  # thin hook above the collar
        out = imaging.remove_thin_protrusions(m)
        self.assertEqual(out[40, 200], 0)
        self.assertEqual(out[300, 200], 1)
        self.assertGreater(out.sum(), m.sum() * 0.97)  # garment outline itself is preserved

    def test_refine_alpha_produces_clean_matte(self):
        rgb = np.full((400, 400, 3), 200, np.uint8)
        rgb[tee_mask() > 0] = (30, 40, 70)
        prob = cv2.GaussianBlur(tee_mask().astype(np.float32), (0, 0), 3)
        alpha = imaging.refine_alpha(rgb, prob)
        self.assertEqual(alpha[250, 200], 1.0)
        self.assertEqual(alpha[10, 10], 0.0)

    def test_touches_border(self):
        a = np.zeros((100, 100), np.float32)
        a[40:60, 40:60] = 1
        self.assertFalse(imaging.touches_border(a))
        a[95:, 40:60] = 1
        self.assertTrue(imaging.touches_border(a))


class CompositionTest(unittest.TestCase):
    def test_preview_has_standard_size_backdrop_and_centred_garment(self):
        rgba = np.zeros((300, 200, 4), np.uint8)
        rgba[..., :3] = (20, 30, 60)
        rgba[..., 3] = 255
        preview = imaging.compose_preview(rgba)
        self.assertEqual(preview.shape, (1280, 1024, 3))
        self.assertEqual(tuple(preview[5, 5]), imaging.BACKDROP)
        self.assertEqual(tuple(preview[640, 512]), (20, 30, 60))  # colour unchanged at the centre

    def test_enhance_keeps_average_colour(self):
        rng = np.random.default_rng(1)
        rgb = np.clip(rng.normal((180, 60, 50), 12, (200, 200, 3)), 0, 255).astype(np.uint8)
        alpha = np.ones((200, 200), np.float32)
        out = imaging.enhance(rgb, alpha)
        self.assertLess(np.abs(out.mean((0, 1)) - rgb.mean((0, 1))).max(), 4)

    def test_crop_to_content(self):
        rgba = np.zeros((100, 100, 4), np.uint8)
        rgba[20:40, 30:70, 3] = 255
        self.assertEqual(imaging.crop_to_content(rgba, margin=0).shape[:2], (20, 40))


class LoadTest(unittest.TestCase):
    def _jpeg(self, size, orientation=None):
        buf = io.BytesIO()
        img = Image.new("RGB", size, (200, 10, 10))
        exif = Image.Exif()
        if orientation:
            exif[0x0112] = orientation
        img.save(buf, "JPEG", exif=exif.tobytes())
        return buf.getvalue()

    def test_exif_orientation_is_applied(self):
        self.assertEqual(imaging.load_image(self._jpeg((300, 100), orientation=6)).shape[:2], (300, 100))

    def test_large_images_are_capped(self):
        self.assertEqual(max(imaging.load_image(self._jpeg((4000, 3000))).shape[:2]), 2048)

    def test_garbage_is_rejected(self):
        with self.assertRaises(imaging.InvalidImage):
            imaging.load_image(b"not an image")



class EdgeQualityTests(unittest.TestCase):
    def test_smooth_contour_removes_stair_steps_without_changing_area(self):
        # A circle drawn at 1/8 resolution and upscaled with nearest neighbour has blocky edges.
        small = np.zeros((40, 40), np.uint8)
        cv2.circle(small, (20, 20), 14, 1, -1)
        blocky = cv2.resize(small, (320, 320), interpolation=cv2.INTER_NEAREST)
        smooth = imaging.smooth_contour(blocky, sigma=4)
        perimeter = lambda m: cv2.arcLength(  # noqa: E731
            max(cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], key=cv2.contourArea), True
        )
        self.assertLess(perimeter(smooth), perimeter(blocky) * 0.95)  # fewer steps
        self.assertAlmostEqual(smooth.sum() / blocky.sum(), 1.0, delta=0.02)  # same garment area

    def test_colour_guide_finds_edges_of_equal_brightness(self):
        # Left half red, right half green with (almost) the same grey value: a grey guide cannot see the edge.
        img = np.zeros((120, 120, 3), np.float32)
        img[:, :60] = (0.8, 0.2, 0.2)
        img[:, 60:] = (0.25, 0.48, 0.25)  # grey 0.385 vs 0.379
        rough = np.zeros((120, 120), np.float32)
        rough[:, :64] = 1  # mask overshoots the real edge by 4 px (within the filter radius)
        grey = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)
        by_grey = imaging.guided_filter(grey, rough, 8, 1e-3)
        by_colour = imaging.guided_filter_color(img, rough, 8, 1e-3)
        # The colour-guided mask steps down exactly at the real edge (x = 59 -> 60); the grey one only ramps.
        step = lambda a: float(a[:, 59].mean() - a[:, 60].mean())  # noqa: E731
        self.assertGreater(step(by_colour), 0.3)
        self.assertGreater(step(by_colour), 4 * step(by_grey))

    def test_refine_alpha_is_solid_inside_and_clear_outside(self):
        rgb = np.full((200, 200, 3), 230, np.uint8)
        cv2.rectangle(rgb, (50, 50), (150, 150), (40, 60, 120), -1)
        prob = np.zeros((200, 200), np.float32)
        prob[45:155, 45:155] = 0.9
        alpha = imaging.refine_alpha(rgb, prob)
        self.assertGreater(alpha[100, 100], 0.99)
        self.assertLess(alpha[10, 10], 0.01)
        self.assertLess(alpha[100, 160], 0.05)  # the overshoot onto the background is removed

if __name__ == "__main__":
    unittest.main()
