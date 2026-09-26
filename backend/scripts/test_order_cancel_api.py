"""Admin cancellation regressions on a disposable local API/Postgres."""

import concurrent.futures
import unittest
import uuid

from test_cart_api import ADMIN, SHOP, request
from test_order_contact_api import sql


class AdminCancellationContracts(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.product = request("POST", "/admin/products", {
            "name": "Cancel Test " + uuid.uuid4().hex,
            "price": 1000,
            "stock": 200,
            "images": [],
            "is_active": True,
            "low_stock_threshold": 5,
        }, token=ADMIN)["id"]

    @classmethod
    def tearDownClass(cls):
        request("DELETE", "/admin/products/" + cls.product, token=ADMIN)

    def place(self):
        token = (
            "dev:cancel-test-" + uuid.uuid4().hex
            + "?name=Cancel+Customer&phone=%2B919876543210"
        )
        request("POST", SHOP + "/cart",
            {"product_id": self.product, "quantity": 1}, token=token)
        return request("POST", SHOP + "/orders", {
            "delivery_method": "pickup",
            "payment_method": "cod",
        }, token=token)

    def stock(self):
        return int(sql(f"SELECT stock FROM products WHERE id='{self.product}'"))

    def cancel(self, order):
        return request("PUT", "/admin/orders/" + order["id"] + "/status",
            {"status": "cancelled"}, token=ADMIN)

    def test_parallel_replays_restore_stock_once(self):
        order = self.place()
        stock_after_order = self.stock()
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            results = list(pool.map(lambda _: self.cancel(order), range(8)))
        self.assertEqual(sum(bool(result.get("already")) for result in results), 7)
        self.assertEqual(self.stock(), stock_after_order + 1)
        self.assertEqual(sql(f"SELECT status FROM orders WHERE id='{order['id']}'"), "cancelled")

    def test_other_shop_cannot_cancel_order(self):
        order = self.place()
        stock_after_order = self.stock()
        error = request("PUT", "/admin/orders/" + order["id"] + "/status",
            {"status": "cancelled"}, token="dev:dev-shop-admin-stationery", status=404)
        self.assertEqual(error["code"], "ORDER_NOT_FOUND")
        self.assertEqual(self.stock(), stock_after_order)
        self.assertEqual(sql(f"SELECT status FROM orders WHERE id='{order['id']}'"), "pending")

    def test_paid_order_cannot_be_cancelled(self):
        order = self.place()
        stock_after_order = self.stock()
        request("PUT", "/admin/orders/" + order["id"] + "/payment", {}, token=ADMIN)
        error = request("PUT", "/admin/orders/" + order["id"] + "/status",
            {"status": "cancelled"}, token=ADMIN, status=400)
        self.assertEqual(error["code"], "STATUS_NOT_ALLOWED")
        self.assertEqual(self.stock(), stock_after_order)


if __name__ == "__main__":
    unittest.main()
