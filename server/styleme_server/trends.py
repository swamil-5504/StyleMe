"""Trending looks for "Copy Look", found on the web, never built in.

Reads the public RSS feeds of fashion magazines, takes the outfit photos from their fashion articles, keeps photos that
show one clothed person, and works out what that person is wearing with the same local models that tag your own photos.
When an article lists products under a photo (name, brand, shop link), those are passed on as the magazine's picks.

Photos stay the magazines' property: only their address, the article link and the detected clothes are kept
(server/trends/looks.json); the app loads a photo from the magazine and always shows where it is from. Feeds are read
at most every TRENDS_REFRESH_HOURS (default 12), and a photo is analysed only once.
"""

from __future__ import annotations

import base64
import hashlib
import http.client
import ipaddress
import json
import os
import re
import threading
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass, field
from email.utils import parsedate_to_datetime
from html import unescape
from html.parser import HTMLParser
from pathlib import Path
from typing import Callable
from urllib.parse import urlsplit

import cv2
import numpy as np

from . import imaging
from .ml import GARMENT_GROUPS, SKIN_LABELS
from .pipeline import MIN_AREA, _reconcile_upper_body

CACHE_FILE = Path(__file__).resolve().parent.parent / "trends" / "looks.json"
USER_AGENT = "StyleMe-trends/1.0"
MAX_IMAGE_BYTES = 12 * 1024 * 1024
MAX_FEED_BYTES = 20 * 1024 * 1024
MAX_AGE_DAYS = 60
MAX_LOOKS = 60
PER_ARTICLE = 6  # looks kept per article, so one long article does not fill the page
SAVE_EVERY = 5  # looks found between two saves, so an interrupted refresh loses little
PER_FEED = 14  # photos analysed per feed and refresh
CACHE_VERSION = 1


@dataclass(frozen=True)
class Feed:
    name: str
    url: str
    gender: str  # who the magazine writes for


FEEDS = (
    Feed("Who What Wear", "https://www.whowhatwear.com/feeds.xml", "women"),
    Feed("Marie Claire", "https://www.marieclaire.com/feeds.xml", "women"),
    Feed("Vogue", "https://www.vogue.com/feed/fashion/rss", "women"),
    Feed("British Vogue", "https://www.vogue.co.uk/feed/rss", "women"),
    Feed("Elle", "https://www.elle.com/rss/fashion.xml/", "women"),
    Feed("Harper's Bazaar", "https://www.harpersbazaar.com/rss/all.xml/", "women"),
    Feed("Ape to Gentleman", "https://www.apetogentleman.com/feed/", "men"),
    Feed("Esquire", "https://www.esquire.com/rss/style.xml/", "men"),
    Feed("GQ", "https://www.gq.com/feed/rss", "men"),
    Feed("British GQ", "https://www.gq-magazine.co.uk/feed/fashion/rss", "men"),
    Feed("Esquire UK", "https://www.esquire.com/uk/rss/style.xml", "men"),
    Feed("Real Men Real Style", "https://www.realmenrealstyle.com/feed/", "men"),
    Feed("Hypebeast", "https://hypebeast.com/fashion/feed", "men"),
    Feed("Permanent Style", "https://permanentstyle.com/feed", "men"),
)

# An article counts when its title is about clothes, and is left out when it is about something else, or about children.
FASHION = re.compile(
    r"trend|outfit|wear|wore|look|style|styling|fashion|wardrobe|dress|coat|jacket|blazer|suit|knit|sweater|jumper|"
    r"cardigan|jeans|denim|trouser|pants|skirt|shirt|boot|shoe|loafer|sneaker|trainer|colou?r|layer|topcoat|tailoring",
    re.I,
)
OFF_TOPIC = re.compile(
    r"beauty|beard|skin|hair|nail|make-?up|lipstick|perfume|fragrance|cologne|horoscope|zodiac|recipe|cocktail|workout|"
    r"wellness|movie|film|tv |episode|book|podcast|hotel|airbnb|relationship|dating|bikini|swim|lingerie|underwear|"
    r"naked|sheer|bra\b|costume|kids?\b|child|children|baby|toddler|daughter|\bson\b|teen|prince|princess|razor|"
    r"maternity|diaper|halftime|on stage|concert|watches|jewel|necklace|earring|from the archives|obituary|dies\b",
    re.I,
)

# What the article itself says about who wears the look.
MEN = re.compile(r"\b(men|man|men['’]?s|menswear|he|his|him)\b", re.I)
WOMEN = re.compile(r"\b(women|woman|women['’]?s|womenswear|she|her|hers)\b", re.I)


def audience(text: str, default: str) -> str:
    """Women's or men's look: the words with the photo decide, otherwise who the magazine writes for."""
    men, women = bool(MEN.search(text)), bool(WOMEN.search(text))
    return default if men == women else "men" if men else "women"


@dataclass
class ShopLink:
    title: str
    brand: str
    url: str
    image: str | None


@dataclass
class Photo:
    """One outfit photo in an article, with the section it belongs to and the products listed after it."""

    url: str
    alt: str = ""
    heading: str = ""
    products: list[ShopLink] = field(default_factory=list)


@dataclass
class Article:
    title: str
    link: str
    summary: str
    published: float
    photos: list[Photo]


def _https(url: str | None) -> str | None:
    url = unescape((url or "").strip())
    parts = urlsplit(url)
    return url.replace(" ", "%20") if parts.scheme == "https" and parts.hostname and "." in parts.hostname else None


def _text(value: str | None) -> str:
    return re.sub(r"\s+", " ", unescape(re.sub(r"<[^>]+>", " ", value or ""))).strip()


class _ArticleParser(HTMLParser):
    """Walks the article in reading order: headings, photos, and the product blocks that follow a photo."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.photos: list[Photo] = []
        self._heading = ""
        self._in_heading = False
        self._link: str | None = None
        self._product: ShopLink | None = None
        self._capture: str | None = None
        self._group: list[Photo] = []  # photos since the last product: products belong to all of them
        self._closed = False  # a product was seen, so the next photo starts a new group

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in ("h2", "h3"):
            self._heading, self._in_heading = "", True
            self._group, self._closed = [], False
        elif tag == "a":
            self._link = a.get("href") or None
            name = (a.get("data-model-name") or "").strip()
            url = _https(a.get("href"))
            if name and url:
                self._product = ShopLink(title=_text(name), brand=_text(a.get("data-model-brand")), url=url, image=None)
                self._closed = True
                for p in self._group:
                    p.products.append(self._product)
        elif tag == "div" and "featured__brand" in (a.get("class") or ""):
            self._capture = "brand"
        elif tag == "img":
            src = _https(a.get("src"))
            if not src:
                return
            if self._product and self._link:
                self._product.image = self._product.image or src
            elif not self._link:
                if self._closed:
                    self._group, self._closed = [], False
                photo = Photo(url=src, alt=_text(a.get("alt")), heading=self._heading.strip())
                self.photos.append(photo)
                self._group.append(photo)

    def handle_endtag(self, tag):
        if tag in ("h2", "h3"):
            self._in_heading = False
        elif tag == "a":
            self._link = None
        elif tag == "div":
            self._capture = None

    def handle_data(self, data):
        if self._in_heading:
            self._heading += data
        elif self._capture == "brand" and self._product and not self._product.brand:
            self._product.brand = data.strip()


def _local(tag: str) -> str:
    return tag.split("}")[-1].lower()


def parse_feed(data: bytes) -> list[Article]:
    """RSS items with their photos: those in the full text when the feed has it, and the item's main picture."""
    articles = []
    for item in ET.fromstring(data).iter("item"):
        fields: dict[str, str] = {}
        media: list[str] = []
        bodies: list[str] = []
        for node in item.iter():
            name = _local(node.tag)
            if name in ("content", "thumbnail", "enclosure") and node.get("url"):
                if (node.get("type") or "image").startswith("image") and (node.get("medium") or "image") == "image":
                    media.append(node.get("url"))
            elif name in ("encoded", "content") and node.text and "<" in node.text:
                bodies.append(node.text)
            elif name in ("title", "link", "description", "pubdate") and node.text and name not in fields:
                fields[name] = node.text
        title, link = _text(fields.get("title")), _https(fields.get("link"))
        if not title or not link:
            continue
        try:
            published = parsedate_to_datetime(fields.get("pubdate", "").strip()).timestamp()
        except (ValueError, TypeError):
            continue
        photos: list[Photo] = []
        if bodies:
            parser = _ArticleParser()
            parser.feed(max(bodies, key=len))
            photos = parser.photos
        seen = {p.url for p in photos}
        photos += [Photo(url=u) for u in dict.fromkeys(filter(None, map(_https, media))) if u not in seen]
        # WordPress feeds end every summary with "The post <title> appeared first on <site>."
        summary = re.sub(r"\s*The post .* appeared first on .*$", "", _text(fields.get("description")))
        articles.append(Article(title, link, summary, published, photos))
    return articles


def relevant(article: Article, now: float) -> bool:
    fresh = now - article.published < MAX_AGE_DAYS * 86400
    return fresh and bool(FASHION.search(article.title)) and not OFF_TOPIC.search(article.title)


def usable_photo(photo: Photo) -> bool:
    return not OFF_TOPIC.search(f"{photo.alt} {photo.heading}")


class _PublicConnection(http.client.HTTPSConnection):
    """Refuses private addresses. Checked on the open connection and before the request is sent, so neither a redirect
    nor a DNS answer that changes in between can point the server at a device in the home network."""

    def connect(self) -> None:
        super().connect()
        if self._tunnel_host:  # through a proxy the user configured: the address is the proxy's
            return
        address = self.sock.getpeername()[0].split("%")[0]
        if not ipaddress.ip_address(address).is_global:
            self.close()
            raise OSError(f"{self.host} is not a public address")


class _PublicHandler(urllib.request.HTTPSHandler):
    def https_open(self, request):
        return self.do_open(_PublicConnection, request)


class _HttpsRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if urlsplit(newurl).scheme != "https":
            raise urllib.error.URLError("redirect to an address without https")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


_opener = urllib.request.build_opener(_PublicHandler, _HttpsRedirects)


def download(url: str, limit: int, timeout: float = 20) -> bytes:
    if urlsplit(url).scheme != "https":
        raise ValueError("only https addresses are read")
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with _opener.open(request, timeout=timeout) as response:
        data = response.read(limit + 1)
    if len(data) > limit:
        raise ValueError("too large")
    return data


def _faces(labels: np.ndarray) -> int:
    """Number of separate faces that matter (ignores specks and people far in the background)."""
    face = (labels == 11).astype(np.uint8)
    count, _, stats, _ = cv2.connectedComponentsWithStats(cv2.dilate(face, np.ones((5, 5), np.uint8)), connectivity=8)
    areas = stats[1:, cv2.CC_STAT_AREA] if count > 1 else np.array([])
    return int((areas >= max(areas.max() * 0.25, face.size * 0.0004)).sum()) if len(areas) else 0


def _main_figure(labels: np.ndarray) -> np.ndarray | None:
    """The person the photo is about; None when someone else takes up a good part of it."""
    size = max(3, max(labels.shape) // 100)
    figure = cv2.dilate((labels != 0).astype(np.uint8), np.ones((size, size), np.uint8))
    count, parts, stats, _ = cv2.connectedComponentsWithStats(figure, connectivity=8)
    if count <= 1:
        return None
    areas = np.sort(stats[1:, cv2.CC_STAT_AREA])[::-1]
    if len(areas) > 1 and areas[1] > 0.3 * areas[0]:
        return None
    return parts == 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))


def is_black_and_white(rgb: np.ndarray) -> bool:
    """Colours cannot be read from a black-and-white (or sepia) photo, so it cannot be matched with a closet."""
    lab = cv2.cvtColor(cv2.resize(rgb, (64, 64), interpolation=cv2.INTER_AREA), cv2.COLOR_RGB2LAB).astype(float)
    return bool(np.hypot(lab[..., 1].std(), lab[..., 2].std()) < 2.3)


def find_clothes(rgb: np.ndarray, probs: np.ndarray) -> tuple[list[tuple[str, np.ndarray]], bool] | None:
    """Garment masks, and whether bare legs are visible, when this is a usable outfit photo: one clothed person with
    most of the outfit in the picture. None otherwise."""
    h, w = rgb.shape[:2]
    if h < 500 or w > h * 1.05:
        return None
    _, labels = _reconcile_upper_body(probs, probs.argmax(axis=0))
    if _faces(labels) > 1 or np.isin(labels, SKIN_LABELS).mean() < 0.002:  # several people, or only clothes
        return None
    figure = _main_figure(labels)
    if figure is None:
        return None
    labels = np.where(figure, labels, 0)
    found = [(kind, np.isin(labels, ids)) for kind, ids in GARMENT_GROUPS.items()]
    found = [(kind, mask) for kind, mask in found if mask.mean() >= MIN_AREA[kind]]
    kinds = {kind for kind, _ in found}
    if "dress" in kinds:  # "bottoms" under a dress are tights or part of the dress
        found = [(kind, mask) for kind, mask in found if kind != "bottom"]
        kinds.discard("bottom")
    if not ("dress" in kinds and len(kinds) > 1 or {"top", "bottom"} <= kinds):
        return None
    clothes = np.any([mask for _, mask in found], axis=0)
    rows = np.flatnonzero(clothes.any(axis=1))
    if clothes.mean() < 0.08 or (rows[-1] - rows[0]) < 0.45 * h:
        return None
    if np.isin(labels, SKIN_LABELS).mean() > 0.6 * clothes.mean():
        return None
    return found, bool(np.isin(labels, (12, 13)).mean() > 0.002)


def outfit_in(rgb: np.ndarray, parser, tag: Callable[..., dict]) -> list[dict] | None:
    """The clothes in a photo, or None when it is not an outfit photo. A quick look at low resolution sorts out most
    photos; only the promising ones get the detailed pass, which takes several times longer."""
    if is_black_and_white(rgb) or find_clothes(rgb, parser.probabilities(rgb, focus=False)) is None:
        return None
    result = find_clothes(rgb, parser.probabilities(rgb))
    if result is None:
        return None
    found, bare_legs = result
    return [describe(rgb, kind, mask, tag, exclude=() if bare_legs else ("shorts",)) for kind, mask in found]


def fingerprint(rgb: np.ndarray) -> str:
    """Difference hash: the same photo in two magazines (other size or compression) gives nearly the same bits."""
    small = cv2.resize(cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY), (9, 8), interpolation=cv2.INTER_AREA).astype(int)
    return f"{int(''.join('1' if b else '0' for b in (small[:, 1:] > small[:, :-1]).ravel()), 2):016x}"


def same_photo(a: str, b: str) -> bool:
    return (int(a, 16) ^ int(b, 16)).bit_count() <= 6


def describe(rgb: np.ndarray, kind: str, mask: np.ndarray, tag: Callable[..., dict], exclude=()) -> dict:
    """What the app needs to name one garment: where it is, the model's tags and a small colour sample."""
    h, w = mask.shape
    clean = imaging.keep_main_components(mask.astype(np.uint8), min_share=0.12)
    ys, xs = np.nonzero(clean)
    # The outline is where skin and background bleed in: leave it out of the colour sample.
    inner = cv2.erode(clean, np.ones((5, 5), np.uint8))
    alpha = (inner if inner.sum() > 200 else clean) * 255
    rgba = imaging.crop_to_content(np.dstack([rgb, alpha.astype(np.uint8)]), margin=2)
    sw, sh, sample = imaging.color_sample(rgba, 32)  # small: the app downloads one per garment
    box = [xs.min() / w, ys.min() / h, (xs.max() + 1 - xs.min()) / w, (ys.max() + 1 - ys.min()) / h]
    return {
        "kind": kind,
        "box": [round(float(v), 4) for v in box],
        "tags": tag(kind, imaging.compose_preview(rgba), exclude),
        "sample": {"width": sw, "height": sh, "rgba": base64.b64encode(sample).decode("ascii")},
    }


def _resize(rgb: np.ndarray, longest: int = 1100) -> np.ndarray:
    scale = longest / max(rgb.shape[:2])
    return rgb if scale >= 1 else cv2.resize(rgb, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)


class Trends:
    """Keeps the looks on disk and refreshes them in the background."""

    def __init__(self, cache: Path = CACHE_FILE, feeds: tuple[Feed, ...] = FEEDS, fetch=download):
        self._cache, self._feeds, self._fetch = cache, feeds, fetch
        self._lock = threading.Lock()
        self._looks: list[dict] = []
        self._rejected: dict[str, float] = {}
        self._updated = 0.0
        self._refreshing = False
        self._error: str | None = None
        try:
            saved = json.loads(cache.read_text(encoding="utf-8"))
            if saved.get("version") == CACHE_VERSION:
                self._looks, self._rejected, self._updated = saved["looks"], saved["rejected"], saved["updated"]
        except (OSError, ValueError, KeyError):
            pass  # no cache yet, or not readable: the next refresh writes a new one

    def snapshot(self) -> dict:
        with self._lock:
            updated = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(self._updated)) if self._updated else None
            return {
                "looks": list(self._looks), "updated_at": updated, "refreshing": self._refreshing, "error": self._error,
            }  # fmt: skip

    def refresh_if_due(self, analyse: Callable[[np.ndarray], list[dict] | None]) -> None:
        """Starts a refresh in the background when the looks are old; returns at once."""
        max_age = float(os.environ.get("TRENDS_REFRESH_HOURS", "12")) * 3600
        with self._lock:
            # After a failed refresh (no internet), try again after 5 minutes rather than on every request.
            wait = 300 if self._error else max_age
            if self._refreshing or time.time() - self._updated < wait:
                return
            self._refreshing = True
        threading.Thread(target=self._run, args=(analyse,), daemon=True).start()

    def _run(self, analyse) -> None:
        try:
            self.refresh(analyse)
        except Exception as exc:  # noqa: BLE001 - a background refresh must never take the server down
            with self._lock:
                self._error, self._updated = f"{type(exc).__name__}: {exc}", time.time()
        finally:
            with self._lock:
                self._refreshing = False

    def _read_feed(self, feed: Feed) -> list[Article] | None:
        try:
            return parse_feed(self._fetch(feed.url, MAX_FEED_BYTES))
        except (urllib.error.URLError, TimeoutError, OSError, ValueError, ET.ParseError):
            return None

    def _candidates(self, feed: Feed, articles: list[Article], now: float) -> list[tuple[Feed, Article, Photo]]:
        known = {l["image"]["url"] for l in self._looks} | set(self._rejected)
        out = []
        for article in sorted(articles, key=lambda a: -a.published):
            if relevant(article, now):
                photos = [p for p in article.photos if p.url not in known and usable_photo(p)]
                out += [(feed, article, p) for p in photos[: PER_ARTICLE + 2]]
        return out[:PER_FEED]

    def refresh(self, analyse: Callable[[np.ndarray], list[dict] | None]) -> None:
        now = time.time()
        with ThreadPoolExecutor(6) as pool:
            results = list(pool.map(self._read_feed, self._feeds))
        if all(r is None for r in results):
            raise ConnectionError("None of the fashion feeds could be read. Check the PC's internet connection.")
        per_feed = [self._candidates(f, r or [], now) for f, r in zip(self._feeds, results)]
        # One photo per magazine in turn, so the first looks to appear are already varied.
        queue = [c[i] for i in range(PER_FEED) for c in per_feed if i < len(c)]
        try:
            self._analyse(queue, analyse, now)
        except BaseException:
            self._save(0)  # keep what was found; 0 = not complete, so a restart carries on
            raise
        with self._lock:
            self._looks = self._trim(self._looks, now)
            self._rejected = {u: t for u, t in self._rejected.items() if now - t < MAX_AGE_DAYS * 86400}
            self._updated, self._error = now, None
        self._save(now)

    def _analyse(self, queue, analyse, now: float) -> None:
        found = 0
        with ThreadPoolExecutor(3) as pool:
            for (feed, article, photo), data in zip(queue, pool.map(self._photo, queue)):
                full = sum(l["article"]["url"] == article.link for l in self._looks) >= PER_ARTICLE
                look = None if data is None or full else self._look(feed, article, photo, data, analyse)
                if look and any(same_photo(look["fingerprint"], l["fingerprint"]) for l in self._looks):
                    look = None
                with self._lock:
                    if look:
                        self._looks = self._trim([look, *self._looks], now)
                    elif data is not None and not full:
                        self._rejected[photo.url] = now
                if look:
                    found += 1
                    if found % SAVE_EVERY == 0:
                        self._save(0)

    def _save(self, updated: float) -> None:
        with self._lock:
            state = {
                "version": CACHE_VERSION, "looks": self._looks, "rejected": dict(self._rejected), "updated": updated,
            }  # fmt: skip
        self._cache.parent.mkdir(parents=True, exist_ok=True)
        partial = self._cache.with_suffix(".tmp")
        partial.write_text(json.dumps(state), encoding="utf-8")
        partial.replace(self._cache)

    def _photo(self, candidate) -> bytes | None:
        try:
            return self._fetch(candidate[2].url, MAX_IMAGE_BYTES)
        except (urllib.error.URLError, TimeoutError, OSError, ValueError):
            return None  # not remembered as rejected: it may work next time

    @staticmethod
    def _look(feed: Feed, article: Article, photo: Photo, data: bytes, analyse) -> dict | None:
        try:
            rgb = imaging.load_image(data)
        except imaging.InvalidImage:
            return None
        pieces = analyse(_resize(rgb))
        if not pieces:
            return None
        heading = re.sub(r"^\d+[.):]\s*", "", photo.heading)  # "3. Dark denim" in a numbered list
        return {
            "id": hashlib.sha1(photo.url.encode()).hexdigest()[:16],
            "title": heading if 3 < len(heading) <= 60 else article.title,
            "gender": audience(f"{article.title} {heading} {photo.alt}", feed.gender),
            "fingerprint": fingerprint(rgb),
            "image": {"url": photo.url, "width": rgb.shape[1], "height": rgb.shape[0], "alt": photo.alt},
            "article": {
                "title": article.title, "summary": article.summary[:300], "url": article.link, "source": feed.name,
                "published": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(article.published)),
            },
            "pieces": pieces,
            "products": [asdict(p) for p in photo.products[:12]],
        }  # fmt: skip

    @staticmethod
    def _trim(looks: list[dict], now: float) -> list[dict]:
        limit = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(now - MAX_AGE_DAYS * 86400))
        fresh = [l for l in looks if l["article"]["published"] >= limit]
        fresh.sort(key=lambda l: l["article"]["published"], reverse=True)
        kept: list[dict] = []
        for gender in ("women", "men"):  # both keep their place, whichever magazines publish more
            kept += [l for l in fresh if l["gender"] == gender][: MAX_LOOKS // 2]
        return sorted(kept, key=lambda l: l["article"]["published"], reverse=True)
