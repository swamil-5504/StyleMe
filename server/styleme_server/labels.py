"""Zero-shot prompts. Option ids must match the app's catalogue (src/features/wardrobe/catalog.ts)."""

from __future__ import annotations


def _variants(*phrases: str) -> list[str]:
    out: list[str] = []
    for p in phrases:
        out += [f"a photo of {p}", f"a product photo of {p}"]
    return out


CATEGORY_GROUP = {
    "tshirt": "tops", "shirt": "tops", "polo": "tops", "hoodie": "tops", "sweater": "tops",
    "jeans": "bottoms", "trousers": "bottoms", "shorts": "bottoms", "skirt": "bottoms",
    "dress": "dresses", "jacket": "outerwear", "coat": "outerwear",
    "sneakers": "shoes", "formal-shoes": "shoes", "boots": "shoes", "sandals": "shoes",
    "accessory": "accessories",
}  # fmt: skip

PROMPTS: dict[str, dict[str, list[str]]] = {
    "category": {
        "tshirt": _variants("a t-shirt", "a short sleeve crew neck t-shirt", "a graphic tee"),
        "shirt": _variants("a button-up shirt", "a collared button-down shirt", "a dress shirt"),
        "polo": _variants("a polo shirt", "a pique polo shirt with a collar and buttons"),
        "hoodie": _variants("a hoodie", "a hooded sweatshirt"),
        "sweater": _variants("a sweater", "a knitted jumper", "a crewneck sweatshirt", "a cardigan"),
        "jeans": _variants("jeans", "denim jeans"),
        "trousers": _variants("trousers", "chino pants", "tailored dress pants", "cargo pants", "joggers"),
        "shorts": _variants("shorts", "denim shorts"),
        "skirt": _variants("a skirt", "a midi skirt"),
        "dress": _variants("a dress", "a summer dress"),
        "jacket": _variants("a jacket", "a denim jacket", "a bomber jacket", "a blazer", "a leather jacket"),
        "coat": _variants("a coat", "a long overcoat", "a trench coat", "a puffer coat"),
        "sneakers": _variants("sneakers", "trainers", "running shoes"),
        "formal-shoes": _variants("formal leather shoes", "oxford shoes", "loafers", "high heels"),
        "boots": _variants("boots", "ankle boots", "chelsea boots"),
        "sandals": _variants("sandals", "flip flops", "slides"),
        "accessory": _variants("a hat", "a cap", "a handbag", "a scarf", "a belt", "a watch"),
    },
    "pattern": {
        "solid": _variants("a plain solid colour garment"),
        "striped": _variants("a striped garment", "a garment with stripes"),
        "checked": _variants("a plaid garment", "a checked gingham garment"),
        "floral": _variants("a garment with a floral print"),
        "graphic": _variants("a garment with a printed graphic or logo on the front"),
        "printed": _variants("a garment with an all-over repeating print"),
        "textured": _variants("a cable knit textured garment", "a ribbed textured garment"),
    },
    "material": {
        "cotton": _variants("a cotton garment"),
        "denim": _variants("a denim garment"),
        "linen": _variants("a linen garment"),
        "wool": _variants("a wool garment"),
        "knit": _variants("a knitted garment"),
        "leather": _variants("a leather item"),
        "suede": _variants("a suede item"),
        "silk": _variants("a silk satin garment"),
        "synthetic": _variants("a nylon or polyester technical garment"),
    },
    "sleeve": {
        "sleeveless": _variants("a sleeveless top", "a tank top"),
        "short": _variants("a short sleeve top"),
        "three-quarter": _variants("a three-quarter sleeve top"),
        "long": _variants("a long sleeve top"),
    },
    "fit": {
        "slim": _variants("slim fit clothing"),
        "regular": _variants("regular fit clothing"),
        "relaxed": _variants("relaxed loose fit clothing"),
        "oversized": _variants("oversized baggy clothing"),
    },
    "style": {
        "minimalist": _variants("minimalist clothing"),
        "streetwear": _variants("streetwear"),
        "old-money": _variants("old money preppy luxury clothing"),
        "smart-casual": _variants("smart casual clothing"),
        "formal": _variants("formal wear"),
        "casual": _variants("casual everyday clothing"),
        "athleisure": _variants("athleisure sportswear"),
        "vintage": _variants("vintage retro clothing"),
        "contemporary": _variants("contemporary designer fashion"),
        "scandinavian": _variants("scandinavian minimal neutral fashion"),
        "classic": _variants("classic timeless clothing"),
        "business-casual": _variants("business casual office wear"),
    },
}

# Garment-parser groups (outfit mode) mapped to the app's category groups.
PARSER_GROUP_TO_CATEGORY_GROUPS = {
    "top": ("tops", "outerwear"),
    "bottom": ("bottoms",),
    "dress": ("dresses",),
    "shoes": ("shoes",),
    "hat": ("accessories",),
    "bag": ("accessories",),
    "scarf": ("accessories",),
}
