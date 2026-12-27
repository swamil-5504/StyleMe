"""Model registry and first-run downloader. Models are cached in server/models (git-ignored)."""

from __future__ import annotations

import sys
import urllib.request
from dataclasses import dataclass
from pathlib import Path

MODELS_DIR = Path(__file__).resolve().parent.parent / "models"


@dataclass(frozen=True)
class ModelFile:
    name: str
    url: str
    approx_mb: int


@dataclass(frozen=True)
class ModelSpec:
    key: str
    title: str
    license: str
    source: str
    files: tuple[ModelFile, ...]


HF = "https://huggingface.co"

SEGMENTATION = ModelSpec(
    key="birefnet-lite",
    title="BiRefNet general (Swin-T backbone), ONNX export from rembg",
    license="MIT",
    source="https://github.com/ZhengPeng7/BiRefNet",
    files=(
        ModelFile(
            "birefnet-lite.onnx",
            "https://github.com/danielgatis/rembg/releases/download/v0.0.0/BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx",
            224,
        ),
    ),
)

FAST_SEGMENTATION = ModelSpec(
    key="isnet-general",
    title="IS-Net (DIS) general use, ONNX export from rembg",
    license="Apache-2.0",
    source="https://github.com/xuebinqin/DIS",
    files=(
        ModelFile(
            "isnet-general.onnx",
            "https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx",
            171,
        ),
    ),
)

GARMENT_PARSER = ModelSpec(
    key="segformer-clothes",
    title="SegFormer-B2 fine-tuned for clothes segmentation (ATR labels)",
    license="Model card 'other'; trained on the ATR research dataset: personal / non-commercial use",
    source="https://huggingface.co/mattmdjaga/segformer_b2_clothes",
    files=(ModelFile("segformer-clothes.onnx", f"{HF}/Xenova/segformer_b2_clothes/resolve/main/onnx/model.onnx", 110),),
)

TAGGER = ModelSpec(
    key="fashion-clip",
    title="FashionCLIP (CLIP ViT-B/32 fine-tuned on fashion products)",
    license="MIT",
    source="https://huggingface.co/patrickjohncyh/fashion-clip",
    files=(
        ModelFile("fashion-clip.onnx", f"{HF}/patrickjohncyh/fashion-clip/resolve/main/onnx/model.onnx", 606),
        ModelFile("fashion-clip-tokenizer.json", f"{HF}/patrickjohncyh/fashion-clip/resolve/main/onnx/tokenizer.json", 3),
    ),
)

MARQO = f"{HF}/Marqo/marqo-fashionSigLIP/resolve/main"

TAGGER_SIGLIP = ModelSpec(
    key="fashion-siglip",
    title="Marqo-FashionSigLIP (SigLIP ViT-B/16 fine-tuned on fashion products), ONNX from Marqo",
    license="Apache-2.0",
    source="https://huggingface.co/Marqo/marqo-fashionSigLIP",
    files=(
        ModelFile("fashion-siglip-vision.onnx", f"{MARQO}/onnx/vision_model.onnx", 354),
        ModelFile("fashion-siglip-text.onnx", f"{MARQO}/onnx/text_model.onnx", 421),
        ModelFile("fashion-siglip-tokenizer.json", f"{MARQO}/tokenizer.json", 3),
    ),
)

# Downloaded at startup. FashionCLIP (TAGGER) is optional: only fetched when the server runs with --tagger fashion-clip.
ALL_MODELS = (SEGMENTATION, FAST_SEGMENTATION, GARMENT_PARSER, TAGGER_SIGLIP)
OPTIONAL_MODELS = (TAGGER,)


def _download(file: ModelFile) -> Path:
    target = MODELS_DIR / file.name
    if target.exists() and target.stat().st_size > 0:
        return target
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    partial = target.with_suffix(target.suffix + ".part")
    print(f"  downloading {file.name} (~{file.approx_mb} MB)…", flush=True)
    request = urllib.request.Request(file.url, headers={"User-Agent": "styleme-server"})
    with urllib.request.urlopen(request, timeout=60) as response, open(partial, "wb") as out:
        total = int(response.headers.get("Content-Length") or 0)
        done = 0
        last = -1
        while chunk := response.read(1 << 20):
            out.write(chunk)
            done += len(chunk)
            if total:
                pct = done * 100 // total
                if pct // 10 != last:
                    last = pct // 10
                    print(f"    {pct}%", flush=True)
    partial.replace(target)
    return target


def ensure(spec: ModelSpec) -> list[Path]:
    """Returns local paths of the spec's files, downloading missing ones."""
    return [_download(f) for f in spec.files]


if __name__ == "__main__":
    for spec in ALL_MODELS:
        print(f"{spec.title} [{spec.license}]")
        ensure(spec)
    print("All models ready in", MODELS_DIR)
    sys.exit(0)
