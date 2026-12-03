package api

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/gin-gonic/gin"
)

func patchProductStock(router http.Handler, productID, body string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodPatch, "/api/admin/products/"+productID+"/stock", strings.NewReader(body))
	req.Header.Set("Authorization", "Bearer test-token")
	req.Header.Set("Content-Type", "application/json")
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)
	return res
}

func expectStockLock(mock sqlmock.Sqlmock, stock int) {
	mock.ExpectBegin()
	mock.ExpectQuery(`(?s)SELECT stock\s+FROM products\s+WHERE id = \$1 AND shop_id = \$2\s+FOR UPDATE`).
		WithArgs(adminCRUDProductID, adminCRUDShopID).
		WillReturnRows(sqlmock.NewRows([]string{"stock"}).AddRow(stock))
}

func TestAdminProductStockChange(t *testing.T) {
	tests := []struct {
		name      string
		body      string
		from      int
		wantStock int
	}{
		{"set", `{"stock":12}`, 5, 12},
		{"set to zero", `{"stock":0}`, 5, 0},
		{"set to the same value", `{"stock":5}`, 5, 5},
		{"delta up", `{"delta":3}`, 5, 8},
		{"delta down", `{"delta":-2}`, 5, 3},
		{"delta down to exactly zero", `{"delta":-5}`, 5, 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			gin.SetMode(gin.TestMode)
			router, mock, closeDB := newAdminCRUDRouter(t)
			defer closeDB()

			expectAdminShopResolution(mock)
			expectStockLock(mock, tt.from)
			mock.ExpectExec(`UPDATE products\s+SET stock = \$1`).
				WithArgs(tt.wantStock, adminCRUDProductID, adminCRUDShopID).
				WillReturnResult(sqlmock.NewResult(0, 1))
			mock.ExpectExec("INSERT INTO audit_logs").
				WithArgs(adminCRUDUserID, adminCRUDShopID, "shop_admin", sqlmock.AnyArg(),
					"admin.product.stock.update", "product", adminCRUDProductID,
					jsonEqual{`{"from":` + strconv.Itoa(tt.from) + `,"to":` + strconv.Itoa(tt.wantStock) + `}`}).
				WillReturnResult(sqlmock.NewResult(0, 1))
			mock.ExpectCommit()

			res := patchProductStock(router, adminCRUDProductID, tt.body)
			if res.Code != http.StatusOK {
				t.Fatalf("status = %d, want 200; body=%s", res.Code, res.Body.String())
			}
			var envelope struct {
				Data map[string]any `json:"data"`
			}
			if err := json.Unmarshal(res.Body.Bytes(), &envelope); err != nil {
				t.Fatalf("decode %s: %v", res.Body.String(), err)
			}
			if len(envelope.Data) != 2 || envelope.Data["id"] != adminCRUDProductID || envelope.Data["stock"] != float64(tt.wantStock) {
				t.Fatalf("data = %v, want exactly id and stock %d", envelope.Data, tt.wantStock)
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}

func TestAdminProductStockDeltaBelowZeroIsRefused(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router, mock, closeDB := newAdminCRUDRouter(t)
	defer closeDB()

	expectAdminShopResolution(mock)
	expectStockLock(mock, 5)
	// No update, audit or commit follows: the next statement would fail the mock.
	mock.ExpectRollback()

	res := patchProductStock(router, adminCRUDProductID, `{"delta":-6}`)
	if res.Code != http.StatusConflict {
		t.Fatalf("status = %d, want 409; body=%s", res.Code, res.Body.String())
	}
	envelope := decodeErrorEnvelope(t, res)
	if envelope.Error.Code != "INSUFFICIENT_STOCK" || envelope.Error.Details["stock"] != float64(5) {
		t.Fatalf("error = %+v, want INSUFFICIENT_STOCK with stock 5 in details", envelope.Error)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestAdminProductStockOfAnotherShopIsNotFound(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router, mock, closeDB := newAdminCRUDRouter(t)
	defer closeDB()

	expectAdminShopResolution(mock)
	mock.ExpectBegin()
	mock.ExpectQuery(`(?s)SELECT stock\s+FROM products\s+WHERE id = \$1 AND shop_id = \$2\s+FOR UPDATE`).
		WithArgs(adminCRUDProductID, adminCRUDShopID).
		WillReturnRows(sqlmock.NewRows([]string{"stock"}))
	mock.ExpectRollback()

	res := patchProductStock(router, adminCRUDProductID, `{"stock":9}`)
	if res.Code != http.StatusNotFound || decodeErrorEnvelope(t, res).Error.Code != "PRODUCT_NOT_FOUND" {
		t.Fatalf("status = %d, want 404 PRODUCT_NOT_FOUND; body=%s", res.Code, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestAdminProductStockRejectsBadBodiesBeforeAnyStatement(t *testing.T) {
	tests := []struct{ name, productID, body string }{
		{"both fields", adminCRUDProductID, `{"stock":3,"delta":1}`},
		{"neither field", adminCRUDProductID, `{}`},
		{"null stock only", adminCRUDProductID, `{"stock":null}`},
		{"unknown field", adminCRUDProductID, `{"stock":3,"price":1}`},
		{"unknown field alone", adminCRUDProductID, `{"quantity":3}`},
		{"negative stock", adminCRUDProductID, `{"stock":-1}`},
		{"zero delta", adminCRUDProductID, `{"delta":0}`},
		{"fractional stock", adminCRUDProductID, `{"stock":1.5}`},
		{"stock as text", adminCRUDProductID, `{"stock":"3"}`},
		{"delta as text", adminCRUDProductID, `{"delta":"3"}`},
		{"stock above the column range", adminCRUDProductID, `{"stock":2147483648}`},
		{"not json", adminCRUDProductID, `stock=3`},
		{"empty body", adminCRUDProductID, ``},
		{"trailing data", adminCRUDProductID, `{"stock":3} {"stock":4}`},
		{"product id is not a uuid", "not-a-uuid", `{"stock":3}`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			gin.SetMode(gin.TestMode)
			router, mock, closeDB := newAdminCRUDRouter(t)
			defer closeDB()
			expectAdminShopResolution(mock)

			res := patchProductStock(router, tt.productID, tt.body)
			if res.Code != http.StatusBadRequest || decodeErrorEnvelope(t, res).Error.Code != "VALIDATION_ERROR" {
				t.Fatalf("status = %d, want 400 VALIDATION_ERROR; body=%s", res.Code, res.Body.String())
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}

func TestAdminProductStockDeltaPastTheColumnRangeIsRefused(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router, mock, closeDB := newAdminCRUDRouter(t)
	defer closeDB()

	expectAdminShopResolution(mock)
	expectStockLock(mock, 2147483647)
	mock.ExpectRollback()

	res := patchProductStock(router, adminCRUDProductID, `{"delta":1}`)
	if res.Code != http.StatusBadRequest || decodeErrorEnvelope(t, res).Error.Code != "VALIDATION_ERROR" {
		t.Fatalf("status = %d, want 400 VALIDATION_ERROR; body=%s", res.Code, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestAdminProductStockAuditFailureRollsBack(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router, mock, closeDB := newAdminCRUDRouter(t)
	defer closeDB()

	expectAdminShopResolution(mock)
	expectStockLock(mock, 5)
	mock.ExpectExec(`UPDATE products\s+SET stock = \$1`).
		WithArgs(6, adminCRUDProductID, adminCRUDShopID).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectExec("INSERT INTO audit_logs").WillReturnError(errors.New("audit log unavailable"))
	mock.ExpectRollback()

	res := patchProductStock(router, adminCRUDProductID, `{"delta":1}`)
	if res.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want 500; body=%s", res.Code, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}
