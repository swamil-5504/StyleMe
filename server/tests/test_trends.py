"""Trending looks: feed parsing, which photos count as an outfit, and refreshing. No network and no models."""

import os
import tempfile
import time
import unittest.mock
from email.utils import formatdate
from pathlib import Path

import cv2
import numpy as np

from styleme_server import trends

NOW = time.time()
BODY = """<h2>1. Dark denim</h2><img src="https://img.test/a.jpg" alt="Woman in jeans">
<div class="featured_product_block"><a href="https://shop.test/jeans?a=1&amp;b=2" data-model-name="Wide Jeans " data-model-brand="">
<img src="https://img.test/product.jpg"></a><div class='featured__brand'>BrandA</div></div>
<img src="https://img.test/b.jpg"><a href="https://ad.test"><img src="https://img.test/ad.jpg"></a>
<img src="http://insecure.test/c.jpg"><h2>2. Wool coats</h2><img src="https://img.test/d.jpg">"""


def rss(title="Winter outfit trends", body=BODY, age_days=1, link="https://mag.test/a", media=""):
    return f"""<rss xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:media="http://search.yahoo.com/mrss/">
<channel><item><title><![CDATA[{title}]]></title><link>{link}</link><description>Sum &amp; more</description>
<pubDate>{formatdate(NOW - age_days * 86400)}</pubDate>{media}
<content:encoded><![CDATA[{body}]]></content:encoded></item></channel></rss>""".encode()


class FeedTests(unittest.TestCase):
    def test_photos_headings_and_products(self):
        article = trends.parse_feed(rss())[0]
        self.assertEqual((article.title, article.summary), ("Winter outfit trends", "Sum & more"))
        # Product and linked advertising pictures are not outfit photos, and http pictures are left out.
        self.assertEqual([p.url[-5:] for p in article.photos], ["a.jpg", "b.jpg", "d.jpg"])
        first, second, third = article.photos
        self.assertEqual((first.heading, third.heading), ("1. Dark denim", "2. Wool coats"))
        product = first.products[0]
        self.assertEqual((product.title, product.brand), ("Wide Jeans", "BrandA"))
        self.assertEqual(product.url, "https://shop.test/jeans?a=1&b=2")
        self.assertEqual(product.image, "https://img.test/product.jpg")
        self.assertEqual((second.products, third.products), ([], []))

    def test_main_picture_of_a_short_feed(self):
        media = '<media:content/><media:thumbnail url="https://img.test/main.jpg"/>'
        article = trends.parse_feed(rss(body="", media=media))[0]
        self.assertEqual([p.url for p in article.photos], ["https://img.test/main.jpg"])

    def test_summary_without_the_feed_footer(self):
        data = rss().replace(b"Sum &amp; more", b"Wear navy. The post Navy appeared first on Mag.")
        self.assertEqual(trends.parse_feed(data)[0].summary, "Wear navy.")

    def test_who_a_look_is_for(self):
        self.assertEqual(trends.audience("An athlete carried his bag", "women"), "men")
        self.assertEqual(trends.audience("Best sweatsuits for women", "men"), "women")
        self.assertEqual(trends.audience("Winter coats", "women"), "women")
        self.assertEqual(trends.audience("What men and women wear", "men"), "men")

    def test_only_recent_clothing_articles(self):
        def keep(**kw):
            return trends.relevant(trends.parse_feed(rss(**kw))[0], NOW)

        self.assertTrue(keep())
        self.assertFalse(keep(age_days=trends.MAX_AGE_DAYS + 1))
        for title in ("The best skincare", "Hair trends for winter", "Kids' coats to buy now", "A new restaurant"):
            self.assertFalse(keep(title=title), title)


def person(labels, x0=80, x1=220):
    labels[60:110, x0 + 40 : x1 - 40] = 11  # face
    labels[110:330, x0:x1] = 4  # top
    labels[330:620, x0:x1] = 6  # trousers
    labels[620:660, x0:x1] = 9  # shoe
    return labels


def probabilities(labels):
    return np.eye(18, dtype=np.float32)[labels].transpose(2, 0, 1)


class OutfitPhotoTests(unittest.TestCase):
    def find(self, labels):
        h, w = labels.shape
        return trends.find_clothes(np.zeros((h, w, 3), np.uint8), probabilities(labels))

    def test_one_dressed_person(self):
        found, bare_legs = self.find(person(np.zeros((700, 500), int)))
        self.assertEqual({kind for kind, _ in found}, {"top", "bottom", "shoes"})
        self.assertFalse(bare_legs)

    def test_rejects_groups_clothes_without_a_person_and_wide_photos(self):
        two = person(person(np.zeros((700, 500), int)), 300, 440)
        self.assertIsNone(self.find(two))
        flat = person(np.zeros((700, 500), int))
        flat[flat == 11] = 0
        self.assertIsNone(self.find(flat))
        self.assertIsNone(self.find(person(np.zeros((700, 900), int))))

    def test_a_dress_has_no_separate_bottoms(self):
        labels = person(np.zeros((700, 500), int))
        labels[labels == 4] = 7
        labels[330:480, 80:220] = 7
        found, _ = self.find(labels)
        self.assertEqual({kind for kind, _ in found}, {"dress", "shoes"})

    def test_black_and_white_photos(self):
        photo = np.random.default_rng(2).integers(0, 255, (300, 200, 3), np.uint8)
        photo = cv2.resize(cv2.resize(photo, (8, 8)), (200, 300))
        grey = cv2.cvtColor(cv2.cvtColor(photo, cv2.COLOR_RGB2GRAY), cv2.COLOR_GRAY2RGB)
        self.assertTrue(trends.is_black_and_white(grey))
        self.assertFalse(trends.is_black_and_white(photo))

    def test_same_photo_in_another_size(self):
        rng = np.random.default_rng(1)
        photo = cv2.resize(rng.integers(0, 255, (12, 9, 3), np.uint8), (600, 800), interpolation=cv2.INTER_CUBIC)
        other = cv2.resize(rng.integers(0, 255, (12, 9, 3), np.uint8), (600, 800), interpolation=cv2.INTER_CUBIC)
        a, smaller, b = map(trends.fingerprint, (photo, cv2.resize(photo, (300, 400)), other))
        self.assertTrue(trends.same_photo(a, smaller))
        self.assertFalse(trends.same_photo(a, b))


class DownloadTests(unittest.TestCase):
    def connect_to(self, address):
        connection = trends._PublicConnection("mag.test")

        def connect(conn):
            conn.sock = unittest.mock.Mock()
            conn.sock.getpeername.return_value = (address, 443)

        with unittest.mock.patch.object(trends.http.client.HTTPSConnection, "connect", connect):
            connection.connect()

    def test_refuses_addresses_in_the_home_network(self):
        for address in ("127.0.0.1", "192.168.1.1", "10.0.0.5", "169.254.169.254", "::1", "fe80::1%eth0", "fd00::1"):
            with self.subTest(address), self.assertRaises(OSError):
                self.connect_to(address)
        self.connect_to("151.101.1.1")
        self.connect_to("2a04:4e42::1")

    def test_stays_on_https(self):
        with self.assertRaises(ValueError):
            trends.download("http://mag.test/a.jpg", 10)
        redirect = trends._HttpsRedirects().redirect_request
        request = trends.urllib.request.Request("https://mag.test/a")
        with self.assertRaises(OSError):
            redirect(request, None, 302, "Found", {}, "http://192.168.1.1/")
        self.assertEqual(redirect(request, None, 302, "Found", {}, "https://img.test/a").full_url, "https://img.test/a")


class RefreshTests(unittest.TestCase):
    PIECES = [{"kind": "top"}, {"kind": "bottom"}]

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.cache = Path(folder.name) / "trends" / "looks.json"
        self.fetched = []

    def fetch(self, url, limit, timeout=20):
        self.fetched.append(url)
        if url == "https://down.test/feed":
            raise OSError("offline")
        if url.endswith("feed"):
            return rss()
        rng = np.random.default_rng(sum(url.encode()))
        photo = cv2.resize(rng.integers(0, 255, (12, 9, 3), np.uint8), (600, 800), interpolation=cv2.INTER_CUBIC)
        return cv2.imencode(".jpg", photo)[1].tobytes()

    def make(self, *hosts):
        feeds = tuple(trends.Feed(h, f"https://{h}.test/feed", "women") for h in hosts)
        return trends.Trends(self.cache, feeds, self.fetch)

    def test_keeps_the_address_and_the_clothes_but_not_the_photo(self):
        service = self.make("mag", "down")  # one feed being down does not matter
        service.refresh(lambda rgb: self.PIECES)
        looks = service.snapshot()["looks"]
        self.assertEqual({l["image"]["url"][-5:] for l in looks}, {"a.jpg", "b.jpg", "d.jpg"})
        self.assertIn("Dark denim", {l["title"] for l in looks})  # list number removed
        self.assertEqual(looks[0]["article"]["source"], "mag")
        self.assertEqual([p.name for p in self.cache.parent.iterdir()], ["looks.json"])

    def test_an_interrupted_refresh_keeps_its_looks_and_carries_on_after_a_restart(self):
        answers = iter([self.PIECES, self.PIECES])
        with self.assertRaises(RuntimeError):
            self.make("mag").refresh(lambda rgb: next(answers, None) or self.fail_analysis())
        again = self.make("mag")
        self.assertEqual(len(again.snapshot()["looks"]), 2)
        self.assertIsNone(again.snapshot()["updated_at"])  # so it is due at once
        again.refresh(lambda rgb: self.PIECES)
        self.assertEqual(len(again.snapshot()["looks"]), 3)

    @staticmethod
    def fail_analysis():
        raise RuntimeError("out of memory")

    def test_every_photo_is_looked_at_once(self):
        self.make("mag").refresh(lambda rgb: None)
        self.fetched.clear()
        again = self.make("mag")  # as after a restart
        again.refresh(lambda rgb: self.fail("analysed twice"))
        self.assertEqual(self.fetched, ["https://mag.test/feed"])
        self.assertEqual(again.snapshot()["looks"], [])

    def test_refreshes_only_when_due_and_reports_no_internet(self):
        service = self.make("down")
        with unittest.mock.patch.object(trends, "threading") as threading:
            thread = threading.Thread
            service.refresh_if_due(lambda rgb: None)
            service.refresh_if_due(lambda rgb: None)  # already running
            thread.assert_called_once()
            thread.call_args.kwargs["target"](*thread.call_args.kwargs["args"])
            state = service.snapshot()
            self.assertIn("internet", state["error"])
            self.assertFalse(state["refreshing"])
            service.refresh_if_due(lambda rgb: None)  # waits before trying again
            thread.assert_called_once()

    def test_refresh_interval_setting(self):
        service = self.make("mag")
        service.refresh(lambda rgb: None)
        with unittest.mock.patch.object(trends, "threading") as threading:
            thread = threading.Thread
            with unittest.mock.patch.dict(os.environ, {"TRENDS_REFRESH_HOURS": "1"}):
                service.refresh_if_due(lambda rgb: None)
                thread.assert_not_called()
                service._updated -= 3700
                service.refresh_if_due(lambda rgb: None)
                thread.assert_called_once()


if __name__ == "__main__":
    unittest.main()
