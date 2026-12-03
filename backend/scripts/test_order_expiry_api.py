"""Guest order limit, expiry job and cancel reason on a disposable local API/Postgres.

Needs JOBS_TOKEN in the environment, the same value that the API process got
(run_api_integration.py sets both). The API limits order requests to 5 a minute
per client, so this suite sends at most 4 order requests in total.
"""

import json
import os
import random
import unittest
import urllib.error
import urllib.request
import uuid

from test_cart_api import ADMIN, BASE, SHOP, request
from test_order_contact_api import sql

JOBS_TOKEN = os.environ.get("JOBS_TOKEN", "").strip()
if not JOBS_TOKEN:
    raise SystemExit("JOBS_TOKEN is required, and the API must run with the same value")

JOBS_URL = BASE + "/internal/jobs/expire-guest-orders"
LIMIT_MESSAGE = (
    "You already have 2 orders waiting for the shop to confirm. "
    "Wait for the shop, or cancel one of them."
)


def call(method, url, body=None, headers=None):
    """Send one request; return (status, data or error) without raising on 4xx."""
    all_headers = {"Content-Type": "application/json", **(headers or {})}
    req = urllib.request.Request(url, method=method, headers=all_headers,
        data=None if body is None else json.dumps(body).encode())
    try:
        response = urllib.request.urlopen(req, timeout=15)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        payload = json.loads(response.read().decode())
    return response.status, payload["data"] if payload.get("success") else payload["error"]


def get_order(order):
    return call("GET", BASE + "/orders/" + order["id"],
        headers={"X-Guest-Order-Token": order["guest_access_token"]})


def run_expiry_job(token=JOBS_TOKEN):
    headers = {"X-Jobs-Token": token} if token is not None else {}
    return call("POST", JOBS_URL, headers=headers)


class GuestOrderExpiryContracts(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.product = request("POST", "/admin/products", {
            "name": "Expiry Test " + uuid.uuid4().hex,
            "price": 1000,
            "stock": 200,
            "images": [],
            "is_active": True,
            "low_stock_threshold": 5,
        }, token=ADMIN)["id"]

    @classmethod
    def tearDownClass(cls):
        request("DELETE", "/admin/products/" + cls.product, token=ADMIN)

    def stock(self):
        return int(sql(f"SELECT stock FROM products WHERE id='{self.product}'"))

    def order_row(self, order_id):
        return sql(f"SELECT status || ':' || COALESCE(cancel_reason, '') FROM orders WHERE id='{order_id}'")

    def place_guest_order(self, phone, quantity=1):
        """Place a guest order; return (status, data or error)."""
        session = str(uuid.uuid4())
        request("POST", SHOP + "/cart", {"product_id": self.product, "quantity": quantity}, session=session)
        return call("POST", BASE + SHOP + "/orders", {
            "delivery_method": "pickup",
            "payment_method": "cod",
            "guest_name": "Expiry Guest",
            "guest_phone": phone,
        }, headers={"X-Session-Id": session})

    def test_jobs_endpoint_rejects_missing_and_wrong_token(self):
        for token in (None, "", "not-the-token", JOBS_TOKEN + "x", JOBS_TOKEN[:-1]):
            status, error = run_expiry_job(token)
            self.assertEqual(status, 401, (token, error))
            self.assertEqual(error["code"], "UNAUTHORIZED")

    def test_limit_expiry_and_cancel_reasons(self):
        phone = f"9{random.randrange(10 ** 9):09d}"
        stock_start = self.stock()

        status, first = self.place_guest_order(phone)
        self.assertEqual(status, 200, first)
        status, second = self.place_guest_order(phone, quantity=2)
        self.assertEqual(status, 200, second)
        self.assertEqual(self.stock(), stock_start - 3)
        status, shown = get_order(first)
        self.assertEqual((status, shown["status"], shown["cancel_reason"]), (200, "pending", None))

        # The third order of this phone number is refused and takes no stock.
        status, error = self.place_guest_order(phone)
        self.assertEqual(status, 409, error)
        self.assertEqual(error["code"], "GUEST_ORDER_LIMIT")
        self.assertEqual(error["message"], LIMIT_MESSAGE)
        self.assertEqual(error["details"], {"limit": 2})
        self.assertEqual(self.stock(), stock_start - 3)
        self.assertEqual(int(sql(f"SELECT COUNT(*) FROM orders WHERE guest_phone='{phone}'")), 2)

        # The first order waited too long. The job cancels it and returns its stock.
        sql(f"UPDATE orders SET created_at = NOW() - INTERVAL '25 hours' WHERE id='{first['id']}'")
        status, result = run_expiry_job()
        self.assertEqual(status, 200, result)
        self.assertGreaterEqual(result["expired"], 1)
        self.assertEqual(result["failed"], 0)
        self.assertIs(result["remaining"], False)
        self.assertEqual(self.order_row(first["id"]), "cancelled:expired")
        self.assertEqual(self.order_row(second["id"]), "pending:")
        self.assertEqual(self.stock(), stock_start - 2)
        self.assertEqual(int(sql(
            "SELECT COUNT(*) FROM audit_logs WHERE action='system.order.expire' "
            f"AND resource_id='{first['id']}' AND actor_user_id IS NULL AND actor_role IS NULL")), 1)

        status, shown = get_order(first)
        self.assertEqual((status, shown["status"], shown["cancel_reason"]), (200, "cancelled", "expired"))
        listed = request("GET", "/admin/orders?status=cancelled&limit=100&start_date=2020-01-01&end_date=2100-01-01", token=ADMIN)["orders"]
        self.assertEqual(next(o for o in listed if o["id"] == first["id"])["cancel_reason"], "expired")
        detail = request("GET", "/admin/orders/" + first["id"], token=ADMIN)
        self.assertEqual((detail["status"], detail["cancel_reason"]), ("cancelled", "expired"))

        # A second run finds nothing to do for this order.
        status, again = run_expiry_job()
        self.assertEqual(status, 200, again)
        self.assertEqual(self.stock(), stock_start - 2)

        # The phone number has one pending order again, so a new order is accepted.
        status, third = self.place_guest_order(phone)
        self.assertEqual(status, 200, third)
        self.assertEqual(self.stock(), stock_start - 3)

        # An order that the shop confirmed is never expired, however old it is.
        request("PUT", "/admin/orders/" + second["id"] + "/status", {"status": "confirmed"}, token=ADMIN)
        sql(f"UPDATE orders SET created_at = NOW() - INTERVAL '30 hours' WHERE id='{second['id']}'")
        status, result = run_expiry_job()
        self.assertEqual(status, 200, result)
        self.assertEqual(self.order_row(second["id"]), "confirmed:")
        self.assertEqual(self.stock(), stock_start - 3)

        # Customer and shop cancellations store their own reason.
        status, cancelled = call("POST", BASE + "/orders/" + second["id"] + "/cancel",
            headers={"X-Guest-Order-Token": second["guest_access_token"]})
        self.assertEqual(status, 200, cancelled)
        self.assertEqual(self.order_row(second["id"]), "cancelled:customer")
        status, shown = get_order(second)
        self.assertEqual((status, shown["cancel_reason"]), (200, "customer"))
        request("PUT", "/admin/orders/" + third["id"] + "/status", {"status": "cancelled"}, token=ADMIN)
        self.assertEqual(self.order_row(third["id"]), "cancelled:shop")
        self.assertEqual(self.stock(), stock_start)


if __name__ == "__main__":
    unittest.main()
