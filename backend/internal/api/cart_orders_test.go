package api

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/gin-gonic/gin"
)

func TestGuestCartIdentityRequiresUUIDSession(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tests := []struct {
		name      string
		sessionID string
		wantErr   bool
	}{
		{name: "missing", wantErr: true},
		{name: "invalid", sessionID: "session", wantErr: true},
		{name: "valid", sessionID: "00000000-0000-0000-0000-000000000001"},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			w := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(w)
			c.Request = httptest.NewRequest(http.MethodGet, "/cart", nil)
			if tt.sessionID != "" {
				c.Request.Header.Set("X-Session-Id", tt.sessionID)
			}

			ident, err := NewServer(RouterDeps{}).cartIdentity(c)
			if (err != nil) != tt.wantErr {
				t.Fatalf("err = %v, wantErr %v", err, tt.wantErr)
			}
			if !tt.wantErr && ident.SessionID != tt.sessionID {
				t.Fatalf("SessionID = %q, want %q", ident.SessionID, tt.sessionID)
			}
		})
	}
}

func TestGuestOrderTokenHashMatches(t *testing.T) {
	token, hash, err := generateGuestOrderAccessToken()
	if err != nil {
		t.Fatalf("generateGuestOrderAccessToken: %v", err)
	}
	if token == "" || hash == "" {
		t.Fatalf("token=%q hash=%q", token, hash)
	}
	if !tokenHashMatches(token, hash) {
		t.Fatal("expected token to match generated hash")
	}
	if tokenHashMatches(token+"x", hash) {
		t.Fatal("expected modified token not to match")
	}
}

func TestCanCancelOrder(t *testing.T) {
	tests := []struct {
		name          string
		status        string
		paymentStatus string
		want          bool
	}{
		{"pending unpaid", "pending", "pending", true},
		{"confirmed unpaid", "confirmed", "pending", true},
		{"processing unpaid", "processing", "pending", true},
		{"cancelled paid remains idempotent", "cancelled", "paid", true},
		{"paid active order blocked", "pending", "paid", false},
		{"ready blocked", "ready", "pending", false},
		{"shipped blocked", "shipped", "pending", false},
		{"delivered blocked", "delivered", "pending", false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, _, _ := canCancelOrder(tt.status, tt.paymentStatus)
			if got != tt.want {
				t.Fatalf("canCancelOrder(%q, %q) = %v, want %v", tt.status, tt.paymentStatus, got, tt.want)
			}
		})
	}
}

func TestDeductOrderStockTx(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock.New: %v", err)
	}
	defer db.Close()

	mock.ExpectBegin()
	mock.ExpectQuery("UPDATE products").
		WithArgs(1, "10000000-0000-0000-0000-000000000001", "shop-1").
		WillReturnRows(sqlmock.NewRows([]string{"stock"}).AddRow(4))
	mock.ExpectQuery("UPDATE products").
		WithArgs(2, "20000000-0000-0000-0000-000000000001", "shop-1").
		WillReturnRows(sqlmock.NewRows([]string{"stock"}).AddRow(3))

	tx, err := db.Begin()
	if err != nil {
		t.Fatalf("Begin: %v", err)
	}

	productID, err := deductOrderStockTx(context.Background(), tx, []orderCartItem{
		{ProductID: "20000000-0000-0000-0000-000000000001", Quantity: 2},
		{ProductID: "10000000-0000-0000-0000-000000000001", Quantity: 1},
	}, "shop-1")
	if err != nil {
		t.Fatalf("deductOrderStockTx: %v", err)
	}
	if productID != "" {
		t.Fatalf("productID = %q, want empty", productID)
	}
	mock.ExpectRollback()
	_ = tx.Rollback()
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestDeductOrderStockTxInsufficientStock(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock.New: %v", err)
	}
	defer db.Close()

	mock.ExpectBegin()
	mock.ExpectQuery("UPDATE products").
		WithArgs(2, "10000000-0000-0000-0000-000000000001", "shop-1").
		WillReturnError(sql.ErrNoRows)

	tx, err := db.Begin()
	if err != nil {
		t.Fatalf("Begin: %v", err)
	}

	productID, err := deductOrderStockTx(context.Background(), tx, []orderCartItem{
		{ProductID: "10000000-0000-0000-0000-000000000001", Quantity: 2},
	}, "shop-1")
	if !errors.Is(err, errInsufficientStock) {
		t.Fatalf("err = %v, want errInsufficientStock", err)
	}
	if productID != "10000000-0000-0000-0000-000000000001" {
		t.Fatalf("productID = %q", productID)
	}
	mock.ExpectRollback()
	_ = tx.Rollback()
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestRestoreOrderStockTx(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock.New: %v", err)
	}
	defer db.Close()

	mock.ExpectBegin()
	mock.ExpectQuery("FROM order_items").
		WithArgs("order-1").
		WillReturnRows(sqlmock.NewRows([]string{"product_id", "quantity"}).
			AddRow("10000000-0000-0000-0000-000000000001", 2))
	mock.ExpectExec("UPDATE products").
		WithArgs(2, "10000000-0000-0000-0000-000000000001", "shop-1").
		WillReturnResult(sqlmock.NewResult(0, 1))

	tx, err := db.Begin()
	if err != nil {
		t.Fatalf("Begin: %v", err)
	}

	if err := restoreOrderStockTx(context.Background(), tx, "order-1", "shop-1"); err != nil {
		t.Fatalf("restoreOrderStockTx: %v", err)
	}
	mock.ExpectRollback()
	_ = tx.Rollback()
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}
