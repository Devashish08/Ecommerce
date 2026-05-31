package api

import (
	"database/sql"
	"net/http"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/gin-gonic/gin"
)

const adminInquiryID = "40000000-0000-0000-0000-000000000001"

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
