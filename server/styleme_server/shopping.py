"""Real product search for "Check on web" (optional).

Products come only from a shop's official API, never invented: every price, shipping cost, image and link is what
the provider returned, with the time it was fetched. Keys stay on this PC (server/.env), never in the app.

Provider: eBay Browse API, marketplace EBAY_DE, items that ship to Germany, fixed-price ("Buy it now") listings,
prices in EUR. Free with an eBay developer account: https://developer.ebay.com (create a production keyset and put
the App ID / Cert ID into server/.env as EBAY_CLIENT_ID / EBAY_CLIENT_SECRET).
"""

from __future__ import annotations

import base64
import json
import os
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import asdict, dataclass
from pathlib import Path

ENV_FILE = Path(__file__).resolve().parent.parent / ".env"


def load_env(path: Path = ENV_FILE) -> None:
    """Reads KEY=VALUE lines from server/.env into the environment (existing variables win)."""
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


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


class ShopError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


def _money(obj: dict | None) -> tuple[float, str] | None:
    if not obj or "value" not in obj:
        return None
    try:
        return float(obj["value"]), obj.get("currency", "EUR")
    except (TypeError, ValueError):
        return None


def parse_ebay_items(payload: dict, fetched_at: str) -> list[Product]:
    """Maps a Browse API item_summary/search response to products. Items without a usable EUR price are dropped
    rather than guessed. Shipping is the cheapest listed option to Germany; unknown when none is given or when the
    seller calculates it later."""
    products: list[Product] = []
    for item in payload.get("itemSummaries", []) or []:
        price = _money(item.get("price"))
        url = item.get("itemWebUrl")
        if not price or price[1] != "EUR" or not url:
            continue
        shipping: float | None = None
        options = [
            o
            for o in (item.get("shippingOptions") or [])
            if o.get("shippingCostType") != "CALCULATED" and _money(o.get("shippingCost"))
        ]
        costs = [m[0] for m in (_money(o.get("shippingCost")) for o in options) if m and m[1] == "EUR"]
        if costs:
            shipping = min(costs)
        products.append(
            Product(
                id=f"ebay:{item.get('itemId', url)}",
                title=item.get("title", "").strip(),
                price=round(price[0], 2),
                currency="EUR",
                shipping=shipping,
                total=round(price[0] + shipping, 2) if shipping is not None else None,
                image=(item.get("image") or {}).get("imageUrl")
                or next((i.get("imageUrl") for i in item.get("thumbnailImages") or [] if i.get("imageUrl")), None),
                url=url,
                seller=(item.get("seller") or {}).get("username"),
                condition=item.get("condition"),
                source="eBay",
                fetched_at=fetched_at,
            )
        )
    return products


class EbayProvider:
    id = "ebay"
    name = "eBay"
    TOKEN_URL = "https://api.ebay.com/identity/v1/oauth2/token"
    SEARCH_URL = "https://api.ebay.com/buy/browse/v1/item_summary/search"

    def __init__(self):
        self._token: tuple[str, float] | None = None
        self._lock = threading.Lock()

    @property
    def configured(self) -> bool:
        return bool(os.environ.get("EBAY_CLIENT_ID") and os.environ.get("EBAY_CLIENT_SECRET"))

    def _access_token(self) -> str:
        with self._lock:
            if self._token and self._token[1] > time.time() + 60:
                return self._token[0]
            basic = base64.b64encode(
                f"{os.environ['EBAY_CLIENT_ID']}:{os.environ['EBAY_CLIENT_SECRET']}".encode()
            ).decode()
            body = urllib.parse.urlencode(
                {"grant_type": "client_credentials", "scope": "https://api.ebay.com/oauth/api_scope"}
            ).encode()
            req = urllib.request.Request(
                self.TOKEN_URL,
                data=body,
                headers={"Authorization": f"Basic {basic}", "Content-Type": "application/x-www-form-urlencoded"},
            )
            try:
                with urllib.request.urlopen(req, timeout=15) as r:
                    data = json.load(r)
            except urllib.error.HTTPError as e:
                raise ShopError("auth", f"eBay rejected the keys in server/.env (HTTP {e.code}).") from e
            except urllib.error.URLError as e:
                raise ShopError("network", "Could not reach eBay from this PC.") from e
            self._token = (data["access_token"], time.time() + int(data.get("expires_in", 7200)))
            return self._token[0]

    def search(self, query: str, max_price: float | None, limit: int = 30, condition: str | None = None) -> list[Product]:
        if not self.configured:
            raise ShopError("not_configured", "Add EBAY_CLIENT_ID and EBAY_CLIENT_SECRET to server/.env.")
        filters = ["deliveryCountry:DE", "buyingOptions:{FIXED_PRICE}", "priceCurrency:EUR"]
        if max_price:
            filters.append(f"price:[..{max_price:.2f}]")
        if condition == "new":
            filters.append("conditions:{NEW}")
        elif condition == "used":
            filters.append("conditions:{USED}")
        params = urllib.parse.urlencode(
            {"q": query[:100], "limit": max(1, min(limit, 50)), "sort": "price", "filter": ",".join(filters)}
        )
        req = urllib.request.Request(
            f"{self.SEARCH_URL}?{params}",
            headers={
                "Authorization": f"Bearer {self._access_token()}",
                "X-EBAY-C-MARKETPLACE-ID": "EBAY_DE",
                "X-EBAY-C-ENDUSERCTX": "contextualLocation=country=DE",
                "Accept-Language": "de-DE",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                payload = json.load(r)
        except urllib.error.HTTPError as e:
            raise ShopError("provider", f"eBay search failed (HTTP {e.code}).") from e
        except urllib.error.URLError as e:
            raise ShopError("network", "Could not reach eBay from this PC.") from e
        fetched_at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        products = parse_ebay_items(payload, fetched_at)
        if max_price:  # the provider filters on item price; keep the guarantee here too
            products = [p for p in products if p.price <= max_price]
        return products


PROVIDERS = {"ebay": EbayProvider()}


def status() -> list[dict]:
    return [{"id": p.id, "name": p.name, "configured": p.configured} for p in PROVIDERS.values()]


def search(provider: str, query: str, max_price: float | None, limit: int, condition: str | None) -> list[dict]:
    p = PROVIDERS.get(provider)
    if not p:
        raise ShopError("unknown_provider", f"Unknown shop provider {provider!r}.")
    return [asdict(x) for x in p.search(query, max_price, limit, condition)]
