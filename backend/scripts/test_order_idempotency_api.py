"""Order idempotency regressions on a disposable local API/Postgres.

The API limits order requests to 5 a minute per client, so this suite sends at
most 5 order requests in total.
"""

import json
import unittest
import urllib.error
import urllib.request
import uuid

from test_cart_api import ADMIN, BASE, SHOP, request
from test_order_contact_api import sql


def post_order(body, key=None, token=None, session=None):
    """POST an order with an Idempotency-Key header; return (status, data or error)."""
    headers = {"Content-Type": "application/json"}
    if key:
        headers["Idempotency-Key"] = key
    if token:
        headers["Authorization"] = "Bearer " + token
    if session:
        headers["X-Session-Id"] = session
    req = urllib.request.Request(BASE + SHOP + "/orders", method="POST",
        headers=headers, data=json.dumps(body).encode())
    try:
        response = urllib.request.urlopen(req, timeout=15)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        payload = json.loads(response.read().decode())
        return response.status, payload["data"] if response.status == 200 else payload["error"]


class OrderIdempotencyContracts(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.product = request("POST", "/admin/products", {
            "name": "Idempotency Test " + uuid.uuid4().hex,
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

    def order_count(self, key):
        return int(sql(
            "SELECT COUNT(*) FROM orders WHERE idempotency_key_hash = "
            f"encode(sha256('{key}'::bytea), 'hex')"))

    def test_guest_replay_returns_same_order_and_token(self):
        session = str(uuid.uuid4())
        key = "guest-" + uuid.uuid4().hex
        body = {
            "delivery_method": "pickup",
            "payment_method": "cod",
            "guest_name": "Idempotent Guest",
            "guest_phone": "9876543210",
        }
        request("POST", SHOP + "/cart", {"product_id": self.product, "quantity": 2}, session=session)
        stock_before = self.stock()

        status, first = post_order(body, key=key, session=session)
        self.assertEqual(status, 200, first)
        self.assertTrue(first["guest_access_token"])
        self.assertNotIn("replayed", first)
        self.assertEqual(self.stock(), stock_before - 2)

        status, second = post_order(body, key=key, session=session)
        self.assertEqual(status, 200, second)
        self.assertEqual(second["id"], first["id"])
        self.assertEqual(second["order_number"], first["order_number"])
        self.assertEqual(second["guest_access_token"], first["guest_access_token"])
        self.assertIs(second["replayed"], True)
        self.assertEqual(self.stock(), stock_before - 2)
        self.assertEqual(self.order_count(key), 1)

    def test_user_replay_and_other_user_conflict(self):
        key = "user-" + uuid.uuid4().hex
        owner = "dev:idem-owner-" + uuid.uuid4().hex + "?name=Idem+Owner&phone=%2B919876543210"
        other = "dev:idem-other-" + uuid.uuid4().hex + "?name=Idem+Other&phone=%2B919876543211"
        body = {"delivery_method": "pickup", "payment_method": "cod"}
        request("POST", SHOP + "/cart", {"product_id": self.product, "quantity": 1}, token=owner)
        stock_before = self.stock()

        status, first = post_order(body, key=key, token=owner)
        self.assertEqual(status, 200, first)
        status, second = post_order(body, key=key, token=owner)
        self.assertEqual(status, 200, second)
        self.assertEqual(second["id"], first["id"])
        self.assertIs(second["replayed"], True)
        self.assertNotIn("guest_access_token", second)
        self.assertEqual(self.stock(), stock_before - 1)

        request("POST", SHOP + "/cart", {"product_id": self.product, "quantity": 1}, token=other)
        status, error = post_order(body, key=key, token=other)
        self.assertEqual(status, 409, error)
        self.assertEqual(error["code"], "IDEMPOTENCY_KEY_CONFLICT")
        self.assertEqual(self.stock(), stock_before - 1)
        self.assertEqual(self.order_count(key), 1)


if __name__ == "__main__":
    unittest.main()
