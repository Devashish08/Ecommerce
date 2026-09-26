"""Order reporting regressions on a disposable local API/PostgreSQL.

Apply migrations and seed_dev.sh, then set API_BASE_URL and DATABASE_URL.
The database guard keeps this script off shared or production databases.
"""
import datetime
import json
import unittest
import uuid

from test_cart_api import ADMIN, SHOP, request
from test_order_contact_api import sql


class OrderReportingContracts(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.product = request("POST", "/admin/products", {
            "name": "Reporting Test " + uuid.uuid4().hex,
            "price": 1000,
            "stock": 20,
            "images": [],
            "is_active": True,
            "low_stock_threshold": 1,
        }, token=ADMIN)["id"]
        cls.token = "dev:reporting-" + uuid.uuid4().hex + "?name=Reporting+Customer&phone=%2B919876543210&email=reporting%40example.test"
        request("POST", SHOP + "/cart", {
            "product_id": cls.product,
            "quantity": 3,
        }, token=cls.token)
        cls.order = request("POST", SHOP + "/orders", {
            "delivery_method": "pickup",
            "payment_method": "cod",
        }, token=cls.token)
        cls.ist_date = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=5, minutes=30))).date()
        sql(
            "UPDATE orders SET created_at = "
            f"'{cls.ist_date.isoformat()} 00:30:00 Asia/Kolkata'::timestamptz "
            f"WHERE id = '{cls.order['id']}'"
        )

    @classmethod
    def tearDownClass(cls):
        request("DELETE", "/admin/products/" + cls.product, token=ADMIN)

    def assert_rfc3339(self, value):
        self.assertTrue(value.endswith("Z"), value)
        datetime.datetime.fromisoformat(value.removesuffix("Z") + "+00:00")

    def test_list_counts_are_quantity_sums_without_fabricated_items(self):
        customer = next(row for row in request("GET", "/orders", token=self.token)["orders"]
                        if row["id"] == self.order["id"])
        admin = next(row for row in request("GET", "/admin/orders", token=ADMIN)["orders"]
                     if row["id"] == self.order["id"])
        for row in (customer, admin):
            self.assertEqual(row["item_count"], 3)
            self.assertNotIn("items", row)
            self.assert_rfc3339(row["created_at"])

    def test_detail_and_dashboard_timestamps_are_rfc3339(self):
        self.assert_rfc3339(request("GET", "/orders/" + self.order["id"], token=self.token)["created_at"])
        self.assert_rfc3339(request("GET", "/admin/orders/" + self.order["id"], token=ADMIN)["created_at"])
        recent = request("GET", "/admin/dashboard", token=ADMIN)["recent_orders"]
        for row in recent:
            self.assert_rfc3339(row["created_at"])

    def test_ist_date_filter_and_dashboard_windows(self):
        day = self.ist_date.isoformat()
        rows = request("GET", f"/admin/orders?start_date={day}&end_date={day}", token=ADMIN)["orders"]
        self.assertIn(self.order["id"], [row["id"] for row in rows])
        dashboard = request("GET", "/admin/dashboard", token=ADMIN)
        expected = sql("""
SELECT json_build_array(
  COUNT(*) FILTER (WHERE created_at >= DATE_TRUNC('day', NOW() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'),
  COUNT(*) FILTER (WHERE created_at >= DATE_TRUNC('week', NOW() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'),
  COUNT(*) FILTER (WHERE created_at >= DATE_TRUNC('month', NOW() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')
) FROM orders WHERE shop_id = (SELECT id FROM shops WHERE slug = 'green-grocery')
""")
        counts = json.loads(expected)
        self.assertEqual(
            [dashboard["orders_today"], dashboard["orders_this_week"], dashboard["orders_this_month"]],
            counts,
        )


if __name__ == "__main__":
    unittest.main()
