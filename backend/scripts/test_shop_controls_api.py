"""Pause orders, manual UPI payment, not_collected and quick stock change on a
disposable local API/Postgres (development auth).

Apply migrations and seed_dev.sh, then set API_BASE_URL and DATABASE_URL.
The API limits order requests to 5 a minute per client, so this suite sends at
most 4 order requests in total.
"""

import unittest
import uuid

from test_cart_api import ADMIN, SHOP, request
from test_order_contact_api import sql

# Settings that these tests change; each test removes them again, so that the
# suites that run later see the shop as the seed left it.
CONTROL_SETTINGS = ("orders_paused", "orders_paused_message", "upi_id", "upi_payee_name")


def order_row(order_id):
    return sql(f"SELECT status, payment_status, payment_method FROM orders WHERE id='{order_id}'")


class ShopControlsContracts(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.product = request("POST", "/admin/products", {
            "name": "Shop Controls Test " + uuid.uuid4().hex,
            "price": 1000,
            "stock": 50,
            "images": [],
            "is_active": True,
            "low_stock_threshold": 5,
        }, token=ADMIN)["id"]

    @classmethod
    def tearDownClass(cls):
        request("DELETE", "/admin/products/" + cls.product, token=ADMIN)

    def setUp(self):
        self.addCleanup(self.clear_control_settings)
        self.token = ("dev:controls-test-" + uuid.uuid4().hex
            + "?name=Controls+Customer&phone=%2B919876543210")

    def change_settings(self, patch, status=200):
        # PUT /admin/settings also writes the whatsapp number, city, address and
        # pincode, so send the stored ones back with the settings patch.
        current = request("GET", "/admin/settings", token=ADMIN)
        return request("PUT", "/admin/settings", {
            "whatsapp_number": current["whatsapp_number"],
            "city": current["city"],
            "address": current["address"],
            "pincode": current["pincode"],
            "settings": patch,
        }, token=ADMIN, status=status)

    def clear_control_settings(self):
        self.change_settings({key: None for key in CONTROL_SETTINGS})

    def stock(self, product=None):
        return int(sql(f"SELECT stock FROM products WHERE id='{product or self.product}'"))

    def fill_cart(self, quantity=2):
        request("POST", SHOP + "/cart", {"product_id": self.product, "quantity": quantity}, token=self.token)

    def order_body(self, payment_method):
        return {"delivery_method": "pickup", "payment_method": payment_method}

    def set_status(self, order, status, expected=200):
        return request("PUT", "/admin/orders/" + order["id"] + "/status",
            {"status": status}, token=ADMIN, status=expected)

    def audit_count(self, resource_id, action, to_status=None):
        condition = f" AND metadata->>'to'='{to_status}'" if to_status else ""
        return int(sql(
            f"SELECT COUNT(*) FROM audit_logs WHERE resource_id='{resource_id}' AND action='{action}'{condition}"))

    def test_pause_stops_orders_until_resumed_and_an_order_can_end_not_collected(self):
        stock_before = self.stock()
        self.fill_cart(2)
        self.change_settings({"orders_paused": True, "orders_paused_message": "Closed for stock-taking"})

        shop = request("GET", SHOP)
        self.assertIs(shop["settings"]["orders_paused"], True)
        self.assertEqual(shop["settings"]["orders_paused_message"], "Closed for stock-taking")

        # Browsing and carts stay open; only the order is refused.
        self.assertEqual(request("GET", SHOP + "/cart", token=self.token)["items"][0]["quantity"], 2)
        request("PUT", SHOP + "/cart/" + request("GET", SHOP + "/cart", token=self.token)["items"][0]["id"],
            {"quantity": 3}, token=self.token)
        error = request("POST", SHOP + "/orders", self.order_body("cod"), token=self.token, status=409)
        self.assertEqual(error["code"], "SHOP_ORDERS_PAUSED")
        self.assertEqual(error["message"], "Closed for stock-taking")
        self.assertEqual(self.stock(), stock_before)
        self.assertEqual(request("GET", SHOP + "/cart", token=self.token)["items"][0]["quantity"], 3)

        self.change_settings({"orders_paused": False})
        order = request("POST", SHOP + "/orders", self.order_body("cod"), token=self.token)
        self.assertEqual(order["status"], "pending")
        self.assertEqual(self.stock(), stock_before - 3)

        # not_collected is only possible from ready, and gives the stock back.
        for status in ("confirmed", "processing"):
            self.set_status(order, status)
            error = self.set_status(order, "not_collected", expected=400)
            self.assertEqual(error["code"], "STATUS_NOT_ALLOWED")
        self.set_status(order, "ready")
        self.assertEqual(self.stock(), stock_before - 3)
        self.assertEqual(self.set_status(order, "not_collected")["status"], "not_collected")
        self.assertEqual(order_row(order["id"]).split("|")[0], "not_collected")
        self.assertEqual(self.stock(), stock_before)
        self.assertEqual(self.audit_count(order["id"], "admin.order.status_update", "not_collected"), 1)

        # A second request changes nothing, and the order cannot leave the status.
        self.assertTrue(self.set_status(order, "not_collected")["already"])
        self.assertEqual(self.stock(), stock_before)
        self.assertEqual(self.set_status(order, "delivered", expected=400)["code"], "STATUS_NOT_ALLOWED")
        self.assertEqual(self.set_status(order, "cancelled", expected=400)["code"], "STATUS_NOT_ALLOWED")
        self.assertEqual(self.stock(), stock_before)

        listed = request("GET", "/admin/orders?status=not_collected", token=ADMIN)["orders"]
        self.assertIn(order["id"], [row["id"] for row in listed])
        detail = request("GET", "/admin/orders/" + order["id"], token=ADMIN)
        self.assertEqual(detail["status"], "not_collected")
        # Paying for goods that went back to stock makes no sense.
        error = request("PUT", "/admin/orders/" + order["id"] + "/payment", {}, token=ADMIN, status=400)
        self.assertEqual(error["code"], "STATUS_NOT_ALLOWED")

    def test_upi_needs_the_shop_upi_id_and_the_shop_marks_it_paid(self):
        stock_before = self.stock()
        self.fill_cart(1)
        error = request("POST", SHOP + "/orders", self.order_body("upi"), token=self.token, status=400)
        self.assertEqual(error["code"], "VALIDATION_ERROR")
        self.assertEqual(error["message"], "This shop does not accept UPI payments")
        self.assertEqual(self.stock(), stock_before)

        bad = self.change_settings({"upi_id": "not a upi id"}, status=400)
        self.assertEqual(bad["code"], "VALIDATION_ERROR")
        self.change_settings({"upi_id": "  Green.Grocery@OkHDFC ", "upi_payee_name": "Green Grocery"})
        shop = request("GET", SHOP)
        self.assertEqual(shop["settings"]["upi_id"], "green.grocery@okhdfc")
        self.assertEqual(shop["settings"]["upi_payee_name"], "Green Grocery")

        order = request("POST", SHOP + "/orders", self.order_body("upi"), token=self.token)
        self.assertEqual(order["payment_method"], "upi")
        self.assertEqual(order["payment_status"], "pending")
        self.assertEqual(order_row(order["id"]), "pending|pending|upi")
        self.assertEqual(self.stock(), stock_before - 1)

        paid = request("PUT", "/admin/orders/" + order["id"] + "/payment", {}, token=ADMIN)
        self.assertEqual(paid["payment_status"], "paid")
        self.assertEqual(order_row(order["id"]), "pending|paid|upi")
        self.assertEqual(sql(f"SELECT method || '|' || status || '|' || amount FROM payments WHERE order_id='{order['id']}'"),
            "upi|paid|1000")
        again = request("PUT", "/admin/orders/" + order["id"] + "/payment", {}, token=ADMIN)
        self.assertTrue(again["already_paid"])
        self.assertEqual(sql(f"SELECT COUNT(*) FROM payments WHERE order_id='{order['id']}'"), "1")

        # A paid order is not given back to stock as not collected.
        for status in ("confirmed", "processing", "ready"):
            self.set_status(order, status)
        error = self.set_status(order, "not_collected", expected=400)
        self.assertEqual(error["code"], "STATUS_NOT_ALLOWED")
        self.assertEqual(self.stock(), stock_before - 1)
        self.assertEqual(order_row(order["id"]), "ready|paid|upi")

    def test_quick_stock_change(self):
        product = request("POST", "/admin/products", {
            "name": "Stock Change Test " + uuid.uuid4().hex, "price": 1000, "stock": 10,
            "images": [], "is_active": True, "low_stock_threshold": 5,
        }, token=ADMIN)["id"]
        self.addCleanup(lambda: request("DELETE", "/admin/products/" + product, token=ADMIN))
        path = "/admin/products/" + product + "/stock"

        self.assertEqual(request("PATCH", path, {"stock": 25}, token=ADMIN), {"id": product, "stock": 25})
        self.assertEqual(self.stock(product), 25)
        self.assertEqual(request("PATCH", path, {"delta": 5}, token=ADMIN), {"id": product, "stock": 30})
        self.assertEqual(request("PATCH", path, {"delta": -30}, token=ADMIN)["stock"], 0)

        error = request("PATCH", path, {"delta": -1}, token=ADMIN, status=409)
        self.assertEqual(error["code"], "INSUFFICIENT_STOCK")
        self.assertEqual(error["details"]["stock"], 0)
        self.assertEqual(self.stock(product), 0)

        for body in ({"stock": 3, "delta": 1}, {}, {"stock": 3, "price": 1}, {"stock": -1},
                     {"delta": 0}, {"stock": 1.5}, {"stock": "3"}):
            self.assertEqual(request("PATCH", path, body, token=ADMIN, status=400)["code"], "VALIDATION_ERROR", body)
        self.assertEqual(self.stock(product), 0)

        # Another shop's admin cannot see or change the product.
        other = "dev:dev-shop-admin-stationery"
        self.assertEqual(request("PATCH", path, {"stock": 99}, token=other, status=404)["code"], "PRODUCT_NOT_FOUND")
        self.assertEqual(request("PATCH", "/admin/products/" + str(uuid.uuid4()) + "/stock",
            {"stock": 1}, token=ADMIN, status=404)["code"], "PRODUCT_NOT_FOUND")
        self.assertEqual(self.stock(product), 0)

        request("PATCH", path, {"stock": 7}, token=ADMIN)
        # Each change is one audit row with the old and the new stock.
        rows = sql(
            "SELECT string_agg((metadata->>'from') || '>' || (metadata->>'to'), ',' ORDER BY created_at, (metadata->>'to')) "
            f"FROM audit_logs WHERE resource_id='{product}' AND action='admin.product.stock.update'")
        self.assertEqual(rows, "10>25,25>30,30>0,0>7")
        # No token, no change.
        request("PATCH", path, {"stock": 1}, status=401)


if __name__ == "__main__":
    unittest.main()
