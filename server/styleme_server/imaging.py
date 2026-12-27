"""Model-independent image operations: loading, mask refinement, straightening, cropping, enhancement, composition.

Everything here is deterministic and works on numpy arrays, so it is unit-tested without the ML models.
Design rules: never invent fabric and never distort the garment. The "studio finish" deliberately makes a garment
look newly bought (crisper outline, softer creases, no lint, fresher colour) but keeps its hue, prints and shape.
"""

from __future__ import annotations

import io
from dataclasses import dataclass

import cv2
import numpy as np
from PIL import Image, ImageOps

MAX_INPUT = 2048
PREVIEW_SIZE = (1024, 1280)  # width, height: 4:5, matches the closet cards
THUMB_SIZE = (512, 640)
BACKDROP = (233, 233, 233)  # #E9E9E9
FILL = 0.86  # share of the canvas the garment may occupy along its limiting side


class InvalidImage(ValueError):
    pass


def load_image(data: bytes) -> np.ndarray:
    """Decodes bytes to RGB uint8, applying EXIF orientation and capping the longest side at 2048 px."""
    try:
        img = Image.open(io.BytesIO(data))
        img.load()
    except Exception as exc:  # noqa: BLE001 - any decoder error means the upload is unusable
        raise InvalidImage("The image could not be decoded.") from exc
    img = ImageOps.exif_transpose(img).convert("RGB")
    if min(img.size) < 32:
        raise InvalidImage("The image is too small.")
    img.thumbnail((MAX_INPUT, MAX_INPUT), Image.Resampling.LANCZOS)
    return np.asarray(img, dtype=np.uint8).copy()


# ---------------------------------------------------------------------------------------------------------------
# Mask refinement


def guided_filter(guide: np.ndarray, src: np.ndarray, radius: int, eps: float) -> np.ndarray:
    """Edge-aware smoothing of `src` (float mask) following the edges of a grey `guide` (He et al., 2010)."""
    ksize = (2 * radius + 1, 2 * radius + 1)
    mean = lambda x: cv2.blur(x, ksize)  # noqa: E731
    mean_i, mean_p = mean(guide), mean(src)
    var_i = mean(guide * guide) - mean_i * mean_i
    cov_ip = mean(guide * src) - mean_i * mean_p
    a = cov_ip / (var_i + eps)
    b = mean_p - a * mean_i
    return mean(a) * guide + mean(b)


def guided_filter_color(guide: np.ndarray, src: np.ndarray, radius: int, eps: float, work: int = 640) -> np.ndarray:
    """Colour guided filter (He et al., 2010, section 3.5): the mask follows edges in any colour channel, so a red
    garment against green leaves of the same brightness still gets a clean edge. `guide` is float RGB in 0..1.

    Uses the "fast guided filter" (He & Sun, 2015): the linear coefficients are computed at a working resolution of
    at most `work` px and upsampled, then applied to the full-resolution guide, so detail is kept but the cost is
    independent of the photo size."""
    h, w = src.shape
    f = max(1.0, max(h, w) / work)
    if f > 1:
        size = (max(1, round(w / f)), max(1, round(h / f)))
        g_small = cv2.resize(guide, size, interpolation=cv2.INTER_AREA)
        p_small = cv2.resize(src, size, interpolation=cv2.INTER_AREA)
        r = max(1, round(radius / f))
    else:
        g_small, p_small, r = guide, src, radius
    ksize = (2 * r + 1, 2 * r + 1)
    mean = lambda x: cv2.blur(x, ksize)  # noqa: E731
    i = [np.ascontiguousarray(g_small[..., c]) for c in range(3)]
    mi = [mean(c) for c in i]
    mp = mean(p_small)
    cov = np.stack([mean(i[c] * p_small) - mi[c] * mp for c in range(3)], axis=-1)[..., None]
    var = {}
    for a in range(3):
        for b in range(a, 3):
            var[a, b] = mean(i[a] * i[b]) - mi[a] * mi[b] + (eps if a == b else 0.0)
    sigma = np.stack([np.stack([var[min(a, b), max(a, b)] for b in range(3)], axis=-1) for a in range(3)], axis=-2)
    a_coef = np.linalg.solve(sigma, cov)[..., 0]
    b_coef = mp - sum(a_coef[..., c] * mi[c] for c in range(3))
    mean_a = [mean(np.ascontiguousarray(a_coef[..., c])) for c in range(3)]
    mean_b = mean(b_coef.astype(np.float32))
    if f > 1:
        mean_a = [cv2.resize(m, (w, h), interpolation=cv2.INTER_LINEAR) for m in mean_a]
        mean_b = cv2.resize(mean_b, (w, h), interpolation=cv2.INTER_LINEAR)
    return sum(mean_a[c] * guide[..., c] for c in range(3)) + mean_b


def smooth_contour(binary: np.ndarray, sigma: float) -> np.ndarray:
    """Removes stair-steps and 1-2 px notches from a mask outline without moving real edges: blur the signed
    distance to the edge and take its zero level again."""
    if sigma <= 0:
        return binary
    inside = cv2.distanceTransform(binary.astype(np.uint8), cv2.DIST_L2, 5)
    outside = cv2.distanceTransform((1 - binary).astype(np.uint8), cv2.DIST_L2, 5)
    sdf = cv2.GaussianBlur(inside - outside, (0, 0), sigma)
    return (sdf > 0).astype(np.uint8)


def keep_main_components(binary: np.ndarray, min_share: float = 0.08) -> np.ndarray:
    """Keeps the largest connected region plus any region at least `min_share` of its size (e.g. the second shoe).

    Removes specks of background the segmenter picked up. Returns a uint8 0/1 mask.
    """
    count, labels, stats, _ = cv2.connectedComponentsWithStats(binary.astype(np.uint8), connectivity=8)
    if count <= 1:
        return np.zeros_like(binary, dtype=np.uint8)
    areas = stats[1:, cv2.CC_STAT_AREA]
    largest = areas.max()
    keep = [i + 1 for i, a in enumerate(areas) if a >= largest * min_share]
    return np.isin(labels, keep).astype(np.uint8)


def fill_small_holes(mask: np.ndarray, max_share: float = 0.002) -> np.ndarray:
    """Fills pinholes inside the garment but keeps real openings (e.g. between an arm and the body)."""
    inverse = (1 - mask).astype(np.uint8)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(inverse, connectivity=4)
    h, w = mask.shape
    limit = max_share * h * w
    out = mask.copy()
    for i in range(1, count):
        x, y, cw, ch, area = stats[i]
        touches_border = x == 0 or y == 0 or x + cw == w or y + ch == h
        if not touches_border and area <= limit:
            out[labels == i] = 1
    return out


def remove_thin_protrusions(core: np.ndarray, rel: float = 0.025) -> np.ndarray:
    """Drops long thin parts sticking out of the garment (a hanger hook, a string) but keeps its real outline.

    A morphological opening finds everything thinner than ~2.5% of the garment; only the elongated pieces of that
    difference are removed, so corners and edges (small nibbles) stay exactly as photographed.
    """
    ys, xs = np.nonzero(core)
    if len(xs) == 0:
        return core
    k = max(3, int(rel * max(np.ptp(ys) + 1, np.ptp(xs) + 1)))
    opened = cv2.morphologyEx(core, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    thin = (core > 0) & (opened == 0)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(thin.astype(np.uint8), connectivity=8)
    out = core.copy()
    for i in range(1, count):
        x, y, w, h, area = stats[i]
        if max(w, h) >= 2.5 * k and area < 0.04 * core.sum():
            out[labels == i] = 0
    return keep_main_components(out, 0.08) if out.any() else core


def refine_alpha(
    rgb: np.ndarray, prob: np.ndarray, min_share: float = 0.08, edge_scale: float = 1.0, trim_thin: bool = False
) -> np.ndarray:
    """Turns a soft probability map into a clean alpha matte.

    1. Binary core at 0.5, drop small disconnected specks, fill pinholes, optionally trim hanger hooks.
    2. Smooth the core's outline (signed-distance blur) so model stair-steps and notches disappear.
    3. Colour guided filter against the photo so the edge follows the real fabric edge (sleeves, collars), even
       where garment and background have the same brightness.
    4. Smoothstep the result: flat areas fully opaque/transparent, a narrow anti-aliased edge.
    All of this runs on the garment's bounding box only.
    """
    h, w = prob.shape
    core = keep_main_components(prob > 0.5, min_share)
    if core.sum() == 0:
        return np.zeros(prob.shape, np.float32)
    core = fill_small_holes(core)
    if trim_thin:
        core = remove_thin_protrusions(core)
    core = smooth_contour(core, sigma=max(1.0, max(h, w) / 900))

    k = 9 if edge_scale <= 1 else 15
    radius = max(2, round(max(h, w) / 512 * edge_scale))
    ys, xs = np.where(core > 0)
    pad = k + 2 * radius + 4
    y0, y1 = max(0, ys.min() - pad), min(h, ys.max() + 1 + pad)
    x0, x1 = max(0, xs.min() - pad), min(w, xs.max() + 1 + pad)
    core_c = core[y0:y1, x0:x1]
    prob_c = prob[y0:y1, x0:x1].astype(np.float32)

    # Only allow soft edges close to the kept regions.
    band = cv2.dilate(core_c, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    soft = np.where(band > 0, prob_c, 0).astype(np.float32)
    if trim_thin:  # removed protrusions must not come back through the soft edge band
        soft = np.where(cv2.dilate(core_c, np.ones((5, 5), np.uint8)) > 0, soft, 0)
    soft = np.maximum(soft, core_c.astype(np.float32) * 0.98)  # the core stays solid

    guide = rgb[y0:y1, x0:x1].astype(np.float32) / 255.0
    alpha_c = guided_filter_color(guide, soft, radius, 2e-3)
    alpha_c = np.clip(alpha_c, 0, 1) * (band > 0)
    # Smoothstep between 0.08 and 0.92: removes faint haze and solidifies the inside, keeps a short ramp.
    t = np.clip((alpha_c - 0.08) / 0.84, 0, 1)
    alpha_c = t * t * (3 - 2 * t)

    alpha = np.zeros((h, w), np.float32)
    alpha[y0:y1, x0:x1] = alpha_c
    return alpha


def touches_border(alpha: np.ndarray, margin: int = 3) -> bool:
    """True when the garment runs off the photo's edge (so part of it is not in the picture)."""
    m = alpha > 0.5
    return bool(m[:margin].any() or m[-margin:].any() or m[:, :margin].any() or m[:, -margin:].any())


def decontaminate(rgb: np.ndarray, alpha: np.ndarray) -> np.ndarray:
    """Replaces background colour bleeding into semi-transparent edge pixels with nearby garment colour."""
    solid = (alpha > 0.95).astype(np.float32)
    if solid.sum() == 0:
        return rgb
    k = max(7, (max(rgb.shape[:2]) // 128) * 2 + 1)
    solid = cv2.erode(solid, np.ones((3, 3), np.uint8))  # sample colour from inside the garment, not its rim
    weight = cv2.blur(solid, (k, k))
    out = rgb.astype(np.float32)
    est = np.stack([cv2.blur(out[..., c] * solid, (k, k)) for c in range(3)], -1) / np.maximum(weight, 1e-4)[..., None]
    edge = ((alpha > 0) & (alpha <= 0.95) & (weight > 0.05))[..., None]
    return np.where(edge, est, out).clip(0, 255).astype(np.uint8)


# ---------------------------------------------------------------------------------------------------------------
# Geometry


@dataclass(frozen=True)
class Straightening:
    angle: float  # degrees, counter-clockwise; 0 when not applied
    symmetry_before: float
    symmetry_after: float
    applied: bool


def _mirror_iou(mask: np.ndarray) -> float:
    ys, xs = np.nonzero(mask)
    if len(xs) == 0:
        return 0.0
    cx = int(round(xs.mean()))
    h, w = mask.shape
    half = min(cx, w - cx)
    if half < 4:
        return 0.0
    left = mask[:, cx - half : cx]
    right = mask[:, cx : cx + half][:, ::-1]
    inter = np.logical_and(left, right).sum()
    union = np.logical_or(left, right).sum()
    return float(inter / union) if union else 0.0


def _rotate(img: np.ndarray, angle: float, interpolation: int = cv2.INTER_LINEAR) -> np.ndarray:
    h, w = img.shape[:2]
    m = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1.0)
    cos, sin = abs(m[0, 0]), abs(m[0, 1])
    nw, nh = int(h * sin + w * cos), int(h * cos + w * sin)
    m[0, 2] += nw / 2 - w / 2
    m[1, 2] += nh / 2 - h / 2
    return cv2.warpAffine(img, m, (nw, nh), flags=interpolation, borderMode=cv2.BORDER_CONSTANT, borderValue=0)


def estimate_straightening(alpha: np.ndarray, max_angle: float = 20.0) -> Straightening:
    """Finds the rotation that makes the garment's silhouette most left-right symmetric.

    Most garments laid flat or hung (tees, shirts, trousers, a pair of shoes) are mirror-symmetric, so the best
    symmetry axis is a reliable "upright" cue. The rotation is applied only when it clearly helps: the silhouette
    must become well symmetric (IoU >= 0.80) and improve by at least 0.03; otherwise the photo is left as it is.
    """
    mask = (alpha > 0.5).astype(np.uint8)
    ys, xs = np.nonzero(mask)
    if len(xs) < 100:
        return Straightening(0.0, 0.0, 0.0, False)
    crop = mask[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1]
    scale = 256 / max(crop.shape)
    small = cv2.resize(crop, None, fx=scale, fy=scale, interpolation=cv2.INTER_NEAREST)
    small = cv2.copyMakeBorder(small, 64, 64, 64, 64, cv2.BORDER_CONSTANT, value=0)
    base = _mirror_iou(small)
    best_angle, best = 0.0, base
    for angle in np.arange(-max_angle, max_angle + 0.01, 0.5):
        if angle == 0:
            continue
        score = _mirror_iou(_rotate(small, float(angle), cv2.INTER_NEAREST))
        if score > best + 1e-6:
            best_angle, best = float(angle), score
    applied = abs(best_angle) >= 1.0 and best >= 0.80 and best - base >= 0.03
    return Straightening(best_angle if applied else 0.0, base, best, applied)


def rotate_rgba(rgba: np.ndarray, angle: float) -> np.ndarray:
    return rgba if angle == 0 else _rotate(rgba, angle, cv2.INTER_CUBIC)


def crop_to_content(rgba: np.ndarray, margin: int = 2) -> np.ndarray:
    """Crops transparent space around the garment."""
    ys, xs = np.nonzero(rgba[..., 3] > 8)
    if len(xs) == 0:
        raise InvalidImage("No garment was found in this photo.")
    h, w = rgba.shape[:2]
    y0, y1 = max(0, ys.min() - margin), min(h, ys.max() + 1 + margin)
    x0, x1 = max(0, xs.min() - margin), min(w, xs.max() + 1 + margin)
    return rgba[y0:y1, x0:x1].copy()


# ---------------------------------------------------------------------------------------------------------------
# Enhancement (conservative: no colour shifts, no generated detail)


def enhance(rgb: np.ndarray, alpha: np.ndarray) -> np.ndarray:
    """Light noise reduction plus gentle local contrast and sharpening on lightness only.

    Hue and saturation are untouched, and global brightness is not changed, so a black shirt stays black and a
    cream one stays cream. Wrinkles are deliberately not "removed": that would require generating fabric.
    """
    denoised = cv2.bilateralFilter(rgb, d=5, sigmaColor=18, sigmaSpace=5)
    lab = cv2.cvtColor(denoised, cv2.COLOR_RGB2LAB)
    l_channel = lab[..., 0]
    clahe = cv2.createCLAHE(clipLimit=1.4, tileGridSize=(8, 8)).apply(l_channel)
    l_mix = cv2.addWeighted(l_channel, 0.6, clahe, 0.4, 0)
    # Keep the garment's average lightness exactly where it was.
    inside = alpha > 0.5
    if inside.any():
        shift = float(l_channel[inside].mean()) - float(l_mix[inside].mean())
        l_mix = np.clip(l_mix.astype(np.float32) + shift, 0, 255).astype(np.uint8)
    blur = cv2.GaussianBlur(l_mix, (0, 0), 1.2)
    lab[..., 0] = cv2.addWeighted(l_mix, 1.35, blur, -0.35, 0)
    return cv2.cvtColor(lab, cv2.COLOR_LAB2RGB)


# Parameters of the two clean-up levels. "strong" irons harder: wider and more forceful crease flattening, a pass
# for big folds, slightly softened weave, larger lint, a smoother outline and fresher colour.
FINISH_LEVELS: dict[str, dict] = {
    "standard": dict(
        lint_div=400, lint_thr=3.0, radii=(0.03, 0.06), eps=(0.008, 0.01), fold_pass=False, crease_full=8.0,
        crease_ramp=6.0, edge_thr=1.5, edge_ramp=1.5, crease_amount=0.9, texture=0.15, light=0.5, chroma=0.18,
        outline_open_div=160, outline_sigma_div=650, edge_reach=0.03,
    ),
    "strong": dict(
        lint_div=260, lint_thr=2.0, radii=(0.04, 0.09), eps=(0.015, 0.025), fold_pass=True, crease_full=20.0,
        crease_ramp=12.0, edge_thr=3.0, edge_ramp=2.0, crease_amount=1.0, texture=-0.1, light=0.85, chroma=0.25,
        outline_open_div=110, outline_sigma_div=380, edge_reach=0.012,
    ),
}


def smooth_silhouette(alpha: np.ndarray, level: str = "standard") -> np.ndarray:
    """Turns a frizzy, jagged cut-out edge into the clean outline of a product photo.

    A small morphological opening removes loose fibres and fuzz, then blurring and re-thresholding at 0.5 smooths
    stair-steps, while the garment's shape (sleeves, collar, openings) stays where it was. A narrow ramp keeps the
    edge anti-aliased.
    """
    cfg = FINISH_LEVELS[level]
    size = max(alpha.shape)
    # Opening removes fibres and fuzz up to ~1% of the photo thick; real parts of the garment are far wider.
    k = max(3, round(size / cfg["outline_open_div"])) | 1
    solid = cv2.morphologyEx((alpha > 0.5).astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    if solid.any():
        solid = keep_main_components(solid, 0.08)
        alpha = alpha * (cv2.dilate(solid, np.ones((3, 3), np.uint8)) > 0)
    sigma = max(1.0, size / cfg["outline_sigma_div"])
    blurred = cv2.GaussianBlur(alpha.astype(np.float32), (0, 0), sigma)
    out = np.clip((blurred - 0.5) / 0.24 + 0.5, 0, 1)
    out[out < 0.02] = 0
    out[out > 0.98] = 1
    return out.astype(np.float32)


def _fill_outside(channel: np.ndarray, inside: np.ndarray, sigma: float) -> np.ndarray:
    """Extends the garment's values past its edge so large filters do not pull the background into the rim."""
    w = inside.astype(np.float32)
    num = cv2.GaussianBlur(channel * w, (0, 0), sigma)
    den = cv2.GaussianBlur(w, (0, 0), sigma)
    filled = num / np.maximum(den, 1e-4)
    far = den < 1e-3
    if far.any():
        filled[far] = float(channel[inside].mean()) if inside.any() else 0.0
    return np.where(inside, channel, filled).astype(np.float32)


def studio_finish(rgb: np.ndarray, alpha: np.ndarray, strength: float = 1.0, level: str = "standard") -> np.ndarray:
    """Makes a garment photo look like a new item in an online shop, without inventing fabric.

    1. Lint and pilling: tiny bright specks on dark fabric (and dark specks on light fabric) are removed.
    2. Creases: soft shading from wrinkles is flattened with an edge-preserving filter, so seams, prints and logos
       (strong edges) stay sharp while the fine weave texture is put back on top.
    3. Uneven light: a slow light-to-dark gradient across the garment is evened out.
    4. Colour: slightly more contrast and chroma, and faded blacks are deepened, like unwashed fabric. Hue is kept.
    5. A light sharpen for a crisp catalogue look.

    `level` picks the parameter set in FINISH_LEVELS ("standard" or "strong").
    """
    cfg = FINISH_LEVELS[level]
    if strength <= 0:
        return rgb
    inside = alpha > 0.5
    if inside.sum() < 64:
        return rgb
    h, w = alpha.shape
    size = max(h, w)
    lab = cv2.cvtColor(rgb.astype(np.float32) / 255.0, cv2.COLOR_RGB2LAB)  # L 0..100, a/b about -128..127
    L, A, B = lab[..., 0], lab[..., 1], lab[..., 2]
    L = _fill_outside(L, inside, size * 0.01)

    # 1. Lint / pilling.
    k = max(3, round(size / cfg["lint_div"])) | 1
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
    tophat = L - cv2.morphologyEx(L, cv2.MORPH_OPEN, kernel)
    blackhat = cv2.morphologyEx(L, cv2.MORPH_CLOSE, kernel) - L
    thr = cfg["lint_thr"]
    L = L - np.clip(tophat - thr, 0, None) * 0.9 * strength + np.clip(blackhat - thr, 0, None) * 0.9 * strength

    # 2. Creases: guided filter smooths low-contrast shading, keeps high-contrast edges.
    ln = L / 100.0
    r1, r2 = cfg["radii"]
    e1, e2 = cfg["eps"]
    base = guided_filter(ln, ln, max(4, round(size * r1)), e1)  # fine creases
    base = guided_filter(base, base, max(6, round(size * r2)), e2)  # broad folds
    if cfg["fold_pass"]:  # big folds from a garment that was crumpled or hung up
        base = guided_filter(base, base, max(8, round(size * 0.14)), 0.03)
    fine_sigma = max(1.0, size / 1400)
    texture = ln - cv2.GaussianBlur(ln, (0, 0), fine_sigma)
    shading = (ln - base - texture) * 100.0  # crease shading, in L units
    # Creases are soft and low-contrast. Prints, logos and seams have crisp edges, so the area around any crisp
    # edge is protected, as is anything far brighter or darker than its surroundings.
    k2 = max(3, round(size / 200)) | 1  # specks smaller than this are not "prints"
    k2e = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k2, k2))
    soft_l = cv2.morphologyEx(cv2.morphologyEx(L, cv2.MORPH_OPEN, k2e), cv2.MORPH_CLOSE, k2e)
    soft_l = cv2.GaussianBlur(soft_l, (0, 0), max(1.0, size / 1200))
    grad = np.sqrt(cv2.Sobel(soft_l, cv2.CV_32F, 1, 0) ** 2 + cv2.Sobel(soft_l, cv2.CV_32F, 0, 1) ** 2) / 8.0
    grad = np.where(cv2.erode(inside.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0, grad, 0)  # not the outline
    reach = max(3, round(size * cfg["edge_reach"])) | 1
    near_edge = cv2.dilate(grad, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (reach, reach)))
    near_edge = cv2.GaussianBlur(near_edge, (0, 0), reach / 3)
    # L units per 1/1000 of the garment
    edge_ok = np.clip(1 - (near_edge * (size / 1000) - cfg["edge_thr"]) / cfg["edge_ramp"], 0, 1)
    crease_weight = np.clip(1 - (np.abs(shading) - cfg["crease_full"]) / cfg["crease_ramp"], 0, 1) * edge_ok
    s = cfg["crease_amount"] * min(strength, 1.0)
    L = L - shading * crease_weight * s + texture * (100.0 * cfg["texture"]) * s

    # 3. Uneven lighting across the garment.
    low = cv2.GaussianBlur(_fill_outside(L, inside, size * 0.02), (0, 0), size * 0.12)
    mean_l = float(L[inside].mean())
    L = L - (low - mean_l) * cfg["light"] * min(strength, 1.0)

    # 4. Tone and colour.
    mean_l = float(L[inside].mean())
    L = mean_l + (L - mean_l) * (1 + 0.12 * strength)
    if mean_l < 40:  # faded black / navy: deepen towards a new-fabric black
        L = L * (1 - 0.1 * strength)
    # Faded, muted colours are freshened most; already vivid ones barely change (and cannot clip out of gamut).
    chroma = np.sqrt(A * A + B * B)
    chroma_gain = 1 + cfg["chroma"] * strength * (1 - np.clip(chroma / 55.0, 0, 1))
    A, B = A * chroma_gain, B * chroma_gain

    # 5. Sharpen lightness.
    blur = cv2.GaussianBlur(L, (0, 0), max(1.0, size / 1600))
    L = L + (L - blur) * 0.5 * strength

    out = cv2.merge([np.clip(L, 0, 100), np.clip(A, -127, 127), np.clip(B, -127, 127)])
    out = cv2.cvtColor(out, cv2.COLOR_LAB2RGB)
    return (np.clip(out, 0, 1) * 255).round().astype(np.uint8)


# ---------------------------------------------------------------------------------------------------------------
# Composition


def frame_window(
    box: tuple[int, int, int, int], image_shape: tuple[int, int], pad: float, aspect: float = PREVIEW_SIZE[0] / PREVIEW_SIZE[1]
) -> tuple[int, int, int, int]:
    """A window (x0, y0, x1, y1) of the given aspect around `box` plus `pad` of its size on each side.

    The window may extend past the photo; `cut_window` pads that part with transparency. It is moved inside the
    photo where possible so the frame shows as much of the real picture as it can.
    """
    x0, y0, x1, y1 = box
    bw, bh = x1 - x0, y1 - y0
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    ww, wh = bw * (1 + 2 * pad), bh * (1 + 2 * pad)
    if ww / wh < aspect:
        ww = wh * aspect
    else:
        wh = ww / aspect
    ih, iw = image_shape
    nx0, ny0 = cx - ww / 2, cy - wh / 2
    if ww <= iw:
        nx0 = min(max(nx0, 0), iw - ww)
    if wh <= ih:
        ny0 = min(max(ny0, 0), ih - wh)
    return round(nx0), round(ny0), round(nx0 + ww), round(ny0 + wh)


def cut_window(rgba: np.ndarray, window: tuple[int, int, int, int]) -> np.ndarray:
    """Crops `window` out of `rgba`, padding any part outside the image with transparent pixels."""
    x0, y0, x1, y1 = window
    h, w = rgba.shape[:2]
    out = np.zeros((y1 - y0, x1 - x0, 4), np.uint8)
    sx0, sy0, sx1, sy1 = max(0, x0), max(0, y0), min(w, x1), min(h, y1)
    if sx1 > sx0 and sy1 > sy0:
        out[sy0 - y0 : sy1 - y0, sx0 - x0 : sx1 - x0] = rgba[sy0:sy1, sx0:sx1]
    return out


def compose_framed(rgba: np.ndarray, size: tuple[int, int] = PREVIEW_SIZE) -> np.ndarray:
    """Places an already framed picture (e.g. the wearer, cropped around one garment) edge to edge on the backdrop,
    like an on-model shot in an online shop: no extra padding, so the person runs naturally off the frame."""
    cw, ch = size
    h, w = rgba.shape[:2]
    interp = cv2.INTER_AREA if w > cw else cv2.INTER_CUBIC
    a_src = rgba[..., 3].astype(np.float32) / 255
    premult = cv2.resize(rgba[..., :3].astype(np.float32) * a_src[..., None], (cw, ch), interpolation=interp)
    alpha = np.clip(cv2.resize(a_src, (cw, ch), interpolation=interp), 0, 1)
    return _on_backdrop(premult, alpha)


def _on_backdrop(premult: np.ndarray, alpha_full: np.ndarray) -> np.ndarray:
    ch, cw = alpha_full.shape
    canvas = np.empty((ch, cw, 3), np.float32)
    canvas[:] = BACKDROP
    shadow = np.roll(alpha_full, round(ch * 0.008), axis=0)
    shadow = cv2.GaussianBlur(shadow, (0, 0), ch * 0.012) * 0.16
    canvas *= (1 - shadow)[..., None]
    out = premult + canvas * (1 - alpha_full[..., None])
    return out.clip(0, 255).astype(np.uint8)


def compose_preview(rgba: np.ndarray, size: tuple[int, int] = PREVIEW_SIZE) -> np.ndarray:
    """Centres the garment on the #E9E9E9 catalogue backdrop with consistent padding and a soft contact shadow."""
    cw, ch = size
    h, w = rgba.shape[:2]
    scale = min(cw * FILL / w, ch * FILL / h)
    nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
    interp = cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC
    # Resize premultiplied colour so transparent pixels cannot bleed a dark or background fringe into the edge.
    a_src = rgba[..., 3].astype(np.float32) / 255
    premult = cv2.resize(rgba[..., :3].astype(np.float32) * a_src[..., None], (nw, nh), interpolation=interp)
    a_small = np.clip(cv2.resize(a_src, (nw, nh), interpolation=interp), 0, 1)
    x0, y0 = (cw - nw) // 2, (ch - nh) // 2
    alpha_full = np.zeros((ch, cw), np.float32)
    alpha_full[y0 : y0 + nh, x0 : x0 + nw] = a_small
    fg = np.zeros((ch, cw, 3), np.float32)
    fg[y0 : y0 + nh, x0 : x0 + nw] = premult
    # Shadow: the silhouette, offset slightly down, blurred, at low opacity.
    return _on_backdrop(fg, alpha_full)


def encode_png(rgba: np.ndarray) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(rgba, "RGBA").save(buf, "PNG", optimize=False, compress_level=6)
    return buf.getvalue()


def encode_jpeg(rgb: np.ndarray, quality: int = 90) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(rgb, "RGB").save(buf, "JPEG", quality=quality, optimize=True)
    return buf.getvalue()


def white_balance_gains(rgb: np.ndarray, foreground: np.ndarray) -> tuple[float, float, float] | None:
    """Per-channel gains that remove the colour cast of the room light, or None when there is no clear cast.

    Room light tints everything (warm bulbs make navy look purple-grey, daylight through a window makes white look
    blue). The light's colour is estimated from the *background* around the garment (walls, floor, bed), using only
    its near-neutral pixels: strongly coloured surfaces (a blue wall) are left out, so they are not mistaken for a
    cast. The estimate is a shades-of-grey mean (Minkowski p = 6) in linear light. Gains are capped at +-20 % so a
    wrong guess can never change a colour's name drastically.
    """
    lin = (rgb.astype(np.float32) / 255.0) ** 2.2
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
    value, saturation = hsv[..., 2], hsv[..., 1]
    usable = (foreground < 0.1) & (saturation < 90) & (value > 25) & (value < 250)
    if usable.mean() < 0.05:  # too little background to judge the light
        return None
    px = lin[usable]
    illuminant = np.power(np.mean(px**6, axis=0), 1 / 6)
    if not np.all(illuminant > 1e-4):
        return None
    gains = np.clip(illuminant.mean() / illuminant, 0.8, 1.25)
    if np.abs(gains - 1).max() < 0.03:  # neutral enough: leave colours exactly as photographed
        return None
    return tuple(round(float(g), 4) for g in gains)  # type: ignore[return-value]


def apply_white_balance(rgb: np.ndarray, gains: tuple[float, float, float] | None) -> np.ndarray:
    """Applies `white_balance_gains` in linear light (so dark and bright tones shift consistently)."""
    if gains is None:
        return rgb
    lin = (rgb.astype(np.float32) / 255.0) ** 2.2 * np.asarray(gains, np.float32)
    return (np.clip(lin, 0, 1) ** (1 / 2.2) * 255).round().astype(np.uint8)


def color_sample(
    rgba: np.ndarray, size: int = 64, gains: tuple[float, float, float] | None = None
) -> tuple[int, int, bytes]:
    """A small RGBA copy (longest side `size`) the app uses for colour extraction, with the room light's colour
    cast removed when `gains` are given (the stored images keep the colours as photographed)."""
    h, w = rgba.shape[:2]
    scale = size / max(h, w)
    small = cv2.resize(rgba, (max(1, round(w * scale)), max(1, round(h * scale))), interpolation=cv2.INTER_AREA)
    if gains is not None:
        small = np.dstack([apply_white_balance(small[..., :3], gains), small[..., 3]])
    return small.shape[1], small.shape[0], small.tobytes()
