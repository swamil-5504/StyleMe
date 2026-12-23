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

    def probabilities(self, rgb: np.ndarray) -> np.ndarray:
        """Softmax probabilities, shape (labels, H, W), at the image's own resolution."""
        h, w = rgb.shape[:2]
        x = cv2.resize(rgb, (512, 512), interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0
        x = ((x - IMAGENET_MEAN) / IMAGENET_STD).transpose(2, 0, 1)[None]
        with self._lock:
            logits = self._session.run(None, {"pixel_values": x})[0][0]
        logits = logits - logits.max(axis=0, keepdims=True)
        probs = np.exp(logits)
        probs /= probs.sum(axis=0, keepdims=True)
        return np.stack([cv2.resize(p, (w, h), interpolation=cv2.INTER_LINEAR) for p in probs])


CLIP_MEAN = np.array([0.48145466, 0.4578275, 0.40821073], np.float32)
CLIP_STD = np.array([0.26862954, 0.26130258, 0.27577711], np.float32)


class Tagger:
    """Zero-shot attribute scoring with FashionCLIP: compares the garment image with text descriptions."""

    def __init__(self, prompts: dict[str, dict[str, list[str]]]):
        onnx_path, tokenizer_path = models.ensure(models.TAGGER)
        self._session = _session(onnx_path)
        self._tokenizer = Tokenizer.from_file(str(tokenizer_path))
        self._tokenizer.enable_padding(pad_id=self._pad_id(), pad_token="<|endoftext|>")
        self._tokenizer.enable_truncation(77)
        self._lock = threading.Lock()
        self._blank = np.zeros((1, 3, 224, 224), np.float32)
        self.attributes: dict[str, tuple[list[str], np.ndarray, list[int]]] = {}
        for attribute, options in prompts.items():
            ids, texts, owners = list(options), [], []
            for index, option in enumerate(ids):
                for text in options[option]:
                    texts.append(text)
                    owners.append(index)
            self.attributes[attribute] = (ids, self._embed_texts(texts), owners)

    def _pad_id(self) -> int:
        return self._tokenizer.token_to_id("<|endoftext|>") or 0

    def _run(self, input_ids, attention_mask, pixels):
        with self._lock:
            return self._session.run(
                ["text_embeds", "image_embeds"],
                {"input_ids": input_ids, "attention_mask": attention_mask, "pixel_values": pixels},
            )

    def _embed_texts(self, texts: list[str]) -> np.ndarray:
        enc = self._tokenizer.encode_batch(texts)
        ids = np.array([e.ids for e in enc], np.int64)
        mask = np.array([e.attention_mask for e in enc], np.int64)
        text, _ = self._run(ids, mask, self._blank)
        return text / np.linalg.norm(text, axis=1, keepdims=True)

    def embed_image(self, rgb: np.ndarray) -> np.ndarray:
        h, w = rgb.shape[:2]
        scale = 224 / min(h, w)
        resized = cv2.resize(rgb, (max(224, round(w * scale)), max(224, round(h * scale))), interpolation=cv2.INTER_CUBIC)
        y0, x0 = (resized.shape[0] - 224) // 2, (resized.shape[1] - 224) // 2
        crop = resized[y0 : y0 + 224, x0 : x0 + 224].astype(np.float32) / 255.0
        pixels = ((crop - CLIP_MEAN) / CLIP_STD).transpose(2, 0, 1)[None]
        enc = self._tokenizer.encode("a photo")
        _, image = self._run(np.array([enc.ids], np.int64), np.array([enc.attention_mask], np.int64), pixels)
        return image[0] / np.linalg.norm(image[0])

    def score(
        self, image_embedding: np.ndarray, attribute: str, top: int = 3, allowed: set[str] | None = None
    ) -> list[dict]:
        """Softmax over options (averaging prompt variants), CLIP's logit scale of 100. Returns top options.

        `allowed` restricts the options (e.g. only shoe categories when the parser already found shoes).
        """
        ids, text, owners = self.attributes[attribute]
        sims = text @ image_embedding * 100.0
        per_option = np.full(len(ids), -np.inf)
        for option in range(len(ids)):
            if allowed is not None and ids[option] not in allowed:
                continue
            per_option[option] = sims[[i for i, o in enumerate(owners) if o == option]].mean()
        probs = np.exp(per_option - per_option.max())
        probs /= probs.sum()
        order = [i for i in np.argsort(-probs)[:top] if probs[i] > 0]
        return [{"id": ids[i], "p": round(float(probs[i]), 4)} for i in order]
