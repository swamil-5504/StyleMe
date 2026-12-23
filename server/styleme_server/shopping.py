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
from dataclasses import asdict, dataclass, field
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
    # What the shop says about the product, used by the app to place it in an outfit (never guessed here).
    categories: list[str] = field(default_factory=list)
    brand: str | None = None
    color: str | None = None
    availability: str | None = None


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
                categories=[c["categoryName"] for c in item.get("categories") or [] if c.get("categoryName")],
                availability="In stock",  # search only returns live, buyable listings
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


def parse_tradedoubler(payload: dict, fetched_at: str) -> list[Product]:
    """Maps a Tradedoubler Products API response (https://dev.tradedoubler.com/products/publisher) to products.
    Each offer is one shop's listing; only offers with a EUR price and a product URL are kept."""
    products: list[Product] = []
    for prod in payload.get("products", []) or []:
        fields = {str(f.get("name", "")).lower(): f.get("value") for f in prod.get("fields") or []}
        color = fields.get("colour") or fields.get("color") or fields.get("farbe")
        image = (prod.get("productImage") or {}).get("url")
        for offer in prod.get("offers") or []:
            history = offer.get("priceHistory") or []
            price = _money((history[-1] if history else {}).get("price")) if history else None
            if price is None and prod.get("price") is not None and offer.get("currency") == "EUR":
                price = (float(prod["price"]), "EUR")
            url = offer.get("productUrl")
            if not price or price[1] != "EUR" or not url:
                continue
            availability = offer.get("availability")
            if availability and str(availability).lower() in ("out of stock", "nicht vorrätig", "ausverkauft"):
                continue
            shipping = _price_value(offer.get("shippingCost"))
            products.append(
                Product(
                    id=f"td:{offer.get('id') or url}",
                    title=str(prod.get("name", "")).strip(),
                    price=round(price[0], 2),
                    currency="EUR",
                    shipping=shipping,
                    total=round(price[0] + shipping, 2) if shipping is not None else None,
                    image=image,
                    url=url,
                    seller=offer.get("programName"),
                    condition=offer.get("condition"),
                    source=offer.get("programName") or "Tradedoubler",
                    fetched_at=fetched_at,
                    categories=[c["name"] for c in prod.get("categories") or [] if c.get("name")],
                    brand=prod.get("brand"),
                    color=str(color) if color else None,
                    availability=availability,
                )
            )
    return products


class TradedoublerProvider:
    """Tradedoubler Products API (publisher). Needs a publisher account, a site, a PRODUCTS token and the feed ids of
    advertiser programs that approved the site: TRADEDOUBLER_TOKEN and TRADEDOUBLER_FEED_IDS (comma-separated)."""

    id = "tradedoubler"
    name = "Tradedoubler"
    URL = "https://api.tradedoubler.com/1.0/products.json"

    @property
    def configured(self) -> bool:
        return bool(os.environ.get("TRADEDOUBLER_TOKEN") and os.environ.get("TRADEDOUBLER_FEED_IDS"))

    def search(self, query: str, max_price: float | None, limit: int = 30, condition: str | None = None) -> list[Product]:
        if not self.configured:
            raise ShopError("not_configured", "Add TRADEDOUBLER_TOKEN and TRADEDOUBLER_FEED_IDS to server/.env.")
        q = urllib.parse.quote
        matrix = [f"q={q(query[:100])}", f"fid={q(os.environ['TRADEDOUBLER_FEED_IDS'].replace(' ', ''), safe=',')}",
                  "currency=EUR", "orderBy=priceAsc", f"pageSize={max(1, min(limit, 50))}", "language=de"]
        if max_price:
            matrix.append(f"maxPrice={max_price:.2f}")
        url = f"{self.URL};{';'.join(matrix)}?token={q(os.environ['TRADEDOUBLER_TOKEN'])}"
        try:
            with urllib.request.urlopen(urllib.request.Request(url), timeout=20) as r:
                payload = json.load(r)
        except urllib.error.HTTPError as e:
            raise ShopError("auth" if e.code == 403 else "provider", f"Tradedoubler search failed (HTTP {e.code}).") from e
        except urllib.error.URLError as e:
            raise ShopError("network", "Could not reach Tradedoubler from this PC.") from e
        products = parse_tradedoubler(payload, time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
        return [p for p in products if not max_price or p.price <= max_price]


_PROVIDERS: dict | None = None


def _providers() -> dict:
    return {"ebay": EbayProvider(), "tradedoubler": TradedoublerProvider()}


def register_provider(provider_id: str, provider: object) -> None:
    global _PROVIDERS
    if _PROVIDERS is None:
        _PROVIDERS = _providers()
    _PROVIDERS[provider_id] = provider


def providers() -> dict:
    global _PROVIDERS
    if _PROVIDERS is None:
        _PROVIDERS = _providers()
    return _PROVIDERS


def status() -> list[dict]:
    return [{"id": p.id, "name": p.name, "configured": p.configured} for p in providers().values()]


def search(provider: str, query: str, max_price: float | None, limit: int, condition: str | None) -> list[dict]:
    """provider 'all' searches every configured provider; one failing provider does not hide the others' results."""
    if provider == "all":
        chosen = [p for p in providers().values() if p.configured]
        if not chosen:
            raise ShopError("not_configured", "No shop provider is set up on the PC (see server/.env.example).")
    else:
        p = providers().get(provider)
        if not p:
            raise ShopError("unknown_provider", f"Unknown shop provider {provider!r}.")
        chosen = [p]
    results: list[Product] = []
    errors: list[ShopError] = []
    for p in chosen:
        try:
            results.extend(p.search(query, max_price, limit, condition))
        except ShopError as e:
            errors.append(e)
    if errors and not results and len(errors) == len(chosen):
        raise errors[0]
    return [asdict(x) for x in results]
