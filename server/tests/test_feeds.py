"""Feed parsing and search. The fixtures use the column names of Awin's CSV download and Google's XML format;
they are test data only."""

import gzip
import os
import unittest

from styleme_server import feeds

AWIN_CSV = (
    "aw_product_id,product_name,aw_deep_link,merchant_image_url,search_price,currency,delivery_cost,"
    "merchant_name,brand_name,colour,merchant_category,in_stock\n"
    "1,Herren T-Shirt weiß Basic,https://www.awin1.com/a,https://img.test/a.jpg,9.99,EUR,3.95,Shop A,BrandA,weiß,Herren > T-Shirts,1\n"
    "2,Damen Jeans blau,https://www.awin1.com/b,https://img.test/b.jpg,29.95,EUR,0,Shop B,BrandB,blau,Damen > Jeans,1\n"
    "3,Herren Sneaker,https://www.awin1.com/c,https://img.test/c.jpg,49.00,EUR,,Shop A,BrandA,,Schuhe,1\n"
    "4,Ausverkauftes Hemd,https://www.awin1.com/d,https://img.test/d.jpg,15.00,EUR,0,Shop A,,,Hemden,0\n"
    "5,Ohne Bild,https://www.awin1.com/e,,15.00,EUR,0,Shop A,,,Hemden,1\n"
    "6,USD Hemd,https://www.awin1.com/f,https://img.test/f.jpg,15.00,USD,0,Shop A,,,Hemden,1\n"
).encode()

GOOGLE_XML = b"""<?xml version="1.0"?>
<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0"><channel>
<item><g:id>x1</g:id><g:title>Oxford Hemd hellblau</g:title><g:link>https://shop.test/hemd</g:link>
<g:image_link>https://shop.test/hemd.jpg</g:image_link><g:price>24.90 EUR</g:price>
<g:shipping><g:country>DE</g:country><g:price>4.90 EUR</g:price></g:shipping>
<g:availability>in stock</g:availability><g:brand>ShopBrand</g:brand><g:color>Hellblau</g:color></item>
</channel></rss>"""


class FeedParsingTests(unittest.TestCase):
    def test_awin_csv(self):
        products = feeds.parse_feed(AWIN_CSV, "productdata.awin.com", "t")
        self.assertEqual([p.title for p in products], ["Herren T-Shirt weiß Basic", "Damen Jeans blau", "Herren Sneaker"])
        tee, jeans, sneaker = products
        self.assertEqual((tee.price, tee.shipping, tee.total, tee.source), (9.99, 3.95, 13.94, "Shop A"))
        self.assertEqual((jeans.shipping, jeans.total), (0.0, 29.95))
        self.assertIsNone(sneaker.shipping)  # not stated -> unknown, never guessed
        self.assertEqual(tee.categories, ["Herren", "T-Shirts"])
        self.assertEqual(tee.image, "https://img.test/a.jpg")

    def test_gzip_and_semicolon(self):
        data = gzip.compress(AWIN_CSV.replace(b",", b";"))
        self.assertEqual(len(feeds.parse_feed(data, "x", "t")), 3)

    def test_google_xml(self):
        [p] = feeds.parse_feed(GOOGLE_XML, "shop.test", "t")
        self.assertEqual((p.title, p.price, p.shipping, p.color), ("Oxford Hemd hellblau", 24.9, 4.9, "Hellblau"))
        self.assertEqual(p.url, "https://shop.test/hemd")


class FeedSearchTests(unittest.TestCase):
    def setUp(self):
        self.provider = feeds.FeedProvider()
        self.provider._products = feeds.parse_feed(AWIN_CSV, "x", "t")
        self.provider._index = [feeds._tokens(" ".join([p.title, p.brand or "", p.color or "", *p.categories])) for p in self.provider._products]
        self.provider._loaded_at = 1e18
        os.environ["PRODUCT_FEED_URLS"] = "https://feed.test/x"

    def tearDown(self):
        os.environ.pop("PRODUCT_FEED_URLS", None)

    def test_search_matches_words_price_and_gender(self):
        self.assertEqual([p.title for p in self.provider.search("Herren T-Shirt weiß", 20)], ["Herren T-Shirt weiß Basic"])
        self.assertEqual(self.provider.search("Jeans", 20), [])  # 29.95 > 20
        self.assertEqual([p.title for p in self.provider.search("Herren Jeans", None)], [])  # Damen only
        self.assertEqual(len(self.provider.search("Sneaker", None)), 1)


if __name__ == "__main__":
    unittest.main()
