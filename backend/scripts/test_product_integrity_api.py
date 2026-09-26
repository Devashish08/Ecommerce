"""Product-integrity regressions on a disposable local API/PostgreSQL.

Apply migrations and seed_dev.sh, then set API_BASE_URL and DATABASE_URL.
The suite creates and deactivates synthetic products in the seeded grocery shop.
"""
import re
import unittest
import uuid

from test_cart_api import ADMIN, SHOP, request
from test_order_contact_api import sql


class ProductIntegrityContracts(unittest.TestCase):
    products = []

    @classmethod
    def tearDownClass(cls):
        for product_id in cls.products:
            request("DELETE", "/admin/products/" + product_id, token=ADMIN)

    def create_product(self, name=None, slug=None, stock=10):
        body = {
            "name": name or "Product Integrity " + uuid.uuid4().hex,
            "price": 1000,
            "images": [],
            "stock": stock,
            "low_stock_threshold": 2,
            "is_active": True,
            "hide_when_out_of_stock": False,
            "attributes": {},
        }
        if slug is not None:
            body["slug"] = slug
        product_id = request("POST", "/admin/products", body, token=ADMIN)["id"]
        type(self).products.append(product_id)
        return product_id

    def admin_product(self, product_id):
        return request("GET", "/admin/products/" + product_id, token=ADMIN)

    def update_body(self, product, **changes):
        body = {
            "category_id": product.get("category_id", ""),
            "name": product["name"],
            "slug": product["slug"],
            "description": product.get("description", ""),
            "price": product["price"],
            "compare_price": product.get("compare_price", 0),
            "images": product["images"],
            "stock": product["stock"],
            "expected_stock": product["stock"],
            "low_stock_threshold": product["low_stock_threshold"],
            "sku": product.get("sku", ""),
            "is_active": product["is_active"],
            "hide_when_out_of_stock": product["hide_when_out_of_stock"],
            "attributes": product["attributes"],
        }
        body.update(changes)
        return body

    def order_one(self, product_id):
        token = (
            "dev:product-integrity-" + uuid.uuid4().hex
            + "?name=Product+Customer&phone=%2B919876543210"
        )
        request("GET", "/users/me", token=token)
        request("POST", SHOP + "/cart", {"product_id": product_id, "quantity": 1}, token=token)
        request("POST", SHOP + "/orders", {
            "delivery_method": "pickup",
            "payment_method": "cod",
        }, token=token)

    def test_stale_admin_update_is_rejected_without_overwriting_order_stock(self):
        product_id = self.create_product(stock=10)
        opened = self.admin_product(product_id)
        self.order_one(product_id)
        self.assertEqual(sql(f"SELECT stock FROM products WHERE id = '{product_id}'"), "9")

        error = request(
            "PUT",
            "/admin/products/" + product_id,
            self.update_body(opened, stock=12),
            token=ADMIN,
            status=409,
        )

        self.assertEqual(error["code"], "PRODUCT_STOCK_CHANGED")
        self.assertIn("reload", error["message"])
        self.assertEqual(sql(f"SELECT stock FROM products WHERE id = '{product_id}'"), "9")
        self.assertEqual(self.admin_product(product_id)["stock"], 9)

    def test_refreshed_stock_version_allows_an_intentional_stock_change(self):
        product_id = self.create_product(stock=10)
        self.order_one(product_id)
        refreshed = self.admin_product(product_id)
        self.assertEqual(refreshed["stock"], 9)

        request(
            "PUT",
            "/admin/products/" + product_id,
            self.update_body(refreshed, stock=12),
            token=ADMIN,
        )

        self.assertEqual(sql(f"SELECT stock FROM products WHERE id = '{product_id}'"), "12")

    def test_rename_without_slug_preserves_the_public_product_url(self):
        slug = "stable-url-" + uuid.uuid4().hex
        product_id = self.create_product(name="Original Product", slug=slug)
        product = self.admin_product(product_id)
        body = self.update_body(product, name="Renamed Product")
        del body["slug"]

        request("PUT", "/admin/products/" + product_id, body, token=ADMIN)

        updated = self.admin_product(product_id)
        self.assertEqual(updated["slug"], slug)
        public = request("GET", SHOP + "/products/" + slug)
        self.assertEqual((public["id"], public["name"]), (product_id, "Renamed Product"))

    def test_hindi_only_name_gets_a_valid_usable_product_url(self):
        product_id = self.create_product(name="आटा")
        product = self.admin_product(product_id)

        self.assertRegex(product["slug"], r"^p-[0-9a-f]{8}$")
        self.assertIsNotNone(re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", product["slug"]))
        public = request("GET", SHOP + "/products/" + product["slug"])
        self.assertEqual((public["id"], public["name"]), (product_id, "आटा"))

    def test_duplicate_slug_returns_conflict_instead_of_server_error(self):
        slug = "duplicate-product-" + uuid.uuid4().hex
        self.create_product(name="First Product", slug=slug)

        error = request("POST", "/admin/products", {
            "name": "Second Product",
            "slug": slug,
            "price": 1000,
            "images": [],
            "stock": 10,
            "low_stock_threshold": 2,
        }, token=ADMIN, status=409)

        self.assertEqual(error["code"], "PRODUCT_SLUG_EXISTS")
        self.assertIn("slug already exists", error["message"])


if __name__ == "__main__":
    unittest.main()
