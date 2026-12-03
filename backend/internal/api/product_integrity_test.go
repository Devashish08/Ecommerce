package api

import (
	"net/http"
	"strings"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/jackc/pgx/v5/pgconn"
)

func TestAdminCreateProductReportsDuplicateSlug(t *testing.T) {
	router, mock, closeDB := newAdminCRUDRouter(t)
	defer closeDB()

	expectAdminShopResolution(mock)
	mock.ExpectBegin()
	mock.ExpectQuery("INSERT INTO products").
		WillReturnError(&pgconn.PgError{Code: "23505", ConstraintName: "products_shop_id_slug_key"})
	mock.ExpectRollback()

	res := performAdminJSONRequest(router, http.MethodPost, "/api/admin/products", map[string]interface{}{
		"name":   "Second Tea",
		"slug":   "tea",
		"price":  10000,
		"images": []string{},
		"stock":  5,
	})

	if res.Code != http.StatusConflict {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusConflict, res.Body.String())
	}
	if got := res.Body.String(); !containsAll(got, "PRODUCT_SLUG_EXISTS", "product slug already exists") {
		t.Fatalf("body = %s, want actionable product slug conflict", got)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestAdminCreateProductFallsBackWhenNameHasNoASCIISlug(t *testing.T) {
	router, mock, closeDB := newAdminCRUDRouter(t)
	defer closeDB()

	expectAdminShopResolution(mock)
	mock.ExpectBegin()
	mock.ExpectQuery("INSERT INTO products").
		WithArgs(
			adminCRUDShopID, "", "आटा", sqlmock.AnyArg(), "", 10000, 0,
			"[]", 5, 5, "", true, false, "null",
		).
		WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow(adminCRUDProductID))
	expectAuditInsert(mock)
	mock.ExpectCommit()

	res := performAdminJSONRequest(router, http.MethodPost, "/api/admin/products", map[string]interface{}{
		"name":   "आटा",
		"price":  10000,
		"images": []string{},
		"stock":  5,
	})

	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusOK, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestAdminUpdateProductKeepsSlugWhenOmitted(t *testing.T) {
	router, mock, closeDB := newAdminCRUDRouter(t)
	defer closeDB()

	expectAdminShopResolution(mock)
	mock.ExpectBegin()
	mock.ExpectExec(`UPDATE products\s+SET[\s\S]*slug = COALESCE\(NULLIF\(\$3, ''\), slug\)`).
		WillReturnResult(sqlmock.NewResult(0, 1))
	expectAuditInsert(mock)
	mock.ExpectCommit()

	res := performAdminJSONRequest(router, http.MethodPut, "/api/admin/products/"+adminCRUDProductID, map[string]interface{}{
		"name":                "Renamed Tea",
		"price":               10000,
		"images":              []string{},
		"stock":               5,
		"expected_stock":      5,
		"low_stock_threshold": 2,
	})

	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusOK, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestAdminUpdateProductRejectsStaleStock(t *testing.T) {
	router, mock, closeDB := newAdminCRUDRouter(t)
	defer closeDB()

	expectAdminShopResolution(mock)
	mock.ExpectBegin()
	mock.ExpectExec(`UPDATE products[\s\S]*WHERE id = \$14 AND shop_id = \$15 AND stock = \$16`).
		WillReturnResult(sqlmock.NewResult(0, 0))
	mock.ExpectQuery("SELECT EXISTS").
		WithArgs(adminCRUDProductID, adminCRUDShopID).
		WillReturnRows(sqlmock.NewRows([]string{"exists"}).AddRow(true))
	mock.ExpectRollback()

	res := performAdminJSONRequest(router, http.MethodPut, "/api/admin/products/"+adminCRUDProductID, map[string]interface{}{
		"name":                "Tea",
		"slug":                "tea",
		"price":               10000,
		"images":              []string{},
		"stock":               12,
		"expected_stock":      10,
		"low_stock_threshold": 2,
	})

	if res.Code != http.StatusConflict {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusConflict, res.Body.String())
	}
	if got := res.Body.String(); !containsAll(got, "PRODUCT_STOCK_CHANGED", "reload") {
		t.Fatalf("body = %s, want actionable stale-stock conflict", got)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func containsAll(value string, parts ...string) bool {
	for _, part := range parts {
		if !strings.Contains(value, part) {
			return false
		}
	}
	return true
}
