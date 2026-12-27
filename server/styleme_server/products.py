"""Product data shared by every shop provider (feeds, eBay, Tradedoubler)."""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass
class Product:
    id: str
    title: str
    price: float
    currency: str
    shipping: float | None  # None = the shop did not say
    total: float | None  # price + shipping, None when shipping is unknown
    image: str | None
    url: str
    seller: str | None
    condition: str | None
    source: str
    fetched_at: str
    # What the shop says about the product, used by the app to place it in an outfit (never guessed here).
    categories: list[str] = field(default_factory=list)
    brand: str | None = None
    color: str | None = None
    availability: str | None = None


class ShopError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


def _price_value(text: str | None) -> float | None:
    """'4,95', '4.95 EUR', 'Free', 'Kostenlos' -> float; anything else -> None (unknown, never guessed)."""
    if text is None:
        return None
    t = str(text).strip().lower()
    if t in ("free", "kostenlos", "gratis", "0", "0.0", "0.00", "0,00"):
        return 0.0
    num = "".join(ch for ch in t.replace(",", ".") if ch.isdigit() or ch == ".")
    try:
        return float(num) if num and num.count(".") <= 1 else None
    except ValueError:
        return None
