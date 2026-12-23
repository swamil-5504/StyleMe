"""Product feeds from affiliate networks (Awin, Adtraction, CJ, Impact, Daisycon …) or any shop feed in the
Google Merchant format. You paste the feed URL your network gives you (it contains your own key) into server/.env:

    PRODUCT_FEED_URLS=https://productdata.awin.com/datafeed/download/apikey/…/format/csv/…/compression/gzip/

Several URLs are separated by spaces or new lines. Feeds are downloaded at most every FEED_REFRESH_HOURS (default 6,
which also respects Awin's limit of 5 downloads of the same feed per hour), cached on disk, and searched locally,
so searches are instant and work while a network is down. Supported: CSV/TSV (optionally gzip/zip) with Awin,
Google or common column names, and XML (Google RSS/Atom `g:` items, Adtraction/generic <product> elements).

Only what the feed states is used: products without a EUR price, a link or an image are skipped; shipping stays
unknown unless the feed gives it.
"""

from __future__ import annotations

import csv
import gzip
import hashlib
import io
import os
import re
import threading
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from .shopping import Product


class ShopError(Exception):
    """Feed/shopping related error."""


def _price_value(text: str | None) -> float | None:
    if text is None:
        return None
    m = re.search(r"\d+(?:[.,]\d{1,2})?", str(text).replace(" ", ""))
    if not m:
        return None
    return float(m.group(0).replace(",", "."))

CACHE_DIR = Path(__file__).resolve().parent.parent / "feeds"

# Column / element names used by the networks for each field, lower-case, most specific first.
FIELDS: dict[str, tuple[str, ...]] = {
    "id": ("aw_product_id", "product_id", "productid", "sku", "id", "g:id", "item_id"),
    "title": ("product_name", "title", "name", "g:title", "productname"),
    "price": ("search_price", "store_price", "price", "g:price", "sale_price", "g:sale_price", "display_price"),
    "currency": ("currency", "currencyid"),
    "link": ("aw_deep_link", "deeplink", "deep_link", "trackingurl", "tracking_url", "link", "g:link", "url", "producturl", "product_url"),
    "image": ("merchant_image_url", "large_image", "aw_image_url", "image_link", "g:image_link", "imageurl", "image_url", "image"),
    "shipping": ("delivery_cost", "shipping_cost", "shippingcost", "shipping", "g:shipping", "delivery_costs"),
    "brand": ("brand_name", "brand", "g:brand", "manufacturer"),
    "color": ("colour", "color", "g:color", "farbe"),
    "category": ("merchant_category", "category_name", "product_type", "g:product_type", "google_product_category", "category", "categories"),
    "store": ("merchant_name", "advertiser_name", "programname", "program_name", "shop", "store", "advertiser"),
    "availability": ("in_stock", "availability", "g:availability", "stock_status", "instock"),
    "gender": ("gender", "g:gender", "custom_1"),
}


def _pick(row: dict[str, str], field: str) -> str | None:
    for key in FIELDS[field]:
        value = row.get(key)
        if value not in (None, ""):
            return str(value).strip()
    return None


def _money(text: str | None, currency: str | None) -> tuple[float, str] | None:
    """'12.99', '12,99 EUR', 'EUR 12.99' -> (12.99, 'EUR')."""
    if not text:
        return None
    t = text.upper()
    cur = currency.upper() if currency else ("EUR" if "EUR" in t or "€" in t else None)
    m = re.search(r"\d+(?:[.,]\d{1,2})?", t.replace(" ", ""))
    if not m:
        return None
    return float(m.group(0).replace(",", ".")), (cur or "EUR")


def _shipping(text: str | None) -> float | None:
    """'4.95', 'DE::Standard:4.95 EUR', 'Kostenlos' -> float, else None (unknown)."""
    if text is None:
        return None
    t = str(text)
    if ":" in t:  # Google format country:region:service:price
        parts = [p for p in t.split(",") if p.upper().startswith("DE") or not p[:2].isalpha()] or [t]
        t = parts[0].split(":")[-1]
    return _price_value(t)


def _available(text: str | None) -> bool:
    if text is None:
        return True
    t = text.strip().lower()
    return t not in ("0", "no", "false", "out of stock", "out_of_stock", "nicht vorrätig", "ausverkauft")


def rows_to_products(rows, source_name: str, fetched_at: str) -> list[Product]:
    out: list[Product] = []
    for raw in rows:
        row = {str(k).strip().lower(): v for k, v in raw.items() if k is not None}
        title, link, image = _pick(row, "title"), _pick(row, "link"), _pick(row, "image")
        money = _money(_pick(row, "price"), _pick(row, "currency"))
        if not (title and link and image and money) or money[1] != "EUR" or money[0] <= 0:
            continue
        if not _available(_pick(row, "availability")):
            continue
        shipping = _shipping(_pick(row, "shipping"))
        price = round(money[0], 2)
        store = _pick(row, "store") or source_name
        pid = _pick(row, "id") or hashlib.sha1(link.encode()).hexdigest()[:16]
        category = _pick(row, "category")
        out.append(
            Product(
                id=f"feed:{hashlib.sha1(store.encode()).hexdigest()[:6]}:{pid}",
                title=title,
                price=price,
                currency="EUR",
                shipping=shipping,
                total=round(price + shipping, 2) if shipping is not None else None,
                image=image,
                url=link,
                seller=None,
                condition="Neu",
                source=store,
                fetched_at=fetched_at,
                categories=[c.strip() for c in re.split(r"[>|/]", category) if c.strip()] if category else [],
                brand=_pick(row, "brand"),
                color=_pick(row, "color"),
                availability="In stock",
            )
        )
    return out


def _xml_rows(data: bytes):
    root = ET.fromstring(data)
    items = [e for e in root.iter() if e.tag.split("}")[-1].lower() in ("item", "entry", "product")]
    for item in items:
        row: dict[str, str] = {}
        for child in item:
            ns = "g:" if child.tag.startswith("{http://base.google.com/ns/1.0}") else ""
            name = ns + child.tag.split("}")[-1].lower()
            text = (child.text or "").strip()
            if child.tag.split("}")[-1].lower() == "shipping" and len(child):
                text = ":".join((c.text or "").strip() for c in child)
            if text and name not in row:
                row[name] = text
            if not ns and text and ("g:" + name) not in row:
                row.setdefault(name, text)
        yield row


def parse_feed(data: bytes, source_name: str, fetched_at: str) -> list[Product]:
    if data[:2] == b"\x1f\x8b":
        data = gzip.decompress(data)
    elif data[:2] == b"PK":
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            data = z.read(z.namelist()[0])
    head = data[:200].lstrip()
    if head.startswith(b"<"):
        return rows_to_products(_xml_rows(data), source_name, fetched_at)
    text = data.decode("utf-8-sig", errors="replace")
    sample = text[:5000]
    delimiter = max([",", ";", "\t", "|"], key=sample.split("\n")[0].count)
    return rows_to_products(csv.DictReader(io.StringIO(text), delimiter=delimiter), source_name, fetched_at)


TOKEN = re.compile(r"[a-zäöüß0-9-]+")


def _tokens(text: str) -> set[str]:
    return set(TOKEN.findall(text.lower()))


class FeedProvider:
    """Downloads the configured feeds, keeps them in memory and searches them locally."""

    id = "feeds"
    name = "Product feeds"

    def __init__(self):
        self._lock = threading.Lock()
        self._products: list[Product] = []
        self._index: list[set[str]] = []
        self._loaded_at = 0.0

    @property
    def urls(self) -> list[str]:
        return [u for u in re.split(r"\s+", os.environ.get("PRODUCT_FEED_URLS", "").strip()) if u]

    @property
    def configured(self) -> bool:
        return bool(self.urls)

    def _download(self, url: str) -> bytes:
        CACHE_DIR.mkdir(exist_ok=True)
        cache = CACHE_DIR / (hashlib.sha1(url.encode()).hexdigest() + ".bin")
        max_age = float(os.environ.get("FEED_REFRESH_HOURS", "6")) * 3600
        if cache.exists() and time.time() - cache.stat().st_mtime < max_age:
            return cache.read_bytes()
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "StyleMe-feed-reader/1.0"})
            with urllib.request.urlopen(req, timeout=120) as r:
                data = r.read()
            cache.write_bytes(data)
            return data
        except (urllib.error.URLError, TimeoutError) as e:
            if cache.exists():  # keep working with the last good copy
                return cache.read_bytes()
            raise ShopError("network", f"Could not download a product feed ({type(e).__name__}).") from e

    def load(self, force: bool = False) -> None:
        max_age = float(os.environ.get("FEED_REFRESH_HOURS", "6")) * 3600
        with self._lock:
            if self._products and not force and time.time() - self._loaded_at < max_age:
                return
            products: list[Product] = []
            for url in self.urls:
                data = self._download(url)
                fetched = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time()))
                host = urllib.request.urlparse(url).hostname or "feed"
                products.extend(parse_feed(data, host, fetched))
            seen: set[str] = set()
            unique = [p for p in products if not (p.id in seen or seen.add(p.id))]
            self._products = unique
            self._index = [_tokens(" ".join([p.title, p.brand or "", p.color or "", *p.categories])) for p in unique]
            self._loaded_at = time.time()

    def search(self, query: str, max_price: float | None, limit: int = 30, condition: str | None = None) -> list[Product]:
        if not self.configured:
            raise ShopError("not_configured", "Add PRODUCT_FEED_URLS to server/.env.")
        self.load()
        words = [w for w in _tokens(query) if w not in ("herren", "damen")]
        gender = "herren" if "herren" in query.lower() else "damen" if "damen" in query.lower() else None
        hits: list[tuple[int, Product]] = []
        for p, toks in zip(self._products, self._index):
            if max_price is not None and p.price > max_price:
                continue
            score = sum(1 for w in words if w in toks or any(t.startswith(w) for t in toks if len(w) >= 4))
            if words and score == 0:
                continue
            if gender and ({"herren", "damen"} & toks) and gender not in toks:
                continue
            hits.append((score, p))
        hits.sort(key=lambda h: (-h[0], h[1].total if h[1].total is not None else h[1].price))
        return [p for _, p in hits[:limit]]
