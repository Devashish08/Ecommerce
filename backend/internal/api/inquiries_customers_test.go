package api

import (
	"database/sql"
	"net/http"
	"strings"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/gin-gonic/gin"
)

const adminInquiryID = "40000000-0000-0000-0000-000000000001"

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
	mock.ExpectQuery("WITH target AS").
		WithArgs("closed", adminInquiryID, adminCRUDShopID).
		WillReturnRows(sqlmock.NewRows([]string{"status"}).AddRow("new"))
	expectAuditInsert(mock)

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
	mock.ExpectQuery("WITH target AS").
		WithArgs("contacted", adminInquiryID, adminCRUDShopID).
		WillReturnError(sql.ErrNoRows)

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
