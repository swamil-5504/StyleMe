"""Real-model smoke tests: download every ONNX model, load it and run inference on a synthetic photo.

These do NOT mock anything: a pass means the model files are reachable, load in onnxruntime and produce outputs
with the shapes and value ranges the pipeline relies on. They need ~1.3 GB of downloads, so they run only when
STYLEME_MODEL_SMOKE=1 (CI caches server/models between runs).

    $env:STYLEME_MODEL_SMOKE = "1"; python -m unittest tests.test_models_smoke -v      # PowerShell, from server/
"""

import os
import unittest

import cv2
import numpy as np

ENABLED = os.environ.get("STYLEME_MODEL_SMOKE") == "1"


def synthetic_photo(h=480, w=360) -> np.ndarray:
    """A light background with a dark T-shirt-like shape: a stand-in for a real garment photo."""
    img = np.full((h, w, 3), 235, np.uint8)
    pts = np.array([[120, 60], [40, 110], [70, 170], [100, 150], [100, 420], [260, 420], [260, 150], [290, 170],
                    [320, 110], [240, 60], [210, 80], [150, 80]], np.int32)  # fmt: skip
    cv2.fillPoly(img, [pts], (40, 60, 120))
    return img


@unittest.skipUnless(ENABLED, "set STYLEME_MODEL_SMOKE=1 to download and run the real models")
class ModelSmokeTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.photo = synthetic_photo()

    def test_model_registry_is_complete(self):
        from styleme_server import models

        for spec in models.ALL_MODELS:
            self.assertTrue(spec.files, spec.key)
            for f in spec.files:
                self.assertTrue(f.url.startswith("https://"), f.url)

    def check_mask(self, prob: np.ndarray):
        self.assertEqual(prob.shape, self.photo.shape[:2])
        self.assertTrue(np.isfinite(prob).all())
        self.assertGreaterEqual(float(prob.min()), 0.0)
        self.assertLessEqual(float(prob.max()), 1.0 + 1e-5)
        # The garment should be more "foreground" than the plain background corner.
        self.assertGreater(float(prob[240, 180]), float(prob[5, 5]))

    def test_fast_segmenter_loads_and_runs(self):
        from styleme_server.ml import Segmenter

        self.check_mask(Segmenter("fast").probability(self.photo))

    def test_quality_segmenter_loads_and_runs(self):
        from styleme_server.ml import Segmenter

        self.check_mask(Segmenter("quality").probability(self.photo))

    def test_garment_parser_outputs_one_probability_map_per_label(self):
        from styleme_server.ml import PARSER_LABELS, GarmentParser

        probs = GarmentParser().probabilities(self.photo)
        self.assertEqual(probs.shape, (len(PARSER_LABELS), *self.photo.shape[:2]))
        self.assertTrue(np.isfinite(probs).all())
        np.testing.assert_allclose(probs.sum(axis=0), 1.0, atol=0.05)

    def test_tagger_embeds_and_scores_every_attribute(self):
        from styleme_server.labels import PROMPTS
        from styleme_server.ml import Tagger

        tagger = Tagger(PROMPTS)
        emb = tagger.embed_image(self.photo)
        self.assertEqual(emb.ndim, 1)
        self.assertAlmostEqual(float(np.linalg.norm(emb)), 1.0, places=3)
        for attribute, options in PROMPTS.items():
            top = tagger.score(emb, attribute)
            self.assertTrue(top, attribute)
            for entry in top:
                self.assertIn(entry["id"], options)
                self.assertGreaterEqual(entry["p"], 0.0)
                self.assertLessEqual(entry["p"], 1.0)

    def test_tagger_understands_the_photo(self):
        # Wrong preprocessing or tokenisation gives near-random scores; a working model calls a blue tee a top.
        from styleme_server.labels import CATEGORY_GROUP, PROMPTS
        from styleme_server.ml import Tagger

        tagger = Tagger(PROMPTS)
        emb = tagger.embed_image(self.photo)
        best = tagger.score(emb, "category", top=1)[0]["id"]
        self.assertEqual(CATEGORY_GROUP[best], "tops", best)
        self.assertEqual(emb.shape, (768,))  # FashionSigLIP embedding size, which the app stores

    def test_inference_rejects_malformed_input(self):
        from styleme_server.ml import Segmenter

        with self.assertRaises(Exception):
            Segmenter("fast").probability(np.zeros((0, 0, 3), np.uint8))


if __name__ == "__main__":
    unittest.main()
