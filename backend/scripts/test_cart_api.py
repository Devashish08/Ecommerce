"""Cart contract regressions against a disposable, seeded local API/Postgres.

Requires ENV=development DEV_AUTH_ENABLED=true on the API and seed_dev.sh data.
Run with API_BASE_URL=http://localhost:18119/api python3 backend/scripts/test_cart_api.py.
Creates synthetic products/users/carts/orders; remove the disposable DB afterward.
"""
import concurrent.futures
import json
import os
import unittest
import urllib.error
import urllib.parse
import urllib.request
import uuid

BASE = os.environ["API_BASE_URL"].rstrip("/")
if urllib.parse.urlsplit(BASE).hostname not in ("localhost", "127.0.0.1", "::1"):
    raise SystemExit("Use a disposable local API, never a shared or hosted endpoint")
ADMIN = "dev:dev-shop-admin-grocery"
SHOP = "/shops/green-grocery"


def request(method, path, body=None, token=None, session=None, status=200):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    if session:
        headers["X-Session-Id"] = session
    req = urllib.request.Request(BASE + path, method=method, headers=headers,
        data=None if body is None else json.dumps(body).encode())
    try:
        response = urllib.request.urlopen(req, timeout=15)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        raw = response.read().decode()
        if response.status != status:
            raise AssertionError(f"{method} {path}: expected {status}, got {response.status}: {raw}")
    data = json.loads(raw)
    if status != 200:
        return data["error"]
    assert data["success"], data
    return data["data"]


def snapshot(cart):
    return {"items": [{"product_id": item["product"]["id"], "quantity": item["quantity"],
        "unit_price": item["product"]["price"]} for item in cart["items"]], "total": cart["subtotal"]}


class CartContracts(unittest.TestCase):
    def setUp(self):
        self.session = str(uuid.uuid4())
        self.token = "dev:cart-test-" + uuid.uuid4().hex + "?name=Cart+Customer&phone=%2B919876543210"
        request("GET", "/users/me", token=self.token)
        self.product_body = {
            "name": "Cart Test " + uuid.uuid4().hex, "price": 1000, "stock": 200,
            "images": [], "is_active": True, "low_stock_threshold": 5,
        }
        self.product = request("POST", "/admin/products", self.product_body, token=ADMIN)["id"]

    def edit_product(self, **changes):
        expected_stock = self.product_body["stock"]
        self.product_body.update(changes)
        self.product_body["expected_stock"] = expected_stock
        return request("PUT", "/admin/products/" + self.product, self.product_body, token=ADMIN)

    def tearDown(self):
        # Keep later smoke checks on the seed catalog, not these synthetic rows.
        request("DELETE", "/admin/products/" + self.product, token=ADMIN)

    def add(self, quantity, guest=False):
        return request("POST", SHOP + "/cart", {"product_id": self.product, "quantity": quantity},
            token=None if guest else self.token, session=self.session)

    def merge(self):
        return request("POST", SHOP + "/cart/merge", token=self.token, session=self.session)

    def test_guest_cart_moves_once_and_uses_user_item_ids(self):
        guest = self.add(3, guest=True)
        merged = self.merge()
        self.assertEqual(merged["items"][0]["quantity"], 3)
        self.assertNotEqual(guest["id"], merged["id"])
        self.assertEqual(self.merge(), merged)
        self.assertEqual(request("GET", SHOP + "/cart", session=self.session)["items"], [])
        edited = request("PUT", SHOP + "/cart/" + merged["items"][0]["id"], {"quantity": 2}, token=self.token)
        self.assertEqual(edited["items"][0]["quantity"], 2)

    def test_combined_quantity_is_capped_by_stock(self):
        self.add(3, guest=True)
        self.add(4)
        self.edit_product(stock=5)
        merged = self.merge()
        self.assertEqual(merged["items"][0]["quantity"], 5)
        self.assertTrue(merged["merge_adjusted"])
        self.assertEqual(self.merge()["items"][0]["quantity"], 5)

    def test_combined_quantity_is_capped_at_99(self):
        self.add(80, guest=True)
        self.add(40)
        self.assertEqual(self.merge()["items"][0]["quantity"], 99)

    def test_parallel_replays_do_not_double_merge(self):
        self.add(3, guest=True)
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            results = list(pool.map(lambda _: self.merge(), range(8)))
        self.assertEqual({row["id"] for row in results}, {results[0]["id"]})
        self.assertEqual([row["items"][0]["quantity"] for row in results], [3] * 8)

    def test_unavailable_guest_items_are_reported_and_consumed(self):
        self.add(3, guest=True)
        self.edit_product(stock=0)
        merged = self.merge()
        self.assertEqual(merged["items"], [])
        self.assertTrue(merged["merge_adjusted"])
        self.assertEqual(request("GET", SHOP + "/cart", session=self.session)["items"], [])

    def test_merge_is_scoped_to_the_requested_shop(self):
        self.add(3, guest=True)
        other = request("POST", "/shops/paper-trail/cart/merge", token=self.token, session=self.session)
        self.assertEqual(other["items"], [])
        self.assertEqual(request("GET", SHOP + "/cart", session=self.session)["items"][0]["quantity"], 3)
        self.assertEqual(self.merge()["items"][0]["product"]["id"], self.product)

    def test_changed_price_requires_review_without_creating_an_order(self):
        original = self.add(1)
        self.edit_product(price=2000)
        body = {"delivery_method": "pickup", "payment_method": "cod", "expected_cart": snapshot(original)}
        error = request("POST", SHOP + "/orders", body, token=self.token, status=409)
        self.assertEqual(error["code"], "CART_CHANGED")
        self.assertEqual(request("GET", "/orders", token=self.token)["orders"], [])
        current = request("GET", SHOP + "/cart", token=self.token)
        self.assertEqual(current["subtotal"], 2000)
        body["expected_cart"] = snapshot(current)
        placed = request("POST", SHOP + "/orders", body, token=self.token)
        self.assertEqual(placed["total"], 2000)
        self.assertEqual(request("GET", SHOP + "/cart", token=self.token)["items"], [])
        self.assertEqual(len(request("GET", "/orders", token=self.token)["orders"]), 1)


if __name__ == "__main__":
    unittest.main()
