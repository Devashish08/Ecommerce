package api

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/gin-gonic/gin"
)

const adminInquiryID = "40000000-0000-0000-0000-000000000001"

func TestAdminListCustomersSupportsPaginationSearch(t *testing.T) {
	gin.SetMode(gin.TestMode)

	router, mock, closeDB := newAdminCRUDRouter(t)
	defer closeDB()

	expectAdminShopResolution(mock)
	mock.ExpectQuery("WITH customers AS").
		WithArgs(adminCRUDShopID, "%dev%").
		WillReturnRows(sqlmock.NewRows([]string{"count"}).AddRow(3))
	mock.ExpectQuery("WITH customers AS").
		WithArgs(adminCRUDShopID, "%dev%", 2, 2).
		WillReturnRows(sqlmock.NewRows([]string{
			"customer_id", "name", "phone", "email", "orders_count", "total_spent", "last_order_at", "is_guest",
		}).AddRow(adminCRUDUserID, "Dev Customer", "9876543210", "dev@example.com", 4, 125000, "2026-05-31 10:00:00+00", false))

	res := performAdminJSONRequest(router, http.MethodGet, "/api/admin/customers?page=2&limit=2&search=dev", nil)
	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusOK, res.Body.String())
	}

	var out struct {
		Success bool `json:"success"`
		Data    struct {
			Customers []struct {
				ID          string `json:"id"`
				OrdersCount int    `json:"orders_count"`
				TotalSpent  int    `json:"total_spent"`
			} `json:"customers"`
			Pagination struct {
				Page       int `json:"page"`
				Limit      int `json:"limit"`
				Total      int `json:"total"`
				TotalPages int `json:"total_pages"`
			} `json:"pagination"`
		} `json:"data"`
	}
	if err := json.Unmarshal(res.Body.Bytes(), &out); err != nil {
		t.Fatalf("unmarshal response: %v", err)
	}
	if !out.Success || len(out.Data.Customers) != 1 {
		t.Fatalf("unexpected response: %s", res.Body.String())
	}
	if out.Data.Customers[0].ID != adminCRUDUserID || out.Data.Customers[0].OrdersCount != 4 || out.Data.Customers[0].TotalSpent != 125000 {
		t.Fatalf("unexpected customer payload: %+v", out.Data.Customers[0])
	}
	if out.Data.Pagination.Page != 2 || out.Data.Pagination.Limit != 2 || out.Data.Pagination.Total != 3 || out.Data.Pagination.TotalPages != 2 {
		t.Fatalf("unexpected pagination: %+v", out.Data.Pagination)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestCreateInquiryRejectsInvalidPersistedFields(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tests := []struct {
		name string
		body map[string]interface{}
	}{
		{
			name: "name too long",
			body: map[string]interface{}{
				"name":    strings.Repeat("a", maxInquiryNameChars+1),
				"phone":   "9876543210",
				"message": "Need help",
			},
		},
		{
			name: "invalid email",
			body: map[string]interface{}{
				"name":    "Dev Customer",
				"phone":   "9876543210",
				"email":   "Dev Customer <dev@example.com>",
				"message": "Need help",
			},
		},
		{
			name: "email too long",
			body: map[string]interface{}{
				"name":    "Dev Customer",
				"phone":   "9876543210",
				"email":   strings.Repeat("a", maxInquiryEmailChars+1) + "@example.com",
				"message": "Need help",
			},
		},
		{
			name: "message too long",
			body: map[string]interface{}{
				"name":    "Dev Customer",
				"phone":   "9876543210",
				"message": strings.Repeat("a", maxInquiryMessageChars+1),
			},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			router, mock, closeDB := newAdminCRUDRouter(t)
			defer closeDB()

			expectActiveShop(mock)

			res := performAdminJSONRequest(router, http.MethodPost, "/api/shops/main/inquiries", tt.body)
			if res.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusBadRequest, res.Body.String())
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}

func TestCreateInquiryNormalizesPhoneAndCreatesInquiry(t *testing.T) {
	gin.SetMode(gin.TestMode)

	router, mock, closeDB := newAdminCRUDRouter(t)
	defer closeDB()

	expectActiveShop(mock)
	mock.ExpectQuery("INSERT INTO inquiries").
		WithArgs(adminCRUDShopID, "Dev Customer", "9876543210", "dev@example.com", "Need help", "").
		WillReturnRows(sqlmock.NewRows([]string{"id"}).AddRow(adminInquiryID))

	res := performAdminJSONRequest(router, http.MethodPost, "/api/shops/main/inquiries", map[string]interface{}{
		"name":    " Dev Customer ",
		"phone":   "+91 98765 43210",
		"email":   " dev@example.com ",
		"message": " Need help ",
	})

	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusOK, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestAdminGetCustomerOrdersRejectsInvalidCustomerID(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tests := []string{
		"not-a-customer",
		"guest:not-a-phone",
		"guest:",
	}

	for _, customerID := range tests {
		t.Run(customerID, func(t *testing.T) {
			router, mock, closeDB := newAdminCRUDRouter(t)
			defer closeDB()

			expectAdminShopResolution(mock)

			res := performAdminJSONRequest(router, http.MethodGet, "/api/admin/customers/"+customerID+"/orders", nil)
			if res.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusBadRequest, res.Body.String())
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}

func TestAdminGetCustomerOrdersNormalizesGuestCustomerID(t *testing.T) {
	gin.SetMode(gin.TestMode)

	router, mock, closeDB := newAdminCRUDRouter(t)
	defer closeDB()

	expectAdminShopResolution(mock)
	mock.ExpectQuery("FROM orders").
		WithArgs(adminCRUDShopID, "9876543210").
		WillReturnRows(sqlmock.NewRows([]string{"id", "order_number", "status", "total", "created_at"}))

	res := performAdminJSONRequest(router, http.MethodGet, "/api/admin/customers/guest:09876543210/orders", nil)
	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusOK, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestAdminUpdateInquiryStatusWritesAuditLog(t *testing.T) {
	gin.SetMode(gin.TestMode)

	router, mock, closeDB := newAdminCRUDRouter(t)
	defer closeDB()

	expectAdminShopResolution(mock)
	mock.ExpectBegin()
	mock.ExpectQuery("WITH target AS").
		WithArgs("closed", adminInquiryID, adminCRUDShopID).
		WillReturnRows(sqlmock.NewRows([]string{"status"}).AddRow("new"))
	expectAuditInsert(mock)
	mock.ExpectCommit()

	res := performAdminJSONRequest(router, http.MethodPut, "/api/admin/inquiries/"+adminInquiryID+"/status", map[string]interface{}{
		"status": "closed",
	})

	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusOK, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestAdminUpdateInquiryStatusScopesToResolvedShop(t *testing.T) {
	gin.SetMode(gin.TestMode)

	router, mock, closeDB := newAdminCRUDRouter(t)
	defer closeDB()

	expectAdminShopResolution(mock)
	mock.ExpectBegin()
	mock.ExpectQuery("WITH target AS").
		WithArgs("contacted", adminInquiryID, adminCRUDShopID).
		WillReturnError(sql.ErrNoRows)
	mock.ExpectRollback()

	res := performAdminJSONRequest(router, http.MethodPut, "/api/admin/inquiries/"+adminInquiryID+"/status", map[string]interface{}{
		"status": "contacted",
	})

	if res.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusNotFound, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}
