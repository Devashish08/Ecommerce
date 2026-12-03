package api

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"ecommerce/backend/internal/auth"
	"ecommerce/backend/internal/config"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/gin-gonic/gin"
)

const (
	expiryToken     = "jobs-token-for-tests-0123456789abcdef"
	expiryJobsPath  = "/api/internal/jobs/expire-guest-orders"
	expiryShopID    = "10000000-0000-0000-0000-000000000001"
	expiryProductID = "20000000-0000-0000-0000-000000000001"
	expiryOrderA    = "40000000-0000-0000-0000-00000000000a"
	expiryOrderB    = "40000000-0000-0000-0000-00000000000b"
)

func newJobsRouter(t *testing.T, jobsToken string) (*gin.Engine, sqlmock.Sqlmock) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock.New: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	router, err := NewRouter(RouterDeps{
		Config:      config.Config{CORSAllowOrigins: []string{"*"}, JobsToken: jobsToken},
		DB:          db,
		AuthService: fakeRouterAuthService{},
	})
	if err != nil {
		t.Fatalf("NewRouter: %v", err)
	}
	return router, mock
}

func postExpiryJob(router http.Handler, token string, tokenValues ...string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodPost, expiryJobsPath, nil)
	req.Header.Set("X-Request-Id", "job-request-id")
	if token != "" {
		req.Header.Set("X-Jobs-Token", token)
	}
	for _, v := range tokenValues {
		req.Header.Add("X-Jobs-Token", v)
	}
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)
	return res
}

func expectExpiryScan(mock sqlmock.Sqlmock, orderIDs ...string) {
	rows := sqlmock.NewRows([]string{"id"})
	for _, id := range orderIDs {
		rows.AddRow(id)
	}
	mock.ExpectQuery(`(?s)FROM orders\s+WHERE user_id IS NULL\s+AND status = 'pending'.*created_at < NOW\(\) - INTERVAL '24 hours'.*ORDER BY created_at\s+LIMIT 50`).
		WillReturnRows(rows)
}

func expectExpiryLock(mock sqlmock.Sqlmock, orderID string) {
	mock.ExpectQuery(`(?s)FROM orders.*WHERE id = \$1.*user_id IS NULL.*status = 'pending'.*FOR UPDATE SKIP LOCKED`).
		WithArgs(orderID).
		WillReturnRows(sqlmock.NewRows([]string{"shop_id"}).AddRow(expiryShopID))
}

// expectExpireOneOrder expects the whole expiry of one order in its own transaction.
func expectExpireOneOrder(mock sqlmock.Sqlmock, orderID string, quantity int) {
	mock.ExpectBegin()
	expectExpiryLock(mock, orderID)
	mock.ExpectQuery("FROM order_items").
		WithArgs(orderID).
		WillReturnRows(sqlmock.NewRows([]string{"product_id", "quantity"}).AddRow(expiryProductID, quantity))
	mock.ExpectExec("UPDATE products").
		WithArgs(quantity, expiryProductID, expiryShopID).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectExec("UPDATE orders").
		WithArgs("cancelled", "expired", orderID).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectExec("INSERT INTO audit_logs").
		WithArgs("", expiryShopID, "", "job-request-id", "system.order.expire", "order", orderID, sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectCommit()
}

func assertJobCounts(t *testing.T, res *httptest.ResponseRecorder, expired, failed int, remaining bool) {
	t.Helper()
	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", res.Code, res.Body.String())
	}
	var envelope struct {
		Data json.RawMessage `json:"data"`
	}
	if err := json.Unmarshal(res.Body.Bytes(), &envelope); err != nil {
		t.Fatalf("decode %s: %v", res.Body.String(), err)
	}
	want := fmt.Sprintf(`{"expired":%d,"failed":%d,"remaining":%t}`, expired, failed, remaining)
	if string(envelope.Data) != want {
		t.Fatalf("data = %s, want %s", envelope.Data, want)
	}
}

func assertMockMet(t *testing.T, mock sqlmock.Sqlmock) {
	t.Helper()
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestExpireGuestOrdersIsOffWithoutConfiguredToken(t *testing.T) {
	router, mock := newJobsRouter(t, "")
	for name, token := range map[string]string{"no header": "", "some header": expiryToken} {
		t.Run(name, func(t *testing.T) {
			res := postExpiryJob(router, token)
			if res.Code != http.StatusNotFound {
				t.Fatalf("status = %d, want 404; body=%s", res.Code, res.Body.String())
			}
		})
	}
	assertMockMet(t, mock) // no statement may run
}

func TestExpireGuestOrdersRejectsWrongOrMissingToken(t *testing.T) {
	router, mock := newJobsRouter(t, expiryToken)
	tests := map[string]*httptest.ResponseRecorder{
		"missing":          postExpiryJob(router, ""),
		"wrong":            postExpiryJob(router, "not-the-token"),
		"prefix":           postExpiryJob(router, expiryToken[:len(expiryToken)-1]),
		"token plus extra": postExpiryJob(router, expiryToken+"x"),
		"repeated header":  postExpiryJob(router, "not-the-token", expiryToken),
	}
	for name, res := range tests {
		if res.Code != http.StatusUnauthorized {
			t.Errorf("%s: status = %d, want 401; body=%s", name, res.Code, res.Body.String())
		}
		if strings.Contains(res.Body.String(), expiryToken) {
			t.Errorf("%s: the answer must not repeat the token", name)
		}
	}
	assertMockMet(t, mock) // no statement may run
}

func TestExpireGuestOrdersExpiresEachOrderInItsOwnTransaction(t *testing.T) {
	router, mock := newJobsRouter(t, expiryToken)
	expectExpiryScan(mock, expiryOrderA, expiryOrderB)
	expectExpireOneOrder(mock, expiryOrderA, 2)
	expectExpireOneOrder(mock, expiryOrderB, 3)

	res := postExpiryJob(router, expiryToken)
	assertJobCounts(t, res, 2, 0, false)
	assertMockMet(t, mock)
}

func TestExpireGuestOrdersWithNothingToDo(t *testing.T) {
	router, mock := newJobsRouter(t, expiryToken)
	expectExpiryScan(mock)

	assertJobCounts(t, postExpiryJob(router, expiryToken), 0, 0, false)
	assertMockMet(t, mock)
}

func TestExpireGuestOrdersContinuesAfterOneFailure(t *testing.T) {
	var logs bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(&logs, nil)))
	t.Cleanup(func() { slog.SetDefault(previous) })

	router, mock := newJobsRouter(t, expiryToken)
	expectExpiryScan(mock, expiryOrderA, expiryOrderB)
	// The first order fails while its stock is restored, so its transaction rolls back.
	mock.ExpectBegin()
	expectExpiryLock(mock, expiryOrderA)
	mock.ExpectQuery("FROM order_items").
		WithArgs(expiryOrderA).
		WillReturnError(errors.New("connection reset by peer"))
	mock.ExpectRollback()
	expectExpireOneOrder(mock, expiryOrderB, 3)

	res := postExpiryJob(router, expiryToken)
	assertJobCounts(t, res, 1, 1, false)
	assertMockMet(t, mock)

	out := logs.String()
	if !strings.Contains(out, "level=ERROR") || !strings.Contains(out, expiryOrderA) {
		t.Fatalf("the failure must be logged at error level with the order id; logs:\n%s", out)
	}
	if strings.Contains(out, expiryOrderB) {
		t.Fatalf("an order that expired must not be logged as a failure; logs:\n%s", out)
	}
}

// A failure to write the audit row must undo the cancellation of that order.
func TestExpireGuestOrdersRollsBackWhenAuditInsertFails(t *testing.T) {
	router, mock := newJobsRouter(t, expiryToken)
	expectExpiryScan(mock, expiryOrderA)
	mock.ExpectBegin()
	expectExpiryLock(mock, expiryOrderA)
	mock.ExpectQuery("FROM order_items").WithArgs(expiryOrderA).
		WillReturnRows(sqlmock.NewRows([]string{"product_id", "quantity"}).AddRow(expiryProductID, 1))
	mock.ExpectExec("UPDATE products").WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectExec("UPDATE orders").WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectExec("INSERT INTO audit_logs").WillReturnError(errors.New("audit table unavailable"))
	mock.ExpectRollback()

	assertJobCounts(t, postExpiryJob(router, expiryToken), 0, 1, false)
	assertMockMet(t, mock)
}

// An order that the shop confirmed, a customer cancelled, or another job holds
// locked between the scan and the lock is left alone and is not a failure.
func TestExpireGuestOrdersSkipsOrderThatIsNoLongerPendingOrIsLocked(t *testing.T) {
	router, mock := newJobsRouter(t, expiryToken)
	expectExpiryScan(mock, expiryOrderA, expiryOrderB)
	mock.ExpectBegin()
	mock.ExpectQuery(`FOR UPDATE SKIP LOCKED`).WithArgs(expiryOrderA).WillReturnError(sql.ErrNoRows)
	mock.ExpectRollback()
	expectExpireOneOrder(mock, expiryOrderB, 1)

	assertJobCounts(t, postExpiryJob(router, expiryToken), 1, 0, false)
	assertMockMet(t, mock)
}

func TestExpireGuestOrdersReportsRemainingWhenBatchIsFull(t *testing.T) {
	router, mock := newJobsRouter(t, expiryToken)
	ids := make([]string, 50)
	for i := range ids {
		ids[i] = fmt.Sprintf("40000000-0000-0000-0000-%012d", i)
	}
	expectExpiryScan(mock, ids...)
	for _, id := range ids {
		mock.ExpectBegin()
		mock.ExpectQuery(`FOR UPDATE SKIP LOCKED`).WithArgs(id).WillReturnError(sql.ErrNoRows)
		mock.ExpectRollback()
	}

	assertJobCounts(t, postExpiryJob(router, expiryToken), 0, 0, true)
	assertMockMet(t, mock)
}

func TestExpireGuestOrdersScanFailureAnswers500(t *testing.T) {
	router, mock := newJobsRouter(t, expiryToken)
	mock.ExpectQuery(`FROM orders`).WillReturnError(errors.New("database unavailable"))

	res := postExpiryJob(router, expiryToken)
	if res.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want 500; body=%s", res.Code, res.Body.String())
	}
	assertMockMet(t, mock)
}

func TestJobsTokenHeaderIsNotAllowedFromBrowsers(t *testing.T) {
	// The scheduler is not a browser, so CORS must not advertise the header.
	router, _ := newJobsRouter(t, expiryToken)
	req := httptest.NewRequest(http.MethodOptions, expiryJobsPath, nil)
	req.Header.Set("Origin", "http://shop.example")
	req.Header.Set("Access-Control-Request-Method", "POST")
	req.Header.Set("Access-Control-Request-Headers", "x-jobs-token")
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)
	if allowed := res.Header().Get("Access-Control-Allow-Headers"); strings.Contains(strings.ToLower(allowed), "x-jobs-token") {
		t.Fatalf("Access-Control-Allow-Headers = %q, must not list X-Jobs-Token", allowed)
	}
}

// --- cancel reason ---

func TestCustomerCancelStoresCustomerReason(t *testing.T) {
	gin.SetMode(gin.TestMode)
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	router, err := NewRouter(RouterDeps{
		Config: config.Config{CORSAllowOrigins: []string{"*"}},
		DB:     db,
		AuthService: fakeRouterAuthService{result: auth.VerifyTokenResult{
			User: auth.User{ID: idemUserID, Role: "customer", Phone: "+919876543210"},
		}},
	})
	if err != nil {
		t.Fatal(err)
	}

	mock.ExpectBegin()
	mock.ExpectQuery(`FROM orders\s+WHERE id = \$1\s+FOR UPDATE`).
		WithArgs(expiryOrderA).
		WillReturnRows(sqlmock.NewRows([]string{"shop_id", "status", "payment_status", "user_id", "guest_phone", "guest_access_token_hash"}).
			AddRow(expiryShopID, "pending", "pending", idemUserID, "", ""))
	mock.ExpectQuery("FROM order_items").WithArgs(expiryOrderA).
		WillReturnRows(sqlmock.NewRows([]string{"product_id", "quantity"}).AddRow(expiryProductID, 2))
	mock.ExpectExec("UPDATE products").WithArgs(2, expiryProductID, expiryShopID).WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectExec("UPDATE orders").
		WithArgs("cancelled", "customer", expiryOrderA).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectCommit()

	req := httptest.NewRequest(http.MethodPost, "/api/orders/"+expiryOrderA+"/cancel", nil)
	req.Header.Set("Authorization", "Bearer test-token")
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)
	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", res.Code, res.Body.String())
	}
	assertMockMet(t, mock)
}

func TestAdminCancelStoresShopReason(t *testing.T) {
	router, mock, cleanup := newAdminPaymentRouter(t)
	t.Cleanup(cleanup)

	expectAdminPaymentShopResolution(mock)
	mock.ExpectBegin()
	mock.ExpectQuery("SELECT status, delivery_method, payment_status").
		WithArgs(adminPaymentOrderID, adminPaymentShopID).
		WillReturnRows(sqlmock.NewRows([]string{"status", "delivery_method", "payment_status"}).
			AddRow("confirmed", "pickup", "pending"))
	mock.ExpectQuery("FROM order_items").WithArgs(adminPaymentOrderID).
		WillReturnRows(sqlmock.NewRows([]string{"product_id", "quantity"}).AddRow(expiryProductID, 1))
	mock.ExpectExec("UPDATE products").WithArgs(1, expiryProductID, adminPaymentShopID).WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectExec("UPDATE orders").
		WithArgs("cancelled", "shop", adminPaymentOrderID, adminPaymentShopID).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectExec("INSERT INTO audit_logs").WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectCommit()

	req := httptest.NewRequest(http.MethodPut, "/api/admin/orders/"+adminPaymentOrderID+"/status",
		strings.NewReader(`{"status":"cancelled"}`))
	req.Header.Set("Authorization", "Bearer test-token")
	req.Header.Set("Content-Type", "application/json")
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)
	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", res.Code, res.Body.String())
	}
	assertMockMet(t, mock)
}

// --- cancel_reason in every order response that carries a status ---

type orderResponseCase struct {
	name   string
	admin  bool
	path   string
	expect func(mock sqlmock.Sqlmock, reason any)
	// pick returns the order object that holds the status in the response data.
	pick func(data map[string]any) map[string]any
}

func firstOfOrders(data map[string]any) map[string]any {
	orders, _ := data["orders"].([]any)
	if len(orders) != 1 {
		return nil
	}
	order, _ := orders[0].(map[string]any)
	return order
}

func TestOrderResponsesCarryCancelReason(t *testing.T) {
	gin.SetMode(gin.TestMode)
	created := time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)
	cases := []orderResponseCase{
		{
			name: "customer order detail", path: "/api/orders/" + adminPaymentOrderID,
			expect: func(mock sqlmock.Sqlmock, reason any) {
				mock.ExpectQuery(`FROM orders o`).WithArgs(adminPaymentOrderID).
					WillReturnRows(sqlmock.NewRows([]string{
						"id", "shop_id", "number", "status", "cancel_reason", "subtotal", "discount", "delivery", "total", "payment_method", "payment_status",
						"delivery_method", "address", "notes", "guest_name", "guest_phone", "token", "user_id", "created_at",
					}).AddRow(adminPaymentOrderID, expiryShopID, "000001", "cancelled", reason, 1000, 0, 0, 1000, "cod", "pending",
						"pickup", "null", "", "", "", "", idemUserID, created))
				mock.ExpectQuery("FROM order_items oi").WithArgs(adminPaymentOrderID).
					WillReturnRows(sqlmock.NewRows([]string{"id", "product", "name", "quantity", "price", "total"}))
			},
			pick: func(data map[string]any) map[string]any { return data },
		},
		{
			name: "customer order list", path: "/api/orders",
			expect: func(mock sqlmock.Sqlmock, reason any) {
				mock.ExpectQuery(`FROM orders o`).WithArgs(idemUserID).
					WillReturnRows(sqlmock.NewRows([]string{
						"id", "order_number", "status", "cancel_reason", "total", "payment_method", "payment_status", "delivery_method", "item_count", "created_at", "slug", "name",
					}).AddRow(adminPaymentOrderID, "000001", "cancelled", reason, 1000, "cod", "pending", "pickup", 1, created, "main", "Main Shop"))
			},
			pick: firstOfOrders,
		},
		{
			name: "admin order detail", admin: true, path: "/api/admin/orders/" + adminPaymentOrderID,
			expect: func(mock sqlmock.Sqlmock, reason any) {
				mock.ExpectQuery(`FROM orders o`).WithArgs(adminPaymentOrderID, adminCRUDShopID).
					WillReturnRows(sqlmock.NewRows([]string{
						"id", "number", "status", "cancel_reason", "subtotal", "discount", "delivery", "total", "payment_method", "payment_status",
						"delivery_method", "address", "notes", "guest_name", "guest_phone", "created_at", "customer_name", "customer_phone", "customer_email",
					}).AddRow(adminPaymentOrderID, "000001", "cancelled", reason, 1000, 0, 0, 1000, "cod", "pending", "pickup", "null", "", "", "",
						created, "Customer", "9876543210", ""))
				mock.ExpectQuery("FROM order_items oi").WithArgs(adminPaymentOrderID).
					WillReturnRows(sqlmock.NewRows([]string{"id", "product", "name", "quantity", "price", "total"}))
			},
			pick: func(data map[string]any) map[string]any { return data },
		},
		{
			name: "admin order list", admin: true, path: "/api/admin/orders",
			expect: func(mock sqlmock.Sqlmock, reason any) {
				mock.ExpectQuery(`SELECT COUNT`).WithArgs(adminCRUDShopID).
					WillReturnRows(sqlmock.NewRows([]string{"count"}).AddRow(1))
				mock.ExpectQuery(`FROM orders o`).WithArgs(adminCRUDShopID, 50, 0).
					WillReturnRows(sqlmock.NewRows([]string{
						"id", "order_number", "status", "cancel_reason", "total", "payment_method", "payment_status", "delivery_method",
						"guest_name", "guest_phone", "item_count", "created_at", "customer_name", "customer_phone", "customer_email",
					}).AddRow(adminPaymentOrderID, "000001", "cancelled", reason, 1000, "cod", "pending", "pickup", "", "", 1, created, "Customer", "9876543210", ""))
			},
			pick: firstOfOrders,
		},
		{
			name: "admin customer order list", admin: true, path: "/api/admin/customers/" + idemUserID + "/orders",
			expect: func(mock sqlmock.Sqlmock, reason any) {
				mock.ExpectQuery(`FROM orders`).WithArgs(adminCRUDShopID, idemUserID).
					WillReturnRows(sqlmock.NewRows([]string{"id", "order_number", "status", "cancel_reason", "total", "created_at"}).
						AddRow(adminPaymentOrderID, "000001", "cancelled", reason, 1000, "2026-12-01 10:00:00+00"))
			},
			pick: firstOfOrders,
		},
		{
			name: "admin dashboard recent orders", admin: true, path: "/api/admin/dashboard",
			expect: func(mock sqlmock.Sqlmock, reason any) {
				mock.ExpectQuery("(?s)COUNT\\(\\*\\) FILTER.*Asia/Kolkata").WithArgs(adminCRUDShopID).
					WillReturnRows(sqlmock.NewRows([]string{
						"orders_today", "revenue_today", "pending_orders", "orders_this_week",
						"orders_this_month", "revenue_this_week", "revenue_this_month",
					}).AddRow(0, 0, 0, 0, 0, 0, 0))
				mock.ExpectQuery("FROM products").WithArgs(adminCRUDShopID).
					WillReturnRows(sqlmock.NewRows([]string{"total_products", "low_stock_count"}).AddRow(0, 0))
				mock.ExpectQuery("COUNT\\(DISTINCT user_id\\)").WithArgs(adminCRUDShopID).
					WillReturnRows(sqlmock.NewRows([]string{"total_customers"}).AddRow(0))
				mock.ExpectQuery("ORDER BY o.created_at DESC").WithArgs(adminCRUDShopID).
					WillReturnRows(sqlmock.NewRows([]string{
						"id", "order_number", "status", "cancel_reason", "total", "payment_method", "payment_status", "delivery_method",
						"guest_name", "guest_phone", "created_at", "customer_name", "customer_phone", "customer_email",
					}).AddRow(adminPaymentOrderID, "000001", "cancelled", reason, 1000, "cod", "pending", "pickup", "", "", created, "Customer", "9876543210", ""))
				mock.ExpectQuery("ORDER BY stock ASC").WithArgs(adminCRUDShopID).
					WillReturnRows(sqlmock.NewRows([]string{"id"}))
			},
			pick: func(data map[string]any) map[string]any {
				orders, _ := data["recent_orders"].([]any)
				if len(orders) != 1 {
					return nil
				}
				order, _ := orders[0].(map[string]any)
				return order
			},
		},
	}

	for _, tc := range cases {
		for _, reason := range []any{"expired", nil} {
			t.Run(fmt.Sprintf("%s with reason %v", tc.name, reason), func(t *testing.T) {
				db, mock, err := sqlmock.New()
				if err != nil {
					t.Fatal(err)
				}
				t.Cleanup(func() { _ = db.Close() })
				role := "customer"
				userID := idemUserID
				if tc.admin {
					role = "shop_admin"
					userID = adminCRUDUserID
					expectAdminShopResolution(mock)
				}
				tc.expect(mock, reason)
				router, err := NewRouter(RouterDeps{
					Config: config.Config{CORSAllowOrigins: []string{"*"}},
					DB:     db,
					AuthService: fakeRouterAuthService{result: auth.VerifyTokenResult{
						User: auth.User{ID: userID, Role: role},
					}},
				})
				if err != nil {
					t.Fatal(err)
				}
				req := httptest.NewRequest(http.MethodGet, tc.path, nil)
				req.Header.Set("Authorization", "Bearer test-token")
				res := httptest.NewRecorder()
				router.ServeHTTP(res, req)
				if res.Code != http.StatusOK {
					t.Fatalf("status = %d, want 200; body=%s", res.Code, res.Body.String())
				}
				order := tc.pick(decodeIdemData(t, res))
				if order == nil {
					t.Fatalf("no order in response: %s", res.Body.String())
				}
				got, present := order["cancel_reason"]
				if !present {
					t.Fatalf("cancel_reason is missing: %s", res.Body.String())
				}
				if got != reason {
					t.Fatalf("cancel_reason = %v, want %v", got, reason)
				}
				assertMockMet(t, mock)
			})
		}
	}
}
