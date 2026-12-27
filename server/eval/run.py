"""Measures how well the vision models do on a folder of labelled photos, so model changes are decided by numbers.

Data folder layout (photos are never committed; keep your own set anywhere on disk):

    my-eval/
      labels.csv          file,category[,pattern][,mask]
      tee-white.jpg
      tee-white.mask.png  optional: white = garment, black = background (for segmentation scores)
      ...

`category` uses the app's catalogue ids (labels.CATEGORY_GROUP: tshirt, shirt, jeans, sneakers, ...); `pattern`
uses the pattern ids in labels.PROMPTS. Empty cells are skipped.

Usage, from server/:

    python -m eval.run --data D:/my-eval                          # tags with the default tagger, masks if given
    python -m eval.run --data D:/my-eval --tagger siglip,fashion-clip --segmenter fast,quality
    python -m eval.run --data D:/my-eval --json results.json      # also write the numbers for CI or comparison

Reports per tagger: category top-1 / top-3 accuracy, the most common confusions, pattern accuracy, mean confidence
when right vs wrong (calibration), and time per photo. Per segmenter: mean IoU and boundary F-score (edge quality
within 3 px) against the masks.
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
import time
from collections import Counter
from pathlib import Path

import cv2
import numpy as np

from styleme_server import imaging
from styleme_server.labels import PROMPTS
from styleme_server.ml import TAGGER_BACKENDS, Segmenter, Tagger


def load_rows(data: Path) -> list[dict]:
    with open(data / "labels.csv", newline="", encoding="utf-8") as f:
        rows = [r for r in csv.DictReader(f) if r.get("file")]
    for r in rows:
        if not (data / r["file"]).exists():
            sys.exit(f"missing photo: {r['file']}")
    return rows


def load_rgb(path: Path) -> np.ndarray:
    return imaging.load_image(path.read_bytes())


def eval_tagger(backend: str, data: Path, rows: list[dict]) -> dict:
    tagger = Tagger(PROMPTS, backend=backend)
    top1 = top3 = n = 0
    pattern_ok = pattern_n = 0
    confusions: Counter = Counter()
    conf_right: list[float] = []
    conf_wrong: list[float] = []
    seconds = 0.0
    for r in rows:
        truth = (r.get("category") or "").strip()
        if not truth:
            continue
        rgb = load_rgb(data / r["file"])
        t = time.perf_counter()
        emb = tagger.embed_image(rgb)
        seconds += time.perf_counter() - t
        ranked = tagger.score(emb, "category", top=3)
        ids = [x["id"] for x in ranked]
        n += 1
        top1 += ids[0] == truth
        top3 += truth in ids
        (conf_right if ids[0] == truth else conf_wrong).append(ranked[0]["p"])
        if ids[0] != truth:
            confusions[(truth, ids[0])] += 1
        pattern = (r.get("pattern") or "").strip()
        if pattern:
            pattern_n += 1
            pattern_ok += tagger.score(emb, "pattern", top=1)[0]["id"] == pattern
    mean = lambda xs: round(float(np.mean(xs)), 3) if xs else None  # noqa: E731
    return {
        "backend": backend,
        "photos": n,
        "category_top1": round(top1 / n, 3) if n else None,
        "category_top3": round(top3 / n, 3) if n else None,
        "pattern_accuracy": round(pattern_ok / pattern_n, 3) if pattern_n else None,
        "confidence_when_right": mean(conf_right),
        "confidence_when_wrong": mean(conf_wrong),
        "ms_per_photo": round(1000 * seconds / n) if n else None,
        "top_confusions": [f"{a} -> {b} ({c})" for (a, b), c in confusions.most_common(8)],
    }


def boundary_f(pred: np.ndarray, truth: np.ndarray, tol: int = 3) -> float:
    """F-score of boundary pixels matched within `tol` px: rewards clean, accurate edges, unlike IoU."""
    kernel = np.ones((3, 3), np.uint8)
    edge = lambda m: cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_GRADIENT, kernel) > 0  # noqa: E731
    pe, te = edge(pred), edge(truth)
    if not pe.any() or not te.any():
        return float(pe.any() == te.any())
    near = np.ones((2 * tol + 1, 2 * tol + 1), np.uint8)
    precision = (pe & (cv2.dilate(te.astype(np.uint8), near) > 0)).sum() / pe.sum()
    recall = (te & (cv2.dilate(pe.astype(np.uint8), near) > 0)).sum() / te.sum()
    return float(2 * precision * recall / max(precision + recall, 1e-9))


def eval_segmenter(quality: str, data: Path, rows: list[dict]) -> dict | None:
    masked = [r for r in rows if (r.get("mask") or "").strip()]
    if not masked:
        return None
    segmenter = Segmenter(quality)
    ious, bfs, seconds = [], [], 0.0
    for r in masked:
        rgb = load_rgb(data / r["file"])
        truth = cv2.imread(str(data / r["mask"]), cv2.IMREAD_GRAYSCALE)
        truth = cv2.resize(truth, (rgb.shape[1], rgb.shape[0]), interpolation=cv2.INTER_NEAREST) > 127
        t = time.perf_counter()
        pred = imaging.refine_alpha(rgb, segmenter.probability(rgb), trim_thin=True) > 0.5
        seconds += time.perf_counter() - t
        ious.append((pred & truth).sum() / max((pred | truth).sum(), 1))
        bfs.append(boundary_f(pred, truth))
    return {
        "segmenter": quality,
        "photos": len(masked),
        "mean_iou": round(float(np.mean(ious)), 3),
        "boundary_f": round(float(np.mean(bfs)), 3),
        "ms_per_photo": round(1000 * seconds / len(masked)),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--data", type=Path, required=True, help="folder with labels.csv and the photos")
    parser.add_argument("--tagger", default="siglip", help=f"comma-separated: {', '.join(TAGGER_BACKENDS)}")
    parser.add_argument("--segmenter", default="", help="comma-separated: fast, quality (needs mask column)")
    parser.add_argument("--json", type=Path, help="also write the results here")
    args = parser.parse_args(argv)
    rows = load_rows(args.data)
    results: dict = {"data": str(args.data), "taggers": [], "segmenters": []}
    for backend in filter(None, args.tagger.split(",")):
        res = eval_tagger(backend.strip(), args.data, rows)
        results["taggers"].append(res)
        print(json.dumps(res, indent=2))
    for quality in filter(None, args.segmenter.split(",")):
        res = eval_segmenter(quality.strip(), args.data, rows)
        if res:
            results["segmenters"].append(res)
            print(json.dumps(res, indent=2))
    if args.json:
        args.json.write_text(json.dumps(results, indent=2), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
