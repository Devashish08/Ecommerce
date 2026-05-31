package api

import (
	"bytes"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"

	"ecommerce/backend/internal/auth"
	"ecommerce/backend/internal/config"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/gin-gonic/gin"
)

func TestAdminUploadImageRejectsInvalidFileType(t *testing.T) {
	gin.SetMode(gin.TestMode)

	router, mock, closeDB := newUploadTestRouter(t)
	defer closeDB()
	expectUploadShopAdmin(mock)

	body, contentType := multipartUploadBody(t, "image", "not-image.txt", []byte("not an image"))
	req := httptest.NewRequest(http.MethodPost, "/api/admin/upload-image", body)
	req.Header.Set("Authorization", "Bearer test-token")
	req.Header.Set("Content-Type", contentType)
	res := httptest.NewRecorder()

	router.ServeHTTP(res, req)

	if res.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusBadRequest, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestAdminUploadImageRejectsOversizedFile(t *testing.T) {
	gin.SetMode(gin.TestMode)

	router, mock, closeDB := newUploadTestRouter(t)
	defer closeDB()
	expectUploadShopAdmin(mock)

	body, contentType := multipartUploadBody(t, "image", "large.png", bytes.Repeat([]byte{0x89}, maxUploadImageBytes+2048))
	req := httptest.NewRequest(http.MethodPost, "/api/admin/upload-image", body)
	req.Header.Set("Authorization", "Bearer test-token")
	req.Header.Set("Content-Type", contentType)
	res := httptest.NewRecorder()

	router.ServeHTTP(res, req)

	if res.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusBadRequest, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func newUploadTestRouter(t *testing.T) (*gin.Engine, sqlmock.Sqlmock, func()) {
	t.Helper()

	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock.New: %v", err)
	}

	router, err := NewRouter(RouterDeps{
		Config: config.Config{
			CORSAllowOrigins:       []string{"*"},
			CloudinaryCloudName:    "cloud",
			CloudinaryAPIKey:       "key",
			CloudinaryAPISecret:    "secret",
			CloudinaryUploadFolder: "test",
		},
		DB: db,
		AuthService: fakeRouterAuthService{result: auth.VerifyTokenResult{
			User: auth.User{ID: "00000000-0000-0000-0000-000000000001", Role: "shop_admin"},
		}},
	})
	if err != nil {
		_ = db.Close()
		t.Fatalf("NewRouter: %v", err)
	}

	return router, mock, func() { _ = db.Close() }
}

func expectUploadShopAdmin(mock sqlmock.Sqlmock) {
	mock.ExpectQuery("SELECT shop_id::text").
		WithArgs("00000000-0000-0000-0000-000000000001").
		WillReturnRows(sqlmock.NewRows([]string{"shop_id"}).AddRow("10000000-0000-0000-0000-000000000001"))
}

func multipartUploadBody(t *testing.T, fieldName, fileName string, content []byte) (*bytes.Buffer, string) {
	t.Helper()

	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	part, err := writer.CreateFormFile(fieldName, fileName)
	if err != nil {
		t.Fatalf("CreateFormFile: %v", err)
	}
	if _, err := part.Write(content); err != nil {
		t.Fatalf("Write: %v", err)
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}
	return &body, writer.FormDataContentType()
}
