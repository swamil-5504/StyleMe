"""Shopping provider tests: response mapping only (no network). The payload mirrors the documented shape of the eBay
Browse API item_summary/search response; it is test data, never shown to users."""

import unittest

from styleme_server import shopping

PAYLOAD = {
    "itemSummaries": [
        {
            "itemId": "v1|1|0",
            "title": "Herren T-Shirt schwarz Baumwolle",
            "price": {"value": "7.99", "currency": "EUR"},
            "image": {"imageUrl": "https://i.ebayimg.com/a.jpg"},
            "itemWebUrl": "https://www.ebay.de/itm/1",
            "seller": {"username": "shop1"},
            "condition": "Neu",
            "shippingOptions": [
                {"shippingCostType": "FIXED", "shippingCost": {"value": "2.50", "currency": "EUR"}},
                {"shippingCostType": "FIXED", "shippingCost": {"value": "4.90", "currency": "EUR"}},
            ],
        },
        {  # shipping calculated later: unknown, never guessed
            "itemId": "v1|2|0",
            "title": "T-Shirt",
            "price": {"value": "5.00", "currency": "EUR"},
            "itemWebUrl": "https://www.ebay.de/itm/2",
            "shippingOptions": [{"shippingCostType": "CALCULATED"}],
        },
        {"itemId": "v1|3|0", "title": "No price", "itemWebUrl": "https://www.ebay.de/itm/3"},
        {"itemId": "v1|4|0", "title": "USD", "price": {"value": "3", "currency": "USD"}, "itemWebUrl": "https://x"},
    ]
}


class ShoppingTests(unittest.TestCase):
    def test_maps_real_fields_and_cheapest_shipping(self):
        products = shopping.parse_ebay_items(PAYLOAD, "2026-12-23T10:00:00Z")
        self.assertEqual([p.id for p in products], ["ebay:v1|1|0", "ebay:v1|2|0"])
        first = products[0]
        self.assertEqual((first.price, first.shipping, first.total), (7.99, 2.5, 10.49))
        self.assertEqual(first.url, "https://www.ebay.de/itm/1")
        self.assertEqual(first.source, "eBay")

    def test_unknown_shipping_stays_unknown(self):
        second = shopping.parse_ebay_items(PAYLOAD, "t")[1]
        self.assertIsNone(second.shipping)
        self.assertIsNone(second.total)
        self.assertIsNone(second.image)

    def test_not_configured_is_reported(self):
        provider = shopping.EbayProvider()
        import os

        saved = {k: os.environ.pop(k, None) for k in ("EBAY_CLIENT_ID", "EBAY_CLIENT_SECRET")}
        try:
            with self.assertRaises(shopping.ShopError) as ctx:
                provider.search("t-shirt", 10, 10)
            self.assertEqual(ctx.exception.code, "not_configured")
        finally:
            for k, v in saved.items():
                if v is not None:
                    os.environ[k] = v


TD_PAYLOAD = {  # shape as documented at https://dev.tradedoubler.com/products/publisher (test data)
    "productHeader": {"totalHits": 2},
    "products": [
        {
            "name": "Herren Oxford Hemd weiß",
            "productImage": {"url": "https://img.example/hemd.jpg"},
            "fields": [{"name": "colour", "value": "Weiß"}],
            "categories": [{"name": "Herrenhemden"}],
            "brand": "Example",
            "offers": [
                {
                    "id": "o1",
                    "productUrl": "https://clk.tradedoubler.com/x",
                    "priceHistory": [{"price": {"value": "19.95", "currency": "EUR"}, "date": 1}],
                    "availability": "In Stock",
                    "shippingCost": "4,95",
                    "programName": "Shop A",
                },
                {
                    "id": "o2",
                    "productUrl": "https://clk.tradedoubler.com/y",
                    "priceHistory": [{"price": {"value": "17.00", "currency": "EUR"}, "date": 1}],
                    "availability": "Out of stock",
                    "programName": "Shop B",
                },
            ],
        },
        {
            "name": "T-Shirt",
            "offers": [
                {
                    "id": "o3",
                    "productUrl": "https://clk.tradedoubler.com/z",
                    "priceHistory": [{"price": {"value": "9.99", "currency": "EUR"}, "date": 1}],
                    "shippingCost": "Kostenlos",
                    "programName": "Shop C",
                }
            ],
        },
    ],
}


class TradedoublerTests(unittest.TestCase):
    def test_maps_offers_and_skips_out_of_stock(self):
        products = shopping.parse_tradedoubler(TD_PAYLOAD, "t")
        self.assertEqual([p.id for p in products], ["td:o1", "td:o3"])
        shirt, tee = products
        self.assertEqual((shirt.price, shirt.shipping, shirt.total), (19.95, 4.95, 24.9))
        self.assertEqual((shirt.source, shirt.color, shirt.categories), ("Shop A", "Weiß", ["Herrenhemden"]))
        self.assertEqual((tee.shipping, tee.total, tee.image), (0.0, 9.99, None))

    def test_shipping_text_parsing(self):
        self.assertEqual(shopping._price_value("Free"), 0.0)
        self.assertEqual(shopping._price_value("3,90 EUR"), 3.9)
        self.assertIsNone(shopping._price_value("siehe Shop"))
        self.assertIsNone(shopping._price_value(None))

    def test_all_providers_unconfigured_is_reported(self):
        import os

        keys = ("EBAY_CLIENT_ID", "EBAY_CLIENT_SECRET", "TRADEDOUBLER_TOKEN", "TRADEDOUBLER_FEED_IDS")
        saved = {k: os.environ.pop(k, None) for k in keys}
        try:
            with self.assertRaises(shopping.ShopError) as ctx:
                shopping.search("all", "hemd", 20, 10, None)
            self.assertEqual(ctx.exception.code, "not_configured")
        finally:
            for k, v in saved.items():
                if v is not None:
                    os.environ[k] = v


if __name__ == "__main__":
    unittest.main()
