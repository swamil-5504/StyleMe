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


if __name__ == "__main__":
    unittest.main()
