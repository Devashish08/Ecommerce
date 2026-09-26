"""Order-contact regressions on a disposable local API/Postgres (development auth).

Apply migrations and seed_dev.sh, then set API_BASE_URL and DATABASE_URL.
Reuses the local-only HTTP helper from test_cart_api; never use a shared DB.
"""
import json
import os
import subprocess
import time
import unittest
import urllib.parse
import uuid

from test_cart_api import ADMIN, SHOP, request

DATABASE = os.environ["DATABASE_URL"]
if urllib.parse.urlsplit(DATABASE).hostname not in ("localhost", "127.0.0.1", "::1"):
    raise SystemExit("Use a disposable local PostgreSQL database")


def sql(statement):
    return subprocess.check_output(["psql", DATABASE, "-XAt", "-v", "ON_ERROR_STOP=1", "-c", statement], text=True).strip()


class OrderContactContracts(unittest.TestCase):
    orders_sent = 0

    @classmethod
    def setUpClass(cls):
        cls.product = request("POST", "/admin/products", {
            "name": "Contact Test " + uuid.uuid4().hex, "price": 1000, "stock": 200,
            "images": [], "is_active": True, "low_stock_threshold": 5,
        }, token=ADMIN)["id"]

    @classmethod
    def tearDownClass(cls):
        request("DELETE", "/admin/products/" + cls.product, token=ADMIN)

    def setUp(self):
        self.uid = "contact-test-" + uuid.uuid4().hex
        self.token = "dev:" + self.uid + "?name=Profile+Customer&phone=%2B919876543210&email=customer%40example.test"
        self.user = request("GET", "/users/me", token=self.token)["user"]["id"]

    def place(self, fields=None, guest=False):
        session = str(uuid.uuid4()) if guest else None
        token = None if guest else self.token
        request("POST", SHOP + "/cart", {"product_id": self.product, "quantity": 1}, token=token, session=session)
        body = {"delivery_method": "pickup", "payment_method": "cod", **(fields or {})}
        if guest:
            body.update(guest_name="Guest Buyer", guest_phone="+91 98765 43210")
        return self.submit_order(body, token, session)

    def submit_order(self, body, token, session=None, status=200):
        # The API permits a burst of five orders and refills one token per 12s.
        # Pace additional cases without retrying or changing production limits.
        if type(self).orders_sent >= 5:
            time.sleep(12.1)
        type(self).orders_sent += 1
        return request("POST", SHOP + "/orders", body, token=token, session=session, status=status)

    def assert_admin_contact(self, order, name, phone, email):
        detail = request("GET", "/admin/orders/" + order["id"], token=ADMIN)
        orders = request("GET", "/admin/orders?status=pending&start_date=2020-01-01&end_date=2100-01-01", token=ADMIN)["orders"]
        recent = request("GET", "/admin/dashboard", token=ADMIN)["recent_orders"]
        for rows in ([detail], orders, recent):
            row = next(item for item in rows if item["id"] == order["id"])
            self.assertEqual({key: row[key] for key in ("customer_name", "customer_phone", "customer_email")},
                {"customer_name": name, "customer_phone": phone, "customer_email": email})
        return detail

    def test_migration_adds_nullable_snapshot_columns(self):
        columns = sql("SELECT column_name || ':' || is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name='orders' AND column_name IN ('contact_name','contact_phone') ORDER BY column_name")
        self.assertEqual(columns.splitlines(), ["contact_name:YES", "contact_phone:YES"])

    def test_explicit_contact_survives_profile_changes_and_user_deletion(self):
        order = self.place({"contact_name": "  Pickup Recipient  ", "contact_phone": "09876543211"})
        self.assert_admin_contact(order, "Pickup Recipient", "9876543211", "customer@example.test")
        request("GET", "/users/me", token="dev:" + self.uid + "?name=Changed+Profile&phone=%2B919876543212")
        self.assert_admin_contact(order, "Pickup Recipient", "9876543211", "customer@example.test")
        sql(f"DELETE FROM users WHERE id = '{self.user}'")
        self.assert_admin_contact(order, "Pickup Recipient", "9876543211", "")

    def test_profile_fallback_is_snapshotted_for_existing_clients(self):
        order = self.place()
        self.assert_admin_contact(order, "Profile Customer", "9876543210", "customer@example.test")
        stored = json.loads(sql(f"SELECT json_build_array(contact_name,contact_phone) FROM orders WHERE id='{order['id']}'"))
        self.assertEqual(stored, ["Profile Customer", "9876543210"])

    def test_delivery_uses_recipient_snapshot_before_profile(self):
        order = self.place({"delivery_method": "delivery", "shipping_address": {
            "name": "Delivery Recipient", "phone": "+91 98765 43213", "address_line1": "Test street",
            "city": "Test City", "pincode": "411001",
        }})
        self.assert_admin_contact(order, "Delivery Recipient", "9876543213", "customer@example.test")

    def test_guest_snapshot_preserves_legacy_access_fields(self):
        order = self.place({"contact_name": "Pickup Friend", "contact_phone": "9876543214"}, guest=True)
        detail = self.assert_admin_contact(order, "Pickup Friend", "9876543214", "")
        self.assertEqual((detail["guest_name"], detail["guest_phone"]), ("Guest Buyer", "9876543210"))
        # A contact phone is not an authentication identity for a guest order.
        error = request("GET", "/orders/" + order["id"], token="dev:contact-recipient?phone=%2B919876543214", status=403)
        self.assertEqual(error["code"], "FORBIDDEN")
        owner = request("GET", "/orders/" + order["id"], token=self.token)
        self.assertEqual(owner["id"], order["id"])

    def test_legacy_rows_fall_back_without_backfilling_snapshots(self):
        order = self.place(guest=True)
        sql(f"UPDATE orders SET contact_name=NULL, contact_phone=NULL WHERE id='{order['id']}'")
        self.assert_admin_contact(order, "Guest Buyer", "9876543210", "")
        order = self.place()
        sql(f"UPDATE orders SET contact_name=NULL, contact_phone=NULL WHERE id='{order['id']}'")
        self.assert_admin_contact(order, "Profile Customer", "9876543210", "customer@example.test")

    def test_missing_contact_is_rejected_without_order_or_stock_change(self):
        self.token = "dev:missing-contact-" + uuid.uuid4().hex + "?name=Google+Customer&email=google%40example.test"
        request("POST", SHOP + "/cart", {"product_id": self.product, "quantity": 1}, token=self.token)
        stock = sql(f"SELECT stock FROM products WHERE id='{self.product}'")
        error = self.submit_order({"delivery_method": "pickup", "payment_method": "cod"}, self.token, status=400)
        self.assertEqual(error["code"], "VALIDATION_ERROR")
        self.assertIn("contact_phone", error["message"])
        self.assertEqual(request("GET", "/orders", token=self.token)["orders"], [])
        self.assertEqual(sql(f"SELECT stock FROM products WHERE id='{self.product}'"), stock)
        self.assertEqual(len(request("GET", SHOP + "/cart", token=self.token)["items"]), 1)

    def test_other_shop_cannot_read_order_contacts(self):
        order = self.place()
        other_admin = "dev:dev-shop-admin-stationery"
        error = request("GET", "/admin/orders/" + order["id"], token=other_admin, status=404)
        self.assertEqual(error["code"], "ORDER_NOT_FOUND")
        self.assertNotIn(order["id"], [row["id"] for row in request("GET", "/admin/orders", token=other_admin)["orders"]])


if __name__ == "__main__":
    unittest.main()
