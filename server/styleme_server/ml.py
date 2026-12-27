"""ONNX model runners: background segmentation, garment parsing and fashion tagging (all CPU, all local)."""

from __future__ import annotations

import threading

import cv2
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

from . import models

IMAGENET_MEAN = np.array([0.485, 0.456, 0.406], np.float32)
IMAGENET_STD = np.array([0.229, 0.224, 0.225], np.float32)


def _session(path) -> ort.InferenceSession:
    options = ort.SessionOptions()
    options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    return ort.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])


def _sigmoid(x: np.ndarray) -> np.ndarray:
    return 1.0 / (1.0 + np.exp(-x))


class Segmenter:
    """Salient-object segmentation that separates the garment from whatever it lies on.

    `quality` uses BiRefNet (best edges, ~10 s per photo on a laptop CPU); `fast` uses IS-Net (~1 s).
    """

    def __init__(self, quality: str = "quality"):
        self.quality = quality
        spec = models.SEGMENTATION if quality == "quality" else models.FAST_SEGMENTATION
        self._session = _session(models.ensure(spec)[0])
        self._input = self._session.get_inputs()[0].name
        self._lock = threading.Lock()

    def probability(self, rgb: np.ndarray) -> np.ndarray:
        h, w = rgb.shape[:2]
        x = cv2.resize(rgb, (1024, 1024), interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0
        if self.quality == "quality":
            x = (x - IMAGENET_MEAN) / IMAGENET_STD
        else:  # IS-Net was trained with mean 0.5, std 1.0
            x = x - 0.5
        with self._lock:
            out = self._session.run(None, {self._input: x.transpose(2, 0, 1)[None]})[0][0, 0]
        if self.quality == "quality":
            out = _sigmoid(out)
        lo, hi = float(out.min()), float(out.max())
        out = (out - lo) / max(hi - lo, 1e-6)
        return cv2.resize(out.astype(np.float32), (w, h), interpolation=cv2.INTER_LINEAR)


# ATR labels of the SegFormer clothes model.
PARSER_LABELS = [
    "background", "hat", "hair", "sunglasses", "upper", "skirt", "pants", "dress", "belt",
    "left-shoe", "right-shoe", "face", "left-leg", "right-leg", "left-arm", "right-arm", "bag", "scarf",
]  # fmt: skip

# Garments that become separate closet items, with the label ids that make them up.
GARMENT_GROUPS: dict[str, tuple[int, ...]] = {
    "top": (4,),
    "bottom": (5, 6),
    "dress": (7,),
    "shoes": (9, 10),
    "hat": (1,),
    "bag": (16,),
    "scarf": (17,),
}
PERSON_LABELS = (2, 11, 12, 13, 14, 15)


class GarmentParser:
    """Per-pixel clothing labels for photos of a person wearing an outfit (SegFormer-B2, ATR labels)."""

    def __init__(self):
        self._session = _session(models.ensure(models.GARMENT_PARSER)[0])
        self._lock = threading.Lock()

    def _logits(self, rgb: np.ndarray, size_hw: tuple[int, int]) -> np.ndarray:
        x = cv2.resize(rgb, (size_hw[1], size_hw[0]), interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0
        x = ((x - IMAGENET_MEAN) / IMAGENET_STD).transpose(2, 0, 1)[None]
        with self._lock:
            return self._session.run(None, {"pixel_values": x})[0][0]

    @staticmethod
    def _softmax_at(logits: np.ndarray, w: int, h: int) -> np.ndarray:
        # Upsample the logits (not the probabilities) and then normalise: boundaries between labels stay sharp.
        up = np.stack([cv2.resize(l, (w, h), interpolation=cv2.INTER_LINEAR) for l in logits])
        up -= up.max(axis=0, keepdims=True)
        np.exp(up, out=up)
        up /= up.sum(axis=0, keepdims=True)
        return up

    def probabilities(self, rgb: np.ndarray, focus: bool = True, focus_size: int = 1024) -> np.ndarray:
        """Softmax probabilities, shape (labels, H, W), at the image's own resolution.

        Two passes: a quick 512x512 look at the whole photo finds the person (or garment), then a second pass on
        a crop around them at up to `focus_size` px on the long side, keeping the aspect ratio. A person who fills
        only part of the photo gets several times more model pixels, which is what makes worn-garment edges sharp.
        """
        h, w = rgb.shape[:2]
        probs = self._softmax_at(self._logits(rgb, (512, 512)), w, h)
        if not focus:
            return probs
        labels = probs.argmax(axis=0)
        # The detailed pass only matters for photos of a person (garments cut out of an outfit).
        if np.isin(labels, PERSON_LABELS).mean() < 0.01:
            return probs
        fg = labels != 0
        ys, xs = np.where(fg)
        m = int(0.05 * max(h, w))
        y0, y1 = max(0, ys.min() - m), min(h, ys.max() + 1 + m)
        x0, x1 = max(0, xs.min() - m), min(w, xs.max() + 1 + m)
        ch, cw = y1 - y0, x1 - x0
        # Long side up to `focus_size`, and at most ~0.6 MP so CPU time stays around 1.5 s.
        scale = min(focus_size / max(ch, cw), 2.0, (600_000 / (ch * cw)) ** 0.5)
        size = (max(64, round(ch * scale / 32) * 32), max(64, round(cw * scale / 32) * 32))
        crop = self._softmax_at(self._logits(rgb[y0:y1, x0:x1], size), cw, ch)
        out = np.zeros_like(probs)
        out[0] = 1.0
        out[:, y0:y1, x0:x1] = crop
        return out


SKIN_LABELS = (11, 12, 13, 14, 15)  # face, legs, arms: never part of a garment


CLIP_MEAN = np.array([0.48145466, 0.4578275, 0.40821073], np.float32)
CLIP_STD = np.array([0.26862954, 0.26130258, 0.27577711], np.float32)


def _normalise(x: np.ndarray) -> np.ndarray:
    return x / np.linalg.norm(x, axis=-1, keepdims=True)


class _FashionCLIP:
    """FashionCLIP (CLIP ViT-B/32): one ONNX graph for text and image, 77-token BPE, centre crop."""

    temperature = 100.0  # CLIP's logit scale

    def __init__(self):
        onnx_path, tokenizer_path = models.ensure(models.TAGGER)
        self._session = _session(onnx_path)
        self._tokenizer = Tokenizer.from_file(str(tokenizer_path))
        pad = self._tokenizer.token_to_id("<|endoftext|>") or 0
        self._tokenizer.enable_padding(pad_id=pad, pad_token="<|endoftext|>")
        self._tokenizer.enable_truncation(77)
        self._blank = np.zeros((1, 3, 224, 224), np.float32)

    def _run(self, input_ids, attention_mask, pixels):
        return self._session.run(
            ["text_embeds", "image_embeds"],
            {"input_ids": input_ids, "attention_mask": attention_mask, "pixel_values": pixels},
        )

    def embed_texts(self, texts: list[str]) -> np.ndarray:
        enc = self._tokenizer.encode_batch(texts)
        ids = np.array([e.ids for e in enc], np.int64)
        mask = np.array([e.attention_mask for e in enc], np.int64)
        return self._run(ids, mask, self._blank)[0]

    def embed_image(self, rgb: np.ndarray) -> np.ndarray:
        h, w = rgb.shape[:2]
        scale = 224 / min(h, w)
        resized = cv2.resize(rgb, (max(224, round(w * scale)), max(224, round(h * scale))), interpolation=cv2.INTER_CUBIC)
        y0, x0 = (resized.shape[0] - 224) // 2, (resized.shape[1] - 224) // 2
        crop = resized[y0 : y0 + 224, x0 : x0 + 224].astype(np.float32) / 255.0
        pixels = ((crop - CLIP_MEAN) / CLIP_STD).transpose(2, 0, 1)[None]
        enc = self._tokenizer.encode("a photo")
        return self._run(np.array([enc.ids], np.int64), np.array([enc.attention_mask], np.int64), pixels)[1][0]


_PUNCTUATION = str.maketrans("", "", "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~")


class _FashionSigLIP:
    """Marqo-FashionSigLIP (ViT-B/16 SigLIP, Apache-2.0): separate vision and text graphs, 64-token T5
    SentencePiece (the tokenizer file pads and truncates), whole image squashed to 224x224, mean/std 0.5.

    Text is cleaned like open_clip's "canonicalize" (lower case, no punctuation, single spaces), as in training.
    """

    temperature = 100.0  # softmax sharpness over options, as for CLIP (see eval/README.md)

    def __init__(self):
        vision, text, tokenizer = models.ensure(models.TAGGER_SIGLIP)
        self._vision = _session(vision)
        self._text = _session(text)
        self._tokenizer = Tokenizer.from_file(str(tokenizer))

    @staticmethod
    def clean(text: str) -> str:
        return " ".join(text.lower().translate(_PUNCTUATION).split())

    def embed_texts(self, texts: list[str]) -> np.ndarray:
        enc = self._tokenizer.encode_batch([self.clean(t) for t in texts])
        return self._text.run(None, {"input_ids": np.array([e.ids for e in enc], np.int64)})[0]

    def embed_image(self, rgb: np.ndarray) -> np.ndarray:
        x = cv2.resize(rgb, (224, 224), interpolation=cv2.INTER_CUBIC).astype(np.float32) / 255.0
        pixels = ((x - 0.5) / 0.5).transpose(2, 0, 1)[None]
        return self._vision.run(None, {"pixel_values": pixels})[0][0]


TAGGER_BACKENDS = ("siglip", "fashion-clip")
TAGGER_MODEL_KEYS = {"siglip": models.TAGGER_SIGLIP.key, "fashion-clip": models.TAGGER.key}


class Tagger:
    """Zero-shot attribute scoring: compares the garment image with text descriptions of each option.

    Backends: "siglip" (Marqo-FashionSigLIP, default) and "fashion-clip" (the original FashionCLIP). Both are free,
    permissively licensed models. On a 390-photo product sample SigLIP was slightly more accurate (category top-1
    78.5 % vs 77.2 %, top-3 99.2 % vs 97.4 %); see eval/README.md.
    """

    def __init__(self, prompts: dict[str, dict[str, list[str]]], backend: str = "siglip"):
        if backend not in TAGGER_BACKENDS:
            raise ValueError(f"unknown tagger backend {backend!r}; choose one of {TAGGER_BACKENDS}")
        self.backend = backend
        self.model_key = TAGGER_MODEL_KEYS[backend]  # embeddings from different models must never be compared
        self._model = _FashionCLIP() if backend == "fashion-clip" else _FashionSigLIP()
        self._lock = threading.Lock()
        self.attributes: dict[str, tuple[list[str], np.ndarray, list[int]]] = {}
        for attribute, options in prompts.items():
            ids, texts, owners = list(options), [], []
            for index, option in enumerate(ids):
                for text in options[option]:
                    texts.append(text)
                    owners.append(index)
            with self._lock:
                embedded = _normalise(self._model.embed_texts(texts))
            self.attributes[attribute] = (ids, embedded, owners)

    def embed_image(self, rgb: np.ndarray) -> np.ndarray:
        """L2-normalised image embedding (also used for similarity search and learning from corrections)."""
        with self._lock:
            return _normalise(self._model.embed_image(rgb))

    def score(
        self, image_embedding: np.ndarray, attribute: str, top: int = 3, allowed: set[str] | None = None
    ) -> list[dict]:
        """Softmax over options (averaging prompt variants) at the backend's temperature. Returns top options.

        `allowed` restricts the options (e.g. only shoe categories when the parser already found shoes).
        """
        ids, text, owners = self.attributes[attribute]
        sims = text @ image_embedding * self._model.temperature
        per_option = np.full(len(ids), -np.inf)
        for option in range(len(ids)):
            if allowed is not None and ids[option] not in allowed:
                continue
            per_option[option] = sims[[i for i, o in enumerate(owners) if o == option]].mean()
        probs = np.exp(per_option - per_option.max())
        probs /= probs.sum()
        order = [i for i in np.argsort(-probs)[:top] if probs[i] > 0]
        return [{"id": ids[i], "p": round(float(probs[i]), 4)} for i in order]
