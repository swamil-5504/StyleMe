"""The processing pipeline: photo in, catalogue-ready garments (transparent master, grey preview, tags) out."""

from __future__ import annotations

import time
from dataclasses import dataclass, field

import cv2
import numpy as np

from . import imaging
from .labels import CATEGORY_GROUP, PARSER_GROUP_TO_CATEGORY_GROUPS
from .ml import GARMENT_GROUPS, PERSON_LABELS, SKIN_LABELS, GarmentParser, Segmenter, Tagger

# Minimum share of the photo a parsed garment must cover to become an item.
MIN_AREA = {"top": 0.01, "bottom": 0.01, "dress": 0.015, "shoes": 0.0015, "hat": 0.003, "bag": 0.004, "scarf": 0.003}


# Extra room around a worn garment in its on-model frame, as a share of the garment's size. Small items get more
# so the frame shows enough of the wearer to make sense (a shoe alone in a big frame looks lost).
FRAME_PAD = {"top": 0.12, "dress": 0.08, "bottom": 0.1, "shoes": 0.6, "hat": 0.6, "bag": 0.35, "scarf": 0.35}

# Share of a worn garment the background matte must cover before it is trusted on its own (for the garment's
# outline and for the wearer in the on-model frame). Below this the matte has missed part of the person.
MATTE_TRUST = 0.7


@dataclass
class Garment:
    kind: str  # "item" for single-garment photos, else the parser group ("top", "bottom", "shoes", ...)
    # Transparent master: always the garment alone. Outfit boards lay these out side by side, so it must never
    # include the wearer or their other clothes.
    rgba: np.ndarray
    preview: np.ndarray  # RGB on the catalogue backdrop (for worn garments: the on-model frame)
    steps: dict = field(default_factory=dict)
    tags: dict = field(default_factory=dict)
    # L2-normalised image embedding of the garment alone (the app uses it to learn from corrections and to find
    # similar clothes), and the colour-cast gains of the photo's light (applied to the colour sample only).
    embedding: np.ndarray | None = None
    white_balance: tuple[float, float, float] | None = None


@dataclass
class Result:
    mode: str  # "single", "worn" (person photo) or "flatlay" (several garments, no person)
    garments: list[Garment]
    timings: dict


def _finish(
    rgb: np.ndarray, alpha: np.ndarray, kind: str, *, enhance: bool, straighten: bool, finish: str = "standard"
) -> Garment:
    steps: dict = {"coverage": round(float((alpha > 0.5).mean()), 4), "partial": imaging.touches_border(alpha)}
    if enhance:  # product-photo look: clean outline, then crease/lint/colour finish
        alpha = imaging.smooth_silhouette(alpha, finish)
    colour = imaging.decontaminate(rgb, alpha)
    if enhance:
        colour = imaging.studio_finish(colour, alpha, level=finish)
    steps["enhanced"] = enhance
    steps["finish"] = finish if enhance else "off"
    steps["view"] = "product"
    rgba = np.dstack([colour, (alpha * 255).round().astype(np.uint8)])
    rgba = imaging.crop_to_content(rgba, margin=4)  # crop first: straightening works on the garment only
    if straighten:
        s = imaging.estimate_straightening(rgba[..., 3].astype(np.float32) / 255)
        steps["straighten"] = {"applied": s.applied, "angle": s.angle, "symmetry": round(s.symmetry_after, 3)}
        if s.applied:
            rgba = imaging.crop_to_content(imaging.rotate_rgba(rgba, s.angle), margin=4)
    steps["low_resolution"] = max(rgba.shape[:2]) < 400
    return Garment(kind=kind, rgba=rgba, preview=imaging.compose_preview(rgba), steps=steps)


def _on_model(person_rgba: np.ndarray, rgb: np.ndarray, alpha: np.ndarray, kind: str, enhance: bool) -> Garment | None:
    """A worn garment shown the way shops show clothes on a model: the preview is the wearer (background removed)
    framed around the garment, so nothing looks cut out or empty. The master stays the garment alone.

    Returns None when the wearer's matte does not cover the garment (the frame would be blank or show only a
    print); the caller then falls back to the plain product cut-out."""
    solid = alpha > 0.5
    if float((person_rgba[..., 3][solid] > 127).mean()) < MATTE_TRUST:
        return None
    steps: dict = {
        "coverage": round(float(solid.mean()), 4),
        "partial": imaging.touches_border(alpha),
        "enhanced": enhance,
        "view": "on_model",
    }
    ys, xs = np.nonzero(solid)
    box = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
    window = imaging.frame_window(box, alpha.shape, FRAME_PAD.get(kind, 0.15))
    framed = imaging.cut_window(person_rgba, window)
    colour = imaging.decontaminate(rgb, alpha)
    if enhance:  # same light clean-up the wearer gets, so master and preview match
        colour = imaging.enhance(colour, alpha)
    master = imaging.crop_to_content(np.dstack([colour, (alpha * 255).round().astype(np.uint8)]), margin=4)
    steps["low_resolution"] = max(master.shape[:2]) < 400
    return Garment(kind=kind, rgba=master, preview=imaging.compose_framed(framed), steps=steps)


def _person_matte(matte: np.ndarray, probs: np.ndarray, labels: np.ndarray) -> np.ndarray:
    """The wearer's matte. The background model normally covers the whole person with finer edges than the parser,
    but it can keep only a detail (a print, a logo) or miss the person entirely. When it covers too little of what
    the parser sees as the person, the parser's person region is added so no garment drops out of the frame."""
    region = labels != 0  # anything the parser did not call background
    if not region.any() or float((matte[region] > 0.5).mean()) >= MATTE_TRUST:
        return matte
    person = np.clip((1 - probs[0] - 0.3) / 0.4, 0, 1)
    return np.maximum(matte, person).astype(np.float32)


def _person_rgba(rgb: np.ndarray, matte: np.ndarray, enhance: bool) -> np.ndarray:
    """The whole wearer on a transparent background, lightly cleaned up (natural look: skin and faces untouched
    by the garment finish)."""
    alpha = imaging.refine_alpha(rgb, matte, min_share=0.15, edge_scale=1.5)
    colour = imaging.decontaminate(rgb, alpha)
    if enhance:
        colour = imaging.enhance(colour, alpha)
    return np.dstack([colour, (alpha * 255).round().astype(np.uint8)])


def _split_flatlay(prob: np.ndarray) -> list[np.ndarray]:
    """Splits a salient mask into separate garments; neighbouring pieces of similar size (a pair of shoes) merge."""
    binary = (prob > 0.5).astype(np.uint8)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(binary, connectivity=8)
    if count <= 1:
        return []
    areas = stats[1:, cv2.CC_STAT_AREA]
    largest = areas.max()
    pieces = [i + 1 for i, a in enumerate(areas) if a >= largest * 0.1 and a >= binary.size * 0.01]
    groups: list[list[int]] = [[p] for p in pieces]

    def box(i):
        x, y, w, h, a = stats[i]
        return x, y, w, h, a

    merged = True
    while merged:
        merged = False
        for a in range(len(groups)):
            for b in range(a + 1, len(groups)):
                if len(groups[a]) > 1 or len(groups[b]) > 1:
                    continue
                xa, ya, wa, ha, aa = box(groups[a][0])
                xb, yb, wb, hb, ab = box(groups[b][0])
                similar = max(aa, ab) <= 2.2 * min(aa, ab)
                overlap_y = min(ya + ha, yb + hb) - max(ya, yb)
                gap_x = max(xa, xb) - min(xa + wa, xb + wb)
                small = max(aa, ab) < largest * 0.6 or len(pieces) == 2 and similar and max(wa, wb) < binary.shape[1] * 0.35
                if similar and small and overlap_y > 0.4 * min(ha, hb) and gap_x < 0.6 * max(wa, wb):
                    groups[a] += groups.pop(b)
                    merged = True
                    break
            if merged:
                break
    out = []
    for g in groups:
        m = np.isin(labels, g)
        out.append(np.where(cv2.dilate(m.astype(np.uint8), np.ones((15, 15), np.uint8)) > 0, prob, 0).astype(np.float32))
    return out


def _reconcile_upper_body(probs: np.ndarray, labels: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """The parser sometimes labels part of a top as "dress" (or the reverse). One garment covers the torso, so
    the smaller of the two is folded into the larger, unless trousers/skirt are visible (then it is a top)."""
    upper, dress = 4, 7
    up, dr = (labels == upper).sum(), (labels == dress).sum()
    if up == 0 or dr == 0:
        return probs, labels
    bottoms = np.isin(labels, (5, 6)).mean() >= MIN_AREA["bottom"]
    keep, fold = (upper, dress) if bottoms or up >= dr else (dress, upper)
    probs = probs.copy()
    probs[keep] += probs[fold]
    probs[fold] = 0
    labels = np.where(labels == fold, keep, labels)
    return probs, labels


def _closeup_aware(matte: np.ndarray, probs: np.ndarray) -> np.ndarray:
    """Close-ups: when a garment fills most of the frame, a salient-object model tends to keep only a detail (a
    label, a print). If the garment parser sees fabric over most of the photo and the matte covers little of it,
    the parser's garment region is used instead."""
    garment_ids = sorted({i for ids in GARMENT_GROUPS.values() for i in ids})
    garment = probs[garment_ids].sum(axis=0)
    region = garment > 0.5
    if region.mean() < 0.3:
        return matte
    covered = float((matte[region] > 0.5).mean())
    if covered >= 0.4:
        return matte
    return np.maximum(matte, np.clip((garment - 0.3) / 0.4, 0, 1)).astype(np.float32)


class Pipeline:
    def __init__(self, tagger: Tagger, parser: GarmentParser, segmenters: dict[str, Segmenter]):
        self.tagger = tagger
        self.parser = parser
        self.segmenters = segmenters

    def _segmenter(self, quality: str) -> Segmenter:
        if quality not in self.segmenters:
            self.segmenters[quality] = Segmenter(quality)
        return self.segmenters[quality]

    def _tag(self, garment: Garment) -> None:
        # Tag the garment alone: the wearer's other clothes in an on-model frame would confuse the classifier.
        image = imaging.compose_preview(garment.rgba) if garment.steps.get("view") == "on_model" else garment.preview
        garment.embedding = self.tagger.embed_image(image)  # kept: the app learns from it and finds similar items
        garment.tags = self.tags(garment.kind, image, embedding=garment.embedding)

    def tags(
        self, kind: str, preview: np.ndarray, exclude: tuple[str, ...] = (), embedding: np.ndarray | None = None
    ) -> dict:
        """Category, pattern, material … of one garment on the catalogue backdrop. `exclude`: categories ruled out.
        `embedding`: the image's embedding when the caller already has it (saves running the model twice)."""
        emb = self.tagger.embed_image(preview) if embedding is None else embedding
        allowed = None
        if kind in PARSER_GROUP_TO_CATEGORY_GROUPS:
            groups = PARSER_GROUP_TO_CATEGORY_GROUPS[kind]
            allowed = {c for c, g in CATEGORY_GROUP.items() if g in groups and c not in exclude}
        tags = {"category": self.tagger.score(emb, "category", top=3, allowed=allowed)}
        for attribute in ("pattern", "material", "sleeve", "fit"):
            tags[attribute] = self.tagger.score(emb, attribute, top=2)
        tags["style"] = self.tagger.score(emb, "style", top=3)
        return tags

    def process(
        self, rgb: np.ndarray, *, mode: str = "single", quality: str = "quality", enhance: bool = True,
        straighten: bool = True, finish: str = "standard",
    ) -> Result:  # fmt: skip
        timings: dict[str, float] = {}
        t = time.perf_counter()

        def lap(name: str) -> None:
            nonlocal t
            now = time.perf_counter()
            timings[name] = round(now - t, 3)
            t = now

        garments: list[Garment] = []
        # Every photo is checked for a person first, so "a picture of you" is split into its garments whatever
        # mode was asked for; `mode` only decides what happens to photos without a person.
        probs = self.parser.probabilities(rgb)
        lap("parse")
        labels = probs.argmax(axis=0)
        person = bool(np.isin(labels, PERSON_LABELS).mean() >= 0.01)
        matte = self._segmenter(quality).probability(rgb)
        lap("segment")
        if person:
            used = "worn"
            person_rgba = _person_rgba(rgb, _person_matte(matte, probs, labels), enhance)
            probs, labels = _reconcile_upper_body(probs, labels)
            # Skin (hands on hips, arms over a top) is never part of a garment.
            skin = np.clip((probs[list(SKIN_LABELS)].sum(axis=0) - 0.35) / 0.3, 0, 1)
            for group, ids in GARMENT_GROUPS.items():
                hit = np.isin(labels, ids)
                if hit.mean() < MIN_AREA[group]:
                    continue
                prob = probs[list(ids)].sum(axis=0)
                prob = np.clip((prob - 0.3) / 0.4, 0, 1)  # sharpen the parser's boundary
                # The background matte has finer outer edges; use it for the garment's outline when it agrees
                # with the parser (it normally covers the whole person).
                if (matte[hit] > 0.5).mean() >= MATTE_TRUST:
                    prob = prob * np.clip(matte * 1.25, 0, 1)
                prob = prob * (1 - skin)
                alpha = imaging.refine_alpha(rgb, prob, min_share=0.12 if group == "shoes" else 0.2, edge_scale=1.5)
                if (alpha > 0.5).mean() < MIN_AREA[group] * 0.5:
                    continue
                # Shown on the wearer (not straightened: the wearer, not the garment, sets the angle). If the
                # wearer's matte still misses this garment, fall back to the plain cut-out rather than a blank frame.
                garment = _on_model(person_rgba, rgb, alpha, group, enhance)
                if garment is None:
                    garment = _finish(rgb, alpha, group, enhance=enhance, straighten=False, finish=finish)
                garments.append(garment)
        else:
            pieces = _split_flatlay(matte) if mode == "outfit" else []
            if len(pieces) > 1:
                used = "flatlay"
                for piece in pieces:
                    alpha = imaging.refine_alpha(rgb, piece, min_share=0.12, trim_thin=True)
                    garments.append(_finish(rgb, alpha, "item", enhance=enhance, straighten=straighten, finish=finish))
            else:
                used = "single"
                alpha = imaging.refine_alpha(rgb, _closeup_aware(matte, probs), trim_thin=True)
                garments.append(_finish(rgb, alpha, "item", enhance=enhance, straighten=straighten, finish=finish))
        lap("refine")
        # The room light's colour, judged from the background around everything that was found.
        foreground = matte if not person else np.maximum(matte, 1 - probs[0])
        gains = imaging.white_balance_gains(rgb, foreground)
        for g in garments:
            g.white_balance = gains
            g.steps["white_balance"] = list(gains) if gains else None
            self._tag(g)
        lap("tag")
        order = ["top", "dress", "bottom", "shoes", "item", "hat", "bag", "scarf"]
        garments.sort(key=lambda g: order.index(g.kind))
        return Result(mode=used, garments=garments, timings=timings)
