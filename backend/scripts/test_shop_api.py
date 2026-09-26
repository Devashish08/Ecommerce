"""Shop directory and fulfillment contracts against disposable local services."""

import unittest
import uuid

from test_cart_api import request
from test_order_contact_api import sql

SUPER = "dev:dev-super-admin"


class ShopContracts(unittest.TestCase):
    def setUp(self):
        self.slug = "shop-test-" + uuid.uuid4().hex
        self.name = "Shop Contract Test"
        self.shop = request("POST", "/super-admin/shops", {
            "name": self.name, "slug": self.slug,
        }, token=SUPER)["id"]
        self.admin = "dev:" + self.slug + "?name=Test+Admin&phone=%2B919876543210"
        user = request("GET", "/users/me", token=self.admin)["user"]["id"]
        request("PUT", "/super-admin/shop-users", {
            "shop_id": self.shop, "user_id": user, "action": "assign",
        }, token=SUPER)

    def tearDown(self):
        request("PUT", "/super-admin/shops/" + self.shop, {
            "name": self.name, "slug": self.slug, "is_active": False,
        }, token=SUPER)

    def test_new_shop_has_explicit_fulfillment_defaults(self):
        settings = request("GET", "/shops/" + self.slug)["settings"]
        self.assertIs(settings["pickup_enabled"], True)
        self.assertIs(settings["delivery_enabled"], False)

    def test_enabled_delivery_requires_areas_when_saving(self):
        error = request("PUT", "/admin/settings", {
            "settings": {"pickup_enabled": True, "delivery_enabled": True, "serviceable_pincodes": []},
        }, token=self.admin, status=400)
        self.assertEqual(error["code"], "VALIDATION_ERROR")
        self.assertIn("serviceable_pincodes", error["message"])

    def test_legacy_empty_areas_reject_delivery_without_changing_stock(self):
        sql(f"UPDATE shops SET settings='{{\"delivery_enabled\":true,\"pickup_enabled\":true}}'::jsonb WHERE id='{self.shop}'")
        product = request("POST", "/admin/products", {
            "name": "Delivery Test", "price": 1000, "stock": 10, "images": [],
        }, token=self.admin)["id"]
        request("POST", "/shops/" + self.slug + "/cart", {
            "product_id": product, "quantity": 1,
        }, token=self.admin)
        error = request("POST", "/shops/" + self.slug + "/orders", {
            "delivery_method": "delivery", "payment_method": "cod",
            "shipping_address": {"name": "Test Customer", "phone": "9876543210",
                "address_line1": "Test Street", "city": "Test City", "pincode": "411001"},
        }, token=self.admin, status=400)
        self.assertEqual(error["code"], "DELIVERY_NOT_AVAILABLE")
        self.assertEqual(request("GET", "/admin/products/" + product, token=self.admin)["stock"], 10)
        self.assertEqual(request("GET", "/orders", token=self.admin)["orders"], [])

    def test_directory_hides_inactive_shops_and_non_directory_fields(self):
        shops = request("GET", "/shops")["shops"]
        entry = next(shop for shop in shops if shop["id"] == self.shop)
        self.assertEqual(set(entry), {"id", "name", "slug"})
        request("PUT", "/super-admin/shops/" + self.shop, {
            "name": self.name, "slug": self.slug, "is_active": False,
        }, token=SUPER)
        self.assertNotIn(self.shop, [shop["id"] for shop in request("GET", "/shops")["shops"]])


if __name__ == "__main__":
    unittest.main()
